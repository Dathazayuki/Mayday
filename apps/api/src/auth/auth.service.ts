import { randomBytes, randomUUID } from 'node:crypto';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type {
  CreateStaffResponseData,
  LoginResponseData,
  RefreshTokenResponseData,
  SignupResponseData,
} from '@drmayday/shared';
import { AppException, invalidReference, notFound } from '../common/app.exception.js';
import { testClock } from '../common/test-clock.js';
import type { Env } from '../config/env.js';
import { FacilitiesService } from '../facilities/facilities.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requirePatientRoleId } from '../roles/patient-role.js';
import { ADMIN_ROLE_NAME, PATIENT_ROLE_NAME } from '../roles/role-names.js';
import { RolesRepository } from '../roles/roles.repository.js';
import {
  toCreateStaffData,
  toLoginUserInfo,
  toSignupData,
  type NewAccount,
} from '../users/user-mapping.js';
import { UsersRepository } from '../users/users.repository.js';
import type { ChangePasswordDto } from './dto/change-password.dto.js';
import type { CreateStaffDto } from './dto/create-staff.dto.js';
import type { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RefreshTokenDto } from './dto/refresh-token.dto.js';
import type { ResetPasswordDto } from './dto/reset-password.dto.js';
import type { SignupDto } from './dto/signup.dto.js';
import type { SignedJwtPayload, VerifiedJwt } from './jwt-payload.js';
import { OtpSender } from './otp-sender.js';
import { PasswordService } from './password.service.js';
import { RefreshTokenRepository } from './refresh-token.repository.js';
import { ResetOtp } from './reset-otp.js';
import { issuedAtFor } from './revocation.js';
import { TokenDenylist } from './token-denylist.js';

