// 浏览器端文件下载：把 Blob 交给用户，不经过任何服务端。
// 需求背景：JSON 备份、媒体备份包、题库模板都需要「生成文件并让用户保存」，
// 这里集中实现，避免每个调用点各写一份 anchor 逻辑。
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  // 下载是异步读取，立即 revoke 会中断；1 秒后释放（Chrome 已在下载队列里持有引用）。
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
