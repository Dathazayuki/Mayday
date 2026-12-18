/** Logo DrMayDay: ô bo góc màu thương hiệu có dấu cộng y tế, kèm chữ "DrMayDay" (tuỳ chọn). */
export function BrandMark({
  withText = true,
  tone = 'default',
  className,
}: {
  withText?: boolean;
  /** `light`: đặt trên nền thương hiệu (chữ trắng, ô logo trong mờ). */
  tone?: 'default' | 'light';
  className?: string;
}) {
  const classes = ['dm-logo', tone === 'light' && 'dm-logo--light', className]
    .filter(Boolean)
    .join(' ');
  return (
    <span className={classes}>
      <span className="dm-logo__mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round">
          <path d="M12 5.5v13M5.5 12h13" strokeWidth="2.8" />
        </svg>
      </span>
      {withText && (
        <span className="dm-logo__text">
          Dr<span>MayDay</span>
        </span>
      )}
    </span>
  );
}
