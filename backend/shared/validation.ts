import { ValidationError } from './errors';

export function validateRequired(value: unknown, fieldName: string): asserts value is NonNullable<typeof value> {
  if (value === null || value === undefined || value === '') {
    throw new ValidationError(`${fieldName} is required`);
  }
}

export function validateString(
  value: unknown,
  fieldName: string,
  opts?: { minLength?: number; maxLength?: number },
): asserts value is string {
  if (typeof value !== 'string') {
    throw new ValidationError(`${fieldName} must be a string`);
  }
  if (opts?.minLength !== undefined && value.length < opts.minLength) {
    throw new ValidationError(`${fieldName} must be at least ${opts.minLength} characters`);
  }
  if (opts?.maxLength !== undefined && value.length > opts.maxLength) {
    throw new ValidationError(`${fieldName} must be at most ${opts.maxLength} characters`);
  }
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateIsoDate(value: unknown, fieldName: string): asserts value is string {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) {
    throw new ValidationError(`${fieldName} must be a valid ISO date (YYYY-MM-DD)`);
  }
  const parsed = new Date(value + 'T00:00:00Z');
  if (isNaN(parsed.getTime())) {
    throw new ValidationError(`${fieldName} is not a valid calendar date`);
  }
}

export function validateMinuteRange(startMinute: unknown, endMinute: unknown): void {
  if (typeof startMinute !== 'number' || typeof endMinute !== 'number') {
    throw new ValidationError('startMinute and endMinute must be numbers');
  }
  if (!Number.isInteger(startMinute) || !Number.isInteger(endMinute)) {
    throw new ValidationError('startMinute and endMinute must be integers');
  }
  if (startMinute < 0 || startMinute >= 1440) {
    throw new ValidationError('startMinute must be between 0 and 1439');
  }
  if (endMinute <= 0 || endMinute > 1440) {
    throw new ValidationError('endMinute must be between 1 and 1440');
  }
  if (startMinute >= endMinute) {
    throw new ValidationError('startMinute must be less than endMinute');
  }
}
