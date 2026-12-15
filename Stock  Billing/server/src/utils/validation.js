export class AppError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.isAppError = true;
  }
}

export function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parseFiniteNumber(value, fieldName) {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'object' ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    throw new AppError(400, `${fieldName} must be a valid number`);
  }

  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new AppError(400, `${fieldName} must be a valid number`);
  }

  return num;
}

export function parseNonNegativeNumber(value, fieldName) {
  const num = parseFiniteNumber(value, fieldName);
  if (num < 0) {
    throw new AppError(400, `${fieldName} cannot be negative`);
  }
  return num;
}

export function parsePositiveNumber(value, fieldName) {
  const num = parseFiniteNumber(value, fieldName);
  if (num <= 0) {
    throw new AppError(400, `${fieldName} must be greater than 0`);
  }
  return num;
}

export function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
