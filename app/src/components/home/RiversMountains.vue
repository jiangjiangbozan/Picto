<script setup lang="ts">
/**
 * 《千里江山》长卷 · 原创 SVG。
 *
 * 依北宋王希孟设色之法，不作臆造：
 *   · 远山施赭不施青绿——以暖色退远，是青绿山水的空间法则；
 *   · 主峰用石青罩染并以墨线勾勒，近坡用石绿、汁绿；
 *   · 天空掺赭墨，上深下浅；江水以汁绿染出；
 *   · 山坡施皴点，树用没骨，屋宇楼阁极小，只作意趣。
 *
 * 布局：卷首先以平远开阔的江面与远山起手（题名正落在这一片留白上），
 * 随后高远主峰与深远对峙依次登场，全卷交替平远、高远、深远三法。
 * 整卷横向 2400 单位，随页面滚动缓缓平移，如展卷观画。
 * 颜料全部走 --c-paint-*，随主题切换深浅两套。
 */
</script>

<template>
  <svg
    class="rivers-mountains"
    viewBox="0 0 2400 900"
    preserveAspectRatio="xMidYMax slice"
    aria-hidden="true"
  >
    <defs>
      <!-- 天光：赭墨掺入，上深下浅 -->
      <linearGradient id="rm-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" class="rm-sky-top" />
        <stop offset="42%" class="rm-sky-mid" />
        <stop offset="100%" class="rm-sky-bottom" />
      </linearGradient>
      <!-- 远山：赭色罩染 -->
      <linearGradient id="rm-far" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" class="rm-far-top" />
        <stop offset="26%" class="rm-far-mid" />
        <stop offset="100%" class="rm-far-bottom" />
      </linearGradient>
      <!-- 主峰：石青，山脚没入云气 -->
      <linearGradient id="rm-mid" x1="0.1" y1="0" x2="0.6" y2="1">
        <stop offset="0%" class="rm-mid-top" />
        <stop offset="52%" class="rm-mid-mid" />
        <stop offset="100%" class="rm-mid-bottom" />
      </linearGradient>
      <linearGradient id="rm-mid-2" x1="0.85" y1="0" x2="0.2" y2="1">
        <stop offset="0%" class="rm-mid-top" />
        <stop offset="54%" class="rm-mid-mid" />
        <stop offset="100%" class="rm-mid-bottom" />
      </linearGradient>
      <!-- 近坡：石绿 -->
      <linearGradient id="rm-near" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" class="rm-near-top" />
        <stop offset="100%" class="rm-near-bottom" />
      </linearGradient>
      <!-- 江水：汁绿 -->
      <linearGradient id="rm-water" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" class="rm-water-top" />
        <stop offset="100%" class="rm-water-bottom" />
      </linearGradient>
      <radialGradient id="rm-mist" cx="50%" cy="50%" r="50%">
        <stop offset="0%" class="rm-mist-core" />
        <stop offset="100%" class="rm-mist-edge" />
      </radialGradient>
    </defs>

    <!-- ══ 天空 ══ -->
    <g class="rm-layer rm-layer-far">
    <rect x="0" y="0" width="2400" height="900" fill="url(#rm-sky)" />

    <!-- ══ 远山：赭色平远一带。远山在雾中本无硬边，故只以极淡的暖色晕开 ══ -->
    <path
      class="rm-far"
      d="M0 404 C90 386 170 396 250 372 C330 348 400 364 470 342
         C540 320 610 336 690 316 C770 296 840 318 920 300
         C1000 282 1060 306 1140 290 C1220 274 1290 298 1370 284
         C1450 270 1520 294 1600 280 C1680 266 1750 290 1830 274
         C1910 258 1980 282 2060 266 C2140 250 2210 274 2290 258
         C2330 250 2370 252 2400 248 L2400 560 L0 560 Z"
    />
    <!-- 云气：远景与主景之间 -->
    <ellipse class="rm-mist" cx="760" cy="432" rx="540" ry="44" />
    <ellipse class="rm-mist is-second" cx="1980" cy="408" rx="450" ry="36" />
    </g>

    <g class="rm-layer rm-layer-mid">

    <!-- 辅峰：在主峰之左后，两峰相峙，破去单峰的呆板 -->
    <path
      class="rm-mid is-second"
      d="M1316 740 C1348 698 1384 678 1416 646 C1444 618 1458 584 1484 562
         C1508 542 1532 544 1544 564 C1556 584 1550 612 1562 640
         C1576 674 1600 696 1622 718 C1636 730 1644 738 1648 740 Z"
    />
    <path
      class="rm-contour"
      d="M1316 740 C1348 698 1384 678 1416 646 C1444 618 1458 584 1484 562
         C1508 542 1532 544 1544 564 C1556 584 1550 612 1562 640
         C1576 674 1600 696 1622 718 C1636 730 1644 738 1648 740"
    />

    <!-- ══ 高远 · 一峰独高 ══ -->
    <path
      class="rm-mid"
      d="M1540 740 C1578 654 1632 630 1684 578 C1726 536 1750 486 1786 448
         C1812 420 1828 356 1856 316 C1876 288 1898 272 1918 278
         C1940 284 1946 322 1958 354 C1972 392 1996 410 2016 444
         C2042 488 2074 510 2104 542 C2138 578 2164 636 2186 740 Z"
    />
    <path
      class="rm-contour"
      d="M1540 740 C1578 654 1632 630 1684 578 C1726 536 1750 486 1786 448
         C1812 420 1828 356 1856 316 C1876 288 1898 272 1918 278
         C1940 284 1946 322 1958 354 C1972 392 1996 410 2016 444
         C2042 488 2074 510 2104 542 C2138 578 2164 636 2186 740"
    />
    <!-- 背光面：螺青更重 -->
    <path
      class="rm-shade"
      d="M1918 278 C1940 284 1946 322 1958 354 C1972 392 1996 410 2016 444
         C2042 488 2074 510 2104 542 C2138 578 2164 636 2186 740 L2086 740
         C2064 626 2024 528 1990 448 C1962 380 1934 318 1918 278 Z"
    />
    <g class="rm-cun">
      <path d="M1600 664 l-14 26" />
      <path d="M1650 608 l-14 28" />
      <path d="M1704 548 l-13 26" />
      <path d="M1760 470 l-12 24" />
      <path d="M1810 396 l-10 24" />
      <path d="M1856 320 l-7 22" />
      <path d="M1894 282 l-4 22" />
      <path d="M1926 288 l8 22" />
      <path d="M1952 350 l12 22" />
      <path d="M1984 408 l13 24" />
      <path d="M2026 470 l13 24" />
      <path d="M2074 528 l12 24" />
    </g>
    <!-- 山脚石绿：青绿山水的近坡用汁绿，与主峰的石青分层 -->
    <path
      class="rm-slope"
      d="M1494 740 C1556 702 1616 688 1678 656 C1738 624 1788 602 1838 590
         C1888 578 1928 598 1968 608 C2008 618 2048 642 2082 670
         C2118 700 2148 722 2174 740 Z"
    />
    <path
      class="rm-contour is-slope"
      d="M1494 740 C1556 702 1616 688 1678 656 C1738 624 1788 602 1838 590
         C1888 578 1928 598 1968 608 C2008 618 2048 642 2082 670
         C2118 700 2148 722 2174 740"
    />
    <g class="rm-cun is-slope">
      <path d="M1560 700 l-11 20" />
      <path d="M1660 660 l-11 20" />
      <path d="M1760 616 l-10 19" />
      <path d="M1860 588 l-9 18" />
      <path d="M1980 610 l10 18" />
      <path d="M2080 666 l10 18" />
    </g>
    <!-- 高远主峰上的楼阁 -->
    <g class="rm-pavilion" transform="translate(1668 578)">
      <path d="M-22 0 q11 -9 22 -2 q11 -7 22 2 Z" />
      <path d="M-13 0 v-9 M13 0 v-9" />
      <path d="M-24 0 h48" />
    </g>

    <!-- ══ 卷尾再起 ══ -->
    <path
      class="rm-mid is-second"
      d="M2130 760 C2168 686 2204 660 2240 620 C2270 586 2290 540 2316 508
         C2336 480 2358 452 2380 466 C2394 474 2400 500 2400 522 L2400 760 Z"
    />
    <path
      class="rm-contour"
      d="M2130 760 C2168 686 2204 660 2240 620 C2270 586 2290 540 2316 508
         C2336 480 2358 452 2380 466 C2394 474 2400 500 2400 522"
    />
    <g class="rm-cun">
      <path d="M2170 700 l-12 24" />
      <path d="M2214 652 l-11 24" />
      <path d="M2256 594 l-10 22" />
      <path d="M2296 540 l-8 20" />
    </g>

    </g>

    <g class="rm-layer rm-layer-near">
    <!-- ══ 江面：汁绿染出 ══ -->
    <rect class="rm-water" x="0" y="690" width="2400" height="210" fill="url(#rm-water)" />
    <g class="rm-ripples">
      <path d="M120 716 q60 -9 120 0 t120 0" />
      <path d="M640 742 q64 -9 128 0 t128 0" />
      <path d="M1080 712 q58 -9 116 0 t116 0" />
      <path d="M1400 750 q66 -10 132 0 t132 0" />
      <path d="M1900 720 q58 -9 116 0 t116 0" />
      <path d="M2260 744 q62 -9 124 0" />
      <path d="M260 784 q70 -10 140 0 t140 0" />
      <path d="M820 812 q64 -9 128 0 t128 0" />
      <path d="M1560 800 q70 -10 140 0 t140 0" />
      <path d="M380 860 q72 -10 144 0 t144 0" />
      <path d="M1180 872 q66 -9 132 0 t132 0" />
      <path d="M1960 862 q70 -10 140 0 t140 0" />
    </g>
    <g class="rm-ripple is-light">
      <path d="M420 754 q48 -6 96 0 t96 0" />
      <path d="M1300 766 q52 -7 104 0 t104 0" />
      <path d="M2140 798 q50 -6 100 0 t100 0" />
    </g>
    <!-- 沙渚 -->
    <g class="rm-islet">
      <path d="M900 742 q46 -14 96 -4 q40 8 74 2 q-30 16 -84 14 q-56 -2 -86 -12 Z" />
    </g>
    <g class="rm-islet">
      <path d="M1700 770 q40 -12 84 -3 q34 7 62 2 q-26 14 -72 12 q-48 -2 -74 -11 Z" />
    </g>
    <!-- 扁舟 -->
    <g class="rm-boat" transform="translate(1050 754)">
      <path d="M-26 0 q26 13 52 0 q-26 -7 -52 0 Z" />
      <path d="M4 0 v-20" />
      <path d="M7 -20 q15 10 6 19" />
    </g>
    <g class="rm-boat" transform="translate(1450 806)">
      <path d="M-20 0 q20 10 40 0 q-20 -5 -40 0 Z" />
      <path d="M3 0 v-15" />
      <path d="M5 -15 q11 8 5 14" />
    </g>

    <!-- ══ 近景 · 石绿坡岸 ══ -->
    <path
      class="rm-near"
      d="M0 900 L0 764 C90 738 170 758 250 732 C330 706 410 728 480 706
         C530 692 570 688 606 694 L606 900 Z"
    />
    <g class="rm-cun is-near">
      <path d="M120 762 l-12 22" />
      <path d="M230 736 l-11 22" />
      <path d="M350 718 l-12 22" />
      <path d="M470 704 l-10 20" />
    </g>
    <!-- 没骨树：近岸的柳与松 -->
    <g class="rm-tree" transform="translate(180 754)">
      <path d="M0 0 C-2 -12 1 -22 0 -32" />
      <path d="M-18 -30 q9 -11 18 -7 q9 -4 18 7" />
      <path d="M-13 -20 q6 -9 13 -6 q7 -3 13 6" />
      <path d="M-7 -9 q3 -7 7 -5 q4 -2 7 5" />
    </g>
    <g class="rm-tree" transform="translate(420 714)">
      <path d="M0 0 C2 -10 0 -18 1 -26" />
      <path d="M-14 -22 q7 -9 14 -6 q7 -3 14 6" />
      <path d="M-9 -13 q4 -7 9 -5 q5 -2 9 5" />
    </g>

    <!-- ══ 泥金：金粉点在山脊与树梢 ══ -->
    <g class="rm-gold">
      <circle cx="1894" cy="284" r="2.2" />
      <circle cx="1918" cy="276" r="1.6" />
      <circle cx="1940" cy="290" r="1.8" />
      <circle cx="1786" cy="446" r="1.5" />
      <circle cx="1856" cy="318" r="1.7" />
      <circle cx="2316" cy="506" r="1.6" />
      <circle cx="2380" cy="464" r="1.9" />
      <circle cx="180" cy="752" r="1.4" />
      <circle cx="420" cy="712" r="1.4" />
    </g>
    </g>
  </svg>
