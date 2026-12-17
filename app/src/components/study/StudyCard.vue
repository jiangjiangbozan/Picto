<script setup lang="ts">
// 背词卡片（PRD 4.3 线框 + 6.1 交互）：
// 正面只显示词形 / 音标 / 发音按钮与“先回忆再翻面”的提示，翻面后才揭示答案，
// 避免“看见中文后觉得熟悉”被当成成功回忆。
// 图像与助记为第 2 周内容，字段缺失时整块隐藏，不显示虚假占位；
// 未通过人工审核的词条在背面给出提示（PRD 5.4）。
// 上一张（只读回顾，不重复评分）与稍后（移到队尾）见 PRD 4.3 线框；
// 图片加载失败显示铭牌兜底，不影响学习（PRD 10.2）。
// 设计系统（Phase 2）：单词本体用衬线展示字（.type-word）成为视觉中心；
// 翻面为内容直切 + 点墨淡入（不做 rotateY 3D，防眩晕既有决策）；
// 评分按钮三档语义分明（朱砂/纸面/黛青），快捷键提示保留。
import { Headset } from '@element-plus/icons-vue'
import { ElButton, ElTag } from 'element-plus'
import type { Grade, ImageFeedbackRating } from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import SceneImage from '@/components/common/SceneImage.vue'
import ExpandableText from '@/components/common/ExpandableText.vue'

defineProps<{
  entry: Entry
  flipped: boolean
  feedback: ImageFeedbackRating | null
  inNotebook: boolean
  /** 用户关闭图片（设置）或处于回顾模式时由父级控制。 */
  showImage: boolean
  reviewing: boolean
  canGoBack: boolean
  canPostpone: boolean
}>()
const emit = defineEmits<{
  flip: []
  grade: [grade: Grade]
  replay: []
  feedback: [rating: ImageFeedbackRating]
  addToNotebook: []
  previous: []
  postpone: []
  backToCurrent: []
}>()

function onGrade(grade: Grade): void {
  emit('grade', grade)
}
</script>

