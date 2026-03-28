#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const saveRecipeMod = require('./save-recipe');

function normalizeArray(arr) {
  return Array.isArray(arr) ? arr.map((x) => String(x || '').trim()).filter(Boolean) : arr;
}

function mergeDraft(draft, patch = {}) {
  const out = JSON.parse(JSON.stringify(draft || {}));
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = mergeDraft(out[k], v);
    } else {
      out[k] = v;
    }
  }

  if (Array.isArray(out.ingredients)) out.ingredients = normalizeArray(out.ingredients);
  if (Array.isArray(out.steps)) out.steps = normalizeArray(out.steps);
  if (out.title != null) out.title = String(out.title).trim();

  return out;
}

function getLowConfidenceFields(draft) {
  return Array.isArray(draft?.review?.lowConfidenceFields) ? draft.review.lowConfidenceFields : [];
}

function acceptancePrecheck(draft) {
  const v = saveRecipeMod.validateInput(draft);
  if (!v.ok) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Draft cannot be accepted; required fields missing',
        details: v.errors
      }
    };
  }

  return { ok: true };
}

function findExtractorPath(customPath) {
  if (customPath) return customPath;
  const candidates = [
    path.resolve(__dirname, './extract-youtube.js'),
    path.resolve(__dirname, '../../../generated/FO-2/scripts/extract-youtube.js')
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function extractYoutubeDraft(url, extractorPath) {
  const script = findExtractorPath(extractorPath);
  if (!script) {
    return { ok: false, error: { code: 'EXTRACTOR_NOT_FOUND', message: 'extract-youtube.js not found; pass --draft-file or --extractor-path' } };
  }

  const run = spawnSync('node', [script, '--url', url], { encoding: 'utf8' });
  const text = (run.stdout || '').trim();
  let parsed;
  try {
    parsed = JSON.parse(text || '{}');
  } catch {
    return { ok: false, error: { code: 'EXTRACT_PARSE_ERROR', message: 'Could not parse extractor output', raw: text.slice(0, 500) } };
  }

  if (!parsed.ok) return parsed;
  return { ok: true, draft: parsed.draft };
}

function parseArgs(argv) {
  const out = { accept: false, saveDir: null, draftFile: null, patchFile: null, patchJson: null, url: null, extractorPath: null, allowLowConfidence: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--accept') out.accept = true;
    else if (a === '--allow-low-confidence') out.allowLowConfidence = true;
    else if (a === '--save-dir') out.saveDir = argv[++i];
    else if (a === '--draft-file') out.draftFile = argv[++i];
    else if (a === '--patch-file') out.patchFile = argv[++i];
    else if (a === '--patch-json') out.patchJson = argv[++i];
    else if (a === '--url') out.url = argv[++i];
    else if (a === '--extractor-path') out.extractorPath = argv[++i];
  }
  return out;
}

function readJsonFile(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function markAccepted(draft, edited) {
  const now = new Date().toISOString();
  const next = mergeDraft(draft, {
    review: {
      status: 'accepted',
      acceptance: {
        acceptedAt: now,
        acceptedAs: edited ? 'edited' : 'as-is'
      }
    }
  });

  // accepting clears low-confidence list by definition of accepted state
  next.review.lowConfidenceFields = [];
  next.review.confidence = edited ? 'medium' : (next.review.confidence || 'medium');
  return next;
}

function runFlow(input, opts = {}) {
  const patch = opts.patch || {};
  const original = JSON.parse(JSON.stringify(input));
  const merged = mergeDraft(original, patch);

  const low = getLowConfidenceFields(merged);
  const edited = JSON.stringify(patch || {}) !== '{}';

  if (!opts.accept) {
    return {
      ok: true,
      stage: 'review',
      draft: merged,
      review: {
        lowConfidenceFields: low,
        validation: acceptancePrecheck(merged)
      }
    };
  }

  if (low.length && !opts.allowLowConfidence) {
    return {
      ok: false,
      error: {
        code: 'LOW_CONFIDENCE_BLOCKED',
        message: 'Draft still has lowConfidenceFields; edit first or pass --allow-low-confidence',
        lowConfidenceFields: low
      },
      draft: merged
    };
  }

  const precheck = acceptancePrecheck(merged);
  if (!precheck.ok) {
    return { ok: false, error: precheck.error, draft: merged };
  }

  const accepted = markAccepted(merged, edited);
  const saved = saveRecipeMod.saveRecipe(accepted, { outputDir: opts.saveDir });
  if (!saved.ok) return saved;

  return {
    ok: true,
    stage: 'accepted-and-saved',
    edited,
    lowConfidenceFieldsBeforeAccept: low,
    saved: {
      recipeId: saved.recipeId,
      filePath: saved.filePath,
      mode: saved.mode,
      collisionIndex: saved.collisionIndex
    },
    recipe: saved.recipe
  };
}

function cli() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.url && !args.draftFile) {
    console.log(JSON.stringify({ ok: false, error: { code: 'USAGE_ERROR', message: 'Pass --url <youtube-url> or --draft-file <path>' } }, null, 2));
    process.exit(1);
  }

  let draft;
  if (args.url) {
    const extracted = extractYoutubeDraft(args.url, args.extractorPath);
    if (!extracted.ok) {
      console.log(JSON.stringify(extracted, null, 2));
      process.exit(1);
    }
    draft = extracted.draft;
  } else {
    draft = readJsonFile(args.draftFile);
  }

  let patch = {};
  if (args.patchFile) patch = mergeDraft(patch, readJsonFile(args.patchFile));
  if (args.patchJson) patch = mergeDraft(patch, JSON.parse(args.patchJson));

  const out = runFlow(draft, {
    patch,
    accept: args.accept,
    saveDir: args.saveDir,
    allowLowConfidence: args.allowLowConfidence
  });

  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
}

if (require.main === module) {
  cli();
}

module.exports = {
  mergeDraft,
  getLowConfidenceFields,
  acceptancePrecheck,
  markAccepted,
  runFlow,
  parseArgs
};
