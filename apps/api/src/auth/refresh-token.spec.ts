import { RefreshTokenRepository } from './refresh-token.repository.js';

describe('RefreshTokenRepository (30_11_ver2 contract)', () => {
  it('revokes previous session on new login (single-device) and rotates refresh token', async () => {
    const repo = new RefreshTokenRepository();

    const s1 = await repo.createSession({
      userId: 10,
      accountId: 100,
      rawToken: 'token-device-A',
      platform: 'WEB',
    });
    expect(s1.sessionId).toBeGreaterThan(0);

    // Rotate token-device-A -> token-device-A-2
    const r1 = await repo.rotateToken({
      oldRawToken: 'token-device-A',
      newRawToken: 'token-device-A-2',
    });
    expect(r1).toMatchObject({ status: 'OK', userId: 10, accountId: 100, sessionId: s1.sessionId });

    // Reuse of old token triggers TAI_SU_DUNG and revokes the entire session
    const reuse = await repo.rotateToken({
      oldRawToken: 'token-device-A',
      newRawToken: 'token-device-A-3',
    });
    expect(reuse.status).toBe('TAI_SU_DUNG');
    expect(await repo.isSessionActive(s1.sessionId)).toBe(false);

    // New login creates new session; second login revokes first
    const s2 = await repo.createSession({
      userId: 10,
      accountId: 100,
      rawToken: 'token-device-B',
      platform: 'ANDROID',
    });
    const s3 = await repo.createSession({
      userId: 10,
      accountId: 100,
      rawToken: 'token-device-C',
      platform: 'IOS',
    });
    expect(await repo.isSessionActive(s2.sessionId)).toBe(false);
    expect(await repo.isSessionActive(s3.sessionId)).toBe(true);

    await repo.revokeSession({ sessionId: s3.sessionId, accountId: 100, actorUserId: 10 });
    expect(await repo.isSessionActive(s3.sessionId)).toBe(false);
  });

  it('rejects expired and unknown refresh tokens', async () => {
    const repo = new RefreshTokenRepository();
    await repo.createSession({
      userId: 11,
      accountId: 101,
      rawToken: 'short-lived',
      fallbackTtlMs: -1000,
    });
    const expired = await repo.rotateToken({
      oldRawToken: 'short-lived',
      newRawToken: 'next',
    });
    expect(expired.status).toBe('HET_HAN');

    const unknown = await repo.rotateToken({
      oldRawToken: 'does-not-exist',
      newRawToken: 'next-2',
    });
    expect(unknown.status).toBe('KHONG_HOP_LE');
  });
});
