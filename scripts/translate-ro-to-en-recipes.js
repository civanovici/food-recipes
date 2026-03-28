#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeText(s = '') {
  return String(s).replace(/\s+/g, ' ').trim();
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, data) {
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function translateTextRoToEn(text, attempt = 1) {
  const q = encodeURIComponent(text);
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ro&tl=en&dt=t&q=${q}`;
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { 'user-agent': 'Mozilla/5.0 OpenClaw Recipe Translator' }, timeout: 12000 },
      (res) => {
        let body = '';
        res.on('data', (c) => {
          body += c;
        });
        res.on('end', async () => {
          try {
            if (res.statusCode !== 200) throw new Error(`HTTP ${res.statusCode}`);
            const parsed = JSON.parse(body);
            const translated = (parsed?.[0] || []).map((x) => x?.[0] || '').join('').trim();
            resolve(translated || text);
          } catch (err) {
            if (attempt < 3) {
              await sleep(250 * attempt);
              resolve(translateTextRoToEn(text, attempt + 1));
            } else {
              reject(err);
            }
          }
        });
      }
    );

    req.on('timeout', async () => {
      req.destroy(new Error('request timeout'));
      if (attempt < 3) {
        await sleep(250 * attempt);
        resolve(translateTextRoToEn(text, attempt + 1));
      } else {
        reject(new Error('request timeout'));
      }
    });

    req.on('error', async (err) => {
      if (attempt < 3) {
        await sleep(250 * attempt);
        resolve(translateTextRoToEn(text, attempt + 1));
      } else {
        reject(err);
      }
    });
  });
}

function collectRoStrings(recipes) {
  const set = new Set();
  for (const r of recipes) {
    if (typeof r.titlu === 'string' && normalizeText(r.titlu)) set.add(normalizeText(r.titlu));
    if (Array.isArray(r.ingrediente)) {
      for (const ing of r.ingrediente) {
        if (typeof ing === 'string' && normalizeText(ing)) set.add(normalizeText(ing));
        if (ing && typeof ing === 'object') {
          if (typeof ing.name === 'string' && normalizeText(ing.name)) set.add(normalizeText(ing.name));
          if (typeof ing.notes === 'string' && normalizeText(ing.notes)) set.add(normalizeText(ing.notes));
        }
      }
    }
  }
  return [...set];
}

async function translateWithCache(text, map, failures) {
  const key = normalizeText(text);
  if (!key) return text;
  if (map.has(key)) return map.get(key);
  try {
    const tr = await translateTextRoToEn(key);
    const out = normalizeText(tr) || key;
    map.set(key, out);
    return out;
  } catch (err) {
    failures.push({ text: key, error: String(err.message || err) });
    map.set(key, key);
    return key;
  }
}

function translateIngredient(ing, map) {
  if (typeof ing === 'string') return map.get(normalizeText(ing)) || ing;
  if (ing && typeof ing === 'object') {
    const out = { ...ing };
    if (typeof out.name === 'string') out.name = map.get(normalizeText(out.name)) || out.name;
    if (typeof out.notes === 'string') out.notes = map.get(normalizeText(out.notes)) || out.notes;
    return out;
  }
  return ing;
}

async function main() {
  const recipesDir = path.resolve(__dirname, '../recipes');
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const files = fs
    .readdirSync(recipesDir)
    .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
    .sort();

  const map = new Map();
  const failures = [];
  let changed = 0;
  const changedFiles = [];

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const fullPath = path.join(recipesDir, file);
    const r = { ...readJson(fullPath) };
    let touched = false;

    if (typeof r.titlu === 'string' && normalizeText(r.titlu)) {
      const enTitle = await translateWithCache(r.titlu, map, failures);
      if (r.title !== enTitle) {
        r.title = enTitle;
        touched = true;
      }
    }

    if (Array.isArray(r.ingrediente)) {
      const enIngredients = [];
      for (const ing of r.ingrediente) {
        if (typeof ing === 'string') {
          enIngredients.push(await translateWithCache(ing, map, failures));
        } else if (ing && typeof ing === 'object') {
          const out = { ...ing };
          if (typeof out.name === 'string') out.name = await translateWithCache(out.name, map, failures);
          if (typeof out.notes === 'string') out.notes = await translateWithCache(out.notes, map, failures);
          enIngredients.push(out);
        } else {
          enIngredients.push(ing);
        }
      }

      if (JSON.stringify(r.ingredients) !== JSON.stringify(enIngredients)) {
        r.ingredients = enIngredients;
        touched = true;
      }
    }

    if (touched) {
      r.timestamps = {
        ...(r.timestamps || {}),
        updatedAt: new Date().toISOString()
      };
      writeJson(fullPath, r);
      changed += 1;
      changedFiles.push(file);
      console.log(JSON.stringify({ progress: { done: i + 1, total: files.length, changed, file } }));
    }

    if (i > 0 && i % 10 === 0) await sleep(150);
  }

  const report = {
    ok: true,
    translatedAt: new Date().toISOString(),
    scannedFiles: files.length,
    changedFiles: changed,
    cacheSize: map.size,
    translationFailures: failures.length,
    failures,
    files: changedFiles
  };

  const reportFile = `_translation-ro-en-${ts}.json`;
  writeJson(path.join(recipesDir, reportFile), report);
  console.log(JSON.stringify({ ok: true, reportFile, scanned: files.length, changed, cacheSize: map.size, failures: failures.length }, null, 2));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: String(err.message || err) }, null, 2));
    process.exit(1);
  });
}
