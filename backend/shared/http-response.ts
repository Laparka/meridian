import type { APIGatewayProxyResultV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { AppError } from './errors';

const JSON_HEADERS = { 'Content-Type': 'application/json' } as const;

export function success(statusCode: number, body?: unknown): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: JSON_HEADERS,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };
}

export function error(err: unknown): APIGatewayProxyResultV2 {
  if (err instanceof AppError) {
    return {
      statusCode: err.httpStatus,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: err.errorCode, message: err.message }),
    };
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('Unhandled error:', err);
  return {
    statusCode: 500,
    headers: JSON_HEADERS,
    body: JSON.stringify({ error: 'INTERNAL_ERROR', message }),
  };
}
