<script setup lang="ts">
// 同义替换训练页（P1）：雅思听力/阅读命题几乎不照抄原文，而是把原文表达替换成同义表达。
// 流程：配置题量 → 逐题四选一（选后立即判分反馈）→ 结果页（本轮正确率 + 累计统计 + 错题回看）。
// 数据为原创整理的替换组（packs/synonyms），判分与记录走 core/synonym + synonymService，
// 独立于 SRS 与机考成绩。
import { ElButton, ElCheckbox, ElDialog, ElInput, ElMessage, ElMessageBox, ElRadioButton, ElRadioGroup, ElTag, ElUpload } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  addSynonymToIndex,
  buildSynonymIndex,
  buildSynonymQuestions,
  findSynonymDuplicate,
  findSynonymDuplicateInIndex,
  isSynonymAnswerCorrect,
  type SynonymDuplicateMatch,
  type SynonymQuestion,
} from '@/core/synonym'
import {
  parseSynonymSheet,
  SYNONYM_SHEET_GUIDE,
  SYNONYM_SHEET_HEADERS,
  SYNONYM_SHEET_SAMPLE,
  toCustomInputs,
  type SynonymSheetRow,
} from '@/core/synonymSheet'
import { findSynonymGroup, ensureSynonymPack, getSynonymGroups } from '@/packs/synonyms'
import { validateOneSynonymGroup } from '@/packs/synonyms/parse'
import { synonymService, type SynonymStats } from '@/services/synonymService'
import { notebookService } from '@/services/notebookService'
import SynonymHistoryDialog from '@/components/synonym/SynonymHistoryDialog.vue'
import { downloadBlob } from '@/utils/download'
import type { SynonymCustomGroup, SynonymGroup } from '@/models/synonym'

/** 自制替换组表单（空模板）；distractors 拆成三个字段便于逐个填写。 */
interface CustomForm {
  prompt: string
  answer: string
  distractor1: string
  distractor2: string
  distractor3: string
  meaningZh: string
  sentence: string
}

function emptyCustomForm(): CustomForm {
  return { prompt: '', answer: '', distractor1: '', distractor2: '', distractor3: '', meaningZh: '', sentence: '' }
}

type Stage = 'loading' | 'config' | 'quiz' | 'result'

const stage = ref<Stage>('loading')
const loadError = ref('')
/** 静态替换组是否已加载完成：未完成时不能同步调用 getSynonymGroups()（会抛错导致整页 render 崩溃）。 */
const packReady = ref(false)
const questions = ref<SynonymQuestion[]>([])
const current = ref(0)
const chosen = ref<string | null>(null)
const answered = ref<{ question: SynonymQuestion; chosen: string; correct: boolean }[]>([])
const stats = ref<SynonymStats | null>(null)
const roundSize = ref(10)
const submitting = ref(false)

const question = computed(() => questions.value[current.value] ?? null)
const isLast = computed(() => current.value >= questions.value.length - 1)
const roundCorrect = computed(() => answered.value.filter((item) => item.correct).length)
const wrongItems = computed(() => answered.value.filter((item) => !item.correct))
const lastResult = computed(() => answered.value[answered.value.length - 1] ?? null)

onMounted(async () => {
  try {
    await ensureSynonymPack()
    packReady.value = true
    await refreshCustomGroups()
    stats.value = await synonymService.getStats()
    stage.value = 'config'
  } catch (error: unknown) {
    loadError.value = error instanceof Error ? error.message : '同义替换词包加载失败'
  }
})

// ---- 自制替换组（P4）：用户自己整理的替换对存 Dexie，出题时与静态 120 组合并 ----
const customGroups = ref<SynonymCustomGroup[]>([])
const customDialogVisible = ref(false)
const customForm = ref<CustomForm>(emptyCustomForm())
const editingCustomId = ref('')
const customError = ref('')
const historyVisible = ref(false)
// 批量导入（P5）：解析结果先预览确认再落库；逐行失败不中断整批。
const importPreview = ref<SynonymSheetRow[] | null>(null)
const importSkipped = ref<Array<{ row: number; reason: string }>>([])
const importBusy = ref(false)
/** 默认跳过重复；勾选后保留同一 prompt 的不同替换，仅在用户明确需要变体时使用。 */
const keepImportDuplicates = ref(false)

