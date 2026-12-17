import { defineConfig, presetWind3 } from 'unocss'

// Picto 全局原子样式配置。
// 颜色一律映射到 main.css 里的语义 CSS 变量，业务组件不写死色值（general-agents 10.1）；
// dark 通过 <html class="dark"> 切换，浅色/深色两套主题必须同时可用（general-agents 10.2）。
/**
 * 让基于 CSS 变量的语义色支持 UnoCSS 透明度修饰符（如 bg-warn/10）。
 * 直接写 `var(--c-x)` 时修饰符会被静默丢弃、渲染成实色；加入 <alpha-value>
 * 占位符后 UnoCSS 会把 /10 解析为 0.1，color-mix 输出 10% 透明度。
 * 不带修饰符时 alpha=1（100%），与原来的实色完全一致。
 */
const alpha = (token: string): string =>
  `color-mix(in srgb, var(${token}) calc(<alpha-value> * 100%), transparent)`

export default defineConfig({
  presets: [presetWind3({ dark: 'class' })],
  // 全站原子组件快捷类：统一卡片/标题/辅助文字，避免各页手写重复组合。
  shortcuts: {
    'ui-panel': 'rounded-card border border-border bg-surface',
    'ui-panel-pad': 'ui-panel p-5',
    'ui-title': 'text-base font-semibold text-text',
    'ui-subtle': 'text-xs text-muted',
  },
  theme: {
    fontFamily: {
      ielts: 'var(--font-ielts)',
      display: 'var(--font-display)',
      body: 'var(--font-body)',
      mono: 'var(--font-mono)',
    },
    colors: {
      bg: alpha('--c-bg'),
      surface: alpha('--c-surface'),
      'surface-muted': alpha('--c-surface-muted'),
      border: alpha('--c-border'),
      divider: alpha('--c-divider'),
      text: alpha('--c-text'),
      muted: alpha('--c-text-muted'),
      faint: alpha('--c-text-faint'),
      primary: alpha('--c-primary'),
      'primary-hover': alpha('--c-primary-hover'),
      'primary-soft': alpha('--c-primary-soft'),
      'primary-fill': alpha('--c-primary-fill'),
      'primary-fill-hover': alpha('--c-primary-fill-hover'),
      'on-primary': alpha('--c-on-primary'),
      danger: alpha('--c-danger'),
      'danger-soft': alpha('--c-danger-soft'),
      'danger-fill': alpha('--c-danger-fill'),
      'on-danger': alpha('--c-on-danger'),
      warn: alpha('--c-warn'),
      'warn-soft': alpha('--c-warn-soft'),
      success: alpha('--c-success'),
      'success-soft': alpha('--c-success-soft'),
      'success-fill': alpha('--c-success-fill'),
      'on-success': alpha('--c-on-success'),
      info: alpha('--c-info'),
      'info-soft': alpha('--c-info-soft'),
      // 东方辅助色：朱砂（印章/强调）、金棕、玉、湖——低饱和，与插画调色板同源。
      cinnabar: alpha('--c-cinnabar'),
      'cinnabar-soft': alpha('--c-cinnabar-soft'),
      ochre: alpha('--c-ochre'),
      'ochre-soft': alpha('--c-ochre-soft'),
      jade: alpha('--c-jade'),
      'jade-soft': alpha('--c-jade-soft'),
      lake: alpha('--c-lake'),
      'lake-soft': alpha('--c-lake-soft'),
    },
    // 统一原子圆角：微小/控件/卡片/面板/展示/胶囊，与 main.css 设计令牌一一对应。
    borderRadius: {
      xs: 'var(--radius-xs)',
      control: 'var(--radius-control)',
      card: 'var(--radius-card)',
      panel: 'var(--radius-panel)',
      display: 'var(--radius-display)',
      pill: 'var(--radius-pill)',
    },
    // 统一卡片语言：语义阴影（含纸面 inset 高光由 main.css 的 --shadow-inset 提供）。
    boxShadow: {
      card: 'var(--shadow-sm)',
      pop: 'var(--shadow-md)',
      float: 'var(--shadow-lg)',
    },
  },
})
