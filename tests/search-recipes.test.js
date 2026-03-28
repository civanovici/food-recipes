const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  normalizeText,
  tokenize,
  canonicalKind,
  detectKinds,
  scoreRecipe,
  searchRecipes,
  parseArgs
} = require('../scripts/search-recipes');

function writeRecipe(dir, name, data) {
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2));
}

test('normalizeText removes accents/punctuation and lowercases', () => {
  assert.equal(normalizeText('Sos Tzatziki – Iaurt, Castraveți!'), 'sos tzatziki iaurt castraveti');
  assert.equal(normalizeText(null), '');
  assert.deepEqual(tokenize('  bok choy  garlic '), ['bok', 'choy', 'garlic']);
});

test('canonicalKind normalizes aliases', () => {
  assert.equal(canonicalKind('sosuri'), 'sauce');
  assert.equal(canonicalKind('ciorba'), 'soup');
  assert.equal(canonicalKind('salate'), 'salad');
});

test('detectKinds classifies recipes from title/category', () => {
  assert.deepEqual(detectKinds({ title: 'Sos Tzatziki', metadata: {} }), ['sauce']);
  assert.deepEqual(detectKinds({ title: 'Ciorba de pui', metadata: {} }), ['soup']);
});

test('scoreRecipe prefers title/titlu matches over body matches', () => {
  const titleHit = { title: 'Garlic Chicken', titlu: 'Garlic Chicken', ingredients: ['salt'], steps: [] };
  const bodyHit = { title: 'Plain Dish', titlu: 'Plain Dish', ingredients: ['garlic'], steps: [] };
  assert.ok(scoreRecipe(titleHit, ['garlic']) > scoreRecipe(bodyHit, ['garlic']));
});

test('searchRecipes finds Romanian and English matches across mixed recipe files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fo4-search-'));

  writeRecipe(dir, 'tzatziki.json', {
    title: 'Tzatziki sauce made from yogurt with cucumber and garlic',
    titlu: 'Sos Tzatziki din iaurt cu castraveti si usturoi',
    ingredients: ['400g Greek yogurt', '5-6 crushed garlic cloves'],
    ingrediente: ['400g iaurt grecesc', '5-6 catei de usturoi zdrobiti'],
    steps: ['Mix all ingredients.'],
    metadata: { sourceType: 'website', sourceUrl: 'https://example.com/tz', extractor: 'html-fallback', extractedAt: '2026-03-08T00:00:00.000Z' }
  });

  writeRecipe(dir, 'bok-choy.json', {
    title: 'How to cook Chinese bok choy',
    titlu: 'How to cook Chinese bok choy',
    ingredients: ['Pak Choy 500g', '3 cloves of minced garlic'],
    ingrediente: ['Pak Choy 500g', '3 cloves of minced garlic'],
    steps: ['Stir fry quickly.'],
    metadata: { sourceType: 'youtube', sourceUrl: 'https://example.com/bok', extractor: 'youtube-context-llm', extractedAt: '2026-03-08T00:00:00.000Z' }
  });

  const ro = searchRecipes({ query: 'usturoi', dir, limit: 5 });
  assert.equal(ro.ok, true);
  assert.equal(ro.results[0].fileName, 'tzatziki.json');

  const en = searchRecipes({ query: 'bok choy garlic', dir, limit: 5 });
  assert.equal(en.ok, true);
  assert.equal(en.results[0].fileName, 'bok-choy.json');
});

test('searchRecipes can filter by detected kind', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fo4-kind-'));

  writeRecipe(dir, 'sos.json', {
    title: 'Garlic sauce with yogurt',
    titlu: 'Sos de usturoi cu iaurt',
    ingredients: ['garlic', 'yogurt'],
    ingrediente: ['usturoi', 'iaurt'],
    steps: ['Mix.'],
    metadata: { sourceType: 'website', sourceUrl: 'https://example.com/sos', extractor: 'html-fallback', extractedAt: '2026-03-08T00:00:00.000Z' }
  });

  writeRecipe(dir, 'dish.json', {
    title: 'Chicken with garlic sauce',
    titlu: 'Pui cu sos de usturoi',
    ingredients: ['chicken', 'garlic'],
    ingrediente: ['pui', 'usturoi'],
    steps: ['Cook.'],
    metadata: { sourceType: 'website', sourceUrl: 'https://example.com/dish', extractor: 'html-fallback', extractedAt: '2026-03-08T00:00:00.000Z' }
  });

  writeRecipe(dir, 'soup.json', {
    title: 'Chicken soup with garlic',
    titlu: 'Ciorba de pui cu usturoi',
    ingredients: ['chicken', 'garlic'],
    ingrediente: ['pui', 'usturoi'],
    steps: ['Boil.'],
    metadata: { sourceType: 'website', sourceUrl: 'https://example.com/soup', extractor: 'html-fallback', extractedAt: '2026-03-08T00:00:00.000Z' }
  });

  const out = searchRecipes({ query: 'garlic', dir, kind: 'sos', limit: 10 });
  assert.equal(out.ok, true);
  assert.equal(out.results.every((r) => r.kinds.includes('sauce')), true);
  assert.equal(out.results.some((r) => r.fileName === 'soup.json'), false);
});

test('searchRecipes supports ingredient-only mode', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fo4-ingredients-'));

  writeRecipe(dir, 'title-only.json', {
    title: 'Garlic sauce special',
    titlu: 'Sos special',
    ingredients: ['salt'],
    ingrediente: ['sare'],
    steps: ['Mix.'],
    metadata: { sourceType: 'website', sourceUrl: 'https://example.com/title', extractor: 'html-fallback', extractedAt: '2026-03-08T00:00:00.000Z' }
  });

  writeRecipe(dir, 'ingredient-hit.json', {
    title: 'Plain dish',
    titlu: 'Preparat simplu',
    ingredients: ['garlic cloves', 'yogurt'],
    ingrediente: ['catei de usturoi', 'iaurt'],
    steps: ['Mix.'],
    metadata: { sourceType: 'website', sourceUrl: 'https://example.com/ing', extractor: 'html-fallback', extractedAt: '2026-03-08T00:00:00.000Z' }
  });

  const out = searchRecipes({ query: 'garlic', dir, mode: 'ingredients', limit: 5 });
  assert.equal(out.ok, true);
  assert.equal(out.results[0].fileName, 'ingredient-hit.json');
});

test('searchRecipes rejects empty query', () => {
  const out = searchRecipes({ query: '   ', dir: '/tmp/nowhere' });
  assert.equal(out.ok, false);
  assert.equal(out.error.code, 'USAGE_ERROR');
});

test('parseArgs parses CLI flags', () => {
  const args = parseArgs(['--query', 'garlic chicken', '--dir', '/tmp/recipes', '--limit', '7', '--kind', 'sos', '--mode', 'ingredients']);
  assert.equal(args.query, 'garlic chicken');
  assert.equal(args.dir, path.resolve('/tmp/recipes'));
  assert.equal(args.limit, 7);
  assert.equal(args.kind, 'sos');
  assert.equal(args.mode, 'ingredients');
});
