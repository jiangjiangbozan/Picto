<script setup lang="ts">
/**
 * @description 多阶段学习设置：控制每个新词在一次学习周期里出现几遍、启用哪些复现题型，
 * 以及“忘记/认识/秒懂”对应的遗忘曲线间隔。默认值不是装饰：它们决定学习页每一次出题。
 */
import { ElAlert, ElButton, ElInputNumber, ElMessage, ElSwitch } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import {
  DEFAULT_STUDY_CYCLE_SETTINGS,
  MAX_CHOICE_COUNT,
  MAX_REPEATS,
  MIN_CHOICE_COUNT,
  MIN_REPEATS,
  normalizeStudyCycleSettings,
  type StudyCycleSettings,
} from '@/core/studyCycle'
import {
  DEFAULT_SRS_POLICY,
  MAX_AGAIN_DELAY_MINUTES,
  MAX_FIRST_INTERVAL_DAYS,
  MIN_AGAIN_DELAY_MINUTES,
  MIN_FIRST_INTERVAL_DAYS,
  normalizeSrsPolicy,
  type SrsPolicy,
} from '@/core/srs'
import { settingsService } from '@/services/settingsService'

const formEnabled = ref(DEFAULT_STUDY_CYCLE_SETTINGS.formEnabled)
const meaningEnabled = ref(DEFAULT_STUDY_CYCLE_SETTINGS.meaningEnabled)
const spellingEnabled = ref(DEFAULT_STUDY_CYCLE_SETTINGS.spellingEnabled)
const againRepeats = ref(DEFAULT_STUDY_CYCLE_SETTINGS.repeatByGrade[1])
const goodRepeats = ref(DEFAULT_STUDY_CYCLE_SETTINGS.repeatByGrade[2])
const easyRepeats = ref(DEFAULT_STUDY_CYCLE_SETTINGS.repeatByGrade[3])
const choiceCount = ref(DEFAULT_STUDY_CYCLE_SETTINGS.choiceCount)
const againDelayMinutes = ref(DEFAULT_SRS_POLICY.againDelayMinutes)
const goodFirstIntervalDays = ref(DEFAULT_SRS_POLICY.goodFirstIntervalDays)
const easyFirstIntervalDays = ref(DEFAULT_SRS_POLICY.easyFirstIntervalDays)
const saving = ref(false)
const loaded = ref(false)

const hasEnabledStage = computed(() => formEnabled.value || meaningEnabled.value || spellingEnabled.value)
const stageHint = computed(() =>
  hasEnabledStage.value
    ? '复现遍数包含第一遍记忆；不足四遍时优先保留词义与拼写。'
    : '三类复现都关闭时，所有评分都会直接进入遗忘曲线，不再出现选择题或拼写。',
)

function applySettings(settings: StudyCycleSettings, policy: SrsPolicy): void {
  formEnabled.value = settings.formEnabled
  meaningEnabled.value = settings.meaningEnabled
  spellingEnabled.value = settings.spellingEnabled
  againRepeats.value = settings.repeatByGrade[1]
  goodRepeats.value = settings.repeatByGrade[2]
  easyRepeats.value = settings.repeatByGrade[3]
  choiceCount.value = settings.choiceCount
  againDelayMinutes.value = policy.againDelayMinutes
  goodFirstIntervalDays.value = policy.goodFirstIntervalDays
  easyFirstIntervalDays.value = policy.easyFirstIntervalDays
}

onMounted(async () => {
  const [settings, policy] = await Promise.all([
    settingsService.getStudyCycleSettings(),
    settingsService.getSrsPolicy(),
  ])
  applySettings(settings, policy)
  loaded.value = true
})

function resetDefaults(): void {
  applySettings(DEFAULT_STUDY_CYCLE_SETTINGS, DEFAULT_SRS_POLICY)
  ElMessage.info('已恢复默认值，点击“保存学习算法”后生效。')
}

