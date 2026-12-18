export interface DailyBar {
  key: string;
  /** Nhãn trục ngang (VD "14/12"). */
  label: string;
  /** null: ngày chưa có dữ liệu (cột rỗng viền đứt). */
  value: number | null;
  /** Chú thích đầy đủ khi rê chuột. */
  title: string;
}

/**
 * Biểu đồ cột theo ngày, một chuỗi số liệu (không cần chú giải): cột mảnh bo 4px ở đầu, số ghi ngay trên
 * cột, thang 0…`max` cố định. Ngày chưa có dữ liệu là cột rỗng viền đứt. Bảng số liệu đầy đủ nằm cạnh biểu
 * đồ ở màn dùng nó.
 */
export function DailyBars({
  bars,
  max,
  ariaLabel,
}: {
  bars: DailyBar[];
  max: number;
  ariaLabel: string;
}) {
  return (
    <figure className="dm-dailybars" aria-label={ariaLabel}>
      <div className="dm-dailybars__plot">
        {bars.map((bar) => (
          <div key={bar.key} className="dm-dailybars__col" title={bar.title}>
            {bar.value === null ? (
              <div className="dm-dailybars__missing" />
            ) : (
              <>
                <span className="dm-dailybars__value num">{bar.value}</span>
                <div
                  className="dm-dailybars__bar"
                  style={{ height: `${(Math.min(bar.value, max) / max) * 100}%` }}
                />
              </>
            )}
          </div>
        ))}
      </div>
      <div className="dm-dailybars__axis" aria-hidden="true">
        {bars.map((bar) => (
          <span key={bar.key}>{bar.label}</span>
        ))}
      </div>
    </figure>
  );
}
