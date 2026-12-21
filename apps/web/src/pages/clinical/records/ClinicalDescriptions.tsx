import { CLINICAL_GROUP_LABELS } from '@drmayday/shared';
import { useContext } from 'react';
import { formatClinicalValue } from '../../../clinical/clinical-display';
import {
  blockValue,
  clinicalSections,
  shownInView,
  type ClinicalBlock,
} from '../../../clinical/clinical-form';
import { DetailFields } from '../DetailFields';
import { HideEmptyClinicalFields } from './read-options';

/**
 * Chế độ xem của các khối (spec B, mục 8.7): theo phân nhóm docs/04, ô trống hiện "—", ô
 * ghi rõ chỉ hiện khi cờ đang bật. Tiêu đề nhóm chỉ hiện khi có từ hai nhóm trở lên.
 */
export function ClinicalDescriptions({ blocks }: { blocks: readonly ClinicalBlock[] }) {
  const hideEmpty = useContext(HideEmptyClinicalFields);
  const sections = clinicalSections(blocks);
  const groups = sections
    .map((section) => {
      const { key, fields, block } = section;
      const items = fields.flatMap((field) => {
        if (!shownInView(field, block)) return [];
        const raw = blockValue(block, field);
        if (hideEmpty && (raw == null || raw === '')) return [];
        const value = formatClinicalValue(field, raw);
        return [{ label: field.label, value, wide: value.length > 60 }];
      });
      return { key, title: CLINICAL_GROUP_LABELS[section.group], items };
    })
    .filter(({ items }) => items.length);
  if (!groups.length) return <p className="dm-panel__note">Chưa nhập dữ liệu.</p>;
  return (
    <div className="dm-clinical-sections">
      {groups.map(({ key, title, items }) => (
        <section
          key={key}
          className={
            items.length > 2 || items.some((item) => item.wide)
              ? 'dm-clinical-group dm-clinical-group--wide'
              : 'dm-clinical-group'
          }
        >
          {sections.length > 1 && <h3 className="dm-clinical-group__title">{title}</h3>}
          <DetailFields items={items} />
        </section>
      ))}
    </div>
  );
}
