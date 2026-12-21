import { Button, Checkbox } from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HideEmptyClinicalFields } from './read-options';

export interface RecordSection {
  id: string;
  label: string;
  shortLabel: string;
  icon: ReactNode;
  content: ReactNode;
  groupStart?: boolean;
  deferred?: boolean;
}

function SectionIndex({
  sections,
  hideEmpty,
  onHideEmpty,
}: {
  sections: RecordSection[];
  hideEmpty: boolean;
  onHideEmpty: (hide: boolean) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState(sections[0].id);

  useEffect(() => {
    const index = nav.current;
    const page = index?.closest('.dm-page');
    const body = index?.closest('.dm-page__body');
    if (!index || !page || !body) return;
    const targets = sections.map(({ id }) => document.getElementById(id)!);
    // Thanh mục lục chuyển lên trên ở màn hẹp. Dùng cùng khoảng chừa với scrollIntoView.
    let inset = 0;
    let scroller = body;
    const update = () => {
      if (scroller.scrollTop === 0) {
        setActive(targets[0].id);
        return;
      }
      const edge = scroller.getBoundingClientRect().top + inset + 8;
      const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
      const current = atEnd
        ? (targets.find(
            (element) =>
              element === document.activeElement &&
              element.getBoundingClientRect().top >= edge - 10,
          ) ?? targets.at(-1))
        : targets.findLast((element) => element.getBoundingClientRect().top <= edge);
      setActive((current ?? targets[0]).id);
    };
    const measure = () => {
      index.parentElement?.style.setProperty('--dm-index-height', `${index.offsetHeight}px`);
      scroller = getComputedStyle(body).overflowY === 'visible' ? page : body;
      inset =
        (parseFloat(getComputedStyle(targets[0]).scrollMarginTop) || 0) +
        (parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0);
      update();
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(page);
    observer?.observe(body);
    observer?.observe(index);
    targets.forEach((target) => observer?.observe(target));
    page.addEventListener('scroll', update, { passive: true });
    body.addEventListener('scroll', update, { passive: true });
    measure();
    return () => {
      observer?.disconnect();
      page.removeEventListener('scroll', update);
      body.removeEventListener('scroll', update);
    };
  }, [sections]);

  function goTo(id: string) {
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'start' });
    setActive(id);
  }

  return (
    <nav ref={nav} className="dm-record-index" aria-label="Mục lục bệnh án">
      <div className="dm-record-index__title">Trong bệnh án</div>
      <div className="dm-record-index__links">
        {sections.map(({ id, label, shortLabel, icon, groupStart }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-controls={id}
            aria-current={active === id ? 'location' : undefined}
            className={groupStart ? 'dm-record-index__group' : undefined}
            onClick={() => goTo(id)}
          >
            {icon}
            <span>{label}</span>
            <span className="dm-record-index__short">{shortLabel}</span>
          </button>
        ))}
      </div>
      <Checkbox checked={hideEmpty} onChange={(e) => onHideEmpty(e.target.checked)}>
        Ẩn ô lâm sàng trống
      </Checkbox>
    </nav>
  );
}

/** Tải phần phụ khi cuộn đến gần hoặc chọn từ mục lục, giữ nguyên dữ liệu sau lần mở đầu. */
function RecordBlock({ section }: { section: RecordSection }) {
  const { id, label, content, deferred } = section;
  const block = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(!deferred);
  useEffect(() => {
    const element = block.current;
    if (!element || ready || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setReady(true);
      },
      { rootMargin: '260px 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ready]);
  return (
    <div
      ref={block}
      className="dm-record-section"
      id={id}
      tabIndex={-1}
      role="group"
      aria-label={label}
      onFocus={
        ready
          ? undefined
          : (event) => {
              if (event.target === event.currentTarget) setReady(true);
            }
      }
    >
      {ready ? (
        content
      ) : (
        <Button block onClick={() => block.current?.focus()}>
          Mở {label}
        </Button>
      )}
    </div>
  );
}

/** Giữ các khối trên cùng một trang để chuyển mục không làm mất số liệu nhập dở. */
export function RecordSections({ sections }: { sections: RecordSection[] }) {
  const [hideEmpty, setHideEmpty] = useState(false);
  return (
    <div className="dm-record-detail">
      <div className="dm-record-detail__layout">
        <SectionIndex sections={sections} hideEmpty={hideEmpty} onHideEmpty={setHideEmpty} />
        <div className="dm-record-detail__content">
          <HideEmptyClinicalFields.Provider value={hideEmpty}>
            {sections.map((section) => (
              <RecordBlock key={section.id} section={section} />
            ))}
          </HideEmptyClinicalFields.Provider>
        </div>
      </div>
    </div>
  );
}
