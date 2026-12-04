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

// 首屏挂载前先应用主题偏好，避免深色用户闪一下浅色背景。
initTheme()

const app = createApp(App)

app.use(createPinia())
app.use(router)

app.mount('#app')
