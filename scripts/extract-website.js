#!/usr/bin/env node
const fs = require('node:fs');

function normalizeText(s = '') {
  return String(s).replace(/\s+/g, ' ').trim();
}

const RO_EN_PHRASES = [
  ['supa concentrata de oase', 'concentrated bone stock'],
  ['sos de rosii', 'tomato sauce'],
  ['sos de usturoi', 'garlic sauce'],
  ['sos de smantana', 'sour cream sauce'],
  ['sos de mustar', 'mustard sauce'],
  ['sos de hrean', 'horseradish sauce']
];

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

function toAsciiLower(s = '') {
  return normalizeText(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
}

function translateRoToEn(text = '') {
  const original = normalizeText(text);
  if (!original) return '';

  let out = toAsciiLower(original);
  for (const [ro, en] of RO_EN_PHRASES) {
    const re = new RegExp(`\\b${ro}\\b`, 'g');
    out = out.replace(re, en);
  }

  out = out
    .split(/(\s+|,|;|:|\.|\(|\)|\-|\/)/)
    .map((tok) => {
      const key = toAsciiLower(tok);
      return RO_EN_WORDS[key] || tok;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

  return out || original;
}

function stripHtmlTags(html = '') {
  return normalizeText(html.replace(/<[^>]+>/g, ' '));
}

function parseJsonLdRecipes(html = '') {
  const matches = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const recipes = [];
  for (const m of matches) {
    const raw = m[1]?.trim();
    if (!raw) continue;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    for (const node of arr) {
      if (!node || typeof node !== 'object') continue;
      if (node['@graph'] && Array.isArray(node['@graph'])) {
        for (const g of node['@graph']) {
          if (isRecipeNode(g)) recipes.push(g);
        }
      }
      if (isRecipeNode(node)) recipes.push(node);
    }
  }
  return recipes;
}

function isRecipeNode(node) {
  const t = node?.['@type'];
  if (Array.isArray(t)) return t.includes('Recipe');
  return t === 'Recipe';
}

function stepsFromSchema(recipe) {
  const instructions = recipe?.recipeInstructions;
  if (!instructions) return [];
  if (typeof instructions === 'string') {
    return instructions.split(/\n+|\.(?=\s+[A-Z0-9])/).map(normalizeText).filter(Boolean);
  }
  if (Array.isArray(instructions)) {
    return instructions
      .map((x) => {
        if (!x) return null;
        if (typeof x === 'string') return normalizeText(x);
        if (typeof x === 'object') return normalizeText(x.text || x.name || '');
        return null;
      })
      .filter(Boolean);
  }
  return [];
}

function extractViaSchema(html, sourceUrl) {
  const recipes = parseJsonLdRecipes(html);
  if (!recipes.length) return null;
  const r = recipes[0];
  const title = normalizeText(r.name || '');
  const ingredients = Array.isArray(r.recipeIngredient)
    ? r.recipeIngredient.map(normalizeText).filter(Boolean)
    : [];
  const steps = stepsFromSchema(r);
  return buildDraft({ title, ingredients, steps, sourceUrl, extractor: 'schema-org' });
}

function sanitizeHtmlForFallback(html = '') {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/cookie[^<]{0,200}/gi, ' ')
    .replace(/advertisement|sponsored|newsletter/gim, ' ');
}

function extractArticleHtml(html = '') {
  const m = html.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  return m?.[1] || html;
}

function pickSection(html, patterns) {
  for (const re of patterns) {
    const m = html.match(re);
    if (!m) continue;
    const candidates = m.slice(1).filter((x) => typeof x === 'string' && x.length > 0);
    const content = candidates.find((x) => /<li|<p|<ol|<ul/i.test(x)) || candidates[candidates.length - 1];
    if (content) return content;
  }
  return '';
}

function extractListItems(sectionHtml) {
  return [...sectionHtml.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
    .map((m) => stripHtmlTags(m[1]))
    .map(normalizeText)
    .filter(Boolean);
}

function fallbackExtract(html, sourceUrl) {
  const articleHtml = extractArticleHtml(html);
  const clean = sanitizeHtmlForFallback(articleHtml);
  const titleMatch = clean.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = normalizeText(stripHtmlTags(titleMatch?.[1] || ''));

  // EasyRecipe-style ingredient extraction
  let ingredients = [...clean.matchAll(/<li[^>]*itemprop\s*=\s*["']?ingredients["']?[^>]*>([\s\S]*?)(?=<li|<\/ul)/gi)]
    .map((m) => normalizeText(stripHtmlTags(m[1]))).filter(Boolean);

  if (!ingredients.length) {
    const ingredientSection = pickSection(clean, [
      /<(section|div)[^>]*class=["'][^"']*(ingredient|ingrediente)[^"']*["'][^>]*>([\s\S]*?)<\/(section|div)>/i,
      /<h2[^>]*>[\s\S]*?(Ingredients|Ingrediente)[\s\S]*?<\/h2>([\s\S]*?)(<h2|$)/i
    ]);
    ingredients = extractListItems(ingredientSection);
  }

  // Steps from explicit Pasul headings (common on RO recipe blogs)
  let steps = [...clean.matchAll(/<h[23][^>]*>[^<]*(Pasul\s*\d+[^<]*)<\/h[23]>([\s\S]*?)(?=<h[23]|$)/gi)]
    .map((m) => {
      const heading = normalizeText(stripHtmlTags(m[1] || ''));
      const body = normalizeText(stripHtmlTags((m[2] || '').slice(0, 700)));
      return normalizeText(`${heading}${body ? ' - ' + body : ''}`);
    })
    .filter(Boolean);

  if (!steps.length) {
    const stepsSection = pickSection(clean, [
      /<(section|div)[^>]*class=["'][^"']*(instruction|method|preparare|steps)[^"']*["'][^>]*>([\s\S]*?)<\/(section|div)>/i,
      /<h2[^>]*>[\s\S]*?(Instructions|Method|Mod de preparare|Preparation|Preparare)[\s\S]*?<\/h2>([\s\S]*?)(<h2|$)/i
    ]);
    steps = extractListItems(stepsSection);
  }

  if (!ingredients.length) {
    ingredients = [...clean.matchAll(/<li[^>]*>([^<]{2,120}(g|kg|ml|l|tbsp|tsp|pcs|cup|lingura|gram)[^<]*)<\/li>/gi)]
      .map((m) => normalizeText(stripHtmlTags(m[1])));
  }
  if (!steps.length) {
    steps = [...clean.matchAll(/<(p|li)[^>]*>([^<]{20,320})<\/(p|li)>/gi)]
      .map((m) => normalizeText(stripHtmlTags(m[2])))
      .filter((x) => /mix|cook|boil|add|stir|bake|fry|saute|toc|fierbe|adauga|gateste|coace|pasul/i.test(x))
      .slice(0, 20);
  }

  return buildDraft({ title, ingredients, steps, sourceUrl, extractor: 'html-fallback' });
}

function buildDraft({ title, ingredients, steps, sourceUrl, extractor }) {
  const titlu = normalizeText(title);
  const ingrediente = (ingredients || []).map(normalizeText).filter(Boolean);
  return {
    title: titlu,
    titlu,
    ingredients: ingrediente.map(translateRoToEn),
    ingrediente,
    steps: (steps || []).map(normalizeText).filter(Boolean),
    metadata: {
      sourceType: 'website',
      sourceUrl,
      extractedAt: new Date().toISOString(),
      extractor
    }
  };
}

function validateDraft(draft) {
  const missing = [];
  if (!draft?.title) missing.push('title');
  if (!draft?.titlu) missing.push('titlu');
  if (!Array.isArray(draft?.ingredients) || draft.ingredients.length < 1) missing.push('ingredients');
  if (!Array.isArray(draft?.ingrediente) || draft.ingrediente.length < 1) missing.push('ingrediente');
  if (!Array.isArray(draft?.steps) || draft.steps.length < 1) missing.push('steps');
  if (!draft?.metadata?.sourceUrl) missing.push('metadata.sourceUrl');

  if (missing.length) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Required recipe fields missing',
        missing
      }
    };
  }
  return { ok: true, draft };
}

function parseRecipeFromHtml(html, sourceUrl) {
  const schema = extractViaSchema(html, sourceUrl);
  const preferred = schema ? validateDraft(schema) : { ok: false };
  if (preferred.ok) return preferred;

  const fallback = fallbackExtract(html, sourceUrl);
  return validateDraft(fallback);
}

async function fetchHtml(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function extractFromUrl(url) {
  try {
    const html = await fetchHtml(url);
    return parseRecipeFromHtml(html, url);
  } catch (err) {
    return { ok: false, error: { code: 'FETCH_ERROR', message: String(err.message || err) } };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const urlIdx = args.indexOf('--url');
  const fileIdx = args.indexOf('--file');

  let result;
  if (urlIdx !== -1 && args[urlIdx + 1]) {
    result = await extractFromUrl(args[urlIdx + 1]);
  } else if (fileIdx !== -1 && args[fileIdx + 1]) {
    const html = fs.readFileSync(args[fileIdx + 1], 'utf8');
    result = parseRecipeFromHtml(html, 'file://' + args[fileIdx + 1]);
  } else {
    result = { ok: false, error: { code: 'USAGE_ERROR', message: 'Pass --url <public-url> or --file <html-file>' } };
  }

  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}

if (require.main === module) {
  main();
}

module.exports = {
  parseRecipeFromHtml,
  validateDraft,
  extractViaSchema,
  fallbackExtract
};
