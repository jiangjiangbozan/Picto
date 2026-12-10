import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import UnoCSS from 'unocss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    UnoCSS(),
    vue(),
    vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    // 首屏入口只留应用外壳与路由表，第三方库按领域拆成可长期缓存的 vendor chunk。
    // Element Plus 不整包成组：它被首页与各懒加载页共用，强行合并会把只属于
    // 懒加载页的组件也拉进首屏；交给路由级 import() 自然分片。
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-vue',
              test: /node_modules[\\/](?:@vue|vue|vue-router|pinia)[\\/]/,
            },
            {
              name: 'vendor-db',
              test: /node_modules[\\/]dexie[\\/]/,
            },
          ],
        },
      },
    },
  },
})