<template>
  <!-- 无翻转展示：正反面直接切换内容，不做 rotateY 3D 变换，减少眩晕感；
       切换时用点墨淡入衔接（reduced-motion 自动降级）。 -->
  <section>
    <div class="min-h-96">
      <!-- 正面：先回忆再揭示答案 -->
      <div v-if="!flipped" key="front" class="flex min-h-96 flex-col rounded-panel border border-border bg-surface p-6 shadow-pop anim-fade-in" style="box-shadow: var(--shadow-md), var(--shadow-inset)">
        <div class="flex flex-1 flex-col items-center justify-center gap-6">
          <div class="text-center space-y-3">
            <h2 class="type-word text-5xl break-words">{{ entry.lemma }}</h2>
            <p v-if="entry.phonetic" class="font-mono text-sm text-muted">{{ entry.phonetic.uk ?? entry.phonetic.us }}</p>
          </div>

          <el-button :icon="Headset" aria-label="播放发音" @click="emit('replay')">播放发音</el-button>

          <p class="type-eyebrow">先在脑中回忆它的意思</p>

          <el-button type="primary" size="large" class="px-10" @click="emit('flip')">显示答案</el-button>

          <!-- 上一张（只读回顾）/ 稍后（移到队尾），PRD 4.3 线框 -->
          <div class="flex w-full max-w-sm gap-2">
            <el-button class="flex-1" :disabled="!canGoBack" @click="emit('previous')">上一张</el-button>
            <el-button class="flex-1" :disabled="!canPostpone" @click="emit('postpone')">稍后</el-button>
          </div>
        </div>
      </div>

      <!-- 背面：图鉴式展开——图版与释读并置，图片是记忆线索而非附属字段。 -->
      <div v-else key="back" class="study-back anim-fade-in">
        <header class="study-entry-head">
          <div class="study-entry-meta">
            <span class="specimen-mark">词版 <i>·</i> SCENE STUDY</span>
            <div class="flex items-baseline gap-3 flex-wrap">
              <h2 class="type-word text-4xl">{{ entry.lemma }}</h2>
              <span v-if="entry.phonetic" class="font-mono text-sm text-muted">{{ entry.phonetic.uk ?? entry.phonetic.us }}</span>
              <span class="entry-pos">{{ entry.pos }}</span>
            </div>
          </div>
          <el-tag v-if="entry.qualityStatus !== 'accepted'" type="warning" effect="light">内容待人工审核</el-tag>
        </header>

        <div class="study-spread" :class="{ 'has-art': entry.imageFile && showImage }">
          <!-- 图版：只有 A 组词条有图；用户可关图；反馈逻辑保持不变。 -->
          <figure v-if="entry.imageFile && showImage" class="study-art">
            <div class="study-art-frame">
              <SceneImage :src="`/assets/images/${entry.imageFile}`" :alt="`${entry.lemma} 的场景记忆图`" :lemma="entry.lemma">
                <template #fallback>
                  <p class="flex h-12 items-center justify-center text-sm text-muted">图片加载失败，不影响学习</p>
                </template>
              </SceneImage>
            </div>
            <figcaption class="plate-caption">
              <span>图版 · {{ entry.lemma }}</span>
              <span>一词一景</span>
            </figcaption>
            <div class="image-feedback">
              <span>此景有助于记忆吗？</span>
              <el-button size="small" :type="feedback === 'helpful' ? 'primary' : 'default'" :disabled="feedback === 'mismatched'" @click="emit('feedback', 'helpful')">有帮助</el-button>
              <el-button size="small" :type="feedback === 'mismatched' ? 'danger' : 'default'" :disabled="feedback === 'helpful'" @click="emit('feedback', 'mismatched')">不贴切</el-button>
              <span v-if="feedback" class="feedback-done">已记录</span>
            </div>
          </figure>

          <div class="study-notes">
            <div class="meaning-block">
              <span class="note-label">释义</span>
              <p class="study-meaning">{{ entry.meaningZh }}</p>
            </div>
            <div v-if="entry.mnemonic" class="note-mnemonic">
              <span class="note-label">记忆札记</span>
              <ExpandableText :text="entry.mnemonic" />
            </div>
            <div v-if="entry.example" class="note-example">
              <span class="note-label">语境</span>
              <p class="example-en">{{ entry.example }}</p>
              <p v-if="entry.exampleZh" class="example-zh">{{ entry.exampleZh }}</p>
            </div>
            <el-button class="notebook-action" size="small" :disabled="inNotebook" @click="emit('addToNotebook')">
              {{ inNotebook ? '已在生词本' : '加入生词本' }}
            </el-button>
          </div>
        </div>

        <div v-if="reviewing" class="study-reviewing">
          <p>正在回顾上一张，不重复评分。</p>
          <el-button type="primary" class="self-start" @click="emit('backToCurrent')">回到当前题</el-button>
        </div>
        <div v-else class="study-grades">
          <button type="button" class="grade-btn grade-forgot" @click="onGrade(1)">忘记 <span class="grade-key" aria-hidden="true">1</span></button>
          <button type="button" class="grade-btn grade-known" @click="onGrade(2)">认识 <span class="grade-key" aria-hidden="true">2</span></button>
          <button type="button" class="grade-btn grade-instant" @click="onGrade(3)">秒懂 <span class="grade-key" aria-hidden="true">3</span></button>
        </div>
        <p class="study-shortcuts">快捷键：1 忘记 · 2 认识 · 3 秒懂 · R 重播发音</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 图鉴展开：图版在左、释读在右；无图时自然回到单栏，不保留空框。 */