/** 预览阶段就标出重复行：与已有静态/自制组或本批次前面的行同 prompt 即算重复。 */
const importDuplicates = computed<Array<{ row: number; match: SynonymDuplicateMatch }>>(() => {
  if (!importPreview.value || importPreview.value.length === 0) return []
  const index = buildSynonymIndex(allQuestionGroups())
  const duplicates: Array<{ row: number; match: SynonymDuplicateMatch }> = []
  for (const row of importPreview.value ?? []) {
    const match = findSynonymDuplicateInIndex(row, index)
    if (match) {
      duplicates.push({ row: row.row, match })
      continue
    }
    addSynonymToIndex(index, {
      id: `preview-${row.row}`,
      prompt: row.prompt,
      answer: row.answer,
      distractors: row.distractors,
      meaningZh: row.meaningZh,
      sentence: row.sentence,
    })
  }
  return duplicates
})

async function refreshCustomGroups(): Promise<void> {
  customGroups.value = await synonymService.listCustom()
}

function openCustomDialog(): void {
  editingCustomId.value = ''
  customForm.value = emptyCustomForm()
  customError.value = ''
  customDialogVisible.value = true
}

/** 编辑入口：回填当前值，保存时保留 id/createdAt，只更新内容和 updatedAt。 */
function openEditCustom(group: SynonymCustomGroup): void {
  editingCustomId.value = group.id
  customForm.value = {
    prompt: group.prompt,
    answer: group.answer,
    distractor1: group.distractors[0],
    distractor2: group.distractors[1],
    distractor3: group.distractors[2],
    meaningZh: group.meaningZh,
    sentence: group.sentence,
  }
  customError.value = ''
  customDialogVisible.value = true
}

/** 保存自制组：先走与静态词包完全相同的单条校验口径，再入 Dexie。 */
async function saveCustom(): Promise<void> {
  const form = customForm.value
  try {
    const validated = validateOneSynonymGroup(
      {
        prompt: form.prompt,
        answer: form.answer,
        distractors: [form.distractor1, form.distractor2, form.distractor3],
        meaningZh: form.meaningZh,
        sentence: form.sentence,
      },
      '自制替换组',
    )
    const duplicate = findSynonymDuplicate(
      validated,
      allQuestionGroups().filter((group) => group.id !== editingCustomId.value),
    )
    if (duplicate) {
      const content = duplicate.kind === 'pair'
        ? `已有完全相同的替换组「${duplicate.group.prompt} → ${duplicate.group.answer}」。仍要保存吗？`
        : `已有同目标表达「${duplicate.group.prompt}」（替换为「${duplicate.group.answer}」）。仍要保存吗？`
      try {
        await ElMessageBox.confirm(content, '可能重复', {
          type: 'warning',
          confirmButtonText: '仍然保存',
          cancelButtonText: '取消',
        })
      } catch {
        return
      }
    }
    if (editingCustomId.value) {
      await synonymService.updateCustom(editingCustomId.value, validated, Date.now())
    } else {
      await synonymService.addCustom(validated, Date.now())
    }
    const wasEditing = editingCustomId.value !== ''
    customDialogVisible.value = false
    editingCustomId.value = ''
    ElMessage.success(wasEditing ? '已保存修改' : '已加入自制替换组，下次出题会混入')
    await refreshCustomGroups()
  } catch (error: unknown) {
    customError.value = error instanceof Error ? error.message : '保存失败'
  }
}

async function removeCustom(group: SynonymCustomGroup): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `删除自制替换组「${group.prompt}」？删除后出题不再包含它；历史练习记录会保留，但显示为「已删除的替换组」。`,
      '删除自制组',
      {
        type: 'warning',
        confirmButtonText: '删除',
        cancelButtonText: '取消',
      },
    )
  } catch {
    return
  }
  await synonymService.removeCustom(group.id)
  await refreshCustomGroups()
}

