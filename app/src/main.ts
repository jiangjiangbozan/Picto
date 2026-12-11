// Element Plus 组件库（general-agents 17 章：Vue 用 Element Plus 控样式）。
// 手动按需引入组件（脚本里显式 import），样式全量引入一次；深色 css-vars 由 <html class="dark"> 驱动。
import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import 'virtual:uno.css'
import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { initTheme } from './utils/theme'
import { initThemePalette } from './utils/themePalette'
import { warmupSpeechVoices } from './utils/speech'
import { runWhenIdle } from './utils/idle'
import { storageService } from './services/storageService'

// 首屏挂载前先应用主题偏好与主题色，避免深色用户闪一下浅色背景。
initTheme()
initThemePalette()
// 语音列表异步加载：应用启动时预热，避免首次点击发音时 voices 仍为空而无声。
warmupSpeechVoices()

const app = createApp(App)

app.use(createPinia())
app.use(router)

app.mount('#app')

// 内联启动屏交接到 Vue 覆盖层：挂载完成即移除，绝不与 BootOverlay 同时可见。
// （此前做 220ms 淡出，慢网下两层品牌字叠在一起，已实测确认。）
document.getElementById('boot-splash')?.remove()

// 数据安全兜底：空闲时申请持久化存储，降低磁盘紧张时浏览器自动回收 IndexedDB 的风险。
// 幂等且失败不阻断；与文件夹自动备份、JSON 导出共同构成三层兜底。
runWhenIdle(() => {
  void storageService.ensurePersistence()
}, 4000)

// D51：生产构建才注册离线 shell。开发服务器下注册会把热更新产物缓存住，
// 且 Vite 的模块图与构建产物不同源，缓存没有意义。
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      // 不以静默降级掩盖：注册失败会写进控制台，功能本身不依赖 SW，页面照常可用。
      console.warn('离线缓存未启用：', error)
    })
  })
}
