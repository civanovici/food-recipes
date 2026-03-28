# Food Recipes API — Contract

Base URL: `HOUSEHOLD_API_URL` (e.g. `https://orin-nas.tail5bd72f.ts.net:8400`)
Auth: `Authorization: Bearer <HOUSEHOLD_TOKEN>` on all endpoints except `/health`.

---

## Endpoints

### POST /recipes/extract

Extract and save a recipe from a URL or YouTube link.

**Request:**
```json
{
  "url": "https://example.com/reteta-ciorba",
  "sourceType": "website" | "youtube"
}
```
`sourceType` is optional — the backend should detect it from the URL.

**Response 201:**
```json
{
  "id": "ciorba-de-burta-reteta-traditionala",
  "title": "Ciorba de burta — reteta traditionala",
  "titlu": "Ciorba de burta — reteta traditionala",
  "review": { "status": "accepted" },
  "metadata": {
    "sourceType": "website",
    "sourceUrl": "https://...",
    "extractor": "website-v1",
    "extractedAt": "2026-03-28T10:00:00Z"
  }
}
```

**Response 422** — extraction failed or unsupported site:
```json
{ "error": "extraction_failed", "message": "Could not extract recipe from this URL." }
```

**Response 409** — recipe already exists:
```json
{ "error": "duplicate", "existingId": "ciorba-de-burta-reteta-traditionala" }
```

---

### GET /recipes

List or search recipes.

**Query params:**
| Param | Type | Description |
|---|---|---|
| `q` | string | Free-text search (title, ingredients, steps) |
| `limit` | integer | Max results, default 20 |
| `offset` | integer | Pagination offset, default 0 |

**Response 200:**
```json
{
  "total": 84,
  "results": [
    {
      "id": "ciorba-de-burta-reteta-traditionala",
      "title": "Ciorba de burta",
      "titlu": "Ciorba de burta — reteta traditionala",
      "metadata": { "sourceType": "website" }
    }
  ]
}
```

---

### GET /recipes/by-ingredients

Find recipes matching a set of ingredients.

**Query params:**
| Param | Type | Description |
|---|---|---|
| `ingredients` | string (comma-separated) | Ingredients to match, e.g. `chicken,potato,garlic` |
| `match` | `any` \| `all` | Default `any` — `all` returns only recipes containing every ingredient |
| `limit` | integer | Default 10 |

**Response 200:**
```json
{
  "results": [
    {
      "id": "pui-cu-harissa",
      "title": "Pui cu harissa",
      "matchedIngredients": ["chicken", "garlic"],
      "matchCount": 2
    }
  ]
}
```
Results should be ordered by `matchCount` descending.

---

### GET /recipes/:id

Get a single recipe by ID.

**Response 200:** Full recipe object (see schema in `schema.md`).

**Response 404:**
```json
{ "error": "not_found" }
```

---

### DELETE /recipes/:id

Delete a recipe.

**Response 204:** No content.

**Response 404:**
```json
{ "error": "not_found" }
```

---

### POST /recipes/meal-plan

Generate a meal plan from the recipe collection.

**Request:**
```json
{
  "days": 5,
  "mealsPerDay": 1,
  "constraints": {
    "dietary": [],
    "excludeIds": [],
    "preferIngredients": []
  }
}
```
All fields optional. `days` defaults to 7, `mealsPerDay` defaults to 1.

**Response 200:**
```json
{
  "plan": [
    {
      "day": "Monday",
      "meals": [
        { "id": "ciorba-de-burta-reteta-traditionala", "title": "Ciorba de burta" }
      ]
    }
  ]
}
```

---

## Error format

All errors follow:
```json
{ "error": "<error_code>", "message": "<human readable>" }
```

Common codes: `not_found`, `extraction_failed`, `duplicate`, `invalid_request`, `unauthorized`.

---

## Notes for backend implementers

- Recipe storage and normalization rules: `references/normalization-rules.md`
- Canonical schema: `references/schema.md`
- Archived local recipes for seeding: `references/recipes/*.json`
- The `id` field should be a URL-safe slug derived from the title.
- The extraction pipeline (website + YouTube) should follow the logic in `scripts/extract-website.js` as reference.
