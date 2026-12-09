import type { ThemeConfig } from 'antd';
import { colors } from './colors';

/**
 * Theme truyền cho <ConfigProvider theme={antdTheme}> ở main.tsx.
 * Nhờ đó mọi component Ant Design (Button, Table, Tag, Alert...) tự lấy màu
 * từ `colors` mà không cần sửa từng nơi.
 */
export const antdTheme: ThemeConfig = {
  token: {
    colorPrimary: colors.primary,
    colorPrimaryHover: colors.primaryHover,
    colorPrimaryActive: colors.primaryActive,

    colorSuccess: colors.success,
    colorWarning: colors.warning,
    colorError: colors.error,
    colorInfo: colors.info,

    colorBgLayout: colors.bgLayout,
    colorBgContainer: colors.bgContainer,
    colorBgElevated: colors.bgElevated,

    colorText: colors.textPrimary,
    colorTextSecondary: colors.textSecondary,
    colorTextTertiary: colors.textTertiary,
    colorTextDisabled: colors.textDisabled,

    colorBorder: colors.border,
    colorBorderSecondary: colors.borderSplit,

    borderRadius: 6,
  },
};
