import type { ApiError } from './http.ts';
import { defaultStore as toastStore } from '../../hooks/useToast.ts';

const ERROR_MESSAGES: Record<number, string> = {
  401: 'Session expired \u2014 please sign in again.',
  403: 'You don\u2019t have permission to perform this action.',
  404: 'The requested resource was not found.',
  409: 'Conflict \u2014 someone else may have changed this data.',
  429: 'Too many requests \u2014 please wait a moment.',
};

export function handleHttpError(error: ApiError): void {
  const serverMsg = error.serverMessage;
  if (serverMsg) {
    toastStore.addToast('error', serverMsg);
    return;
  }

  const message = ERROR_MESSAGES[error.status]
    ?? (error.isServerError ? 'Something went wrong on our end. Please try again.' : `Request failed (${error.status}).`);
  toastStore.addToast('error', message);
}
