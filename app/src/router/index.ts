import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '@/views/HomeView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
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
  ],
})

export default router
