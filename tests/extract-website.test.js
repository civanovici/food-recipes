const { test } = require('node:test');
const assert = require('node:assert');
const { parseRecipeFromHtml } = require('../scripts/extract-website');

const schemaHtml = `
<html><head>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"Recipe","name":"Ragu Bolognese","recipeIngredient":["500 g minced beef","1 onion"],"recipeInstructions":[{"@type":"HowToStep","text":"Chop onion."},{"@type":"HowToStep","text":"Cook beef."}]}
</script>
</head><body>
<nav>menu</nav><h1>Wrong page title</h1>
</body></html>`;

const fallbackHtml = `
<html><body>
<nav>Home Ads Cookie banner</nav>
<h1>Tomato Pasta</h1>
<section class="ingredients"><ul><li>200 g pasta</li><li>2 tomatoes</li></ul></section>
<section class="instructions"><ol><li>Boil pasta</li><li>Add tomato sauce</li></ol></section>
<footer>newsletter subscribe</footer>
</body></html>`;

const easyRecipeHtml = `
<html><body>
<article>
<h1>Sos ragu alla bolognese reteta clasica italiana</h1>
<div class="ERSIngredientsHeader ERSHeading">Ingrediente - savoriurbane.com</div>
<ul>
  <li class="ingredient" itemprop="ingredients">350 g carne de vita</li>
  <li class="ingredient" itemprop="ingredients">150 g pancetta</li>
  <li class="ingredient" itemprop="ingredients">1 ceapa</li>
</ul>
<h3>Pasul 1 – tocarea carnii</h3>
<p>Tocati carnea fin din cutit.</p>
<h3>Pasul 2 – calirea legumelor</h3>
<p>Caliti legumele 10 minute, apoi adaugati carnea.</p>
</article>
</body></html>`;

const badHtml = `<html><body><h1>Just a blog post</h1><p>No recipe here</p></body></html>`;

test('prefers schema.org recipe when available', () => {
  const out = parseRecipeFromHtml(schemaHtml, 'https://example.com/ragu');
  assert.equal(out.ok, true);
  assert.equal(out.draft.title, 'Ragu Bolognese');
  assert.deepEqual(out.draft.ingredients, ['500 g minced beef', '1 onion']);
  assert.deepEqual(out.draft.steps, ['Chop onion.', 'Cook beef.']);
  assert.equal(out.draft.metadata.extractor, 'schema-org');
});

test('falls back to HTML sections and strips obvious noise', () => {
  const out = parseRecipeFromHtml(fallbackHtml, 'https://example.com/pasta');
  assert.equal(out.ok, true);
  assert.equal(out.draft.title, 'Tomato Pasta');
  assert.equal(out.draft.ingredients.length, 2);
  assert.equal(out.draft.steps.length, 2);
  assert.equal(out.draft.metadata.extractor, 'html-fallback');
  assert.equal(out.draft.metadata.sourceUrl, 'https://example.com/pasta');
  assert.ok(out.draft.metadata.extractedAt);
});

test('extracts EasyRecipe-style itemprop ingredients and Pasul steps', () => {
  const out = parseRecipeFromHtml(easyRecipeHtml, 'https://example.com/easyrecipe');
  assert.equal(out.ok, true);
  assert.equal(out.draft.title, 'Sos ragu alla bolognese reteta clasica italiana');
  assert.equal(out.draft.ingredients.length, 3);
  assert.match(out.draft.steps[0], /Pasul 1/i);
  assert.equal(out.draft.metadata.extractor, 'html-fallback');
});

test('returns validation error when required fields are missing', () => {
  const out = parseRecipeFromHtml(badHtml, 'https://example.com/blog');
  assert.equal(out.ok, false);
  assert.equal(out.error.code, 'VALIDATION_ERROR');
  assert.ok(out.error.missing.includes('ingredients'));
  assert.ok(out.error.missing.includes('steps'));
});
