const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { mergeDraft, acceptancePrecheck, markAccepted, runFlow, parseArgs } = require('../scripts/review-and-save');

function draftSample(overrides = {}) {
  return {
    title: 'Bok Choy Stir Fry',
    titlu: 'Bok Choy Stir Fry',
    ingredients: ['1 bok choy', '2 cloves garlic'],
    ingrediente: ['1 bok choy', '2 cloves garlic'],
    steps: ['Wash', 'Stir fry'],
    metadata: {
      sourceType: 'youtube',
      sourceUrl: 'https://youtube.com/shorts/7iUoAaHLyP4',
      extractor: 'youtube-transcript',
      extractedAt: '2026-03-08T14:00:00.000Z'
    },
    review: {
      status: 'draft',
      confidence: 'low',
      lowConfidenceFields: ['ingredients']
    },
    ...overrides
  };
}

test('parseArgs parses CLI flags', () => {
  const args = parseArgs(['--url', 'https://x', '--accept', '--save-dir', '/tmp/r', '--allow-low-confidence']);
  assert.equal(args.url, 'https://x');
  assert.equal(args.accept, true);
  assert.equal(args.saveDir, '/tmp/r');
  assert.equal(args.allowLowConfidence, true);
});

test('mergeDraft applies nested patch and normalizes arrays', () => {
  const d = draftSample();
  const m = mergeDraft(d, { ingredients: ['  a  ', '', 'b'], review: { lowConfidenceFields: [] } });
  assert.deepEqual(m.ingredients, ['a', 'b']);
  assert.deepEqual(m.review.lowConfidenceFields, []);
});

test('acceptancePrecheck blocks invalid draft', () => {
  const out = acceptancePrecheck({ title: '', ingredients: [], steps: [], metadata: {} });
  assert.equal(out.ok, false);
  assert.equal(out.error.code, 'VALIDATION_ERROR');
});

test('runFlow review stage exposes low confidence and validation', () => {
  const out = runFlow(draftSample(), { accept: false });
  assert.equal(out.ok, true);
  assert.equal(out.stage, 'review');
  assert.deepEqual(out.review.lowConfidenceFields, ['ingredients']);
  assert.equal(out.review.validation.ok, true);
});

test('runFlow blocks accept with low confidence unless overridden', () => {
  const blocked = runFlow(draftSample(), { accept: true, saveDir: fs.mkdtempSync(path.join(os.tmpdir(), 'fo8-block-')) });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.code, 'LOW_CONFIDENCE_BLOCKED');

  const accepted = runFlow(draftSample(), {
    accept: true,
    allowLowConfidence: true,
    saveDir: fs.mkdtempSync(path.join(os.tmpdir(), 'fo8-allow-'))
  });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.stage, 'accepted-and-saved');
  assert.ok(fs.existsSync(accepted.saved.filePath));
});

test('markAccepted writes acceptance metadata and clears low-confidence list', () => {
  const out = markAccepted(draftSample(), true);
  assert.equal(out.review.status, 'accepted');
  assert.equal(out.review.acceptance.acceptedAs, 'edited');
  assert.deepEqual(out.review.lowConfidenceFields, []);
});
