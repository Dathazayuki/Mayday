import type { LoginUserInfo } from '@drmayday/shared';

/**
 * Bản web của session-store (Metro chọn file `.web.ts` khi chạy `expo start --web`): expo-secure-store không
 * có trên trình duyệt nên phiên lưu ở localStorage, như app Web của nhân viên. iOS/Android vẫn dùng
 * session-store.ts (SecureStore). Cùng chữ ký và cùng cam kết "không ném lỗi" với bản gốc.
 */
const TOKEN_KEY = 'drmayday.token';
const USER_KEY = 'drmayday.user';

export interface Session {
  token: string;
  user: LoginUserInfo;
}

export async function loadSession(): Promise<Session | null> {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const rawUser = localStorage.getItem(USER_KEY);
    if (!token || !rawUser) return null;
    return { token, user: JSON.parse(rawUser) as LoginUserInfo };
  } catch (error) {
    console.warn('Không đọc được phiên đăng nhập:', error);
    return null;
  }
}

export async function saveSession(session: Session): Promise<void> {
  localStorage.setItem(TOKEN_KEY, session.token);
  localStorage.setItem(USER_KEY, JSON.stringify(session.user));
}

export async function clearSession(): Promise<void> {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch (error) {
    console.warn('Không xoá được phiên đăng nhập:', error);
  }
}
