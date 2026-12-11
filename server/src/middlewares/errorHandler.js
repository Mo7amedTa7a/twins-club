import { config } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

function normalizeError(err) {
  if (err instanceof AppError) {
    return err;
  }

  // Mongoose invalid ObjectId
  if (err.name === 'CastError') {
    return new AppError(`Invalid ${err.path}`, 400);
  }

  // MongoDB duplicate key
  if (err.code === 11000) {
    const field = err.keyValue ? Object.keys(err.keyValue)[0] : 'field';
    return new AppError(`${field} already in use`, 409);
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return new AppError('Validation failed', 400, errors);
  }

  // JWT verification failures
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return new AppError('Not authenticated', 401);
  }

  // Express body parser errors
  if (err.type === 'entity.parse.failed') {
    return new AppError('Malformed JSON body', 400);
  }

  if (err.type === 'entity.too.large') {
    return new AppError('Request payload too large', 413);
  }

  return err;
}

export function errorHandler(err, _req, res, _next) {
  const normalized = normalizeError(err);
  const isOperational = Boolean(normalized.isOperational);
  const statusCode = normalized.statusCode || 500;
  const status = normalized.status || (statusCode >= 400 && statusCode < 500 ? 'fail' : 'error');

  if (!isOperational && !config.isTest) {
    console.error('Unhandled error:', normalized.message);
    if (normalized.stack) {
      console.error(normalized.stack);
    }
  }

  const payload = {
    status,
    message:
      config.isProduction && !isOperational
        ? 'Something went wrong'
        : normalized.message || 'Something went wrong',
  };

  if (Array.isArray(normalized.errors) && normalized.errors.length > 0) {
    payload.errors = normalized.errors;
  }

  if (config.env === 'development' && err.stack) {
    payload.stack = err.stack;
  }

  res.status(statusCode).json(payload);
}
