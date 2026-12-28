/**
 * 粒子效果全局配置（响应式）
 * - ParticleBackground 每帧读取运行时参数
 * - 结构性参数（数量/尺寸/透明度/速度/风格）变更时自动重建粒子
 */
import { reactive } from 'vue';

// 默认配置
export const PARTICLE_DEFAULTS = {
  style: 'warm',            // 配色风格：warm 暖灰星尘 | blue 蓝色星尘 | colorful 多彩星尘
  count: 100,               // 桌面端粒子数
  mobileCount: 40,          // 移动端（<600px）粒子数
  sizeRange: [1, 3.5],      // 粒子半径范围 px
  alphaRange: [0.15, 0.45], // 粒子透明度范围
  speedMax: 0.4,            // 漂浮速度上限 px/帧
  linkDist: 110,            // 连线距离阈值 px（0 = 关闭连线）
  linkAlpha: 0.08,          // 连线透明度
  repelRadius: 140,         // 鼠标排斥作用半径 px
  repelMax: 19,             // 鼠标排斥最大位移 px
  parallax: 0.015,          // 鼠标视差系数
  glow: true,               // 氛围光晕开关
  glowOpacity: 1,           // 氛围光晕强度倍率
  vignette: true,           // 暗角开关
  vignetteOpacity: 1,       // 暗角强度倍率
  degrade: true,            // 低 FPS 自动降级开关
};

// 运行时全局配置（深拷贝默认值，避免共享引用）
export const particleConfig = reactive(JSON.parse(JSON.stringify(PARTICLE_DEFAULTS)));
