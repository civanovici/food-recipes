#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

function normalizeText(value = '') {
  if (value == null) return '';
  return String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokenize(value = '') {
  return normalizeText(value).split(/\s+/).filter(Boolean);
}

function recipeStrings(recipe = {}) {
  const parts = [];
  for (const key of ['title', 'titlu', 'description']) {
    if (recipe[key]) parts.push(String(recipe[key]));
  }

  for (const key of ['ingredients', 'ingrediente', 'steps']) {
    const arr = recipe[key];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (typeof item === 'string') parts.push(item);
      else if (item && typeof item === 'object') parts.push(...Object.values(item).filter((v) => typeof v === 'string'));
    }
  }

  if (recipe.metadata && typeof recipe.metadata === 'object') {
    for (const key of ['sourceType', 'sourceUrl', 'extractor', 'category', 'sourceSite']) {
      if (recipe.metadata[key]) parts.push(String(recipe.metadata[key]));
    }
  }

  return parts;
}

function recipeTitleText(recipe = {}) {
  return normalizeText([recipe.title, recipe.titlu].filter(Boolean).join(' '));
}

function canonicalKind(kind = '') {
  const k = normalizeText(kind);
  if (!k) return null;
  const aliases = new Map([
    ['sos', 'sauce'],
    ['sosuri', 'sauce'],
    ['sauce', 'sauce'],
    ['sauces', 'sauce'],
    ['supa', 'soup'],
    ['supe', 'soup'],
    ['soup', 'soup'],
    ['soups', 'soup'],
    ['ciorba', 'soup'],
    ['ciorbe', 'soup'],
    ['salata', 'salad'],
    ['salate', 'salad'],
    ['salad', 'salad'],
    ['salads', 'salad'],
    ['desert', 'dessert'],
    ['dessert', 'dessert'],
    ['desserts', 'dessert'],
    ['dulceata', 'dessert'],
    ['jam', 'dessert'],
    ['pasta', 'pasta'],
    ['paste', 'pasta'],
    ['airfryer', 'air-fryer'],
    ['air fryer', 'air-fryer'],
    ['air-fryer', 'air-fryer']
  ]);
  return aliases.get(k) || k;
}

function detectKinds(recipe = {}) {
  const kinds = new Set();
  const title = recipeTitleText(recipe);
  const category = normalizeText(recipe.metadata?.category || '');
  const hay = `${title} ${category}`.trim();

  const add = (kind) => kinds.add(kind);
  const hasAny = (...needles) => needles.some((n) => hay.includes(normalizeText(n)));

  if (hasAny('sos ', 'sos de', 'sauce', 'dressing', 'tzatziki', 'marinara', 'mujdei')) add('sauce');
  if (hasAny('supa', 'supe', 'ciorba', 'ciorbe', 'bors', 'broth', 'crema de', 'soup')) add('soup');
  if (hasAny('salata', 'salad', 'pico de gallo')) add('salad');
  if (hasAny('prajitura', 'dessert', 'tarta', 'dulceata', 'sodou', 'custard', 'creme anglaise', 'caramel')) add('dessert');
  if (hasAny('paste', 'pasta')) add('pasta');
  if (hasAny('air fryer', 'airfryer', 'air-fryer')) add('air-fryer');

  if (!kinds.size) add('other');
  return [...kinds];
}

function matchesKind(recipe, kind) {
  const target = canonicalKind(kind);
  if (!target) return true;
  return detectKinds(recipe).includes(target);
}

