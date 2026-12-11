import { checkExact, validationResult } from 'express-validator';
import { AppError } from '../utils/AppError.js';

function handleValidationErrors(req, _res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return next();
  }

  const errors = result.array().map((e) => ({
    field:
      e.path ||
      (Array.isArray(e.fields) ? e.fields.map((f) => f.path).join(', ') : 'body'),
    message: e.msg,
  }));

  return next(new AppError('Validation failed', 400, errors));
}

export function validate(chains, { checkBodyExact = true } = {}) {
  if (!checkBodyExact) {
    return [...chains, handleValidationErrors];
  }
  return [
    checkExact(chains, {
      message: 'Unknown fields are not allowed',
      locations: ['body'],
    }),
    handleValidationErrors,
  ];
}
