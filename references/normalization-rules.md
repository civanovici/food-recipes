# Normalization Rules

Apply these rules to the currently implemented string-based recipe schema.

## Titles

- Preserve the source title as-is except for whitespace cleanup.
- Store the source/original title in `titlu`.
- Store `title` as the canonical display title.
- Do not auto-translate titles during website extraction unless a later explicit translation step is requested.

## Ingredient strings (bilingual)

- Keep `ingrediente[]` as source strings.
- Keep `ingredients[]` as canonical strings for downstream use.
- Trim and collapse whitespace.
- Remove obvious HTML noise and trailing punctuation when safe.
- Prefer deterministic transformations over speculative rewriting.

## Step strings

- Preserve source order.
- Normalize whitespace.
- Keep each step as a single string in the current schema.
- Do not renumber steps in stored payloads; order is implicit from array position.

## Confidence

- Use `review.confidence` for recipe-level confidence (`low|medium|high`).
- Use `review.lowConfidenceFields[]` for fields needing review.
- If extraction is uncertain, mark the field instead of guessing.

## Metadata

- Always set `metadata.sourceType`.
- Always keep `metadata.sourceUrl`, `metadata.extractor`, and `metadata.extractedAt`.
