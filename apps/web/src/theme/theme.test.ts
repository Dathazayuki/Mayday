import { palette } from '@drmayday/shared';
import { appTheme } from './antd-theme';
import { cssVariables, cssVariablesBlock, injectCssVariables } from './css-variables';
import { colors, fonts, gradients, radius, shadows } from './tokens';

describe('theme', () => {
  afterEach(() => {
    document.head.querySelector('style[data-dm="tokens"]')?.remove();
  });

  it('màu Web kế thừa màu thương hiệu và dùng màu chữ đậm hơn', () => {
    expect(colors.onBrand).toBe(palette.onBrand);
    expect(colors.primary).toBe('#076B68');
    expect(gradients.brand).toBe('linear-gradient(120deg, #0A5F5B 0%, #0C7C77 55%, #1A9E92 100%)');
  });

  it('theme antd lấy màu, phông, bo góc từ tokens', () => {
    expect(appTheme.token).toMatchObject({
      colorPrimary: colors.primary,
      colorPrimaryHover: colors.primaryHover,
      colorBgLayout: colors.bg,
      colorText: colors.ink,
      colorTextTertiary: colors.ink3,
      colorBorder: colors.line,
      fontFamily: fonts.sans,
      fontSize: 16,
      borderRadius: 7,
      borderRadiusSM: 5,
      borderRadiusLG: 11,
      controlHeight: 38,
    });
    expect(appTheme.components?.Table).toMatchObject({
      headerBg: colors.tableHead,
      headerColor: colors.ink2,
      headerSplitColor: 'transparent',
      rowHoverBg: colors.rowHover,
      rowSelectedBg: colors.primaryWeak,
      cellPaddingBlock: 10,
      cellPaddingInline: 14,
    });
    expect(appTheme.components?.Button).toMatchObject({ fontWeight: 600, defaultShadow: 'none' });
    expect(appTheme.components?.Tabs).toMatchObject({ inkBarColor: colors.primary });
    expect(appTheme.components?.Modal).toMatchObject({
      borderRadiusLG: radius.lg,
      titleFontSize: 20,
      boxShadow: shadows.pop,
    });
  });

  it('sinh biến CSS --dm-* cho mọi token', () => {
    const vars = cssVariables();
    expect(vars['--dm-primary']).toBe(colors.primary);
    expect(vars['--dm-primary-weak']).toBe(colors.primaryWeak);
    expect(vars['--dm-ink2']).toBe(colors.ink2);
    expect(vars['--dm-row-hover']).toBe(colors.rowHover);
    expect(vars['--dm-font-num']).toBe(fonts.num);
    expect(vars['--dm-radius-md']).toBe('11px');
    expect(vars['--dm-shadow-soft']).toBe(shadows.soft);
    expect(vars['--dm-gradient-brand']).toBe(gradients.brand);
    expect(Object.keys(vars)).toHaveLength(
      Object.keys(colors).length +
        Object.keys(fonts).length +
        Object.keys(radius).length +
        Object.keys(shadows).length +
        Object.keys(gradients).length,
    );
    expect(cssVariablesBlock()).toMatch(/^:root \{\n {2}--dm-primary: #076B68;\n/);
  });

  it('gắn khối biến CSS vào <head> đúng một lần', () => {
    injectCssVariables(document);
    injectCssVariables(document);
    const styles = document.head.querySelectorAll('style[data-dm="tokens"]');
    expect(styles).toHaveLength(1);
    expect(styles[0]?.textContent).toContain(`--dm-bg: ${colors.bg};`);
  });
});
