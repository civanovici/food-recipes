const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { slugify, stableRecipeId, saveRecipe } = require('../scripts/save-recipe');

function samplePayload(overrides = {}) {
  return {
    title: 'Bok Choy Stir Fry',
    ingredients: ['1 bok choy', '2 cloves garlic'],
    steps: ['Wash bok choy', 'Stir fry with garlic'],
    metadata: {
      sourceType: 'youtube',
      sourceUrl: 'https://youtube.com/shorts/7iUoAaHLyP4',
      extractor: 'youtube-whisper-chunks',
      extractedAt: '2026-03-08T14:00:00.000Z'
    },
    review: {
      status: 'draft',
      confidence: 'medium',
      lowConfidenceFields: []
    },
    ...overrides
  };
}

test('slugify and stable id are deterministic', () => {
  assert.equal(slugify('  Sarmale cu ciolan!  '), 'sarmale-cu-ciolan');
  const id1 = stableRecipeId({ title: 'A', sourceUrl: 'https://x' });
  const id2 = stableRecipeId({ title: 'A', sourceUrl: 'https://x' });
  assert.equal(id1, id2);
});

test('saves valid recipe and returns file path + id', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fo3-save-'));
  const out = saveRecipe(samplePayload(), { outputDir: dir });

  assert.equal(out.ok, true);
  assert.equal(out.mode, 'create');
  assert.ok(out.recipeId.startsWith('rcp_'));
  assert.ok(fs.existsSync(out.filePath));

  const saved = JSON.parse(fs.readFileSync(out.filePath, 'utf8'));
  assert.equal(saved.schemaVersion, '1.0.0');
  assert.equal(saved.title, 'Bok Choy Stir Fry');
  assert.equal(saved.metadata.sourceType, 'youtube');
  assert.ok(saved.timestamps.createdAt);
  assert.ok(saved.timestamps.updatedAt);
});

test('duplicate title does not overwrite unrelated recipe', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fo3-collision-'));
  const a = saveRecipe(samplePayload({ metadata: { ...samplePayload().metadata, sourceUrl: 'https://a' } }), { outputDir: dir });
  const b = saveRecipe(samplePayload({ metadata: { ...samplePayload().metadata, sourceUrl: 'https://b' } }), { outputDir: dir });

  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.notEqual(a.filePath, b.filePath);
  assert.ok(b.collisionIndex >= 1);
});

test('invalid payload fails validation and does not write file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fo3-invalid-'));
  const out = saveRecipe({ title: '', ingredients: [], steps: [], metadata: {} }, { outputDir: dir });

  assert.equal(out.ok, false);
  assert.equal(out.error.code, 'VALIDATION_ERROR');
  assert.equal(fs.readdirSync(dir).length, 0);
});

test('update path preserves id and createdAt when same id file exists', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fo3-update-'));
  const first = saveRecipe(samplePayload(), { outputDir: dir });
  const saved1 = JSON.parse(fs.readFileSync(first.filePath, 'utf8'));

  const updatedPayload = samplePayload({
    id: first.recipeId,
    title: 'Bok Choy Stir Fry v2',
    steps: ['Wash bok choy thoroughly', 'Stir fry with garlic', 'Serve with rice']
  });
  const second = saveRecipe(updatedPayload, { outputDir: dir });
  const saved2 = JSON.parse(fs.readFileSync(second.filePath, 'utf8'));

  assert.equal(second.ok, true);
  assert.equal(second.mode, 'update');
  assert.equal(second.filePath, first.filePath);
  assert.equal(saved2.id, saved1.id);
  assert.equal(saved2.timestamps.createdAt, saved1.timestamps.createdAt);
  assert.equal(saved2.title, 'Bok Choy Stir Fry v2');
  assert.equal(saved2.steps.length, 3);
});
