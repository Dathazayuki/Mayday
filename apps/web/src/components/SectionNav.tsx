import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface NavSection {
  /** id của phần tử đích trên trang. */
  id: string;
  label: string;
  icon: ReactNode;
}

/** Khoảng tính từ mép trên vùng cuộn: phần có đầu vượt qua mốc này là phần đang xem. */
const ACTIVE_OFFSET = 96;

/**
 * Thanh mục lục dính ở đầu vùng cuộn của trang (`.dm-page__body`): bấm để cuộn tới phần, phần đang xem
 * được tô sáng (tính lại khi cuộn).
 */
export function SectionNav({ sections, label }: { sections: NavSection[]; label: string }) {
  const navRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState<string | undefined>(undefined);
  // Chuỗi id làm khoá của effect: mảng `sections` dựng lại mỗi lần render.
  const ids = sections.map((section) => section.id).join(' ');

  useEffect(() => {
    const root = navRef.current?.closest<HTMLElement>('.dm-page__body');
    if (!root) return;
    const targets = ids.split(' ');
    const update = () => {
      const atBottom = root.scrollTop + root.clientHeight >= root.scrollHeight - 2;
      if (atBottom) return setActive(targets[targets.length - 1]);
      const mark = root.getBoundingClientRect().top + ACTIVE_OFFSET;
      let current: string | undefined;
      for (const id of targets) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= mark) current = id;
      }
      setActive(current);
    };
    update();
    root.addEventListener('scroll', update, { passive: true });
    return () => root.removeEventListener('scroll', update);
  }, [ids]);

  return (
    <nav ref={navRef} className="dm-section-nav" aria-label={label}>
      {sections.map((section) => (
        <button
          key={section.id}
          type="button"
          className={section.id === active ? 'dm-section-nav__item active' : 'dm-section-nav__item'}
          aria-current={section.id === active ? 'location' : undefined}
          onClick={() =>
            document
              .getElementById(section.id)
              ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
          }
        >
          <span className="dm-section-nav__icon" aria-hidden="true">
            {section.icon}
          </span>
          {section.label}
        </button>
      ))}
    </nav>
  );
}
