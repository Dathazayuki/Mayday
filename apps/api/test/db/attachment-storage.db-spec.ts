import type { INestApplication } from '@nestjs/common';
import { AttachmentStorageRepository } from '../../src/legacy-w9/attachment-storage.repository.js';
import { createTestApp } from './helpers.js';

/** Nội dung tệp đính kèm nằm trong CSDL, không phụ thuộc ổ đĩa của máy chủ (Render xoá đĩa khi khởi động lại). */
describe('lưu nội dung tệp đính kèm (PostgreSQL thật)', () => {
  let app: INestApplication;
  let files: AttachmentStorageRepository;
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0xfe, 0xff]);

  beforeAll(async () => {
    app = await createTestApp();
    files = app.get(AttachmentStorageRepository);
  });

  afterAll(async () => {
    await app.close();
  });

  it('lưu vào large object của CSDL và đọc lại đúng từng byte', async () => {
    const storagePath = await files.save(png, '.png');
    expect(storagePath).toMatch(/^pglo:\d+$/);
    expect(await files.read(storagePath, null)).toEqual(png);
  });

  it('xoá nội dung xong thì đọc ra rỗng', async () => {
    const storagePath = await files.save(png, '.png');
    await files.remove(storagePath);
    expect((await files.read(storagePath, null)).length).toBe(0);
  });

  it('tệp uploads/ cũ không còn trên đĩa thì đọc ra rỗng, không ném lỗi', async () => {
    const bytes = await files.read('uploads/khong-con-tren-dia.png', null);
    expect(bytes.length).toBe(0);
  });
});
