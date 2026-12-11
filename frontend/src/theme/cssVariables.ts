import { colors } from './colors';

/** camelCase -> kebab-case: primaryHover -> primary-hover */
function toKebabCase(name: string): string {
  return name.replace(/[A-Z]/g, (chu) => `-${chu.toLowerCase()}`);
}

/**
 * Gắn toàn bộ `colors` lên <html> dưới dạng biến CSS `--color-<ten>`.
 * Gọi một lần trong main.tsx trước khi render, nhờ vậy file .css chỉ cần
 * `var(--color-primary)` mà màu vẫn chỉ khai báo một chỗ trong colors.ts.
 */
export function applyColorCssVariables(): void {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(colors)) {
    root.style.setProperty(`--color-${toKebabCase(name)}`, value);
  }
}
