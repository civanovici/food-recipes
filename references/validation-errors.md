# Validation Error Contract

All validators return:

```json
{
  "ok": false,
  "errors": [
    {"code":"ERROR_REQUIRED_MISSING","fieldPath":"title","message":"title is required"}
  ]
}
```

## Error codes

- `ERROR_REQUIRED_MISSING`: required field absent
- `ERROR_TYPE_INVALID`: field has wrong type
- `ERROR_ENUM_INVALID`: unsupported enum value
- `ERROR_LIFECYCLE_INVALID`: lifecycle state transition invalid
- `ERROR_ACCEPTANCE_GATE`: recipe cannot be persisted yet

`fieldPath` uses dot/bracket notation, e.g. `ingredients[0].name`.
