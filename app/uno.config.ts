import { defineConfig, presetWind3 } from 'unocss'

// Picto 全局原子样式配置。
// 颜色一律映射到 main.css 里的语义 CSS 变量，业务组件不写死色值（general-agents 10.1）；
// dark 通过 <html class="dark"> 切换，浅色/深色两套主题必须同时可用（general-agents 10.2）。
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
    },
    colors: {
      bg: 'var(--c-bg)',
      surface: 'var(--c-surface)',
      'surface-muted': 'var(--c-surface-muted)',
      border: 'var(--c-border)',
      text: 'var(--c-text)',
      muted: 'var(--c-text-muted)',
      primary: 'var(--c-primary)',
      'primary-hover': 'var(--c-primary-hover)',
      'primary-soft': 'var(--c-primary-soft)',
      'primary-fill': 'var(--c-primary-fill)',
      'primary-fill-hover': 'var(--c-primary-fill-hover)',
      'on-primary': 'var(--c-on-primary)',
      danger: 'var(--c-danger)',
      'danger-soft': 'var(--c-danger-soft)',
      warn: 'var(--c-warn)',
      'warn-soft': 'var(--c-warn-soft)',
      success: 'var(--c-success)',
      'success-soft': 'var(--c-success-soft)',
      'success-fill': 'var(--c-success-fill)',
      'on-success': 'var(--c-on-success)',
      info: 'var(--c-info)',
      'info-soft': 'var(--c-info-soft)',
    },
    // 统一原子圆角：控件 / 卡片 / 胶囊，与 main.css 设计令牌一一对应。
    borderRadius: {
      control: 'var(--radius-control)',
      card: 'var(--radius-card)',
      pill: 'var(--radius-pill)',
    },
    // 统一卡片语言：圆角 2xl + 语义阴影，替代各页面手写 shadow。
    boxShadow: {
      card: 'var(--shadow-sm)',
      pop: 'var(--shadow-md)',
      float: 'var(--shadow-lg)',
    },
  },
})
