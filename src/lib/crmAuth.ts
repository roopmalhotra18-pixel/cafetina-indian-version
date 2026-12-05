import type { StaffRole } from '../types/cafetina.ts';

export interface CrmSessionUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  staffId?: string;
}

// Strict in-memory token store (never persisted in localStorage or sessionStorage)
let crmAccessToken: string | null = null;
let crmCurrentUser: CrmSessionUser | null = null;

export function setCrmSession(token: string, user: CrmSessionUser): void {
  crmAccessToken = token;
  crmCurrentUser = user;
}

export function clearCrmSession(): void {
  crmAccessToken = null;
  crmCurrentUser = null;
}

export function getCrmToken(): string | null {
  return crmAccessToken;
}

export function getCrmUser(): CrmSessionUser | null {
  return crmCurrentUser;
}

export function crmAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (crmAccessToken) {
    headers.Authorization = `Bearer ${crmAccessToken}`;
  }
  return headers;
}
