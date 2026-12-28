<script setup>
/**
 * 全屏星尘粒子背景层
 * - 固定 Canvas，z-index: 0，pointer-events: none，不遮挡内容（内容层 z-index: 1）
 * - 低透明度星尘缓慢漂浮 + 少量连线；鼠标视差 + 最大排斥位移
 * - 页面隐藏暂停；prefers-reduced-motion 时只渲染静态单帧
 * - devicePixelRatio 上限 2；FPS 过低自动降级（关闭连线、减半粒子）
 * - 所有参数来自 composables/particleConfig.js，可由调参面板实时修改
 */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { particleConfig as cfg } from '../composables/particleConfig.js';

const TAU = 6.283185307179586;
const FPS_FLOOR = 26;   // 平均 FPS 低于该值触发降级
const STRIDE = 8;       // 每个粒子占 8 个槽位：x, y, vx, vy, r, alpha, depth, colorIdx

const canvasRef = ref(null);
let ctx = null;
let palette = [];       // 当前风格对应的色板（全透明度色值，配合 globalAlpha 使用）
let data = null;        // 扁平数组存储粒子，避免每帧创建对象
let count = 0;          // 当前生效粒子数（降级时会减半）
let w = 0, h = 0;       // CSS 像素画布尺寸
let rafId = 0;
let last = 0;           // 上一帧时间戳
let paused = false;     // 页面隐藏时暂停
let degraded = false;   // 低 FPS 降级标记
let reduced = false;    // prefers-reduced-motion
let mx = -1, my = -1;   // 鼠标位置（-1 表示未移动过）
let fpsAcc = 0, fpsFrames = 0; // FPS 采样累加器
let offsetArr = null;   // 粒子偏移缓存 [ox, oy] * N：连线与画点共用，保证连线跟随粒子

// 氛围层样式：光晕强度实时联动配置
const atmosphereStyle = computed(() => {
  if (!cfg.glow) return { background: 'none' };
  const a1 = 0.06 * cfg.glowOpacity;   // 顶部 Notion Blue 微光
  const a2 = 0.04 * cfg.glowOpacity;   // 右下角暖粉微光
  return {
    background:
      `radial-gradient(ellipse 60% 40% at 50% 0%, rgba(0, 117, 222, ${a1}), transparent 70%),` +
      `radial-gradient(ellipse 50% 35% at 85% 100%, rgba(255, 100, 200, ${a2}), transparent 70%)`,
  };
});

// 暗角样式：强度实时联动配置
const vignetteStyle = computed(() => {
  if (!cfg.vignette) return { background: 'none' };
  const a = 0.07 * cfg.vignetteOpacity;
  return {
    background: `radial-gradient(ellipse 120% 120% at 50% 45%, transparent 62%, rgba(49, 48, 46, ${a}) 100%)`,
  };
});

// 简易随机数
function rand(a, b) {
  return a + Math.random() * (b - a);
}

// 按风格构建色板
function buildPalette() {
  if (cfg.style === 'blue') {
    // 蓝色星尘：Notion Blue 深浅两档
    palette = ['rgba(0, 117, 222, 1)', 'rgba(98, 174, 240, 1)'];
  } else if (cfg.style === 'colorful') {
    // 多彩星尘：12 色相环均匀取色
    palette = [];
    for (let i = 0; i < 12; i++) palette.push(`hsla(${i * 30}, 70%, 55%, 1)`);
  } else {
    // 暖灰星尘：暖深灰为主 + Notion Blue 点缀
    palette = ['rgba(49, 48, 46, 1)', 'rgba(0, 117, 222, 1)'];
  }
}

// 粒子取色：暖灰风 15% 蓝色点缀，其余风格均匀随机
function pickColorIndex() {
  if (cfg.style === 'warm') return Math.random() < 0.15 ? 1 : 0;
  return Math.floor(Math.random() * palette.length);
}

