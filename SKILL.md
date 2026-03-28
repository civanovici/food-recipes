---
name: food-recipes
description: "Manage household recipes over chat using a remote household API. Use when the user wants to add a recipe from a URL or YouTube link, search recipes, find recipes by ingredients, get a specific recipe, plan meals, or delete a recipe. Natural language triggers: 'save this recipe', 'what can I cook with chicken and potatoes', 'add https://...', 'find a soup recipe', 'plan meals for this week', 'show me the meatball recipe'. Requires HOUSEHOLD_API_URL and HOUSEHOLD_TOKEN in environment configuration."
---

# Food Recipes

## Overview

Use this skill to operate a chat-first recipe system backed by a separate household API. Parse the user's intent, call the API, and reply in concise chat-friendly text.

Keep this skill thin. It is a client/orchestrator, not the source of truth. Do not implement extraction, storage, normalization, or search logic locally — the backend owns all of that.

## Core Operating Rules

- Use `HOUSEHOLD_API_URL` as the API base URL.
- Use `HOUSEHOLD_TOKEN` for all authenticated API requests (Bearer token).
- Fail clearly if either env var is missing:
  `Recipe skill isn't configured yet: missing HOUSEHOLD_API_URL or HOUSEHOLD_TOKEN.`
- Prefer brief, human-readable replies.
- Never invent recipe data locally. Always go to the API.

## Supported Intents

### Add recipe by URL or YouTube link

Triggered by: sharing a URL, "save this recipe", "add this", "extract from this link".

- Pass the URL to the API and let the backend handle extraction and normalization.
- Confirm back: `Saved: <title>` or surface the error clearly.
- Do not attempt local extraction.

### Search recipes

Triggered by: "find a soup recipe", "show me pasta recipes", "do we have any chicken dishes".

- Pass the free-text query to the API search endpoint.
- Return a compact list: title + source type.
- Offer to show full details if the list is short (≤3 results).

### Search by ingredients

Triggered by: "what can I cook with X and Y", "recipes using chicken and potatoes", "I have eggs and flour, what can I make".

- Extract the ingredient list from the message and pass to the ingredient search endpoint.
- Return matching recipes ranked by match count if the API supports it.
- If no matches: suggest adding more ingredients or relaxing the search.

### Show recipe

Triggered by: "show me the meatball recipe", "open ciorba de burta", recipe ID reference.

- Resolve by title search or ID if the user provides one.
- Display: title, ingredients list, steps summary.
- Keep steps summarized unless the user asks for the full method.

### Meal planning

Triggered by: "plan meals for this week", "what should we cook Monday to Friday", "suggest a 3-day meal plan".

- Call the meal planning endpoint with any constraints the user mentions (servings, dietary, days).
- Present the plan as a compact day-by-day table or list.
- Offer to show full recipes for any entry.

### Delete recipe

Triggered by: "delete the meatball recipe", "remove this recipe", "we don't need X anymore".

- Confirm intent before calling delete: `Delete '<title>'? (yes/no)`
- Only proceed after confirmation.

### Help

Triggered by: "what can you do with recipes", "help", "recipe commands".

- Return a short usage summary covering all intents above.

## Response Style

Keep responses compact and readable.

Good patterns:
- `Saved: Ciorba de burta (website)`
- `Found 4 recipes matching "soup": ...`
- `Ingredients match (3/3): Chiftele de pui`
- `No recipes found with those ingredients. Try removing one?`
- `Deleted: Ajvar`

For recipe display:
```
Ciorba de burta
Ingredients: tripe, sour cream, garlic, vinegar...
Steps: 1. ... 2. ... (5 steps total — say "show full recipe" for details)
```

For meal plan display:
```
Monday    Ciorba de burta
Tuesday   Chiftele de pui cu dovlecel
Wednesday Pui cu harissa
```

## API Usage

Read `references/api-definitions.md` before implementing or changing API calls. Use only the defined contract unless the user says the backend changed.

Conventions:
- Bearer token auth on all requests
- JSON body for writes
- Let the backend handle extraction, normalization, and storage

## Error Handling

Map backend failures to useful chat replies:
- `Couldn't reach the household API right now.`
- `Recipe not found.`
- `Extraction failed — the site may not be supported.`
- `No recipes match those ingredients.`

Do not dump raw errors or stack traces into chat.

## Implementation Boundaries

Include:
- add by URL (website or YouTube)
- free-text search
- ingredient-based search
- single recipe display
- meal planning with constraints
- delete with confirmation

Do not add unless explicitly requested:
- local extraction or scraping
- local recipe storage or caching
- nutrition calculation
- shopping list generation from recipe (separate skill)
- recipe editing or corrections locally

## References

- API contract: `references/api-definitions.md`
- Intent and actor model: `references/intent-model.md`
- Canonical schema spec: `references/schema.md`
- Normalization rules: `references/normalization-rules.md`
- Archived local recipes: `references/recipes/` (temporary — pending migration decision)
