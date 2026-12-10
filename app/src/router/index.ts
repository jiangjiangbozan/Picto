import { createRouter, createWebHistory } from 'vue-router'
import {
  abortBoot,
  finishBoot,
  markPackLoading,
  markPackReady,
  markRouteReady,
} from '@/composables/useBootProgress'
import { ensurePack } from '@/packs/environment-60'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      // 首页同步 import 会把首页用到的 Element Plus 组件（日期选择、统计卡等）
      // 全塞进入口包；改为路由级懒加载后入口只保留外壳与路由表。
      component: () => import('@/views/HomeView.vue'),
    },
    {
      path: '/study',
      name: 'study',
      // 学习页独立分包，进入时按需加载。
      component: () => import('@/views/StudyView.vue'),
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue'),
    },
    {
      path: '/migrate',
      name: 'migrate',
      meta: { needsPack: false },
      // 设备迁移向导：只依赖备份/媒体服务与表计数，不需要词条目录。
      component: () => import('@/views/MigrateView.vue'),
    },
    {
      path: '/synonym',
      name: 'synonym',
      meta: { needsPack: false },
      // 同义替换训练：独立替换词包按需加载（ensureSynonymPack），不依赖主词包。
      component: () => import('@/views/SynonymView.vue'),
    },
    {
      path: '/speaking',
      name: 'speaking',
      meta: { needsPack: false },
      // 口语独立练习：话题卡按需加载（ensureSpeakingPack），录音只存本机。
      component: () => import('@/views/SpeakingView.vue'),
    },
    {
      path: '/dictation',
      name: 'dictation',
      component: () => import('@/views/DictationView.vue'),
    },
    {
      path: '/notebook',
      name: 'notebook',
      component: () => import('@/views/NotebookView.vue'),
    },
    {
      path: '/words',
      name: 'words',
      component: () => import('@/views/WordsView.vue'),
    },
    {
      path: '/word/:id',
      name: 'word-detail',
      component: () => import('@/views/WordDetailView.vue'),
    },
    {
      path: '/recall',
      name: 'recall',
      component: () => import('@/views/RecallView.vue'),
    },
    {
      path: '/stats',
      name: 'stats',
      component: () => import('@/views/StatsView.vue'),
    },
    {
      path: '/review',
      name: 'review',
      component: () => import('@/views/ReviewView.vue'),
    },
    {
      path: '/history',
      name: 'history',
      component: () => import('@/views/HistoryView.vue'),
    },
    {
      path: '/typing',
      name: 'typing',
      component: () => import('@/views/TypingView.vue'),
    },
    {
      path: '/typing/word',
      name: 'typing-word',
      component: () => import('@/views/TypingWordView.vue'),
    },
    {
      path: '/typing/article',
      name: 'typing-article',
      component: () => import('@/views/TypingArticleView.vue'),
    },
    {
      path: '/exam',
      name: 'exam',
      meta: { needsPack: false },
      // 机考模拟三页均独立分包：列表页轻量，作答页才按需加载套题 JSON。
      component: () => import('@/views/ExamListView.vue'),
    },
    {
      path: '/exam/run/:paperId',
      name: 'exam-run',
      meta: { needsPack: false },
      component: () => import('@/views/ExamRunView.vue'),
      props: true,
    },
    {
      path: '/exam/report/:attemptId',
      name: 'exam-report',
      meta: { needsPack: false },
      component: () => import('@/views/ExamReportView.vue'),
      props: true,
    },
    {
      path: '/exam/wrong',
      name: 'exam-wrong',
      meta: { needsPack: false },
      // 错题本：从历次成绩单快照里汇总错题，生成错题重练卷。
      component: () => import('@/views/ExamWrongView.vue'),
    },
    {
      path: '/mistakes',
      name: 'mistakes',
      meta: { needsPack: false },
      // 跨模块错题入口：只汇总已有模块的计数，不合并判分口径。
      component: () => import('@/views/MistakeHubView.vue'),
    },
    {
      path: '/exam/trend',
      name: 'exam-trend',
      meta: { needsPack: false },
      // 成绩趋势：band 折线、分项变化与题型正确率。
      component: () => import('@/views/ExamTrendView.vue'),
    },
    {
      path: '/exam/listen/:paperId',
      name: 'exam-listen',
      meta: { needsPack: false },
      // 句级精听：逐句播放与听写。
      component: () => import('@/views/ListeningDictationView.vue'),
      props: true,
    },
    {
      path: '/library',
      name: 'library',
      meta: { needsPack: false },
      // 资料库：真题/解析 PDF 与听力音频的本地导入、浏览与播放。
      component: () => import('@/views/LibraryView.vue'),
    },
    {
      path: '/library/read/:id',
      name: 'library-read',
      meta: { needsPack: false },
      component: () => import('@/views/PdfReaderView.vue'),
      props: true,
    },
    {
      path: '/boot-error',
      name: 'boot-error',
      // 词包加载失败的兜底页：不依赖词包数据，保证不白屏且有重试出口。
      component: () => import('@/views/BootErrorView.vue'),
    },
  ],
})

// 词包按需加载（D44）：22 章词条不再打进首屏 JS，首次进入需要词条的路由前加载并校验，
// 之后各页面继续同步读取。加载失败不白屏：转到可见的错误页并保留重试入口。
// D50：机考与资料库只依赖自己的套题/资料数据，标 needsPack:false 后不再等 22 章词包；
// 这些页面里真正要用词条的动作（取词、错题入生词本）在动作内显式 await ensurePack()。
router.beforeEach(async (to) => {
  if (to.name === 'boot-error') return true
  if (to.meta.needsPack === false) {
    markRouteReady()
    return true
  }
  markPackLoading()
  try {
    await ensurePack()
    markPackReady()
    return true
  } catch (error) {
    abortBoot()
    return {
      name: 'boot-error',
      query: { message: error instanceof Error ? error.message : String(error) },
    }
  }
})

// 首帧路由确认后收起启动层；页面自身的骨架继续承接数据加载。
router.afterEach(() => {
  markRouteReady()
  window.requestAnimationFrame(finishBoot)
})

export default router