/** Sai mật khẩu 5 lần liên tiếp thì khoá đăng nhập 15 phút (3101). */
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const OTP_REQUEST_LIMIT = 5;
const OTP_REQUEST_WINDOW_MS = 60 * 60 * 1000;
const DEFAULT_ACCESS_EXPIRES_IN = 86400;
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Xác thực và tài khoản (Sheet tab 1.1–1.6, spec A, mục 5.3, 6). */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly loginFailures = new Map<string, { count: number; lockedUntil: number }>();
  private readonly otpRequests = new Map<string, { count: number; windowStart: number }>();

  constructor(
    private readonly users: UsersRepository,
    private readonly roles: RolesRepository,
    private readonly facilities: FacilitiesService,
    private readonly passwords: PasswordService,
    private readonly denylist: TokenDenylist,
    private readonly resetOtp: ResetOtp,
    private readonly jwt: JwtService,
    private readonly otpSender: OtpSender,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly refreshTokens?: RefreshTokenRepository,
    @Optional() private readonly config?: ConfigService<Env, true>,
  ) {}

  /** Bệnh nhân = nguoi + benhnhan + taikhoan vai trò benh_nhan, một nested create. Số đã có tài khoản → 3006. */
  async signup(dto: SignupDto): Promise<SignupResponseData> {
    if (await this.users.loginExists(dto.phone)) throw new AppException('3006');
    const roleId = await requirePatientRoleId(this.roles, this.logger);
    const user = await this.users.create(await this.newAccount(dto, roleId), { kind: 'patient' });
    return toSignupData(user);
  }

  /**
   * Nhân viên = nguoi + nhanvien (chi nhánh) + taikhoan. Kiểm tra theo thứ tự: vai trò tồn tại và
   * khác benh_nhan (2003) → chi nhánh tồn tại (2003) → trùng số (3006).
   */
  async createStaff(dto: CreateStaffDto, isLegacy = false): Promise<CreateStaffResponseData> {
    let departmentId: number | null = null;
    let roomId: number | null = null;
    if (isLegacy) {
      if (dto.department_id === undefined || dto.department_id === null || dto.department_id === '') {
        throw new AppException('2001', { field: 'department_id' });
      }
      if (typeof dto.department_id !== 'number' || !Number.isInteger(dto.department_id)) {
        throw new AppException('2002', { field: 'department_id' });
      }
      if (dto.department_id < 1 || dto.department_id > Number.MAX_SAFE_INTEGER) {
        throw new AppException('2003', { field: 'department_id' });
      }
      departmentId = dto.department_id;
      if (dto.room_id !== undefined && dto.room_id !== null) {
        if (typeof dto.room_id !== 'number' || !Number.isInteger(dto.room_id)) {
          throw new AppException('2002', { field: 'room_id' });
        }
        if (dto.room_id < 1 || dto.room_id > Number.MAX_SAFE_INTEGER) {
          throw new AppException('2003', { field: 'room_id' });
        }
        roomId = dto.room_id;
      }
    }

    const role = await this.roles.findById(dto.role_id);
    if (!role) throw isLegacy ? notFound() : invalidReference('role_id');
    if (role.name === PATIENT_ROLE_NAME || (isLegacy && role.name === ADMIN_ROLE_NAME)) {
      throw invalidReference('role_id');
    }
    try {
      await this.facilities.assertBranchExists(dto.branch_id);
    } catch (err) {
      if (isLegacy) throw notFound();
      throw err;
    }

    if (isLegacy && departmentId !== null && this.prisma) {
      const depts = await this.prisma.db.$queryRaw<{ id: bigint; branch_id: bigint }[]>`
        SELECT id, branch_id FROM w4_departments WHERE id = ${BigInt(departmentId)}`;
      if (!depts[0]) throw notFound();
      if (Number(depts[0].branch_id) !== dto.branch_id) throw invalidReference('department_id');
      if (roomId !== null) {
        const rooms = await this.prisma.db.$queryRaw<{ id: bigint; department_id: bigint | null }[]>`
          SELECT id, department_id FROM w4_rooms WHERE id = ${BigInt(roomId)}`;
        if (!rooms[0]) throw notFound();
        if (Number(rooms[0].department_id) !== departmentId) throw invalidReference('room_id');
      }
    }

    if (await this.users.loginExists(dto.phone)) throw new AppException('3006');
    const user = await this.users.create(await this.newAccount(dto, role.id), {
      kind: 'staff',
      branchId: dto.branch_id,
    });
    if (isLegacy && departmentId !== null && this.prisma) {
      await this.prisma.db.$executeRaw`
        INSERT INTO w4_staff_assignments (user_id, department_id, room_id)
        VALUES (${BigInt(user.userId)}, ${BigInt(departmentId)}, ${roomId === null ? null : BigInt(roomId)})
        ON CONFLICT (user_id) DO UPDATE SET department_id = EXCLUDED.department_id, room_id = EXCLUDED.room_id`;
      return {
        ...toCreateStaffData(user, dto.branch_id),
        department_id: departmentId,
        room_id: roomId,
        is_active: user.isActive ? 1 : 0,
      } as CreateStaffResponseData;
    }
    return toCreateStaffData(user, dto.branch_id);
  }

  /**
   * Thứ tự: tồn tại (3007) → trang_thai_hoat_dong (3101, MT-61) → mật khẩu (3008). Vai trò nằm ở
   * taikhoan nên không còn 9901 khi thiếu bản ghi subtype. `iat` theo mốc thu hồi (D8).
   */
  async login(
    dto: LoginDto,
    meta?: { platform?: string; deviceName?: string; ip?: string },
  ): Promise<LoginResponseData> {
    const user = await this.users.findByLogin(dto.phone);
    if (!user) throw new AppException('3007');
    if (!user.isActive) throw new AppException('3101');
    const lockKey = dto.phone.toLowerCase();
    const failure = this.loginFailures.get(lockKey);
    if (failure && failure.lockedUntil > testClock.now()) throw new AppException('3101');
    if (!(await this.passwords.verify(dto.password, user.passwordHash))) {
      const count = (failure && failure.lockedUntil === 0 ? failure.count : 0) + 1;
      if (count >= LOGIN_MAX_FAILURES) {
        this.loginFailures.set(lockKey, { count: 0, lockedUntil: testClock.now() + LOGIN_LOCK_MS });
        throw new AppException('3101');
      }
      this.loginFailures.set(lockKey, { count, lockedUntil: 0 });
      throw new AppException('3008');
    }
    this.loginFailures.delete(lockKey);
    const refreshToken = randomBytes(32).toString('hex');
    let sessionId: number | undefined;
    if (this.refreshTokens) {
      const created = await this.refreshTokens.createSession({
        userId: user.userId,
        accountId: user.accountId,
        rawToken: refreshToken,
        platform: meta?.platform,
        deviceName: meta?.deviceName,
        ip: meta?.ip,
        fallbackTtlMs: REFRESH_TOKEN_TTL_MS,
      });
      sessionId = created.sessionId;
    }
    const payload: SignedJwtPayload = {
      sub: String(user.userId),
      role_id: String(user.roleId),
      jti: randomUUID(),
      ...(sessionId !== undefined ? { sid: String(sessionId) } : {}),
      account_id: String(user.accountId),
      iat: issuedAtFor(Date.now(), user.accountUpdatedAt),
    };
    this.denylist.trackToken(payload.jti);
    const token = await this.jwt.signAsync(payload);
    const expired = this.accessTokenExpiresIn();
    return {
      token,
      access_token: token,
      expired,
      refresh_token: refreshToken,
      user_info: toLoginUserInfo(user),
    };
  }

  /**
   * Xoay vòng refresh_token qua hàm SQL chính thức `fn_lam_moi_refresh_token` (30_11_ver2)
   * và cấp access_token mới kèm refresh_token mới. Mọi kết quả khác 'OK' → 3001 (9998).
   */
  async refreshToken(dto: RefreshTokenDto, ip?: string): Promise<RefreshTokenResponseData> {
    if (!this.refreshTokens) throw new AppException('3001');
    const newRefreshToken = randomBytes(32).toString('hex');
    const rotated = await this.refreshTokens.rotateToken({
      oldRawToken: dto.refresh_token,
      newRawToken: newRefreshToken,
      ip,
      now: new Date(testClock.now()),
    });
    if (rotated.status !== 'OK' || !rotated.userId) throw new AppException('3001');

    const user = await this.users.findById(rotated.userId);
    if (!user || !user.isActive) {
      if (rotated.sessionId && rotated.accountId) {
        await this.refreshTokens.revokeSession({
          sessionId: rotated.sessionId,
          accountId: rotated.accountId,
          actorUserId: rotated.userId,
          reason: 'DANG_XUAT',
        });
      }
      throw new AppException('3001');
    }
    const payload: SignedJwtPayload = {
      sub: String(user.userId),
      role_id: String(user.roleId),
      jti: randomUUID(),
      ...(rotated.sessionId !== undefined ? { sid: String(rotated.sessionId) } : {}),
      account_id: String(user.accountId),
      iat: issuedAtFor(Date.now(), user.accountUpdatedAt),
    };
    this.denylist.trackToken(payload.jti);
    const token = await this.jwt.signAsync(payload);
    return {
      token,
      access_token: token,
      expired: this.accessTokenExpiresIn(),
      refresh_token: newRefreshToken,
    };
  }

  /** Chặn jti của token hiện tại, thu hồi phiên qua `fn_thu_hoi_phien` và gỡ FCM token. */
  async logout(jwt: VerifiedJwt): Promise<void> {
    this.denylist.add(jwt.jti, jwt.exp * 1000);
    const userId = Number(jwt.sub);
    if (!this.refreshTokens || !Number.isInteger(userId) || userId <= 0) return;
    const sid = jwt.sid ? Number(jwt.sid) : NaN;
    const accountId = jwt.account_id ? Number(jwt.account_id) : NaN;
    if (Number.isInteger(sid) && sid > 0 && Number.isInteger(accountId) && accountId > 0) {
      await this.refreshTokens.revokeSession({
        sessionId: sid,
        accountId,
        actorUserId: userId,
        reason: 'DANG_XUAT',
      });
    } else if (Number.isInteger(accountId) && accountId > 0) {
      await this.refreshTokens.revokeAllSessions({
        accountId,
        actorUserId: userId,
        reason: 'DANG_XUAT',
      });
    }
    await this.refreshTokens.deleteUserFcmTokens(userId);
  }

  /**
   * OTP khôi phục mật khẩu, không ghi CSDL (spec A, mục 6.4). Chưa có kênh gửi → 9903, kiểm tra trước
   * tiên; số chưa có tài khoản → 3007.
   */
  async forgotPassword(dto: ForgotPasswordDto): Promise<void> {
    if (!this.otpSender.isAvailable()) throw new AppException('9903');
    const user = await this.users.findByLogin(dto.phone);
    if (!user) throw new AppException('3007');
    if (!user.isActive) throw new AppException('3101');
    this.consumeOtpRequest(dto.phone);
    const otp = this.resetOtp.issue({ accountId: user.accountId, passwordHash: user.passwordHash });
    await this.otpSender.send(dto.phone, otp);
  }

  /** Đặt lại mật khẩu bằng OTP 6 chữ số không lưu trữ (MT-16 / tương thích mayday-test). */
  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const user = await this.users.findByLogin(dto.phone);
    if (!user) throw new AppException('3007');
    if (!user.isActive) throw new AppException('3101');
    const check = this.resetOtp.verify(
      { accountId: user.accountId, passwordHash: user.passwordHash },
      dto.otp,
    );
    if (check === 'invalid') throw new AppException('3004');
    if (check === 'expired' || check === 'locked') throw new AppException('3005');
    const passwordHash = await this.passwords.hash(dto.new_password);
    this.denylist.revokeUser(user.userId);
    await this.refreshTokens?.revokeAllSessions({
      accountId: user.accountId,
      actorUserId: user.userId,
      reason: 'DANG_XUAT',
    });
    await this.users.updatePasswordHash(user.userId, passwordHash);
  }

  /**
   * Thứ tự lỗi: confirm_password (2003) → tài khoản (3007) → mật khẩu cũ (3009). Ghi hash mới làm
   * trigger đổi thoi_diem_cap_nhat: mọi token cũ của tài khoản bị 3001 (MT-95). Thêm jti hiện tại vào
   * denylist phòng khi đồng hồ CSDL chậm hơn API (spec A, mục 6.2).
   */
  async changePassword(jwt: VerifiedJwt, dto: ChangePasswordDto): Promise<void> {
    if (dto.confirm_password !== dto.new_password) {
      throw new AppException('2003', { field: 'confirm_password' });
    }
    const userId = Number(jwt.sub);
    const user = await this.users.findById(userId);
    if (!user) throw new AppException('3007');
    if (!(await this.passwords.verify(dto.old_password, user.passwordHash))) {
      throw new AppException('3009');
    }
    if (dto.new_password === dto.old_password) {
      throw new AppException('2003', { field: 'new_password' });
    }
    const passwordHash = await this.passwords.hash(dto.new_password);
    this.denylist.add(jwt.jti, jwt.exp * 1000);
    this.denylist.revokeUser(userId);
    await this.refreshTokens?.revokeAllSessions({
      accountId: user.accountId,
      actorUserId: userId,
      reason: 'DANG_XUAT',
    });
    await this.users.updatePasswordHash(userId, passwordHash);
  }

  /** Tối đa 5 yêu cầu OTP / giờ cho mỗi số; yêu cầu thứ 6 → 3101. */
  private consumeOtpRequest(phone: string): void {
    const now = testClock.now();
    const entry = this.otpRequests.get(phone);
    if (!entry || now - entry.windowStart > OTP_REQUEST_WINDOW_MS) {
      this.otpRequests.set(phone, { count: 1, windowStart: now });
      return;
    }
    if (entry.count >= OTP_REQUEST_LIMIT) throw new AppException('3101');
    entry.count += 1;
  }

  /** Test hook: xoá bộ đếm đăng nhập sai, giới hạn OTP, denylist và OTP đang chờ. */
  resetThrottles(): void {
    this.loginFailures.clear();
    this.otpRequests.clear();
    this.resetOtp.clear();
    this.denylist.clear();
    this.refreshTokens?.clearMemory();
  }

  private accessTokenExpiresIn(): number {
    return this.config?.get('JWT_EXPIRES_IN', { infer: true }) ?? DEFAULT_ACCESS_EXPIRES_IN;
  }

  private async newAccount(dto: SignupDto, roleId: number): Promise<NewAccount> {
    return {
      fullName: dto.full_name,
      phone: dto.phone,
      passwordHash: await this.passwords.hash(dto.password),
      gender: dto.gender ?? null,
      roleId,
    };
  }
}

