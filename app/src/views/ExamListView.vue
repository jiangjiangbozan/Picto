<script setup lang="ts">
// 机考套题列表页：内置示例套题与本地导入套题，支持开始/继续作答、查看历史成绩。
// 题库入口有两条：结构化 JSON（完整套题）与 Excel/CSV 表格（一行一题，适合人工整理）。
// 内置套题只是自编示例，不内置《剑桥雅思真题》等受版权保护内容；导入由用户自行提供合法题库。
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElButton, ElDialog, ElMessage, ElMessageBox, ElTag } from 'element-plus'
import type { ExamAttempt, ExamModule, ExamSection } from '@/models/exam'
import { EXAM_SHEET_HEADERS, EXAM_SHEET_SAMPLE } from '@/core/examSheet'
import type { ExamSheetResult } from '@/core/examSheet'
import { examService, type ExamPaperListItem } from '@/services/examService'
import AudioBindingDialog from '@/components/exam/AudioBindingDialog.vue'
import ImageBindingDialog from '@/components/exam/ImageBindingDialog.vue'
import { formatClock, formatMonthDay } from '@/utils/datetime'

const MODULE_LABEL: Record<ExamModule, string> = {
  listening: '听力',
  reading: '阅读',
  writing: '写作',
  speaking: '口语',
}

const router = useRouter()
const papers = ref<ExamPaperListItem[]>([])
const attempts = ref<Record<string, ExamAttempt[]>>({})
const loading = ref(true)
const importing = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const sheetInput = ref<HTMLInputElement | null>(null)
const previewVisible = ref(false)
const previewData = ref<ExamSheetResult | null>(null)
const pendingRows = ref<unknown[][] | null>(null)
/** 音频绑定对话框：只对导入套题开放（内置套题是打包的只读 JSON）。 */
const audioDialogVisible = ref(false)
const audioTarget = ref<ExamPaperListItem | null>(null)
/** 写作配图绑定对话框：同样只对导入套题开放。 */
const imageDialogVisible = ref(false)
const imageTarget = ref<ExamPaperListItem | null>(null)

function openAudioDialog(paper: ExamPaperListItem): void {
  audioTarget.value = paper
  audioDialogVisible.value = true
}

function openImageDialog(paper: ExamPaperListItem): void {
  imageTarget.value = paper
  imageDialogVisible.value = true
}

async function refresh(): Promise<void> {
  loading.value = true
  try {
    const list = await examService.listPapers()
    const entries = await Promise.all(
      list.map(async (paper) => [paper.paperId, await examService.listAttempts(paper.paperId)] as const),
    )
    papers.value = list
    attempts.value = Object.fromEntries(entries)
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '套题列表加载失败')
  } finally {
    loading.value = false
  }
}

function attemptsOf(paperId: string): ExamAttempt[] {
  return attempts.value[paperId] ?? []
}

function resumableOf(paperId: string, mode: 'section' | 'full' = 'section'): ExamAttempt | undefined {
  return attemptsOf(paperId).find((item) => item.status === 'in-progress' && (item.mode ?? 'section') === mode)
}

function submittedOf(paperId: string): ExamAttempt[] {
  return attemptsOf(paperId)
    .filter((item) => item.status === 'submitted')
    .slice(0, 3)
}

function start(paperId: string): void {
  void router.push(`/exam/run/${paperId}`)
}

function startFull(paperId: string): void {
  void router.push(`/exam/run/${paperId}?mode=full`)
}

function openReport(attemptId: string): void {
  void router.push(`/exam/report/${attemptId}`)
}

function pickFile(): void {
  fileInput.value?.click()
}

function pickSheet(): void {
  sheetInput.value?.click()
}

function questionCount(section: ExamSection): number {
  return section.parts.reduce((sum, part) => sum + part.questions.length, 0)
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  importing.value = true
  try {
    const text = await file.text()
    const raw: unknown = JSON.parse(text)
    const record = await examService.importPaper(raw)
    ElMessage.success(`已导入套题：${record.paper.title}`)
    await refresh()
  } catch (err) {
    ElMessage.error(err instanceof Error ? `导入失败：${err.message}` : '导入失败：文件不是合法的套题 JSON')
  } finally {
    importing.value = false
  }
}

/** 读 Excel/CSV 为行数组；CSV 先按 UTF-8 解，出现替换字符再按 GBK 重解。 */
async function readSheetFile(file: File): Promise<unknown[][]> {
  const XLSX = await import('xlsx')
  const workbook = /\.csv$/i.test(file.name)
    ? XLSX.read(await decodeCsvText(file), { type: 'string' })
    : XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' })
  const first = workbook.SheetNames[0]
  if (!first) throw new Error('文件里没有工作表')
  const sheet = workbook.Sheets[first]
  if (!sheet) throw new Error('文件里没有工作表')
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: true, raw: false })
}