</template>

<style scoped>
.rivers-mountains {
  display: block;
  width: 100%;
  height: 100%;
  /* 画意自身的呼吸：极缓的推拉，长周期、幅度极小，不喧哗 */
  animation: scroll-drift 46s ease-in-out infinite alternate;
}

/*
 * 纵深三层：指针在舞台上移动时，远山几乎不动、主峰微动、近水与沙渚动得最多，
 * 于是「纸上的山」有了前后距离。
 */
.rm-layer {
  transition: transform 0.7s var(--ease-standard);
}
.rm-layer-far {
  transform: translate(calc(var(--px, 0) * 7px), calc(var(--py, 0) * 5px));
}
.rm-layer-mid {
  transform: translate(calc(var(--px, 0) * 17px), calc(var(--py, 0) * 11px));
}
.rm-layer-near {
  transform: translate(calc(var(--px, 0) * 30px), calc(var(--py, 0) * 19px));
}

@keyframes scroll-drift {
  from { transform: scale(1) translate3d(-8px, 0, 0); }
  to { transform: scale(1.014) translate3d(8px, 0, 0); }
}

/* 天光：走「远山赭」语义变量，随浅/深主题自动转暖转夜，不再是写死的浅色。 */
.rm-sky-top { stop-color: var(--c-paint-far); stop-opacity: 0.3; }
.rm-sky-mid { stop-color: var(--c-paint-far); stop-opacity: 0.14; }
.rm-sky-bottom { stop-color: var(--c-paint-far); stop-opacity: 0; }

