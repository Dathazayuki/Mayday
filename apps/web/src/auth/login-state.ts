/** State truyền qua router tới trang đăng nhập. */
export interface LoginLocationState {
  from?: string;
  notice?: typeof PASSWORD_CHANGED_NOTICE | typeof PASSWORD_RESET_NOTICE;
}

export const PASSWORD_CHANGED_NOTICE = 'password-changed';
export const PASSWORD_RESET_NOTICE = 'password-reset';
