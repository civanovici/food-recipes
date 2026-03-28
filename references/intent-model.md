# Intent Model

## Intents

| Intent | API call | Trigger examples |
|---|---|---|
| `add_url` | `POST /recipes/extract` | "save this recipe", "add https://...", "extract from this link" |
| `search` | `GET /recipes?q=` | "find a soup recipe", "do we have any chicken dishes" |
| `search_by_ingredients` | `GET /recipes/by-ingredients` | "what can I cook with chicken and potatoes", "I have eggs and flour" |
| `show` | `GET /recipes/:id` | "show me the meatball recipe", "open ciorba de burta" |
| `meal_plan` | `POST /recipes/meal-plan` | "plan meals for this week", "suggest a 3-day meal plan" |
| `delete` | `DELETE /recipes/:id` | "delete the meatball recipe", "remove X" |
| `help` | — | "help", "what can you do" |

---

## Intent resolution

Parse in this order:

1. **URL present** → `add_url`
2. **Ingredient phrasing** ("what can I cook with", "I have X", "using X and Y") → `search_by_ingredients`
3. **Meal plan phrasing** ("plan meals", "meal plan", "what to cook this week") → `meal_plan`
4. **Delete phrasing** ("delete", "remove", "we don't need") → `delete`
5. **Show phrasing** + specific title/ID → `show`
6. **Search phrasing** + free text → `search`

---

## Actor model

OpenClaw provides sender metadata on incoming messages. Pass it through to the API on write operations when available.

```json
{
  "actor": {
    "channel": "whatsapp" | "discord" | "telegram",
    "senderId": "+40..."
  }
}
```

The backend does not need to enforce per-actor recipe ownership — recipes are shared household data. The actor field is for audit/history purposes only.

---

## Ingredient extraction

When parsing `search_by_ingredients`:

- Extract comma-separated or "and"-separated items: "chicken, potato and garlic" → `["chicken", "potato", "garlic"]`
- Strip quantities and units: "500g chicken" → `"chicken"`
- Keep the language of the ingredient as spoken — the backend handles bilingual matching (RO/EN)
- Pass `match=any` by default; use `match=all` only if the user says "all of these" or "using exactly"

---

## Meal plan constraints

Extract from natural language when present:

| User says | Constraint |
|---|---|
| "for 5 days" / "Monday to Friday" | `days: 5` |
| "breakfast, lunch and dinner" | `mealsPerDay: 3` |
| "no pork" / "vegetarian" | `dietary: ["no-pork"]` / `["vegetarian"]` |
| "not the ciorba again" | `excludeIds: [<resolved id>]` |
| "something with chicken" | `preferIngredients: ["chicken"]` |

Pass only the constraints the user mentioned. Do not invent defaults beyond what the API specifies.

---

## Ambiguity handling

- Multiple search results for a title → show the list, ask "Which one?"
- Ambiguous ingredient ("apple" could be fruit or cider) → pass as-is, let backend decide
- No results → suggest relaxing the query or adding a new recipe
