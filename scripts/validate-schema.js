#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function validate(recipe) {
  const errors = [];
  const req = (cond, fieldPath, message, code = 'ERROR_REQUIRED_MISSING') => {
    if (!cond) errors.push({ code, fieldPath, message });
  };

  if (recipe.schemaVersion != null) {
    req(recipe.schemaVersion === '1.0.0', 'schemaVersion', 'schemaVersion must be 1.0.0', 'ERROR_ENUM_INVALID');
  }
  req(typeof recipe.title === 'string' && recipe.title.trim().length > 0, 'title', 'title is required');
  req(typeof recipe.titlu === 'string' && recipe.titlu.trim().length > 0, 'titlu', 'titlu is required');
  req(Array.isArray(recipe.ingredients) && recipe.ingredients.length > 0, 'ingredients', 'at least one ingredient is required');
  req(Array.isArray(recipe.ingrediente) && recipe.ingrediente.length > 0, 'ingrediente', 'at least one ingrediente item is required');
  req(Array.isArray(recipe.steps) && recipe.steps.length > 0, 'steps', 'at least one step is required');
  req(recipe.metadata && typeof recipe.metadata.sourceType === 'string', 'metadata.sourceType', 'sourceType is required');
  req(recipe.metadata && typeof recipe.metadata.sourceUrl === 'string' && recipe.metadata.sourceUrl, 'metadata.sourceUrl', 'sourceUrl is required');
  req(recipe.review && ['draft', 'reviewed', 'accepted'].includes(recipe.review.status), 'review.status', 'invalid review status', 'ERROR_ENUM_INVALID');

  if (recipe.review?.status === 'accepted') {
    req(Array.isArray(recipe.review.lowConfidenceFields) && recipe.review.lowConfidenceFields.length === 0, 'review.lowConfidenceFields', 'accepted recipes must have no low-confidence fields', 'ERROR_ACCEPTANCE_GATE');
    req(recipe.timestamps?.createdAt, 'timestamps.createdAt', 'accepted recipes require createdAt');
    req(recipe.timestamps?.updatedAt, 'timestamps.updatedAt', 'accepted recipes require updatedAt');
  }

  return { ok: errors.length === 0, errors };
}

const root = path.resolve(__dirname, '..');
const examplesDir = path.join(root, 'examples');
const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['api-response.website.json', 'api-response.youtube.json', 'stored-recipe.accepted.json'];

const results = files.map((f) => {
  const data = readJson(path.join(examplesDir, f));
  const res = validate(data);
  return { file: f, ...res };
});

const ok = results.every((r) => r.ok);
console.log(JSON.stringify({ ok, results }, null, 2));
process.exit(ok ? 0 : 1);
