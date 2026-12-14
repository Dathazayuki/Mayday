import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Bản sao file SQL của nhóm DB (spec A, mục 3.1): ai sửa tay file SQL thì test đỏ. */
const VENDOR_DIR = new URL('../prisma/vendor/mayday-database/', import.meta.url);

interface VendoredSource {
  repo: string;
  commit: string;
  file: string;
  sha256: string;
  received: string;
}

function readSource(): VendoredSource {
  return JSON.parse(readFileSync(new URL('source.json', VENDOR_DIR), 'utf8')) as VendoredSource;
}

describe('bản sao file SQL của nhóm DB', () => {
  it('source.json ghi đúng nguồn đã nhận', () => {
    expect(readSource()).toEqual({
      repo: 'https://github.com/ngminhan/mayday-database.git',
      commit: 'ef2e54cbec99b226d9c88b77981008af3c84d950',
      file: '30_11_ver2/New_restructured.sql',
      sha256: 'c502eb5cdffb1d2dafa4ebfa1b9daee3dea69b4702e7f98b72fa4c9f51593335',
      received: '2026-12-14',
    });
  });

  it('sha256 của file SQL khớp source.json (giữ nguyên CRLF, không sửa tay)', () => {
    const { file, sha256 } = readSource();
    const sql = readFileSync(new URL(file, VENDOR_DIR));
    expect(createHash('sha256').update(sql).digest('hex')).toBe(sha256);
  });
});