.study-back {
  display: flex;
  flex-direction: column;
  gap: 22px;
  padding: clamp(18px, 2.4vw, 28px);
  border: 1px solid var(--c-border);
  border-top: 3px solid var(--c-primary);
  border-radius: var(--radius-panel);
  background: var(--c-surface);
  box-shadow: var(--shadow-md), var(--shadow-inset);
}
.study-entry-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--c-divider);
}
.study-entry-meta { min-width: 0; }
.specimen-mark {
  display: block;
  margin-bottom: 8px;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.13em;
  color: var(--c-text-faint);
}
.specimen-mark i { color: var(--c-cinnabar); font-style: normal; }
.entry-pos {
  font-family: var(--font-display);
  font-size: 14px;
  font-style: italic;
  color: var(--c-cinnabar);
}
.study-spread {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
}
.study-art { margin: 0; min-width: 0; }
.study-art-frame {
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-sm);
}
.plate-caption {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 2px 10px;
  border-bottom: 1px solid var(--c-divider);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--c-text-faint);
}
.image-feedback {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 10px;
  font-size: 11px;
  color: var(--c-text-muted);
}
.feedback-done { color: var(--c-primary); }
.study-notes {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 18px;
  min-width: 0;
}
.note-label {
  display: block;
  margin-bottom: 6px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.16em;
  color: var(--c-text-faint);
}
.study-meaning {
  margin: 0;
  font-size: clamp(22px, 2.4vw, 30px);
  font-weight: 600;
  line-height: 1.35;
  color: var(--c-primary);
}
.note-mnemonic {
  width: 100%;
  padding: 12px 16px;
  border-left: 2px solid var(--c-primary);
  border-radius: 0 var(--radius-control) var(--radius-control) 0;
  background: var(--c-primary-soft);
  font-size: 14px;
  line-height: 1.75;
}
.note-example {
  width: 100%;
  padding: 16px 0;
  border-top: 1px solid var(--c-divider);
  border-bottom: 1px solid var(--c-divider);
}
.example-en {
  margin: 0;
  font-family: var(--font-display);
  font-size: 18px;
  font-style: italic;
  line-height: 1.65;
  color: var(--c-text);
}
.example-zh {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.65;
  color: var(--c-text-muted);
}
.notebook-action { margin-top: auto; }
.study-reviewing {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding-top: 18px;
  border-top: 1px solid var(--c-divider);
}
.study-reviewing p { margin: 0; font-size: 12px; color: var(--c-text-muted); }
.study-grades {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  padding-top: 18px;
  border-top: 1px solid var(--c-divider);
}
.study-shortcuts {
  margin: -10px 0 0;
  text-align: center;
  font-size: 11px;
  color: var(--c-text-faint);
}

@media (min-width: 760px) {
  .study-spread.has-art {
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
    gap: clamp(24px, 3vw, 38px);
    align-items: start;
  }
  .study-art { position: sticky; top: 76px; }
}
@media (max-width: 480px) {
  .study-back { gap: 18px; padding: 16px; }
  .study-entry-head { flex-direction: column; gap: 10px; }
  .study-spread { gap: 20px; }
  .study-grades { gap: 7px; }
}

/*
 * 评分按钮三档：朱砂（忘记）/ 纸面（认识）/ 黛青（秒懂）。
 * 按压有物理反馈（translateY + scale），hover 轻微抬升；
 * 快捷键数字以小徽标呈现，不只靠颜色区分语义（文字标签始终在场）。
 */
.grade-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 12px 8px;
  border-radius: var(--radius-card);
  font-size: 14px;
  font-weight: 600;
  transition:
    transform var(--duration-fast) var(--ease-standard),
    box-shadow var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard),
    background-color var(--duration-fast) var(--ease-standard);
}

.grade-btn:hover {
  transform: translateY(-2px);
}

.grade-btn:active {
  transform: translateY(1px) scale(0.98);
}

.grade-btn:focus-visible {
  outline: 2px solid var(--c-primary);
  outline-offset: 2px;
}

.grade-forgot {
  border: 1px solid color-mix(in srgb, var(--c-cinnabar) 45%, transparent);
  background: var(--c-cinnabar-soft);
  color: var(--c-cinnabar);
}
.grade-forgot:hover {
  box-shadow: var(--shadow-sm);
}

.grade-known {
  border: 1px solid var(--c-border);
  background: var(--c-surface-muted);
  color: var(--c-text);
}
.grade-known:hover {
  box-shadow: var(--shadow-sm);
}

.grade-instant {
  border: 1px solid var(--c-primary);
  background: var(--c-primary-soft);
  color: var(--c-primary);
}
.grade-instant:hover {
  box-shadow: var(--shadow-sm);
}

.grade-key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border: 1px solid currentColor;
  border-radius: var(--radius-xs);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  opacity: 0.55;
}

@media (prefers-reduced-motion: reduce) {
  .grade-btn,
  .grade-btn:hover,
  .grade-btn:active {
    transform: none;
    transition: none;
  }
}
</style>