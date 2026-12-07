// Parses req.body with a Zod schema and replaces it with the sanitized result.
// A ZodError is handled by the central errorHandler (400 VALIDATION_ERROR).
export function validate(schema) {
  return (req, _res, next) => {
    req.body = schema.parse(req.body);
    next();
  };
}