function scoreRecipe(recipe, queryTokens, mode = 'all') {
  if (!queryTokens.length) return 0;

  const fields = {
    title: normalizeText(recipe.title || ''),
    titlu: normalizeText(recipe.titlu || ''),
    ingredients: normalizeText((recipe.ingredients || []).map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')),
    ingrediente: normalizeText((recipe.ingrediente || []).map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')),
    steps: normalizeText((recipe.steps || []).map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')),
    all: normalizeText(recipeStrings(recipe).join(' '))
  };

  let score = 0;
  const wholeQuery = queryTokens.join(' ');

  if (mode === 'ingredients') {
    const ing = `${fields.ingredients} ${fields.ingrediente}`.trim();
    if (ing.includes(wholeQuery)) score += 100;
    for (const token of queryTokens) {
      if (fields.ingredients.includes(token)) score += 22;
      if (fields.ingrediente.includes(token)) score += 18;
      if (fields.all.includes(token)) score += 1;
    }
    return score;
  }

  if (fields.title.includes(wholeQuery)) score += 120;
  if (fields.titlu.includes(wholeQuery)) score += 110;
  if (fields.all.includes(wholeQuery)) score += 60;

  for (const token of queryTokens) {
    if (fields.title.includes(token)) score += 25;
    if (fields.titlu.includes(token)) score += 22;
    if (fields.ingredients.includes(token)) score += 12;
    if (fields.ingrediente.includes(token)) score += 10;
    if (fields.steps.includes(token)) score += 4;
    if (fields.all.includes(token)) score += 2;
  }

  return score;
}

function buildSnippet(recipe, queryTokens, mode = 'all') {
  const ingredientCandidates = [
    ...(Array.isArray(recipe.ingredients) ? recipe.ingredients : []),
    ...(Array.isArray(recipe.ingrediente) ? recipe.ingrediente : [])
  ].filter(Boolean).map(String);

  const generalCandidates = [
    recipe.title,
    recipe.titlu,
    ...ingredientCandidates,
    ...(Array.isArray(recipe.steps) ? recipe.steps : [])
  ].filter(Boolean).map(String);

  const normalizedTokens = queryTokens.map((t) => normalizeText(t));
  const candidates = mode === 'ingredients' ? ingredientCandidates : generalCandidates;
  const direct = candidates.find((line) => normalizedTokens.some((t) => normalizeText(line).includes(t)));
  return direct || generalCandidates[0] || '';
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function loadRecipes(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ filePath: path.join(dir, f), fileName: f }))
    .map((entry) => ({ ...entry, recipe: readJsonSafe(entry.filePath) }))
    .filter((entry) => entry.recipe && typeof entry.recipe === 'object');
}

function searchRecipes({ query, dir, limit = 10, kind = null, mode = 'all' }) {
  const queryTokens = tokenize(query);
  if (!queryTokens.length) {
    return { ok: false, error: { code: 'USAGE_ERROR', message: 'Pass a non-empty query string' } };
  }

  const rows = loadRecipes(dir)
    .map(({ filePath, fileName, recipe }) => {
      const kinds = detectKinds(recipe);
      const score = matchesKind(recipe, kind) ? scoreRecipe(recipe, queryTokens, mode) : 0;
      return {
        filePath,
        fileName,
        score,
        recipe,
        kinds,
        snippet: buildSnippet(recipe, queryTokens, mode)
      };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || String(a.recipe.titlu || a.recipe.title || '').localeCompare(String(b.recipe.titlu || b.recipe.title || '')));

  const limited = rows.slice(0, Math.max(1, limit));

  return {
    ok: true,
    query,
    kind: canonicalKind(kind),
    mode,
    totalMatches: rows.length,
    results: limited.map((row) => ({
      id: row.recipe.id || null,
      title: row.recipe.title || null,
      titlu: row.recipe.titlu || null,
      score: row.score,
      kinds: row.kinds,
      fileName: row.fileName,
      filePath: row.filePath,
      sourceType: row.recipe.metadata?.sourceType || null,
      sourceUrl: row.recipe.metadata?.sourceUrl || null,
      snippet: row.snippet
    }))
  };
}

function parseArgs(argv) {
  const out = {
    query: null,
    dir: path.resolve(__dirname, '..', 'recipes'),
    limit: 10,
    kind: null,
    mode: 'all'
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--query') out.query = argv[++i];
    else if (a === '--dir') out.dir = path.resolve(argv[++i]);
    else if (a === '--limit') out.limit = Number(argv[++i]);
    else if (a === '--kind') out.kind = argv[++i];
    else if (a === '--mode') out.mode = argv[++i];
  }

  return out;
}

function cli() {
  const args = parseArgs(process.argv.slice(2));
  const out = searchRecipes(args);
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
}

if (require.main === module) {
  cli();
}

module.exports = {
  normalizeText,
  tokenize,
  recipeStrings,
  canonicalKind,
  detectKinds,
  matchesKind,
  scoreRecipe,
  searchRecipes,
  parseArgs
};
