<script setup>
/**
 * 3D 海报展厅（全屏浮层）
 * - 接收按分区组织的游戏数据，交给 three.js 场景渲染成一条无缝长廊
 * - HUD 显示当前分区、注视海报名称与操作提示
 */
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { GalleryScene } from '../three/galleryScene.js';

const props = defineProps({
  sections: { type: Array, required: true }, // [{ label, games }]
});
const emit = defineEmits(['close']);

const canvasRef = ref(null);
const zoneLabel = ref('');
const focusLabel = ref('');
const loading = ref(true);
const pointerLocked = ref(false);
const sceneError = ref(false);
// 触屏设备不显示准心
const isTouchDevice = ref(false);
// 物品检视模式状态
const inspecting = ref(false);
const inspectGame = ref(null);
// 移动端左下虚拟摇杆状态：knob 相对摇杆圆心的偏移（像素）
const joystickOffset = ref({ x: 0, y: 0 });
const JOYSTICK_RADIUS = 44;
let joystickTouchId = null;
let joystickOrigin = { x: 0, y: 0 };

let scene = null;
let prevBodyOverflow = '';

// 展品总数：用于空数据兜底判断
const totalGames = computed(() =>
  props.sections.reduce((sum, section) => sum + (section.games?.length || 0), 0)
);

// Esc：检视模式下返回展厅（展厅模式下 Esc 用于释放鼠标锁定，由浏览器处理）
function onKeyDown(e) {
  if (e.code === 'Escape' && inspecting.value) {
    closeInspect();
  }
}

