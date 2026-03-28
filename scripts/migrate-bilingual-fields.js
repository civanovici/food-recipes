#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const RO_EN_WORDS = {
  si: 'and',
  cu: 'with',
  de: 'of',
  la: 'at',
  pentru: 'for',
  reteta: 'recipe',
  sos: 'sauce',
  supa: 'soup',
  ciorba: 'sour soup',
  crema: 'cream',
  pui: 'chicken',
  porc: 'pork',
  vita: 'beef',
  peste: 'fish',
  legume: 'vegetables',
  rosii: 'tomatoes',
  rosie: 'tomato',
  ceapa: 'onion',
  usturoi: 'garlic',
  smantana: 'sour cream',
  marar: 'dill',
  patrunjel: 'parsley',
  oua: 'eggs',
  ou: 'egg',
  lapte: 'milk',
  faina: 'flour',
  sare: 'salt',
  piper: 'pepper',
  ulei: 'oil',
  unt: 'butter',
  lamaie: 'lemon',
  otet: 'vinegar'
};

function normalizeText(s = '') {
  return String(s).replace(/\s+/g, ' ').trim();
}

function toAsciiLower(s = '') {
  return normalizeText(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
}

function translateRoToEn(text = '') {
  const original = normalizeText(text);
  if (!original) return '';
  return toAsciiLower(original)
    .split(/(\s+|,|;|:|\.|\(|\)|\-|\/)/)
    .map((tok) => RO_EN_WORDS[toAsciiLower(tok)] || tok)
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasValue(v) {
  if (v == null) return false;
  if (typeof v === 'string') return normalizeText(v).length > 0;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

function toEnglishIngredient(item) {
  if (typeof item === 'string') return translateRoToEn(item);
  if (item && typeof item === 'object') {
    const copy = { ...item };
    if (typeof copy.name === 'string') copy.name = translateRoToEn(copy.name);
    if (typeof copy.notes === 'string') copy.notes = translateRoToEn(copy.notes);
    return copy;
  }
  return item;
}

function cloneIngredient(item) {
  if (item && typeof item === 'object') return { ...item };
  return item;
}

function migrateRecipe(recipe) {
  let changed = false;
  const out = { ...recipe };

  if (!hasValue(out.titlu) && hasValue(out.title)) {
    out.titlu = normalizeText(out.title);
    changed = true;
  }
  if (!hasValue(out.title) && hasValue(out.titlu)) {
    out.title = translateRoToEn(out.titlu) || normalizeText(out.titlu);
    changed = true;
  }

  if (!Array.isArray(out.ingrediente) && Array.isArray(out.ingredients)) {
    out.ingrediente = out.ingredients.map(cloneIngredient);
    changed = true;
  }
  if (!Array.isArray(out.ingredients) && Array.isArray(out.ingrediente)) {
    out.ingredients = out.ingrediente.map(toEnglishIngredient);
    changed = true;
  }

  if (Array.isArray(out.ingredients) && out.ingredients.length === 0 && Array.isArray(out.ingrediente) && out.ingrediente.length > 0) {
    out.ingredients = out.ingrediente.map(toEnglishIngredient);
    changed = true;
  }
  if (Array.isArray(out.ingrediente) && out.ingrediente.length === 0 && Array.isArray(out.ingredients) && out.ingredients.length > 0) {
    out.ingrediente = out.ingredients.map(cloneIngredient);
    changed = true;
  }

  if (changed) {
    out.timestamps = {
      ...(out.timestamps || {}),
      updatedAt: new Date().toISOString()
    };
  }

  return { changed, recipe: out };
}

function main() {
  const recipesDir = path.resolve(__dirname, '../recipes');
  const files = fs.readdirSync(recipesDir).filter((f) => f.endsWith('.json') && !f.startsWith('_'));

  let changedCount = 0;
  const changedFiles = [];

  for (const file of files) {
    const fullPath = path.join(recipesDir, file);
    const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    const { changed, recipe } = migrateRecipe(data);
    if (changed) {
      fs.writeFileSync(fullPath, `${JSON.stringify(recipe, null, 2)}\n`, 'utf8');
      changedCount += 1;
      changedFiles.push(file);
    }
  }

  console.log(JSON.stringify({ ok: true, scanned: files.length, changed: changedCount, changedFiles }, null, 2));
}

if (require.main === module) {
  main();
}