/** 分享导出：只导出自制组，格式带版本号；不包含个人练习日志。 */
function downloadCustomShare(): void {
  if (customGroups.value.length === 0) return
  const payload = {
    format: 'picto-synonym-groups',
    version: 1,
    exportedAt: Date.now(),
    groups: customGroups.value.map((group) => ({
      prompt: group.prompt,
      answer: group.answer,
      distractors: group.distractors,
      meaningZh: group.meaningZh,
      sentence: group.sentence,
    })),
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
  downloadBlob(blob, `Picto-自制替换组-${new Date().toISOString().slice(0, 10)}.json`)
}

/** 出题词库 = 静态 120 组 + 自制组（统一转成 SynonymGroup 形状）。未加载完返回空数组。 */
function allQuestionGroups(): SynonymGroup[] {
  if (!packReady.value) return []
  return [...getSynonymGroups(), ...customGroups.value.map((group) => synonymService.toSynonymGroup(group))]
}

/** 下载模板：与题库模板同一套 xlsx Blob 下载方式，避免依赖宿主对 writeFile 的实现。 */
async function downloadTemplate(): Promise<void> {
  customError.value = ''
  try {
    const XLSX = await import('xlsx')
    const sheet = XLSX.utils.aoa_to_sheet([SYNONYM_SHEET_HEADERS, SYNONYM_SHEET_SAMPLE])
    sheet['!cols'] = SYNONYM_SHEET_HEADERS.map((label) => ({ wch: Math.max(12, label.length * 2 + 4) }))
    const guide = XLSX.utils.aoa_to_sheet([['列名', '填写说明'], ...SYNONYM_SHEET_GUIDE])
    guide['!cols'] = [{ wch: 16 }, { wch: 64 }]
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, sheet, '替换组')
    XLSX.utils.book_append_sheet(book, guide, '填写说明')
    const buffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    downloadBlob(blob, 'Picto-同义替换模板.xlsx')
  } catch (error: unknown) {
    customError.value = error instanceof Error ? `下载模板失败：${error.message}` : '下载模板失败'
  }
}

