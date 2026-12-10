<script setup lang="ts">
// 词包加载失败页（D44）：由路由守卫在 ensurePack() 失败时转入。本页不读取任何词包数据，
// 保证词包缺失或损坏时不白屏，并给出可见的原因与重试出口（general-agents 10.8）。
import { ElButton, ElResult } from 'element-plus'
import { useRoute } from 'vue-router'

const route = useRoute()
const message = typeof route.query.message === 'string' && route.query.message ? route.query.message : '未知错误'

function reload(): void {
  window.location.reload()
}
</script>

<template>
  <el-result icon="error" title="词包加载失败" :sub-title="message">
    <template #extra>
      <p class="mb-4 max-w-md text-sm text-muted">
        词包文件缺失或损坏时无法进入学习功能。请点击下方按钮重试；仍然失败请重新安装 Picto。
      </p>
      <el-button type="primary" @click="reload">重新加载</el-button>
    </template>
  </el-result>
</template>