async function save(): Promise<void> {
  saving.value = true
  try {
    const settings = normalizeStudyCycleSettings({
      formEnabled: formEnabled.value,
      meaningEnabled: meaningEnabled.value,
      spellingEnabled: spellingEnabled.value,
      againRepeats: againRepeats.value,
      goodRepeats: goodRepeats.value,
      easyRepeats: easyRepeats.value,
      choiceCount: choiceCount.value,
    })
    const policy = normalizeSrsPolicy({
      againDelayMinutes: againDelayMinutes.value,
      goodFirstIntervalDays: goodFirstIntervalDays.value,
      easyFirstIntervalDays: easyFirstIntervalDays.value,
    })
    await Promise.all([
      settingsService.setStudyCycleSettings(settings),
      settingsService.setSrsPolicy(policy),
    ])
    applySettings(settings, policy)
    ElMessage.success('学习算法已保存，从下一个单词开始生效')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="rounded-card border border-border bg-surface p-5">
    <h2 class="mb-1 text-base font-semibold">学习算法与复现</h2>
    <p class="mb-4 text-sm text-muted">
      一个单词不再只翻一次卡：先记忆，再按设置做词形、词义和拼写复现；任一遍答错，本词按“忘记”重新排期。
    </p>

    <div v-if="loaded" class="space-y-5">
      <div>
        <h3 class="mb-2 text-sm font-semibold text-text">每档评分的总出现次数</h3>
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="flex items-center justify-between gap-3 rounded-control bg-surface-muted px-3 py-2 text-sm">
            <span>忘记</span>
            <el-input-number v-model="againRepeats" :min="MIN_REPEATS" :max="MAX_REPEATS" size="small" />
          </label>
          <label class="flex items-center justify-between gap-3 rounded-control bg-surface-muted px-3 py-2 text-sm">
            <span>认识</span>
            <el-input-number v-model="goodRepeats" :min="MIN_REPEATS" :max="MAX_REPEATS" size="small" />
          </label>
          <label class="flex items-center justify-between gap-3 rounded-control bg-surface-muted px-3 py-2 text-sm">
            <span>秒懂</span>
            <el-input-number v-model="easyRepeats" :min="MIN_REPEATS" :max="MAX_REPEATS" size="small" />
          </label>
        </div>
        <p class="mt-2 text-xs text-muted">{{ stageHint }}</p>
      </div>

      <div>
        <h3 class="mb-2 text-sm font-semibold text-text">启用哪些复现题型</h3>
        <div class="flex flex-wrap gap-x-6 gap-y-2 text-sm text-text">
          <label class="flex items-center gap-2">
            <el-switch v-model="formEnabled" />
            词形辨析（形似词四选一）
          </label>
          <label class="flex items-center gap-2">
            <el-switch v-model="meaningEnabled" />
            词义辨析（近义词义四选一）
          </label>
          <label class="flex items-center gap-2">
            <el-switch v-model="spellingEnabled" />
            拼写输出（看释义写单词）
          </label>
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-3 text-sm text-text">
          <span>选择题选项数</span>
          <el-input-number v-model="choiceCount" :min="MIN_CHOICE_COUNT" :max="MAX_CHOICE_COUNT" size="small" />
          <span class="text-xs text-muted">默认 4 个；词库不足时该题跳过，不用重复项凑数。</span>
        </div>
        <p class="mt-2 text-xs text-muted">
          干扰项全部来自本地词库（内置书 + 已导入词书）。国内词典网页返回 JSON 但普遍不带 CORS
          头，浏览器直连会被拦；因此这里不在学习流程里发起不可用的网络请求，本地相似项不足时用同书、同词性词补位。
        </p>
      </div>

      <div>
        <h3 class="mb-2 text-sm font-semibold text-text">遗忘曲线参数</h3>
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="space-y-1 rounded-control bg-surface-muted px-3 py-2 text-sm">
            <span class="block">忘记后重试（分钟）</span>
            <el-input-number
              v-model="againDelayMinutes"
              :min="MIN_AGAIN_DELAY_MINUTES"
              :max="MAX_AGAIN_DELAY_MINUTES"
              size="small"
              class="w-full"
            />
          </label>
          <label class="space-y-1 rounded-control bg-surface-muted px-3 py-2 text-sm">
            <span class="block">认识后首次间隔（天）</span>
            <el-input-number
              v-model="goodFirstIntervalDays"
              :min="MIN_FIRST_INTERVAL_DAYS"
              :max="MAX_FIRST_INTERVAL_DAYS"
              size="small"
              class="w-full"
            />
          </label>
          <label class="space-y-1 rounded-control bg-surface-muted px-3 py-2 text-sm">
            <span class="block">秒懂后首次间隔（天）</span>
            <el-input-number
              v-model="easyFirstIntervalDays"
              :min="MIN_FIRST_INTERVAL_DAYS"
              :max="MAX_FIRST_INTERVAL_DAYS"
              size="small"
              class="w-full"
            />
          </label>
        </div>
      </div>

      <el-alert
        v-if="!hasEnabledStage && (againRepeats > 1 || goodRepeats > 1 || easyRepeats > 1)"
        type="info"
        :closable="false"
        show-icon
        title="复现题型全部关闭，出现次数会统一收敛为一次记忆"
      />

      <div class="flex flex-wrap gap-2">
        <el-button type="primary" :loading="saving" @click="save">保存学习算法</el-button>
        <el-button @click="resetDefaults">恢复默认值</el-button>
      </div>
    </div>
  </section>
</template>
