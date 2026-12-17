<script setup lang="ts">
/**
 * 功能入口图版 · 原创绢本插画（矢量，随深浅主题自适应）。
 *
 * 每一版只画这一门功课真正要用的东西，主体占据画面，绝不放风景照凑数：
 *   词书中心 —— 三函线装古籍 + 封面朱色题签 + 案上展开的书页（读书）；
 *   机考模拟 —— 计算机显示器上的试卷（界栏 + 作答格）+ 计时沙漏 + 鼠标（上机限时作答）；
 *   词汇听写 —— 铺开的素笺 + 落笔墨痕 + 右侧递来的声波（边听边写）；
 *   同义替换 —— 两张形制不同却可互换的题签 + 双向 ⇄ 箭头（异形同义，可相互替换）。
 *
 * 设色沿用《千里江山图》：石青、蛤白、泥金、朱砂、黛墨，全部走 --c-paint-* 语义变量，
 * 因此浅色与深色两套主题下都成立。画幅统一 480×180：图版铺满横幅，缩略图取中段。
 */
defineProps<{
  /** 图版种类 */
  kind: 'books' | 'exam' | 'writing' | 'synonym'
  /** 大图版（主入口）标记，仅作语义，不影响绘制 */
  large?: boolean
}>()
</script>

<template>
  <!-- ══ 词书中心：三函线装书 + 展卷 ══ -->
  <svg
    v-if="kind === 'books'"
    class="plate-svg"
    viewBox="0 0 480 180"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <path class="pl-baseline" d="M28 156 H452" />
    <g class="pl-books">
      <rect x="126" y="130" width="198" height="24" rx="2" />
      <rect class="pl-page" x="312" y="130" width="14" height="24" rx="1" />
      <path class="pl-gold" d="M140 142 H300" />
      <rect x="136" y="110" width="176" height="22" rx="2" />
      <rect class="pl-page" x="300" y="110" width="14" height="22" rx="1" />
      <path class="pl-gold" d="M150 121 H290" />
      <rect x="128" y="90" width="150" height="22" rx="2" />
      <rect class="pl-page" x="266" y="90" width="14" height="22" rx="1" />
      <path class="pl-gold" d="M142 101 H256" />
      <rect class="pl-title-slip" x="250" y="95" width="24" height="11" rx="1" />
      <path class="pl-cinnabar" d="M148 152 h9 v20 l-4.5 -5 l-4.5 5 Z" />
    </g>
    <g class="pl-open">
      <path d="M330 128 L446 118 L452 138 L336 150 Z" />
      <path class="pl-rule" d="M346 130 l86 -7 M348 137 l84 -7 M350 144 l80 -6" />
    </g>
  </svg>

  <!-- ══ 机考模拟：显示器上的试卷 + 沙漏 + 鼠标 ══ -->
  <svg
    v-else-if="kind === 'exam'"
    class="plate-svg"
    viewBox="0 0 480 180"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <path class="pl-baseline" d="M24 160 H456" />
    <!-- 显示器 -->
    <rect class="pl-screen-frame" x="60" y="34" width="196" height="116" rx="7" />
    <rect class="pl-screen" x="72" y="46" width="172" height="86" rx="3" />
    <!-- 屏上试卷：界栏 + 作答格 -->
    <path class="pl-rule" d="M88 64 l72 -3 M88 76 l72 -3 M88 88 l50 -2" />
    <g class="pl-bubble">
      <circle cx="96" cy="110" r="6" />
      <circle cx="118" cy="109" r="6" />
      <circle cx="140" cy="108" r="6" />
      <circle cx="162" cy="107" r="6" />
    </g>
    <circle class="pl-bubble-fill" cx="118" cy="109" r="3.4" />
    <!-- 支架与底座 -->
    <path class="pl-monitor-stand" d="M148 150 h20 v9 h-20 Z" />
    <rect class="pl-monitor-stand" x="128" y="159" width="60" height="5" rx="2" />
    <!-- 沙漏：计时 -->
    <g class="pl-hourglass">
      <path d="M300 78 h44 v6 h-44 Z M300 130 h44 v6 h-44 Z" />
      <path d="M305 84 h34 l-17 20 Z M305 130 h34 l-17 -20 Z" />
      <path class="pl-sand" d="M312 120 h20 l-10 -14 Z" />
      <path class="pl-sand is-flow" d="M320 104 v12" />
    </g>
    <!-- 鼠标 -->
    <g class="pl-mouse">
      <rect x="386" y="112" width="34" height="46" rx="17" />
      <path d="M403 112 v16" />
    </g>
  </svg>

  <!-- ══ 词汇听写：素笺 + 执笔 + 声波 ══ -->
  <svg
    v-else-if="kind === 'writing'"
    class="plate-svg"
    viewBox="0 0 480 180"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <path class="pl-baseline" d="M20 160 H460" />
    <path class="pl-sheet" d="M70 116 L330 106 L340 172 L80 180 Z" />
    <path class="pl-ink-stroke" d="M118 150 q36 -34 74 -14 q30 16 60 -6" />
    <path class="pl-ink-stroke is-thin" d="M150 132 q22 -12 42 -4" />
    <!-- 声波：听写之「听」 -->
    <g class="pl-wave">
      <path d="M352 66 a26 26 0 0 1 0 42" />
      <path d="M368 58 a40 40 0 0 1 0 58" />
      <path d="M384 50 a54 54 0 0 1 0 74" />
    </g>
    <!-- 执笔：自右上斜入 -->
    <g class="pl-brush">
      <path d="M300 64 l54 52 l-9 9 l-54 -52 Z" />
      <path class="pl-brush-tip" d="M296 69 l-22 22 l9 9 l22 -22 Z" />
    </g>
    <!-- 砚与墨锭 -->
    <g class="pl-inkstone">
      <ellipse class="pl-stone" cx="392" cy="152" rx="26" ry="11" />
      <rect class="pl-ink-bar" x="378" y="132" width="26" height="10" rx="1" />
    </g>
  </svg>

  <!-- ══ 同义替换：两张可互换的题签 + 双向 ⇄ ══ -->
  <svg
    v-else
    class="plate-svg"
    viewBox="0 0 480 180"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <path class="pl-baseline" d="M28 150 H452" />
    <!-- 左题签：形制甲 -->
    <g class="pl-tag">
      <rect x="78" y="50" width="120" height="82" rx="5" />
      <path class="pl-tag-line" d="M96 74 h70 M96 88 h78 M96 102 h52" />
      <rect class="pl-tag-seal" x="96" y="110" width="15" height="15" rx="2" />
      <rect class="pl-tag-slug" x="118" y="113" width="30" height="10" rx="1" />
    </g>
    <!-- 右题签：形制乙（与左形制不同，义却相同） -->
    <g class="pl-tag">
      <rect x="282" y="50" width="120" height="82" rx="5" />
      <path class="pl-tag-line" d="M300 76 h60 M300 92 h78 M300 108 h44" />
      <circle class="pl-tag-seal" cx="310" cy="118" r="8" />
      <rect class="pl-tag-slug" x="326" y="113" width="34" height="10" rx="1" />
    </g>
    <!-- 双向替换箭头 ⇄ -->
    <g class="pl-swapbig">
      <path d="M212 74 h40" />
      <path class="pl-arrowhead" d="M252 69 l14 5 l-14 5 Z" />
      <path d="M268 106 h-40" />
      <path class="pl-arrowhead" d="M228 101 l-14 5 l14 5 Z" />
    </g>
  </svg>