// 目标粒子数：移动端单独配置
function targetCount() {
  return window.innerWidth < 600 ? cfg.mobileCount : cfg.count;
}

// 初始化/重建粒子数据
function initParticles() {
  count = targetCount();
  data = new Float64Array(count * STRIDE);
  for (let i = 0; i < count; i++) {
    const o = i * STRIDE;
    data[o] = rand(0, w);                                  // x
    data[o + 1] = rand(0, h);                              // y
    data[o + 2] = rand(-cfg.speedMax, cfg.speedMax);       // vx
    data[o + 3] = rand(-cfg.speedMax, cfg.speedMax);       // vy
    data[o + 4] = rand(cfg.sizeRange[0], cfg.sizeRange[1]);   // r
    data[o + 5] = rand(cfg.alphaRange[0], cfg.alphaRange[1]); // alpha
    data[o + 6] = rand(0.5, 1.5);                          // depth（视差深度系数）
    data[o + 7] = pickColorIndex();                        // 色板索引
  }
}

// 画布尺寸自适应（DPR 上限 2）
function resize() {
  w = window.innerWidth;
  h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvasRef.value.width = Math.round(w * dpr);
  canvasRef.value.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  initParticles();
}

// 推进粒子位置，越界后环绕
function step() {
  for (let i = 0; i < count; i++) {
    const o = i * STRIDE;
    data[o] += data[o + 2];
    data[o + 1] += data[o + 3];
    if (data[o] < -4) data[o] = w + 4;
    else if (data[o] > w + 4) data[o] = -4;
    if (data[o + 1] < -4) data[o + 1] = h + 4;
    else if (data[o + 1] > h + 4) data[o + 1] = -4;
  }
}

// 统一计算所有粒子的视差 + 排斥偏移（写入缓存数组，避免每帧创建对象）
function computeOffsets() {
  if (!offsetArr || offsetArr.length !== count * 2) {
    offsetArr = new Float64Array(count * 2);
  }
  const halfX = w / 2, halfY = h / 2;
  const r2 = cfg.repelRadius * cfg.repelRadius;
  for (let i = 0; i < count; i++) {
    const o = i * STRIDE;
    let ox = 0, oy = 0;
    if (mx >= 0) {
      // 视差：按粒子深度系数做轻微偏移
      const depth = data[o + 6];
      ox += (mx - halfX) * cfg.parallax * depth;
      oy += (my - halfY) * cfg.parallax * depth;
      // 排斥：作用半径内线性推开，位移天然不超过 repelMax
      const dx = data[o] - mx, dy = data[o + 1] - my;
      const d2 = dx * dx + dy * dy;
      if (d2 < r2 && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = cfg.repelMax * (1 - d / cfg.repelRadius);
        ox += (dx / d) * push;
        oy += (dy / d) * push;
      }
    }
    offsetArr[i * 2] = ox;
    offsetArr[i * 2 + 1] = oy;
  }
}

