/** State truyền qua router tới trang đăng nhập. */
export interface LoginLocationState {
  from?: string;
  phone?: string;
  notice?: keyof typeof LOGIN_NOTICES;
}

export const PASSWORD_CHANGED_NOTICE = 'password-changed';
export const PASSWORD_RESET_NOTICE = 'password-reset';
export const SIGNUP_NOTICE = 'signup';

export const LOGIN_NOTICES = {
  [PASSWORD_CHANGED_NOTICE]: 'Đổi mật khẩu thành công, vui lòng đăng nhập lại',
  [PASSWORD_RESET_NOTICE]: 'Đặt lại mật khẩu thành công, vui lòng đăng nhập lại',
  [SIGNUP_NOTICE]: 'Đăng ký thành công, vui lòng đăng nhập',
};
