import { SearchOutlined } from '@ant-design/icons';
import { Input } from 'antd';
import { useState } from 'react';
import './directory.css';

/** Lọc tên, mã, địa chỉ không phân biệt chữ hoa hay dấu tiếng Việt. */
function normalize(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
}

export function useDirectorySearch<T>(
  rows: T[] | undefined,
  placeholder: string,
  text: (row: T) => string,
) {
  const [keyword, setKeyword] = useState('');
  const words = normalize(keyword.trim()).split(/\s+/);
  const filtered = keyword.trim()
    ? rows?.filter((row) => {
        const content = normalize(text(row));
        return words.every((word) => content.includes(word));
      })
    : rows;

  return {
    filtered,
    active: keyword.trim().length > 0,
    clear: () => setKeyword(''),
    control: (
      <Input
        className="dm-directory-search"
        prefix={<SearchOutlined aria-hidden />}
        aria-label={placeholder}
        placeholder={placeholder}
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
        allowClear
      />
    ),
  };
}