onMounted(() => {
  isTouchDevice.value = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  // 锁定页面滚动，避免 3D 全屏时背景页面跟随滚动
  prevBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  window.addEventListener('keydown', onKeyDown);

  if (totalGames.value === 0) {
    loading.value = false;
    return;
  }

  try {
    scene = new GalleryScene(canvasRef.value, props.sections, {
      onZoneChange: (label) => { zoneLabel.value = label; },
      onFocusChange: (label) => { focusLabel.value = label; },
      onLockChange: (locked) => { pointerLocked.value = locked; },
      onFirstReady: () => { loading.value = false; },
      onInspectChange: ({ active, game }) => {
        inspecting.value = active;
        inspectGame.value = game || null;
        // 进入检视时摇杆会被隐藏，需同步复位输入
        if (active) resetJoystick();
      },
    });
  } catch (error) {
    console.error('[Gallery3D] 3D 场景初始化失败：', error);
    sceneError.value = true;
    loading.value = false;
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  document.body.style.overflow = prevBodyOverflow;
  resetJoystick();
  scene?.dispose();
  scene = null;
});

function close() {
  emit('close');
}

// 打开当前聚焦海报的检视模式
function openInspect() {
  scene?.enterInspect();
}

// 退出检视模式返回展厅
function closeInspect() {
  scene?.exitInspect();
}

// ---- 移动端左下虚拟摇杆 ----
// 根据触点位置计算摇杆偏移并输出归一化移动向量
function updateJoystick(touch) {
  let dx = touch.clientX - joystickOrigin.x;
  let dy = touch.clientY - joystickOrigin.y;
  const length = Math.hypot(dx, dy);
  if (length > JOYSTICK_RADIUS) {
    dx = (dx / length) * JOYSTICK_RADIUS;
    dy = (dy / length) * JOYSTICK_RADIUS;
  }
  joystickOffset.value = { x: dx, y: dy };
  scene?.setJoystick(dx / JOYSTICK_RADIUS, dy / JOYSTICK_RADIUS);
}

function onJoystickStart(e) {
  const touch = e.changedTouches[0];
  if (!touch) return;
  joystickTouchId = touch.identifier;
  // 以摇杆底座圆心为原点，手指按在底座任意位置都能继续拖动
  const rect = e.currentTarget.getBoundingClientRect();
  joystickOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  updateJoystick(touch);
}

function onJoystickMove(e) {
  for (const touch of e.changedTouches) {
    if (touch.identifier !== joystickTouchId) continue;
    updateJoystick(touch);
  }
}

function onJoystickEnd(e) {
  for (const touch of e.changedTouches) {
    if (touch.identifier !== joystickTouchId) continue;
    resetJoystick();
  }
}

// 复位摇杆偏移与移动输入
function resetJoystick() {
  joystickTouchId = null;
  joystickOffset.value = { x: 0, y: 0 };
  scene?.setJoystick(0, 0);
}
</script>

<template>
  <div class="gallery3d" role="dialog" aria-label="3D 海报展厅">
    <template v-if="totalGames > 0 && !sceneError">
      <canvas
        ref="canvasRef"
        class="gallery3d-canvas"
        :class="{ locked: pointerLocked, inspecting }"
      ></canvas>

      <!-- 准心：桌面端控制视角时显示（单个圆点） -->
      <div v-if="!isTouchDevice && !inspecting" class="crosshair" aria-hidden="true"></div>

      <!-- 移动端左下虚拟移动摇杆 -->
      <div
        v-if="isTouchDevice && !inspecting"
        class="joystick"
        aria-label="虚拟移动摇杆"
        @touchstart.prevent="onJoystickStart"
        @touchmove.prevent="onJoystickMove"
        @touchend.prevent="onJoystickEnd"
        @touchcancel.prevent="onJoystickEnd"
      >
        <div
          class="joystick-knob"
          :style="{ transform: `translate(-50%, -50%) translate(${joystickOffset.x}px, ${joystickOffset.y}px)` }"
        ></div>
      </div>

      <!-- 展厅 HUD 浮层：不拦截画布交互，仅按钮可点 -->
      <div v-if="!inspecting" class="hud">
        <div class="hud-top">
          <div class="zone-badge">
            <span class="zone-name">{{ zoneLabel || '3D 展厅' }}</span>
            <span v-if="loading" class="zone-loading">海报加载中…</span>
          </div>
          <button type="button" class="hud-btn primary" @click="close">返回 2D 画廊</button>
        </div>

        <!-- 聚焦海报信息 + 检视入口 -->
        <div class="focus-bar" :class="{ show: !!focusLabel }">
          <span class="focus-name">{{ focusLabel }}</span>
          <button type="button" class="inspect-btn" @click="openInspect">检视海报</button>
        </div>

        <div class="hud-hint">
          <span class="desktop-hint">点击锁定鼠标 · WASD 移动 · 鼠标转向 · Shift 加速 · 空格跳跃 · Esc 退出控制 · 点击聚焦海报检视</span>
          <span class="mobile-hint">左下摇杆移动 · 右侧滑动转向 · 对准海报后点「检视海报」</span>
        </div>
      </div>

      <!-- 物品检视 HUD -->
      <div v-else class="hud inspect-hud">
        <div class="hud-top">
          <div class="zone-badge">
            <span class="zone-name">物品检视 · {{ inspectGame?.name || '' }}</span>
          </div>
          <button type="button" class="hud-btn primary" @click="closeInspect">返回展厅</button>
        </div>
        <div class="hud-hint">
          <span class="desktop-hint">拖动旋转查看 · 右键或 Esc 返回展厅</span>
          <span class="mobile-hint">单指拖动旋转 · 点右上角「返回展厅」</span>
        </div>
      </div>
    </template>

    <!-- 空数据 / WebGL 不可用兜底 -->
    <div v-else class="fallback">
      <p class="fallback-text">{{ sceneError ? '当前环境无法创建 3D 场景' : '暂无可浏览的游戏海报' }}</p>
      <button type="button" class="hud-btn primary" @click="close">返回 2D 画廊</button>
    </div>
  </div>
</template>

<style scoped>
.gallery3d {
  position: fixed;
  inset: 0;
  z-index: 300;
  background: #e8dfce;
  overflow: hidden;
}

.gallery3d-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: pointer;
}
.gallery3d-canvas.locked {
  cursor: none;
}
.gallery3d-canvas.inspecting {
  cursor: grab;
}
.gallery3d-canvas.inspecting:active {
  cursor: grabbing;
}

