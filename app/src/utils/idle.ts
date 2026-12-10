// 空闲调度：把种子导入、目录预热、存储估算等非首屏必需的工作挪到浏览器空闲时。
// 页面隐藏或主线程忙时 requestIdleCallback 会推迟，超时参数保证最终一定执行。
export function runWhenIdle(task: () => void, timeout = 2000): void {
  const idle = (window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
  }).requestIdleCallback
  if (typeof idle === 'function') idle(task, { timeout })
  else window.setTimeout(task, 200)
}
