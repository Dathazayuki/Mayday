import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

const LARGE_OBJECT_PREFIX = 'pglo:';
const UPLOADS_DIR = resolve(process.cwd(), 'uploads');

function largeObjectId(storagePath: string): bigint | null {
  if (!storagePath.startsWith(LARGE_OBJECT_PREFIX)) return null;
  const id = storagePath.slice(LARGE_OBJECT_PREFIX.length);
  return /^\d+$/.test(id) ? BigInt(id) : null;
}

function localFilePath(storagePath: string): string | null {
  if (!storagePath.startsWith('uploads/')) return null;
  const fileName = basename(storagePath);
  return fileName ? resolve(UPLOADS_DIR, fileName) : null;
}

/**
 * Nội dung tệp đính kèm. Bảng tepdinhkem của nhóm DB chỉ có cột đường dẫn (duong_dan_luu_tru), không có
 * cột nhị phân, nên nội dung lưu vào large object của PostgreSQL và đường dẫn ghi "pglo:<oid>": ảnh nằm
 * cùng CSDL, không mất khi ổ đĩa của máy chủ bị xoá (Render gói miễn phí xoá đĩa mỗi lần khởi động lại).
 * Vẫn đọc và xoá được tệp "uploads/<tên>" cũ (dữ liệu trước đây, fixture của mayday-test).
 */
@Injectable()
export class AttachmentStorageRepository {
  private readonly logger = new Logger(AttachmentStorageRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Lưu nội dung, trả đường dẫn để ghi vào duong_dan_luu_tru. CSDL không nhận large object thì ghi ra đĩa. */
  async save(data: Buffer, ext: string): Promise<string> {
    try {
      const rows = await this.prisma.db.$queryRaw<{ oid: bigint }[]>`
        SELECT lo_from_bytea(0, ${data})::bigint AS oid`;
      return `${LARGE_OBJECT_PREFIX}${rows[0]!.oid}`;
    } catch (err) {
      this.logger.warn(`Không lưu được vào large object, ghi ra đĩa: ${(err as Error).message}`);
      mkdirSync(UPLOADS_DIR, { recursive: true });
      const storedName = `${randomUUID()}${ext}`;
      writeFileSync(resolve(UPLOADS_DIR, storedName), data);
      return `uploads/${storedName}`;
    }
  }

  /** Đọc nội dung; không còn (đã xoá, đĩa bị dọn) thì trả Buffer rỗng. */
  async read(storagePath: string, fileUrl: string | null): Promise<Buffer> {
    const oid = largeObjectId(storagePath);
    if (oid !== null) {
      try {
        const rows = await this.prisma.db.$queryRaw<{ data: Uint8Array }[]>`
          SELECT lo_get(${oid}::oid) AS data`;
        return Buffer.from(rows[0]!.data);
      } catch {
        return Buffer.alloc(0);
      }
    }
    const localPath = localFilePath(storagePath);
    if (localPath && existsSync(localPath)) return readFileSync(localPath);
    if (fileUrl && (fileUrl.startsWith('http://') || fileUrl.startsWith('https://'))) {
      try {
        const response = await fetch(fileUrl);
        if (response.ok) return Buffer.from(await response.arrayBuffer());
      } catch {
        return Buffer.alloc(0);
      }
    }
    return Buffer.alloc(0);
  }

  /** Xoá nội dung khi không còn dòng tepdinhkem nào dùng đường dẫn này. Lỗi khi dọn thì bỏ qua. */
  async remove(storagePath: string): Promise<void> {
    try {
      const stillUsed = await this.prisma.db.$queryRaw<{ c: bigint }[]>`
        SELECT COUNT(*)::bigint AS c FROM tepdinhkem WHERE duong_dan_luu_tru = ${storagePath}`;
      if (Number(stillUsed[0]?.c ?? 0) > 0) return;
      const oid = largeObjectId(storagePath);
      if (oid !== null) {
        await this.prisma.db.$queryRaw`SELECT lo_unlink(${oid}::oid)`;
        return;
      }
      const localPath = localFilePath(storagePath);
      if (localPath && existsSync(localPath)) unlinkSync(localPath);
    } catch {
      // dọn không được thì để lại, không làm hỏng thao tác chính
    }
  }
}
