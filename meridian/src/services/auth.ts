/**
 * Token storage helpers.
 *
 * Dual-token strategy:
 *  - Mock / Local modes: placeholder token in localStorage (no real server).
 *  - Production mode: the server sets an httpOnly + Secure + SameSite=Strict
 *    cookie after Google Sign-In. The client never reads or stores the token;
 *    HttpClient relies on the browser sending the cookie automatically.
 *
 * IMPORTANT: setAuthToken() must never be called when envMode === 'prod'.
 * A runtime guard in AuthContext.login() enforces this.
 */
import { STORAGE_KEYS } from '../lib/storage-keys.ts';

const TOKEN_KEY = STORAGE_KEYS.AUTH_TOKEN;

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearAuthToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}
