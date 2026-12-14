/** Nội dung access token do login ký; jti dùng cho TokenDenylist, sid trỏ tới phiendangnhap.ma_phien_dang_nhap. */
export interface JwtPayload {
  sub: string;
  role_id: string;
  jti: string;
  sid?: string;
  account_id?: string;
}

/** Payload lúc ký: `iat` tính theo mốc thu hồi (D8); jsonwebtoken tính `exp` từ `iat` này. */
export type SignedJwtPayload = JwtPayload & { iat: number };

/** Payload sau khi JwtAuthGuard verify: có thêm claim `exp`/`iat` (giây). */
export type VerifiedJwt = JwtPayload & { exp: number; iat: number };
