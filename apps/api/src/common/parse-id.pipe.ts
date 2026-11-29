import type { PipeTransform } from '@nestjs/common';
import { AppException, invalidReference } from './app.exception.js';
import { MAX_ID, parseIdText } from './id.js';

/**
 * Tham số đường dẫn (mặc định `:id`) phải là số nguyên dương: sai dạng → 2002, vượt MAX_ID →
 * 2003. `field` là tên trả trong `data.field`.
 */
export function parseIdPipe(field = 'id'): PipeTransform<string, number> {
  return {
    transform(value) {
      if (typeof value === 'string' && /^-?\d+$/.test(value)) {
        const id = Number(value);
        if (id < 1 || id > MAX_ID) throw invalidReference(field);
        return id;
      }
      const id = parseIdText(value);
      if (id === undefined) throw new AppException('2002', { field });
      if (id > MAX_ID) throw invalidReference(field);
      return id;
    },
  };
}