/* 远山：赭 */
.rm-far { fill: url(#rm-far); }
/* 远山：边缘不硬，山形若有若无，方合「远」的空气透视 */
.rm-far-top { stop-color: var(--c-paint-far); stop-opacity: 0.1; }
.rm-far-mid { stop-color: var(--c-paint-far); stop-opacity: 0.26; }
.rm-far-bottom { stop-color: var(--c-paint-far); stop-opacity: 0.01; }

/* 中景：石青 */
.rm-mid { fill: url(#rm-mid); }
.rm-mid.is-second { fill: url(#rm-mid-2); }
.rm-mid-top { stop-color: var(--c-paint-stone-blue); stop-opacity: 0.95; }
.rm-mid-mid { stop-color: var(--c-paint-stone-blue); stop-opacity: 0.76; }
.rm-mid-bottom { stop-color: var(--c-paint-stone-blue); stop-opacity: 0.14; }
.rm-shade {
  fill: var(--c-paint-indigo);
  opacity: 0.42;
}

/* 勾线与皴 */
.rm-contour {
  fill: none;
  stroke: var(--c-paint-dai);
  stroke-width: 2.1;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.52;
}
.rm-contour.is-far {
  stroke-width: 1.2;
  opacity: 0.1;
}
.rm-slope { fill: url(#rm-near); }
.rm-contour.is-slope {
  stroke-width: 1.7;
  opacity: 0.4;
}
.rm-cun.is-slope path { opacity: 0.3; }
.rm-cun path {
  stroke: var(--c-paint-dai);
  stroke-width: 2.4;
  stroke-linecap: round;
  opacity: 0.38;
}
.rm-cun.is-near path { opacity: 0.3; }

/* 近坡：石绿 */
.rm-near { fill: url(#rm-near); }
.rm-near-top { stop-color: var(--c-paint-near); stop-opacity: 0.95; }
.rm-near-bottom { stop-color: var(--c-paint-bamboo); stop-opacity: 0.72; }

/* 江水：汁绿 */
.rm-water { fill: url(#rm-water); }
.rm-water-top { stop-color: var(--c-paint-bamboo); stop-opacity: 0.36; }
.rm-water-bottom { stop-color: var(--c-paint-stone-blue); stop-opacity: 0.22; }
.rm-ripples path {
  fill: none;
  stroke: var(--c-paint-stone-blue);
  stroke-width: 2.2;
  stroke-linecap: round;
  opacity: 0.3;
}
.rm-ripple.is-light path {
  stroke: var(--c-paint-rice);
  opacity: 0.44;
}
.rm-islet path { fill: var(--c-paint-bamboo); opacity: 0.74; }
.rm-boat path { fill: var(--c-paint-dai); opacity: 0.68; }

/* 屋宇 */
.rm-pavilion path {
  fill: none;
  stroke: var(--c-paint-dai);
  stroke-width: 2;
  stroke-linejoin: round;
  opacity: 0.62;
}

/* 没骨树 */
.rm-tree path {
  fill: none;
  stroke: var(--c-paint-near);
  stroke-width: 3;
  stroke-linecap: round;
  opacity: 0.85;
}

/* 云气 */
.rm-mist { fill: url(#rm-mist); }
.rm-mist.is-second { opacity: 0.8; }
.rm-mist-core { stop-color: var(--c-paint-rice); stop-opacity: 0.86; }
.rm-mist-edge { stop-color: var(--c-paint-rice); stop-opacity: 0; }

/* 泥金 */
.rm-gold circle {
  fill: var(--c-paint-gold);
  opacity: 0.85;
}
</style>
