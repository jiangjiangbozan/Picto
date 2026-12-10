// Picto 离线 shell（D51）：让已加载过的页面在断网时仍能打开，并支持「安装到桌面」。
// 只缓存应用外壳与已访问过的同源静态资源；词包 JSON、套题 JSON 与配图按需缓存，
// 不预缓存整包（3.6k 配图约 66MB，预缓存会让首次安装卡住并占满配额）。
// 版本号必须随外壳变化手工递增，否则用户会继续命中旧 index.html。
const CACHE_NAME = 'picto-shell-v2'
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icons/icon-180.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

/** 缓存优先：命中直接返回，未命中再取网络并把成功响应写回缓存。 */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME)
  const hit = await cache.match(request)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // 导航请求走网络优先：保证更新能生效；离线时回退到缓存的 index.html。
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/index.html')))
    return
  }

  // 构建产物（JS/CSS chunk、词包 JSON、配图）都在 /assets/ 下且带内容哈希，可长期缓存。
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request))
  }
})