// 渲染一帧：先统一计算偏移，再画连线与粒子（两者共用同一份偏移，连线跟随粒子移动）
function draw() {
  ctx.clearRect(0, 0, w, h);
  computeOffsets();

  // 少量粒子连线（降级或距离为 0 时跳过），使用偏移后坐标
  if (!degraded && cfg.linkDist > 0) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette[0];
    ctx.globalAlpha = cfg.linkAlpha;
    const limit2 = cfg.linkDist * cfg.linkDist;
    for (let i = 0; i < count; i++) {
      const io = i * STRIDE;
      const oi = i * 2;
      const x1 = data[io] + offsetArr[oi];
      const y1 = data[io + 1] + offsetArr[oi + 1];
      for (let j = i + 1; j < count; j++) {
        const jo = j * STRIDE;
        const oj = j * 2;
        const dx = x1 - (data[jo] + offsetArr[oj]);
        const dy = y1 - (data[jo + 1] + offsetArr[oj + 1]);
        if (dx * dx + dy * dy < limit2) {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(data[jo] + offsetArr[oj], data[jo + 1] + offsetArr[oj + 1]);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // 星尘粒子：直接复用缓存偏移（视差 + 排斥）
  for (let i = 0; i < count; i++) {
    const o = i * STRIDE;
    const oi = i * 2;
    ctx.globalAlpha = data[o + 5];
    ctx.fillStyle = palette[data[o + 7]];
    ctx.beginPath();
    ctx.arc(data[o] + offsetArr[oi], data[o + 1] + offsetArr[oi + 1], data[o + 4], 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// FPS 采样：连续 90 帧平均低于阈值则降级（关闭连线 + 粒子减半）
function monitorFps(dt) {
  fpsAcc += dt;
  fpsFrames++;
  if (fpsFrames >= 90) {
    const fps = 1000 / (fpsAcc / fpsFrames);
    fpsAcc = 0;
    fpsFrames = 0;
    if (!degraded && cfg.degrade && fps < FPS_FLOOR) {
      degraded = true;
      count = Math.floor(count / 2);
    }
  }
}

// 主循环
function loop(now) {
  rafId = requestAnimationFrame(loop);
  const dt = now - last;
  last = now;
  step();
  draw();
  monitorFps(dt);
}

// 页面隐藏暂停 / 恢复可见重启
function onVisibility() {
  if (document.hidden) {
    paused = true;
    cancelAnimationFrame(rafId);
  } else if (!paused) {
    return;
  } else {
    paused = false;
    last = performance.now();
    rafId = requestAnimationFrame(loop);
  }
}

// 鼠标移动（passive，仅记录坐标）
function onMove(e) {
  mx = e.clientX;
  my = e.clientY;
}

// 结构性参数（数量/尺寸/透明度/速度/风格/降级开关）变化时重建粒子；
// 运行时参数（连线/排斥/视差/氛围）每帧直接读取配置，无需重建
watch(
  () => [
    cfg.count, cfg.mobileCount,
    cfg.sizeRange[0], cfg.sizeRange[1],
    cfg.alphaRange[0], cfg.alphaRange[1],
    cfg.speedMax, cfg.style, cfg.degrade,
  ],
  () => {
    degraded = false;       // 参数调整后重置降级状态
    buildPalette();
    initParticles();
    if (reduced) draw();    // 静态模式下重绘单帧
  }
);

onMounted(() => {
  ctx = canvasRef.value.getContext('2d');
  reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  buildPalette();
  resize();

  if (reduced) {
    // 减少动态：只渲染静态单帧，不监听鼠标、不启动循环
    draw();
    return;
  }

  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', onMove, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  last = performance.now();
  rafId = requestAnimationFrame(loop);
});

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId);
  window.removeEventListener('resize', resize);
  window.removeEventListener('mousemove', onMove);
  document.removeEventListener('visibilitychange', onVisibility);
});
</script>

<template>
  <!-- 氛围层 + 粒子画布：全屏固定、不拦截交互 -->
  <div class="fx-layer" aria-hidden="true">
    <div class="fx-atmosphere" :style="atmosphereStyle"></div>
    <div class="fx-vignette" :style="vignetteStyle"></div>
    <canvas ref="canvasRef" class="fx-canvas"></canvas>
  </div>
</template>

<style scoped>
/* 粒子层容器：固定全屏，位于最底层；内容层用 z-index: 1 盖在其上 */
.fx-layer {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;   /* 不拦截任何鼠标 / 触摸交互 */
}

/* 氛围层：径向光晕（样式由配置驱动，见 atmosphereStyle） */
.fx-atmosphere {
  position: absolute;
  inset: 0;
}

/* 暗角层：边缘微微压暗，聚焦中心内容（样式由配置驱动，见 vignetteStyle） */
.fx-vignette {
  position: absolute;
  inset: 0;
}

/* 粒子画布铺满容器 */
.fx-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
</style>