/** 批量导入：xlsx 动态加载（不进主包）→ sheet_to_json → 预览确认 → 批量落库。 */
async function onImportFileChange(uploadFile: { raw?: File }): Promise<void> {
  const file = uploadFile.raw
  if (!file) return
  importBusy.value = true
  customError.value = ''
  try {
    const XLSX = await import('xlsx')
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
    const sheet = workbook.Sheets[workbook.SheetNames[0] ?? '']
    if (!sheet) throw new Error('表格里没有工作表')
    const outcome = parseSynonymSheet(XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' }))
    if (outcome.parsed.length === 0) {
      const reason = outcome.skipped[0]?.reason ?? '没有可导入的行'
      customError.value = `导入失败：${reason}`
      return
    }
    importPreview.value = outcome.parsed
    importSkipped.value = outcome.skipped
  } catch (error: unknown) {
    customError.value = error instanceof Error ? `导入失败：${error.message}` : '导入失败：文件无法解析'
  } finally {
    importBusy.value = false
  }
}

async function confirmImport(): Promise<void> {
  if (!importPreview.value) return
  importBusy.value = true
  customError.value = ''
  try {
    const duplicateRows = new Set(importDuplicates.value.map((item) => item.row))
    const uniqueRows = keepImportDuplicates.value
      ? importPreview.value
      : importPreview.value.filter((row) => !duplicateRows.has(row.row))
    const result = await synonymService.addCustomBatch(
      toCustomInputs(uniqueRows),
      Date.now(),
      allQuestionGroups(),
      keepImportDuplicates.value,
    )
    const duplicateCount = keepImportDuplicates.value
      ? 0
      : importDuplicates.value.length + result.duplicateCount
    const invalidCount = importSkipped.value.length
    const suffix = [
      duplicateCount > 0 ? `跳过 ${duplicateCount} 组重复` : '',
      keepImportDuplicates.value && importDuplicates.value.length > 0
        ? `按设置保留 ${importDuplicates.value.length} 组重复`
        : '',
      invalidCount > 0 ? `${invalidCount} 行格式错误未导入` : '',
    ].filter(Boolean).join('；')
    if (result.added.length === 0) {
      ElMessage.warning(suffix ? `没有新增：${suffix}` : '没有新增自制替换组')
    } else {
      ElMessage.success(`已导入 ${result.added.length} 组自制替换组${suffix ? `，${suffix}` : ''}`)
    }
    importPreview.value = null
    importSkipped.value = []
    await refreshCustomGroups()
  } catch (error: unknown) {
    customError.value = error instanceof Error ? error.message : '批量导入失败'
  } finally {
    importBusy.value = false
  }
}

function startRound(seed: number, size?: number): void {
  questions.value = buildSynonymQuestions(allQuestionGroups(), size ?? roundSize.value, seed)
  current.value = 0
  chosen.value = null
  answered.value = []
  stage.value = 'quiz'
}

async function choose(option: string): Promise<void> {
  if (chosen.value !== null || !question.value) return
  chosen.value = option
  const correct = isSynonymAnswerCorrect(option, question.value.options[question.value.answerIndex] ?? '')
  answered.value.push({ question: question.value, chosen: option, correct })
  if (submitting.value) return
  submitting.value = true
  try {
    await synonymService.logSubmission({ ...question.value, id: question.value.groupId }, option, correct, Date.now())
  } finally {
    submitting.value = false
  }
}

async function next(): Promise<void> {
  if (isLast.value) {
    stats.value = await synonymService.getStats()
    stage.value = 'result'
    return
  }
  current.value += 1
  chosen.value = null
}

/** 错题重练：只收错组原始数据，重新出题（数量 = 错题数）。 */
function retryWrong(): void {
  if (wrongItems.value.length === 0) return
  const wrongIds = new Set(wrongItems.value.map((item) => item.question.groupId))
  const wrongGroups = allQuestionGroups().filter((group) => wrongIds.has(group.id))
  questions.value = buildSynonymQuestions(wrongGroups, wrongGroups.length, Date.now())
  current.value = 0
  chosen.value = null
  answered.value = []
  stage.value = 'quiz'
}

/** 历史薄弱组重练：由历史弹窗按正确率筛出的组，重新混入当前词库出题。 */
function retryHistoryGroups(groups: SynonymGroup[]): void {
  if (groups.length === 0) return
  questions.value = buildSynonymQuestions(groups, groups.length, Date.now())
  current.value = 0
  chosen.value = null
  answered.value = []
  historyVisible.value = false
  stage.value = 'quiz'
}

/** 错题词入生词本（source=manual）：静态组走词条目录，自制组优先用保存时关联的 entryId。 */
async function addWrongToNotebook(groupId: string): Promise<void> {
  const group = findSynonymGroup(groupId) ?? (await synonymService.findGroupById(groupId))
  if (!group) return
  try {
    await notebookService.add({
      originalText: group.prompt,
      context: `${group.meaningZh}（同义替换练习，正确替换：${group.answer}）`,
      source: 'manual',
    })
    ElMessage.success(`「${group.prompt}」已加入生词本`)
  } catch (error: unknown) {
    ElMessage.error(error instanceof Error ? error.message : '加入生词本失败')
  }
}

function revealSentence(sentence: string, option: string): string {
  return sentence.replace('___', option)
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="type-h1">同义替换训练</h1>
        <p class="mt-1 text-sm text-muted">雅思听读命题几乎不照抄原文：练「换个说法还认识它」。</p>
      </div>
      <RouterLink to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>

    <p v-if="stage === 'loading'" class="text-sm text-muted">正在加载替换词包…</p>
    <p v-else-if="loadError" class="rounded-card border border-border bg-surface p-4 text-sm text-danger">{{ loadError }}</p>

    <!-- 配置 -->
    <section v-else-if="stage === 'config'" class="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <div class="flex flex-wrap items-center gap-3">
        <span class="text-sm text-text">本轮题量</span>
        <el-radio-group v-model="roundSize">
          <el-radio-button :value="10">10 题</el-radio-button>
          <el-radio-button :value="20">20 题</el-radio-button>
          <el-radio-button :value="40">全部</el-radio-button>
        </el-radio-group>
        <el-button type="primary" @click="startRound(Date.now())">开始练习</el-button>
        <el-button plain @click="historyVisible = true">练习历史</el-button>
        <el-button plain @click="openCustomDialog">自制替换组{{ customGroups.length > 0 ? `（${customGroups.length}）` : '' }}</el-button>
      </div>
      <p v-if="stats" class="text-sm text-muted">
        累计 {{ stats.total }} 题 · 答对 {{ stats.correct }} 题
        <template v-if="stats.accuracy !== null"> · 正确率 {{ stats.accuracy }}%</template>
      </p>
      <p class="text-xs text-muted">每题给出目标表达与三个干扰项，选出语义等价的替换；选完立即反馈。</p>
    </section>

    <!-- 逐题 -->
    <section v-else-if="stage === 'quiz' && question" class="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <div class="flex items-center justify-between text-xs text-muted">
        <span>第 {{ current + 1 }} / {{ questions.length }} 题</span>
        <span>本轮答对 {{ roundCorrect }}</span>
      </div>
      <div class="rounded-control bg-surface-muted p-4 text-sm leading-6 text-text">
        <span class="mr-2 rounded bg-primary-soft px-2 py-0.5 text-primary">{{ question.prompt }}</span>
        {{ question.sentence.replace('___', '＿＿＿') }}
      </div>
      <div class="grid gap-2 sm:grid-cols-2">
        <button
          v-for="(option, index) in question.options"
          :key="option"
          class="rounded-control border px-4 py-3 text-left text-sm transition-colors"
          :class="chosen === null
            ? 'border-border bg-surface hover:border-primary'
            : option === question.options[question.answerIndex]
              ? 'border-success-fill bg-success-fill text-on-success'
              : option === chosen
                ? 'border-danger bg-danger-soft text-danger'
                : 'border-border bg-surface opacity-60'"
          :disabled="chosen !== null"
          @click="choose(option)"
        >
          <span class="mr-2 font-mono text-xs opacity-80">{{ String.fromCharCode(65 + index) }}</span>
          {{ option }}
        </button>
      </div>
      <template v-if="chosen !== null && lastResult">
        <p class="text-sm" :class="lastResult.correct ? 'text-success' : 'text-danger'">
          {{ lastResult.correct ? '正确' : '不对' }} ——
          完整句子：{{ revealSentence(question.sentence, question.options[question.answerIndex] ?? '') }}
        </p>
        <el-button type="primary" class="self-start" @click="next">
          {{ isLast ? '查看结果' : '下一题' }}
        </el-button>
      </template>
    </section>

    <!-- 结果 -->
    <section v-else-if="stage === 'result'" class="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <p class="text-lg font-semibold text-text">
        本轮 {{ answered.length }} 题答对 {{ roundCorrect }} 题
        <span class="text-sm font-normal text-muted">
          （{{ Math.round((roundCorrect / Math.max(1, answered.length)) * 100) }}%）
        </span>
      </p>
      <p v-if="stats" class="text-sm text-muted">
        累计 {{ stats.total }} 题 · 正确率 {{ stats.accuracy ?? '—' }}%
      </p>
      <div v-if="wrongItems.length > 0" class="space-y-2">
        <h2 class="text-sm font-semibold text-text">错题回顾</h2>
        <div v-for="item in wrongItems" :key="item.question.groupId" class="rounded-control bg-surface-muted p-3 text-sm">
          <p class="text-text">
            {{ item.question.prompt }} → 正确替换：
            <strong class="text-success">{{ item.question.options[item.question.answerIndex] }}</strong>
          </p>
          <p class="mt-1 text-xs text-muted">{{ revealSentence(item.question.sentence, item.question.options[item.question.answerIndex] ?? '') }}</p>
          <el-button size="small" link type="primary" class="mt-1" @click="addWrongToNotebook(item.question.groupId)">
            加入生词本
          </el-button>
        </div>
        <el-button type="primary" plain @click="retryWrong">只重练错题</el-button>
      </div>
      <div class="flex gap-2">
        <el-button type="primary" @click="stage = 'config'">再来一轮</el-button>
      </div>
    </section>

    <!-- 自制替换组对话框：列表 + 新建表单；校验口径与静态词包完全一致 -->
    <ElDialog v-model="customDialogVisible" :title="editingCustomId ? '编辑替换组' : '自制替换组'" width="min(560px, 94vw)">
      <div v-if="customGroups.length > 0" class="mb-4 space-y-2">
        <div v-for="group in customGroups" :key="group.id" class="flex items-center justify-between gap-2 rounded-control bg-surface-muted p-3 text-sm">
          <span class="min-w-0 truncate text-text">
            {{ group.prompt }} → <strong class="text-success">{{ group.answer }}</strong>
            <span class="text-muted">（{{ group.meaningZh }}）</span>
          </span>
          <span class="flex shrink-0 gap-1">
            <el-button size="small" link type="primary" @click="openEditCustom(group)">编辑</el-button>
            <el-button size="small" link type="danger" @click="removeCustom(group)">删除</el-button>
          </span>
        </div>
        <el-button size="small" plain @click="downloadCustomShare">导出自制组 JSON</el-button>
      </div>
      <p v-else class="mb-4 text-sm text-muted">还没有自制组；从阅读/听力里整理的替换对都可以在这里积累，出题时会与内置组混在一起。</p>

      <el-input v-model="customForm.prompt" class="mb-2" placeholder="目标表达，如 significant" />
      <div class="mb-2 grid grid-cols-4 gap-2">
        <el-input v-model="customForm.answer" placeholder="正确替换 *" />
        <el-input v-model="customForm.distractor1" placeholder="干扰项 1 *" />
        <el-input v-model="customForm.distractor2" placeholder="干扰项 2 *" />
        <el-input v-model="customForm.distractor3" placeholder="干扰项 3 *" />
      </div>
      <el-input v-model="customForm.meaningZh" class="mb-2" placeholder="目标表达中文释义 *" />
      <el-input v-model="customForm.sentence" type="textarea" :rows="2" placeholder="原创例句，目标表达位置写 ___（如：a ___ improvement in air quality）*" />
      <p class="mt-1 text-xs text-muted">带 * 的字段必填；例句里必须出现 ___；正确项与干扰项不能重复。</p>
      <p v-if="customError" class="mt-1 text-xs text-danger">{{ customError }}</p>
      <div class="mt-3 border-t border-border pt-3">
        <p class="mb-2 text-xs text-muted">
          批量导入：Excel/CSV，一行一组，列头为「目标表达 / 正确替换 / 干扰项1-3 / 中文释义 / 例句（含 ___）」。
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <el-button size="small" @click="downloadTemplate">下载模板</el-button>
          <el-upload
            :auto-upload="false"
            :show-file-list="false"
            accept=".xlsx,.xls,.csv"
            :on-change="(file: { raw?: File }) => onImportFileChange(file)"
          >
            <el-button size="small" :loading="importBusy">选择表格文件</el-button>
          </el-upload>
        </div>
        <div v-if="importPreview" class="mt-3 rounded-control bg-surface-muted p-3 text-sm">
          <p class="text-text">
            待导入 {{ importPreview.length }} 组（第 {{ importPreview[0]?.row ?? '—' }} 行起），确认后落库：
          </p>
          <ul class="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-muted">
            <li v-for="row in importPreview" :key="row.row">
              第 {{ row.row }} 行：{{ row.prompt }} → {{ row.answer }}（{{ row.meaningZh }}）
            </li>
          </ul>
          <p v-if="importDuplicates.length" class="mt-2 text-xs text-warn">
            {{ importDuplicates.length }} 组与已有或本批前面的替换组重复，{{ keepImportDuplicates ? '当前设置会保留这些变体' : '默认确认后跳过' }}：
            {{ importDuplicates.slice(0, 5).map((item) => `第 ${item.row} 行与「${item.match.group.prompt}」重复`).join('；') }}
            <span v-if="importDuplicates.length > 5">…</span>
          </p>
          <el-checkbox v-if="importDuplicates.length" v-model="keepImportDuplicates" class="mt-2 text-xs">
            保留重复组（允许同一目标表达配不同替换）
          </el-checkbox>
          <p v-if="importSkipped.length" class="mt-2 text-xs text-warn">
            {{ importSkipped.length }} 行被跳过：
            {{ importSkipped.map((item) => `第 ${item.row} 行 ${item.reason}`).join('；') }}
          </p>
          <div class="mt-2 flex gap-2">
            <el-button size="small" type="primary" :loading="importBusy" @click="confirmImport">确认导入</el-button>
            <el-button size="small" @click="importPreview = null">取消</el-button>
          </div>
        </div>
      </div>
      <p v-if="customError" class="mt-1 text-xs text-danger">{{ customError }}</p>
      <template #footer>
        <el-tag v-if="customGroups.length > 0" type="info" size="small">已有 {{ customGroups.length }} 组</el-tag>
        <el-button @click="customDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveCustom">保存自制组</el-button>
      </template>
    </ElDialog>

    <SynonymHistoryDialog
      v-model="historyVisible"
      :groups="allQuestionGroups()"
      @retry="retryHistoryGroups"
    />
  </div>
</template>
