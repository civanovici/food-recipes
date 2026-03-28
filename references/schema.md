# Canonical Recipe Schema v1.0.0

This schema is normative for the currently implemented extraction/review/save workflow.

## Lifecycle states

- `draft`: extracted payload, may contain low-confidence fields.
- `reviewed`: human/agent reviewed, pending final acceptance.
- `accepted`: validated and eligible for persistence.

## Required fields by lifecycle

| Field | draft | reviewed | accepted |
|---|---:|---:|---:|
| `schemaVersion` | optional in extractor output, written on save | ✓ | ✓ |
| `id` | optional | optional | ✓ after save |
| `title` | ✓ | ✓ | ✓ |
| `titlu` | ✓ | ✓ | ✓ |
| `ingredients[>=1]` (EN/plain strings) | ✓ | ✓ | ✓ |
| `ingrediente[>=1]` (RO/plain strings) | ✓ | ✓ | ✓ |
| `steps[>=1]` (plain strings) | ✓ | ✓ | ✓ |
| `metadata.sourceType` | ✓ | ✓ | ✓ |
| `metadata.sourceUrl` | ✓ | ✓ | ✓ |
| `metadata.extractor` | ✓ | ✓ | ✓ |
| `metadata.extractedAt` | ✓ | ✓ | ✓ |
| `review.status` | optional | ✓ | ✓ (`accepted`) |
| `review.lowConfidenceFields` | optional | optional | must be empty |
| `timestamps.createdAt` | optional | optional | ✓ |
| `timestamps.updatedAt` | optional | optional | ✓ |

## Data shape in the current implementation

- `title`: canonical display title. Keep it equal to the source title unless a later normalization step intentionally rewrites it.
- `titlu`: source title, usually Romanian when the source is Romanian.
- `ingredients` / `ingrediente`: arrays of normalized ingredient strings.
- `steps`: ordered array of normalized step strings.
- `metadata.sourceType`: one of `website`, `youtube`, or `manual`.

## Acceptance gate

A recipe is saveable only when:
1. `review.status === "accepted"`
2. required fields are present (`title`, `titlu`, `ingredients`, `ingrediente`, `steps`, metadata)
3. `review.lowConfidenceFields.length === 0`
4. save-layer validation passes

## Future evolution

If ingredient and step objects become necessary later, introduce them in a schema version bump rather than silently changing `1.0.0` semantics.
