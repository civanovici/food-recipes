#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function normalizeText(v = '') {
  return String(v).replace(/\s+/g, ' ').trim();
}

function slugify(input) {
  return normalizeText(input)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'recipe';
}

function stableRecipeId({ title, sourceUrl }) {
  const seed = `${normalizeText(title)}|${normalizeText(sourceUrl)}`;
  const hash = crypto.createHash('sha1').update(seed).digest('hex').slice(0, 12);
  return `rcp_${hash}`;
}

function validateInput(payload) {
  const errors = [];
  const req = (cond, field, message) => {
    if (!cond) errors.push({ field, message });
  };

  req(payload && typeof payload === 'object', '$', 'payload must be an object');
  if (!payload || typeof payload !== 'object') return { ok: false, errors };

  req(typeof payload.title === 'string' && normalizeText(payload.title).length > 0, 'title', 'title is required');
  req(typeof payload.titlu === 'string' && normalizeText(payload.titlu).length > 0, 'titlu', 'titlu is required');
  req(Array.isArray(payload.ingredients) && payload.ingredients.length > 0, 'ingredients', 'at least one ingredient is required');
  req(Array.isArray(payload.ingrediente) && payload.ingrediente.length > 0, 'ingrediente', 'at least one ingrediente item is required');
  req(Array.isArray(payload.steps) && payload.steps.length > 0, 'steps', 'at least one step is required');
  req(payload.metadata && typeof payload.metadata === 'object', 'metadata', 'metadata is required');
  req(payload.metadata && typeof payload.metadata.sourceUrl === 'string' && payload.metadata.sourceUrl.length > 0, 'metadata.sourceUrl', 'metadata.sourceUrl is required');
  req(payload.metadata && typeof payload.metadata.sourceType === 'string' && payload.metadata.sourceType.length > 0, 'metadata.sourceType', 'metadata.sourceType is required');

  return { ok: errors.length === 0, errors };
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function nextAvailablePath(basePath) {
  if (!fs.existsSync(basePath)) return { filePath: basePath, collisionIndex: 0 };
  const { dir, name, ext } = path.parse(basePath);
  let i = 1;
  while (i < 10_000) {
    const candidate = path.join(dir, `${name}-${i}${ext}`);
    if (!fs.existsSync(candidate)) return { filePath: candidate, collisionIndex: i };
    i += 1;
  }
  throw new Error('Could not allocate unique recipe filename');
}

function normalizeArray(items) {
  return [...new Set((items || []).map((x) => normalizeText(x)).filter(Boolean))];
}

function ensureBilingualPayload(payload) {
  const next = { ...(payload || {}) };
  if (!next.titlu && next.title) next.titlu = next.title;
  if (!next.title && next.titlu) next.title = next.titlu;
  if (!Array.isArray(next.ingrediente) && Array.isArray(next.ingredients)) next.ingrediente = [...next.ingredients];
  if (!Array.isArray(next.ingredients) && Array.isArray(next.ingrediente)) next.ingredients = [...next.ingrediente];
  return next;
}

function findRecipePathById(dir, id) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  for (const file of files) {
    const full = path.join(dir, file);
    try {
      const data = readJson(full);
      if (data.id === id) return full;
    } catch {
      // ignore non-json or malformed files
    }
  }
  return null;
}

function saveRecipe(payload, options = {}) {
  const outDir = options.outputDir || path.join(process.cwd(), 'recipes');
  const bilingualPayload = ensureBilingualPayload(payload);
  const validation = validateInput(bilingualPayload);
  if (!validation.ok) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Recipe payload failed validation', details: validation.errors } };
  }

  ensureDir(outDir);
  const now = new Date().toISOString();
  const normalizedTitle = normalizeText(bilingualPayload.title);
  const normalizedTitlu = normalizeText(bilingualPayload.titlu);
  const normalizedSourceUrl = normalizeText(bilingualPayload.metadata.sourceUrl);
  const id = bilingualPayload.id || stableRecipeId({ title: normalizedTitle, sourceUrl: normalizedSourceUrl });
  const slug = slugify(bilingualPayload.titlu || bilingualPayload.title);

  let mode = 'create';
  let targetPath;
  let createdAt = now;
  let collisionIndex = 0;

  if (bilingualPayload.id) {
    const existingById = findRecipePathById(outDir, bilingualPayload.id);
    if (existingById) {
      targetPath = existingById;
      const existing = readJson(existingById);
      mode = 'update';
      createdAt = existing.timestamps?.createdAt || now;
    } else {
      targetPath = path.join(outDir, `${slug}.json`);
      if (fs.existsSync(targetPath)) {
        const existing = readJson(targetPath);
        if (existing.id === bilingualPayload.id) {
          mode = 'update';
          createdAt = existing.timestamps?.createdAt || now;
        } else {
          const next = nextAvailablePath(targetPath);
          targetPath = next.filePath;
          collisionIndex = next.collisionIndex;
        }
      }
    }
  } else {
    const firstPath = path.join(outDir, `${slug}.json`);
    const next = nextAvailablePath(firstPath);
    targetPath = next.filePath;
    collisionIndex = next.collisionIndex;
  }

  const record = {
    schemaVersion: '1.0.0',
    id,
    title: normalizedTitle,
    titlu: normalizedTitlu,
    ingredients: normalizeArray(bilingualPayload.ingredients),
    ingrediente: normalizeArray(bilingualPayload.ingrediente),
    steps: normalizeArray(bilingualPayload.steps),
    metadata: {
      sourceType: bilingualPayload.metadata.sourceType,
      sourceUrl: normalizedSourceUrl,
      extractor: bilingualPayload.metadata.extractor || null,
      extractedAt: bilingualPayload.metadata.extractedAt || null
    },
    review: {
      status: bilingualPayload.review?.status || 'draft',
      confidence: bilingualPayload.review?.confidence || 'low',
      lowConfidenceFields: Array.isArray(bilingualPayload.review?.lowConfidenceFields) ? bilingualPayload.review.lowConfidenceFields : []
    },
    timestamps: {
      createdAt,
      updatedAt: now
    }
  };

  writeJson(targetPath, record);

  return {
    ok: true,
    mode,
    recipeId: record.id,
    filePath: targetPath,
    collisionIndex,
    recipe: record
  };
}

function readPayloadFromStdin() {
  return new Promise((resolve, reject) => {
    let input = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { input += c; });
    process.stdin.on('end', () => {
      try {
        resolve(JSON.parse(input || '{}'));
      } catch (err) {
        reject(err);
      }
    });
    process.stdin.on('error', reject);
  });
}

async function cli() {
  const args = process.argv.slice(2);
  const outDirIdx = args.indexOf('--output-dir');
  const outputDir = outDirIdx !== -1 ? args[outDirIdx + 1] : undefined;

  let payload;
  try {
    payload = await readPayloadFromStdin();
  } catch {
    console.log(JSON.stringify({ ok: false, error: { code: 'USAGE_ERROR', message: 'Provide valid JSON payload via stdin' } }, null, 2));
    process.exit(1);
  }

  const res = saveRecipe(payload, { outputDir });
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}

if (require.main === module) {
  cli();
}

module.exports = {
  slugify,
  stableRecipeId,
  validateInput,
  saveRecipe,
  nextAvailablePath,
  findRecipePathById
};
