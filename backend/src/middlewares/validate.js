// Parses part of the request with a Zod schema. A ZodError is handled by the central
// errorHandler (400 VALIDATION_ERROR).
//
// - 'body' (default): replaces req.body with the sanitized result.
// - 'query' / 'params': Express 5 makes req.query read-only, so the parsed value is exposed at
//   req.validated.query / req.validated.params instead.
export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const parsed = schema.parse(req[source]);
    if (source === 'body') {
      req.body = parsed;
    } else {
      req.validated = { ...req.validated, [source]: parsed };
    }
    next();
  };
}