/* 准心：单个金色圆点，简洁不抢眼 */
.crosshair {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 6px;
  height: 6px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: #fff8e6;
  box-shadow: 0 0 4px rgba(40, 25, 10, 0.75), 0 0 10px rgba(232, 188, 82, 0.45);
  pointer-events: none;
  z-index: 5;
}

/* HUD 容器：整体不拦截事件 */
.hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.hud-top {
  position: absolute;
  top: 16px;
  left: 16px;
  right: 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.zone-badge {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 18px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(0, 0, 0, 0.1);
  backdrop-filter: blur(10px);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
  min-width: 0;
}
.zone-name {
  font-size: 14px;
  font-weight: 700;
  color: rgba(0, 0, 0, 0.9);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.zone-loading {
  font-size: 12px;
  font-weight: 600;
  color: #0075de;
  white-space: nowrap;
  animation: loading-pulse 1.2s ease-in-out infinite;
}
@keyframes loading-pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}

.hud-btn {
  pointer-events: auto;
  padding: 9px 18px;
  border: none;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.2s, box-shadow 0.2s;
}
.hud-btn.primary {
  background: #0075de;
  color: #fff;
  box-shadow: 0 4px 12px rgba(0, 117, 222, 0.28);
}
.hud-btn.primary:hover {
  background: #005bab;
}

/* 当前聚焦海报名称 + 检视入口 */
.focus-bar {
  position: absolute;
  left: 50%;
  bottom: 64px;
  transform: translateX(-50%) translateY(6px);
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: min(86vw, 720px);
  padding: 6px 8px 6px 18px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(0, 0, 0, 0.1);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.1);
  opacity: 0;
  transition: opacity 0.2s ease, transform 0.2s ease;
  pointer-events: none;
}
.focus-bar.show {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}
.focus-name {
  font-size: 14px;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.9);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.inspect-btn {
  pointer-events: auto;
  flex-shrink: 0;
  padding: 6px 14px;
  border: none;
  border-radius: 999px;
  background: #0075de;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s;
}
.inspect-btn:hover {
  background: #005bab;
}

.hud-hint {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  max-width: 92vw;
  padding: 7px 16px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.86);
  border: 1px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
  font-size: 13px;
  color: rgba(0, 0, 0, 0.62);
  text-align: center;
}
.mobile-hint {
  display: none;
}

/* 移动端左下虚拟摇杆：磨砂圆盘 + 象牙金描边摇杆帽，与展厅典雅风格统一 */
.joystick {
  position: absolute;
  left: 24px;
  bottom: 86px;
  z-index: 6;
  width: 116px;
  height: 116px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.34);
  border: 1.5px solid rgba(255, 255, 255, 0.78);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16), inset 0 0 18px rgba(255, 255, 255, 0.32);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  pointer-events: auto;
}
.joystick-knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #ffffff, #f3ead6 65%, #e2d3b4);
  border: 1px solid rgba(120, 90, 40, 0.35);
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.22);
  pointer-events: none;
}
.joystick-knob::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #0075de;
  opacity: 0.85;
  transform: translate(-50%, -50%);
}

.fallback {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
}
.fallback-text {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.72);
}

@media (max-width: 768px) {
  .hud-top {
    top: 12px;
    left: 12px;
    right: 12px;
  }
  .zone-badge {
    padding: 6px 12px;
  }
  .zone-name {
    font-size: 13px;
  }
  .hud-btn {
    padding: 8px 14px;
    font-size: 13px;
  }
  .desktop-hint {
    display: none;
  }
  .mobile-hint {
    display: inline;
  }
  .hud-hint {
    font-size: 12px;
    padding: 6px 12px;
    white-space: normal;
  }
  .focus-bar {
    bottom: 56px;
  }
  .focus-name {
    font-size: 13px;
  }
  .inspect-btn {
    padding: 5px 12px;
    font-size: 12px;
  }
  .joystick {
    left: 16px;
    bottom: 74px;
    width: 104px;
    height: 104px;
  }
  .joystick-knob {
    width: 46px;
    height: 46px;
  }
}
</style>
