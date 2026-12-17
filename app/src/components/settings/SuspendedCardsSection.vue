<script setup lang="ts">
// 孤立卡片（从 SettingsView 拆出，PRD 5.3）：词包升级或导入后失效的挂起卡片，
// 由用户选择删除或重新关联。分页 + 单例搜索式对话框（D45）：挂起卡片可能成千上万，
// 禁止为每张卡渲染一个 3,592 项的词条下拉框。
import { Search } from '@element-plus/icons-vue'
import {
  ElButton,
  ElDialog,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElPagination,
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { clampPage, slicePage } from '@/core/paging'
import type { Card } from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import { getPack } from '@/packs/environment-60'
import { studyService } from '@/services/studyService'

const pack = getPack()
const SUSPENDED_PAGE_SIZE = 20
const suspendedCards = ref<Array<{ card: Card; entry: Entry | undefined }>>([])
const suspendedPage = ref(1)
const suspendedError = ref('')
const suspendedPageItems = computed(() =>
  slicePage(suspendedCards.value, suspendedPage.value, SUSPENDED_PAGE_SIZE),
)

// 重新关联对话框（D45）：候选改为「输入关键词 → 最多 50 条结果」的搜索式选择。
const reassignVisible = ref(false)
const reassignOldId = ref('')
const reassignTarget = ref('')
const reassignQuery = ref('')
const reassignLoading = ref(false)
/** 已被卡片占用的词条（打开时一次全表读取，关联成功后失效重算）。 */
const reassignOccupied = ref<Set<string>>(new Set())

onMounted(loadSuspendedCards)

async function loadSuspendedCards(): Promise<void> {
  suspendedCards.value = await studyService.listSuspendedCards()
  // 删除/合并后当前页可能越界，收敛到最后一页。
  suspendedPage.value = clampPage(suspendedPage.value, suspendedCards.value.length, SUSPENDED_PAGE_SIZE)
}

/** 打开重新关联对话框：只为已占用集合做一次全表读取，不预先把整本词包塞进选择器。 */
async function openReassign(oldEntryId: string): Promise<void> {
  suspendedError.value = ''
  reassignOldId.value = oldEntryId
  reassignTarget.value = ''
  reassignQuery.value = ''
  reassignVisible.value = true
  if (reassignOccupied.value.size > 0) return
  reassignLoading.value = true
  try {
    reassignOccupied.value = await studyService.getOccupiedEntryIds()
  } catch (error) {
    suspendedError.value = error instanceof Error ? error.message : '候选词条加载失败'
    reassignVisible.value = false
  } finally {
    reassignLoading.value = false
  }
}

/** 搜索结果：未被占用的词条，按单词或中文释义包含关键词匹配，最多 50 条。 */
const reassignResults = computed(() => {
  const keyword = reassignQuery.value.trim().toLowerCase()
  if (keyword === '') return []
  const results: Array<{ id: string; lemma: string; meaningZh: string }> = []
  for (const candidate of pack.entries) {
    if (reassignOccupied.value.has(candidate.id)) continue
    if (!candidate.lemma.toLowerCase().includes(keyword) && !candidate.meaningZh.includes(keyword)) continue
    results.push({ id: candidate.id, lemma: candidate.lemma, meaningZh: candidate.meaningZh })
    if (results.length >= 50) break
  }
  return results
})

async function confirmReassign(): Promise<void> {
  if (!reassignTarget.value) return
  const oldEntryId = reassignOldId.value
  const newEntryId = reassignTarget.value
  try {
    await ElMessageBox.confirm(
      `把挂起卡片 ${oldEntryId} 重新关联到 ${newEntryId}？旧卡片的 SRS 进度不迁移。`,
      '重新关联',
      { type: 'warning', confirmButtonText: '确认关联', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await studyService.reassociateSuspendedCard(oldEntryId, newEntryId)
    reassignVisible.value = false
    // 目标词条已被新卡占用，下次打开需重新计算。
    reassignOccupied.value = new Set()
    await loadSuspendedCards()
    ElMessage.success('已重新关联')
  } catch (error) {
    suspendedError.value = error instanceof Error ? error.message : String(error)
  }
}

async function onResumeSuspended(entryId: string): Promise<void> {
  suspendedError.value = ''
  try {
    await studyService.resumeSuspendedCard(entryId)
    await loadSuspendedCards()
    ElMessage.success('已恢复学习')
  } catch (error) {
    suspendedError.value = error instanceof Error ? error.message : String(error)
  }
}

async function onDeleteSuspended(card: Card): Promise<void> {
  suspendedError.value = ''
  try {
    await ElMessageBox.confirm(`删除该挂起卡片（${card.entryId}）？其复习日志会作为历史保留。`, '删除挂起卡片', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await studyService.deleteSuspendedCard(card.entryId)
    await loadSuspendedCards()
    ElMessage.success('已删除挂起卡片')
  } catch (error) {
    suspendedError.value = error instanceof Error ? error.message : String(error)
  }
}

// 数据导入 / 文件夹恢复 / 清空后由父页触发重载。
defineExpose({ reload: loadSuspendedCards })
</script>

<template>
  <section v-if="suspendedCards.length" class="rounded-card border border-border bg-surface p-5">
    <h2 class="mb-1 text-base font-semibold">孤立卡片（{{ suspendedCards.length }}）</h2>
    <p class="mb-4 text-sm text-muted">
      这些卡片引用的词条已不在当前词包中。删除或重新关联由你决定，复习日志不会被静默丢弃。
    </p>
    <ul class="space-y-3">
      <li
        v-for="item in suspendedPageItems"
        :key="item.card.entryId"
        class="flex flex-wrap items-center gap-3 rounded-control border border-border bg-surface-muted p-3 text-sm"
      >
        <span class="font-semibold text-text">
          {{ item.entry ? item.entry.lemma : item.card.entryId }}
          <span v-if="!item.entry" class="ml-1 font-normal text-warn">词条已失效</span>
        </span>
        <span v-if="item.entry" class="text-muted">{{ item.entry.meaningZh }}</span>

        <span class="ml-auto flex flex-wrap items-center gap-2">
          <el-button v-if="item.entry" size="small" @click="onResumeSuspended(item.card.entryId)">
            恢复学习
          </el-button>
          <el-button size="small" @click="openReassign(item.card.entryId)">重新关联</el-button>
          <el-button size="small" type="danger" plain @click="onDeleteSuspended(item.card)">删除</el-button>
        </span>
      </li>
    </ul>
    <el-pagination
      v-if="suspendedCards.length > SUSPENDED_PAGE_SIZE"
      v-model:current-page="suspendedPage"
      class="mt-4 justify-center"
      :page-size="SUSPENDED_PAGE_SIZE"
      :total="suspendedCards.length"
      layout="prev, pager, next"
      background
    />
    <p v-if="suspendedError" class="mt-3 text-sm text-danger">{{ suspendedError }}</p>

    <!-- 重新关联对话框：搜索式选择，渲染量与词库规模无关（D45） -->
    <el-dialog v-model="reassignVisible" title="重新关联挂起卡片" width="520px">
      <div class="flex flex-col gap-3 text-sm">
        <p class="text-muted">把挂起卡片 <strong class="text-text">{{ reassignOldId }}</strong> 重新关联到：</p>
        <el-input
          v-model="reassignQuery"
          :prefix-icon="Search"
          clearable
          placeholder="输入单词或中文释义搜索"
          aria-label="搜索目标词条"
        />
        <p v-if="reassignLoading" class="text-xs text-muted">正在加载候选词条…</p>
        <p v-else-if="reassignQuery.trim() && reassignResults.length === 0" class="text-xs text-muted">
          没有匹配且尚未被占用的词条。
        </p>
        <ul
          v-if="reassignResults.length > 0"
          class="max-h-64 divide-y divide-divider overflow-y-auto rounded-control border border-border"
        >
          <li v-for="item in reassignResults" :key="item.id">
            <button
              type="button"
              class="flex w-full items-baseline gap-2 px-3 py-2 text-left transition-colors duration-200 hover:bg-surface-muted"
              :class="item.id === reassignTarget ? 'bg-primary-soft text-primary' : 'text-text'"
              @click="reassignTarget = item.id"
            >
              <strong>{{ item.lemma }}</strong>
              <span class="truncate text-xs text-muted">{{ item.meaningZh }}</span>
            </button>
          </li>
        </ul>
        <p v-if="reassignTarget" class="text-xs text-success">已选择：{{ reassignTarget }}</p>
        <p class="text-xs text-muted">只列出尚未被其他卡片占用的词条；旧卡片的 SRS 进度不迁移。</p>
      </div>
      <template #footer>
        <el-button @click="reassignVisible = false">取消</el-button>
        <el-button type="primary" :disabled="!reassignTarget" @click="confirmReassign">确认关联</el-button>
      </template>
    </el-dialog>
  </section>
</template>
