import { DownOutlined, UpOutlined } from '@ant-design/icons';
import { useEffect, useId, useRef, useState } from 'react';
import { EMPTY_VALUE } from '../../lib/format-date';
import './compact-text.css';

/** Rút gọn theo chiều rộng thực của ô, giữ nguyên giá trị để đọc hoặc sao chép. */
export function CompactText({
  value,
  className,
}: {
  value: string | null | undefined;
  className?: string;
}) {
  // Không tạo ResizeObserver cho từng tên hoặc mã ngắn trong danh sách dài.
  if (!value || value.length <= 16) {
    const label = value || EMPTY_VALUE;
    return className ? <span className={className}>{label}</span> : label;
  }
  return <ExpandableText key={value} value={value} className={className} />;
}

function ExpandableText({ value, className }: { value: string; className?: string }) {
  const textId = useId();
  const text = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const element = text.current;
    if (!element || expanded) return;
    const measure = () => setClipped(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [value, expanded]);

  return (
    <span className={['dm-compact', className].filter(Boolean).join(' ')}>
      <span
        id={textId}
        ref={text}
        className={expanded ? 'dm-compact__full' : 'dm-compact__preview'}
      >
        {value}
      </span>
      {clipped && (
        <button
          type="button"
          className="dm-compact__toggle"
          aria-controls={textId}
          aria-expanded={expanded}
          aria-label={expanded ? 'Thu gọn nội dung' : 'Xem đầy đủ nội dung'}
          onClick={(event) => {
            event.stopPropagation();
            setExpanded(!expanded);
          }}
        >
          {expanded ? <UpOutlined aria-hidden /> : <DownOutlined aria-hidden />}
        </button>
      )}
    </span>
  );
}