async function decodeCsvText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const utf8 = new TextDecoder('utf-8').decode(buffer)
  // 国内 Excel 导出的 CSV 多为 GBK：UTF-8 解出替换字符时改按 GBK 读。
  return utf8.includes('\uFFFD') ? new TextDecoder('gbk').decode(buffer) : utf8
}

async function onSheetChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  importing.value = true
  try {
    const rows = await readSheetFile(file)
    const result = await examService.previewSheet(rows)
    previewData.value = result
    pendingRows.value = rows
    previewVisible.value = true
  } catch (err) {
    ElMessage.error(err instanceof Error ? `表格解析失败：${err.message}` : '表格解析失败')
  } finally {
    importing.value = false
  }
}

async function confirmImport(): Promise<void> {
  if (!pendingRows.value) return
  importing.value = true
  try {
    const record = await examService.importSheet(pendingRows.value)
    ElMessage.success(`已导入套题：${record.paper.title}`)
    previewVisible.value = false
    previewData.value = null
    pendingRows.value = null
    await refresh()
  } catch (err) {
    ElMessage.error(err instanceof Error ? `导入失败：${err.message}` : '导入失败')
  } finally {
    importing.value = false
  }
}

/** 下载模板：第一个工作表给表头与示例，第二个工作表逐列说明，避免说明行被当成题目。 */
async function downloadTemplate(): Promise<void> {
  const XLSX = await import('xlsx')
  const sheet = XLSX.utils.aoa_to_sheet([
    EXAM_SHEET_HEADERS.map((item) => item.label),
    ...EXAM_SHEET_SAMPLE,
  ])
  sheet['!cols'] = EXAM_SHEET_HEADERS.map((item) => ({ wch: Math.max(12, item.label.length * 2 + 4) }))
  const guide = XLSX.utils.aoa_to_sheet([
    ['列名', '填写说明'],
    ...EXAM_SHEET_HEADERS.map((item) => [item.label, item.hint]),
  ])
  guide['!cols'] = [{ wch: 16 }, { wch: 60 }]
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, '题库')
  XLSX.utils.book_append_sheet(book, guide, '填写说明')

  // xlsx 的 writeFile 在浏览器里依赖运行环境判断，直接写 Blob 更稳，也不挑宿主。
  const buffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'Picto-题库模板.xlsx'
  // 部分浏览器要求链接在文档里才会响应 click，插入后再移除。
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

async function removeImported(paperId: string, title: string): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `将删除本地导入的套题「${title}」，已生成的成绩单会保留。是否继续？`,
      '删除导入套题',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  await examService.removeImportedPaper(paperId)
  ElMessage.success('已删除导入套题')
  await refresh()
}

function attemptTime(ts: number): string {
  return `${formatMonthDay(ts)} ${formatClock(ts)}`
}

