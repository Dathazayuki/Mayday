import type { LoginUserInfo } from '@drmayday/shared';

const TOKEN_KEY = 'drmayday.token';
const REFRESH_TOKEN_KEY = 'drmayday.refresh_token';
const USER_KEY = 'drmayday.user';

export interface StoredSession {
  token: string;
  refreshToken?: string;
  user: LoginUserInfo;
}

export const authStorage = {
  load(): StoredSession | null {
    const token = localStorage.getItem(TOKEN_KEY);
    const rawUser = localStorage.getItem(USER_KEY);
    if (!token || !rawUser) return null;
    try {
      const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY) ?? undefined;
      return { token, refreshToken, user: JSON.parse(rawUser) as LoginUserInfo };
    } catch {
      return null;
    }
  },
  save(session: StoredSession): void {
    localStorage.setItem(TOKEN_KEY, session.token);
    if (session.refreshToken) {
      localStorage.setItem(REFRESH_TOKEN_KEY, session.refreshToken);
    } else {
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
    localStorage.setItem(USER_KEY, JSON.stringify(session.user));
  },
  clear(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  },
  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  },
};
