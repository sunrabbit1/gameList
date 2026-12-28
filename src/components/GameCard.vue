<script setup>
import { ref } from 'vue';

const props = defineProps({
  game: { type: Object, required: true },
});

const isLoaded = ref(false);
const hasError = ref(false);

function onLoad() {
  isLoaded.value = true;
}
function onError() {
  hasError.value = true;
}
</script>

<template>
  <div class="game-card">
    <!-- 加载错误占位 -->
    <div v-if="hasError" class="cover-fallback">
      <span>封面缺失</span>
    </div>

    <!-- 正常图片（含懒加载 + 渐显） -->
    <img
      v-else
      :src="game.cover"
      :alt="game.name"
      loading="lazy"
      decoding="async"
      @load="onLoad"
      @error="onError"
      :class="{ loaded: isLoaded }"
    />

    <div class="name">{{ game.name }}</div>
  </div>
</template>

<style scoped>
.game-card {
  border: 5px solid #1a1a1a;              /* 暖黑描边，比纯黑柔和，保留贴纸质感 */
  border-radius: 12px;
  background: #fff;
  overflow: hidden;
  max-width: 240px;
  width: 100%;
  box-sizing: border-box;          /* border 计入 max-width，避免外扩 */
  min-width: 0;                     /* 允许 grid item 收缩到 0，1fr 不会被子元素内容撑大 */
  box-shadow:
    rgba(0, 0, 0, 0.04) 0px 4px 18px,
    rgba(0, 0, 0, 0.027) 0px 2px 8px,
    rgba(0, 0, 0, 0.02) 0px 0.8px 3px,
    rgba(0, 0, 0, 0.01) 0px 0.2px 1px;
  transition:
    transform 0.3s ease,
    box-shadow 0.3s ease;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  will-change: transform;
}
/* 悬停：轻微上浮 + 阴影加深（多层深阴影，自然光感） */
.game-card:hover {
  transform: translateY(-4px);
  box-shadow:
    rgba(0, 0, 0, 0.01) 0px 1px 3px,
    rgba(0, 0, 0, 0.02) 0px 3px 7px,
    rgba(0, 0, 0, 0.02) 0px 7px 15px,
    rgba(0, 0, 0, 0.04) 0px 14px 28px,
    rgba(0, 0, 0, 0.05) 0px 23px 52px;
}
.game-card img {
  width: 100%;
  max-width: 100%;                  /* 兜底：防止原始尺寸撑大 min-content */
  height: 350px;
  /* object-fit: cover; */
  display: block;
  background: #f6f5f4;              /* 暖白占位底色 */
  opacity: 0;
  transition: opacity 0.3s;
}
@media (max-width: 600px) {
  .game-card img {
    height: 220px;
  }
  .game-card:hover {
    transform: none;
    box-shadow:
      rgba(0, 0, 0, 0.04) 0px 4px 18px,
      rgba(0, 0, 0, 0.027) 0px 2px 8px,
      rgba(0, 0, 0, 0.02) 0px 0.8px 3px,
      rgba(0, 0, 0, 0.01) 0px 0.2px 1px;
  }
}
.game-card img.loaded {
  opacity: 1;
}
.cover-fallback {
  width: 100%;
  height: 350px;
  background: #f6f5f4;              /* 暖白占位底色 */
  display: flex;
  align-items: center;
  justify-content: center;
  color: #a39e98;                   /* 暖灰提示文字 */
  font-size: 14px;
}
@media (max-width: 600px) {
  .cover-fallback {
    height: 220px;
  }
}
.game-card .name {
  height: 50px;
  padding: 6px 8px;
  font-size: 18px;
  font-weight: bold;
  line-height: 1.4;
  text-align: center;
  display: flex;
  align-items: center;       /* 垂直居中 */
  justify-content: center;   /* 水平居中 */
  /* overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap; */
  border-top: 1px solid rgba(0, 0, 0, 0.06);   /* 更轻的内部分隔线 */
  color: rgba(0, 0, 0, 0.95);                  /* 暖近黑，不刺眼 */
  font-family: 'Smiley Sans', -apple-system, BlinkMacSystemFont,
    'Segoe UI', 'PingFang SC', 'Hiragino Sans GB',
    'Microsoft YaHei', sans-serif;
}

/* 得意黑（Smiley Sans）字体加载 */
@font-face {
  font-family: 'Smiley Sans';
  src: url('https://cdn.jsdelivr.net/npm/@fontpkg/smiley-sans@2.0.4/SmileySans-Oblique.otf.woff2') format('woff2');
  font-display: swap;
}
</style>
