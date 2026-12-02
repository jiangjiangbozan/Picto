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