onMounted(refresh)
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-xl font-semibold text-text">雅思机考模拟</h1>
        <p class="mt-1 text-sm text-muted">
          按真实机考流程分项计时作答：听力 30 分钟、阅读 60 分钟、写作 60 分钟、口语 14 分钟。客观题交卷后自动批改，写作与口语只记录作答。
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <ElButton size="small" @click="router.push('/')">返回首页</ElButton>
        <ElButton size="small" @click="router.push('/exam/wrong')">错题本</ElButton>
        <ElButton size="small" @click="router.push('/exam/trend')">成绩趋势</ElButton>
        <ElButton size="small" @click="router.push('/speaking')">口语练习</ElButton>
        <ElButton size="small" @click="downloadTemplate">下载题库模板</ElButton>
        <ElButton size="small" type="primary" :loading="importing" @click="pickSheet">导入题库表格</ElButton>
        <ElButton size="small" :loading="importing" @click="pickFile">导入套题 JSON</ElButton>
        <input ref="fileInput" type="file" accept="application/json,.json" class="hidden" @change="onFileChange" />
        <input ref="sheetInput" type="file" accept=".xlsx,.xls,.csv" class="hidden" @change="onSheetChange" />
      </div>
    </div>

    <p class="rounded-2xl border border-warn/40 bg-warn/10 p-3 text-xs leading-5 text-muted">
      题库说明：内置套题为 Picto 自编示例，题型参照雅思公开样题格式，题目与文章均为原创虚构内容，不含且不爬取《剑桥雅思真题》等受版权保护素材。导入功能只接受你自行准备、且拥有使用权的题库。
    </p>

    <p v-if="loading" class="text-sm text-muted">正在加载套题列表…</p>
    <p v-else-if="papers.length === 0" class="text-sm text-muted">暂无套题，请先导入题库表格或 JSON 套题。</p>

    <div v-else class="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <article
        v-for="paper in papers"
        :key="paper.paperId"
        class="tilt-3d rounded-2xl border border-border bg-surface p-4 shadow-card hover:shadow-pop"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-base font-semibold text-text">{{ paper.title }}</h2>
              <ElTag size="small" :type="paper.source === 'builtin' ? 'info' : 'success'" effect="light" round>
                {{ paper.source === 'builtin' ? '内置示例' : '本地导入' }}
              </ElTag>
              <ElTag v-if="resumableOf(paper.paperId)" size="small" type="warning" effect="light" round>有未完成作答</ElTag>
              <ElTag v-if="resumableOf(paper.paperId, 'full')" size="small" type="danger" effect="light" round>整场未交卷</ElTag>
            </div>
            <p class="mt-1 text-sm text-muted">{{ paper.subtitle }}</p>
            <p class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              <span>听力 {{ paper.listeningQuestions }} 题</span>
              <span>阅读 {{ paper.readingQuestions }} 题</span>
              <span>写作 {{ paper.writingTasks }} 任务</span>
              <span>口语 {{ paper.speakingTasks }} 题</span>
              <span>总时长约 {{ paper.totalMinutes }} 分钟</span>
            </p>
            <p class="mt-1 text-xs text-muted">{{ paper.copyright }}</p>
          </div>
          <div class="flex shrink-0 flex-wrap gap-2">
            <ElButton size="small" type="primary" round @click="start(paper.paperId)">
              {{ resumableOf(paper.paperId) ? '继续作答' : '开始机考' }}
            </ElButton>
            <ElButton size="small" round @click="startFull(paper.paperId)">
              {{ resumableOf(paper.paperId, 'full') ? '继续整场' : '整场模考' }}
            </ElButton>
            <ElButton size="small" round @click="router.push(`/exam/listen/${paper.paperId}`)">句级精听</ElButton>
            <ElButton
              v-if="paper.source === 'imported'"
              size="small"
              round
              @click="openAudioDialog(paper)"
            >
              绑定音频
            </ElButton>
            <ElButton
              v-if="paper.source === 'imported'"
              size="small"
              round
              @click="openImageDialog(paper)"
            >
              绑定配图
            </ElButton>
            <ElButton
              v-if="paper.source === 'imported'"
              size="small"
              round
              @click="removeImported(paper.paperId, paper.title)"
            >
              删除
            </ElButton>
          </div>
        </div>

        <div v-if="submittedOf(paper.paperId).length > 0" class="mt-3 border-t border-border pt-2">
          <p class="text-xs font-medium text-muted">最近成绩</p>
          <ul class="mt-1 space-y-1">
            <li v-for="record in submittedOf(paper.paperId)" :key="record.id" class="text-xs">
              <button type="button" class="text-primary hover:underline" @click="openReport(record.id)">
                {{ attemptTime(record.startedAt) }} 作答 · 正确
                {{ record.result?.objectiveCorrect ?? 0 }}/{{ record.result?.objectiveTotal ?? 0 }} 题
                <template v-if="record.result?.listeningBand">· 听力 {{ record.result.listeningBand }}</template>
                <template v-if="record.result?.readingBand">· 阅读 {{ record.result.readingBand }}</template>
              </button>
            </li>
          </ul>
        </div>
      </article>
    </div>

    <ElDialog v-model="previewVisible" title="导入预览" width="640px">
      <div v-if="previewData" class="space-y-4">
        <div>
          <p class="text-base font-semibold text-text">{{ previewData.paper.title }}</p>
          <p class="mt-1 text-xs text-muted">套题 ID：{{ previewData.paper.paperId }}</p>
        </div>

        <ul class="list-none space-y-1 p-0 text-sm text-text">
          <li v-for="section in previewData.paper.sections" :key="section.id" class="flex flex-wrap gap-x-3">
            <span class="font-medium">{{ MODULE_LABEL[section.module] }}</span>
            <span class="text-muted">{{ section.passages.length }} 篇文章</span>
            <span class="text-muted">{{ section.parts.length }} 个题组</span>
            <span class="text-muted">{{ questionCount(section) }} 题</span>
            <span class="text-muted">限时 {{ Math.round(section.durationSeconds / 60) }} 分钟</span>
          </li>
        </ul>

        <p class="text-sm text-muted">
          合计 {{ previewData.stats.questions }} 题，{{ previewData.stats.parts }} 个题组。
        </p>

        <div v-if="previewData.warnings.length > 0" class="rounded-xl border border-warn/40 bg-warn/10 p-3">
          <p class="text-xs font-medium text-text">导入前请注意</p>
          <ul class="mt-1 space-y-1 text-xs leading-5 text-muted">
            <li v-for="(warning, index) in previewData.warnings" :key="index">· {{ warning }}</li>
          </ul>
        </div>
      </div>
      <template #footer>
        <ElButton :disabled="importing" @click="previewVisible = false">取消</ElButton>
        <ElButton type="primary" :loading="importing" @click="confirmImport">确认导入</ElButton>
      </template>
    </ElDialog>

    <AudioBindingDialog
      v-if="audioTarget"
      v-model="audioDialogVisible"
      :paper-id="audioTarget.paperId"
      :paper-title="audioTarget.title"
      @bound="refresh"
    />

    <ImageBindingDialog
      v-if="imageTarget"
      v-model="imageDialogVisible"
      :paper-id="imageTarget.paperId"
      :paper-title="imageTarget.title"
      @bound="refresh"
    />
  </div>
</template>