</template>

<style scoped>
.plate-svg {
  display: block;
  width: 100%;
  height: 100%;
}

/* 案几基线（各版共用） */
.pl-baseline {
  fill: none;
  stroke: var(--c-paint-dai);
  stroke-width: 1.4;
  opacity: 0.26;
}

/* ── 词书：线装书 ── */
.pl-books rect {
  fill: var(--c-paint-stone-blue);
}
.pl-books .pl-page {
  fill: var(--c-paint-rice);
  opacity: 0.95;
}
.pl-gold {
  fill: none;
  stroke: var(--c-paint-gold);
  stroke-width: 1.2;
  opacity: 0.85;
}
.pl-title-slip {
  fill: var(--c-paint-rice);
  opacity: 0.9;
}
.pl-cinnabar {
  fill: var(--c-cinnabar);
  opacity: 0.9;
}
.pl-open path {
  fill: var(--c-paint-rice);
  opacity: 0.95;
}
.pl-rule {
  fill: none;
  stroke: var(--c-paint-dai);
  stroke-width: 1;
  opacity: 0.32;
}

/* ── 机考：显示器、作答格、鼠标 ── */
.pl-screen-frame {
  fill: var(--c-paint-rice);
  fill-opacity: 0.35;
  stroke: var(--c-paint-dai);
  stroke-width: 2.6;
  opacity: 0.85;
}
.pl-screen {
  fill: var(--c-paint-rice);
  opacity: 0.92;
  stroke: var(--c-paint-stone-blue);
  stroke-width: 1.2;
  stroke-opacity: 0.4;
}
.pl-monitor-stand {
  fill: var(--c-paint-dai);
  opacity: 0.65;
}
.pl-bubble circle {
  fill: none;
  stroke: var(--c-paint-dai);
  stroke-width: 1.3;
  opacity: 0.5;
}
.pl-bubble-fill {
  fill: var(--c-paint-stone-blue);
  opacity: 0.9;
}
.pl-hourglass path {
  fill: none;
  stroke: var(--c-paint-dai);
  stroke-width: 1.6;
  opacity: 0.62;
}
.pl-hourglass .pl-sand {
  fill: var(--c-ochre);
  stroke: none;
  opacity: 0.85;
}
.pl-hourglass .pl-sand.is-flow {
  fill: none;
  stroke: var(--c-ochre);
  stroke-width: 1.4;
  opacity: 0.7;
}
.pl-mouse rect {
  fill: var(--c-paint-rice);
  fill-opacity: 0.6;
  stroke: var(--c-paint-dai);
  stroke-width: 1.6;
  opacity: 0.7;
}
.pl-mouse path {
  fill: none;
  stroke: var(--c-paint-dai);
  stroke-width: 1.3;
  opacity: 0.55;
}

