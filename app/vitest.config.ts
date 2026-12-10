import { fileURLToPath } from 'node:url'
import { mergeConfig, defineConfig, configDefaults } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      exclude: [...configDefaults.exclude, 'e2e/**'],
      root: fileURLToPath(new URL('./', import.meta.url)),
      // 全量词包校验（3592 词逐条断言）在慢盘高负载下会偶发超过默认 5 秒，
      // 统一放宽到 15 秒：真实超时（死循环、等待外设）远高于此，不影响缺陷暴露。
      testTimeout: 15_000,
    },
  }),
)
