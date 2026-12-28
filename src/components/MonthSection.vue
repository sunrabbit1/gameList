<script setup>
import GameCard from './GameCard.vue';

defineProps({
  monthLabel: { type: String, required: true },
  games: { type: Array, required: true },
});
</script>

<template>
  <section class="month-section">
    <h3 class="month-title">
      <span class="line line-left"></span>
      <span class="dot"></span>
      <span class="text">{{ monthLabel }}</span>
      <span class="dot"></span>
      <span class="line line-right"></span>
    </h3>
    <div class="game-grid">
      <GameCard v-for="g in games" :key="g.id" :game="g" />
    </div>
  </section>
</template>

<style scoped>
.month-section {
  margin-bottom: 28px;
}
.month-section:last-child {
  margin-bottom: 0;
}
.month-title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin: 0 0 16px;
}
/* 两侧横线：向标签方向轻微渐显，蓝色仅作淡点缀 */
.month-title .line {
  flex: 1;
  max-width: 220px;
  height: 2px;
  border-radius: 1px;
}
.line-left {
  background: linear-gradient(to right, transparent, rgba(0, 117, 222, 0.22));
}
.line-right {
  background: linear-gradient(to right, rgba(0, 117, 222, 0.22), transparent);
}

/* 线端装饰圆点：低透明度，不抢眼 */
.month-title .dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #0075de;
  opacity: 0.4;
  flex-shrink: 0;
}

/* 月份标签：低调白丸 + 轻边框，仅做分组标识，不抢海报视觉 */
.month-title .text {
  font-size: 22px;
  font-weight: 700;
  color: rgba(0, 0, 0, 0.8);
  letter-spacing: 1px;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(0, 0, 0, 0.1);
  padding: 4px 20px;
  border-radius: 9999px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04), 0 2px 8px rgba(0, 0, 0, 0.03);
}
.month-section .game-grid {
  display: grid;
  justify-items: center;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  /* column-gap: 16px;   */
  gap: 16px;
}
@media (max-width: 600px) {
  .month-section {
    margin-bottom: 20px;
  }
  .month-title {
    gap: 10px;
    margin: 0 0 12px;
  }
  .month-title .line {
    max-width: 80px;
  }
  .month-title .dot {
    width: 5px;
    height: 5px;
  }
  .month-title .text {
    font-size: 18px;
    letter-spacing: 1px;
    padding: 3px 14px;
  }
  .month-section .game-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
  }
}
</style>