/* ── 笔（听写） ── */
.pl-brush path {
  fill: var(--c-ochre);
  opacity: 0.78;
}
.pl-brush .pl-brush-tip {
  fill: var(--c-paint-dai);
  opacity: 0.88;
}

/* ── 听写：素笺、墨痕、声波、砚 ── */
.pl-sheet {
  fill: var(--c-paint-rice);
  opacity: 0.96;
}
.pl-ink-stroke {
  fill: none;
  stroke: var(--c-paint-dai);
  stroke-width: 9;
  stroke-linecap: round;
  opacity: 0.82;
}
.pl-ink-stroke.is-thin {
  stroke-width: 4;
  opacity: 0.5;
}
.pl-wave path {
  fill: none;
  stroke: var(--c-paint-stone-blue);
  stroke-width: 2.4;
  stroke-linecap: round;
  opacity: 0.6;
}
.pl-stone {
  fill: var(--c-paint-stone-blue);
  opacity: 0.5;
}
.pl-ink-bar {
  fill: var(--c-paint-dai);
  opacity: 0.82;
}

/* ── 同义：题签与替换箭头 ── */
.pl-tag rect:first-child {
  fill: var(--c-paint-rice);
  fill-opacity: 0.96;
  stroke: var(--c-paint-dai);
  stroke-width: 1.8;
  opacity: 0.9;
}
.pl-tag-line {
  fill: none;
  stroke: var(--c-paint-dai);
  stroke-width: 1.6;
  opacity: 0.42;
  stroke-linecap: round;
}
.pl-tag-seal {
  fill: var(--c-cinnabar);
  opacity: 0.88;
}
.pl-tag-slug {
  fill: var(--c-paint-stone-blue);
  opacity: 0.5;
}
.pl-swapbig path {
  fill: none;
  stroke: var(--c-cinnabar);
  stroke-width: 2.6;
  stroke-linecap: round;
  opacity: 0.85;
}
.pl-swapbig .pl-arrowhead {
  fill: var(--c-cinnabar);
  stroke: none;
  opacity: 0.9;
}
</style>
