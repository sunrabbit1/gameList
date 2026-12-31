<script setup>
import UploadGame from './UploadGame.vue'

const isDev = import.meta.env.DEV

const props = defineProps({
  years: { type: Array, required: true },        // 数字数组（降序）
  activeYear: { type: [String, Number], default: 'all' },
});

const emit = defineEmits(['update:activeYear', 'open-3d']);

// 全部游戏 + 各年份合集：组合成 [{ key, label }]
const tabs = (props) => [
  { key: 'all', label: '全部游戏' },
  ...props.years.map((y) => ({ key: String(y), label: `${y} 年合集` })),
];

function select(key) {
  emit('update:activeYear', key === 'all' ? 'all' : Number(key));
}
</script>

<template>
  <header class="app-header">
    <!-- 只在开发环境显示上传按钮 -->
    <UploadGame v-if="isDev" class="upload-btn" />
    <nav class="year-nav">
      <div class="year-tabs">
        <button
          v-for="t in tabs(props)"
          :key="t.key"
          type="button"
          class="tab-item"
          :class="{ active: String(activeYear) === t.key }"
          @click="select(t.key)"
        >
          {{ t.label }}
        </button>
      </div>
    </nav>
    <!-- 进入 3D 海报展厅 -->
    <button type="button" class="mode-btn" @click="emit('open-3d')">3D 展厅</button>
  </header>
</template>

<style scoped>
/* Notion 风格：暖白磨砂导航，1px 轻边框 + 极淡阴影，不遮挡背景图 */
.app-header {
  position: sticky;
  top: 0;
  z-index: 100;
  background: rgba(255, 255, 255, 0.82);
  backdrop-filter: blur(12px) saturate(1.5);
  -webkit-backdrop-filter: blur(12px) saturate(1.5);
  border-bottom: 1px solid rgba(0, 0, 0, 0.1);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
  height: 60px;                    /* 固定高度 */
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  overflow: hidden;
}
.upload-btn {
  position: absolute;
  left: 20px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 10;
}
/* 3D 展厅入口：独立于年份标签滚动区之外的胶囊按钮，使用 Notion Blue 主色 */
.mode-btn {
  flex-shrink: 0;
  margin-left: 4px;
  padding: 8px 16px;
  border: none;
  border-radius: 999px;
  background: #0075de;
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 2px 8px rgba(0, 117, 222, 0.28);
  transition: background 0.2s;
}
.mode-btn:hover { background: #005bab; }
.year-nav {
  flex: 1;                        /* 占据按钮左侧全部空间，标签只在此区域内滚动，不与按钮重叠 */
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.year-nav::-webkit-scrollbar { display: none; }
.year-tabs {
  display: flex;                  /* 横向排列，空间足够时居中，超出时可完整滚动 */
  align-items: center;
  width: max-content;
  margin: 0 auto;
  padding: 0 24px;
}

.tab-item {
  flex-shrink: 0;
  position: relative;
  background: transparent;
  border: none;
  font-size: 16px;
  font-weight: 600;
  padding: 0 28px;
  height: 60px;
  line-height: 60px;
  letter-spacing: 0.5px;
  color: rgba(0, 0, 0, 0.55);      /* 未选中：暖灰次级文字 */
  cursor: pointer;
  transition: color 0.2s;
}
.tab-item:hover { color: rgba(0, 0, 0, 0.95); }   /* 悬停：暖近黑 */
.tab-item.active { color: #0075de; }              /* 选中：Notion Blue */

/* 选中态底部指示条（2px 圆角短横线） */
.tab-item.active::after {
  content: '';
  position: absolute;
  left: 26px;
  right: 26px;
  bottom: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: #0075de;
}

@media (max-width: 600px) {
  .app-header {
    height: 48px;
    gap: 6px;
    padding: 0 8px 0 6px;
  }
  .year-tabs { padding: 0 4px; }
  .mode-btn {
    margin-left: 0;
    padding: 6px 12px;
    font-size: 12px;
  }
  .tab-item {
    font-size: 15px;
    font-weight: 600;
    padding: 0 14px;
    height: 48px;
    line-height: 48px;
    letter-spacing: 0.5px;
  }
  .tab-item.active::after { left: 14px; right: 14px; }
}
</style>
