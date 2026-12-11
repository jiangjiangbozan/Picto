import { fileURLToPath } from 'node:url'
import { mergeConfig, defineConfig, configDefaults } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      // jsdom 29 在 opaque origin（about:blank）下不提供 localStorage；
      // 固定回环 origin，确保 Node 22/26 下存储相关测试行为一致。
      environmentOptions: {
        jsdom: {
          url: 'http://localhost/',
        },
      },
      exclude: [...configDefaults.exclude, 'e2e/**'],
      root: fileURLToPath(new URL('./', import.meta.url)),
      // 全量词包校验（3592 词逐条断言）在慢盘高负载下会偶发超过默认 5 秒，
      // 统一放宽到 15 秒：真实超时（死循环、等待外设）远高于此，不影响缺陷暴露。
      testTimeout: 15_000,
      setupFiles: ['./src/test/setup.ts'],
    },
  }),
)
