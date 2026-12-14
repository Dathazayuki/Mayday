import { RefreshTokenRepository } from './refresh-token.repository.js';

describe('RefreshTokenRepository (single-device)', () => {
  it('overwrites previous refresh token when same user logs in on a new device', async () => {
    const repo = new RefreshTokenRepository();
    const future = new Date(Date.now() + 60_000);

    await repo.saveForUser(10, 'token-device-A', future);
    expect(await repo.findValid('token-device-A', new Date())).not.toBeNull();

    await repo.saveForUser(10, 'token-device-B', future);
    expect(await repo.findValid('token-device-A', new Date())).toBeNull();
    expect(await repo.findValid('token-device-B', new Date())).not.toBeNull();

    await repo.revokeForUser(10);
    expect(await repo.findValid('token-device-B', new Date())).toBeNull();
  });

  it('rejects expired refresh token', async () => {
    const repo = new RefreshTokenRepository();
    const past = new Date(Date.now() - 1000);
    await repo.saveForUser(11, 'expired-token', past);
    expect(await repo.findValid('expired-token', new Date())).toBeNull();
  });
});
