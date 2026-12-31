/**
 * 3D 展厅程序化贴图与封面图集工具
 * - 建筑贴图全部由 Canvas 实时绘制，不依赖额外静态资源
 * - 游戏封面按 4×4 图集打包，单张贴图承载 16 张海报，减少纹理与绘制调用
 */
import * as THREE from 'three';

export const ATLAS_COLS = 4;
export const ATLAS_ROWS = 4;

/**
 * 创建可重复平铺的 CanvasTexture
 * @param {HTMLCanvasElement} canvas 画布
 * @returns {THREE.CanvasTexture}
 */
function toRepeatingTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * 大理石地板贴图：奶油白底 + 金色砖缝 + 交叉点菱星
 */
export function createFloorTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  // 奶油白底色
  ctx.fillStyle = '#f5efe2';
  ctx.fillRect(0, 0, size, size);

  // 柔和大理石纹理
  for (let i = 0; i < 140; i++) {
    ctx.strokeStyle = `rgba(205, 188, 162, ${0.07 + Math.random() * 0.08})`;
    ctx.lineWidth = 1 + Math.random() * 1.5;
    const sx = Math.random() * size;
    const sy = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(
      sx + (Math.random() - 0.5) * 150, sy + (Math.random() - 0.5) * 110,
      sx + (Math.random() - 0.5) * 150, sy + (Math.random() - 0.5) * 110,
      sx + (Math.random() - 0.5) * 200, sy + (Math.random() - 0.5) * 150
    );
    ctx.stroke();
  }

  // 金色砖缝（2×2 大砖）
  const half = size / 2;
  ctx.strokeStyle = 'rgba(214, 174, 92, 0.5)';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, size - 6, size - 6);
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(half, size);
  ctx.moveTo(0, half);
  ctx.lineTo(size, half);
  ctx.stroke();

  // 交叉点金色小菱星
  ctx.fillStyle = 'rgba(230, 186, 92, 0.7)';
  const points = [[half, half], [half, 0], [0, half], [size, half], [half, size]];
  points.forEach(([px, py]) => {
    ctx.beginPath();
    ctx.moveTo(px, py - 9);
    ctx.lineTo(px + 9, py);
    ctx.lineTo(px, py + 9);
    ctx.lineTo(px - 9, py);
    ctx.closePath();
    ctx.fill();
  });

  return toRepeatingTexture(canvas);
}

/**
 * 奶油白石砖墙贴图：4 列 × 8 行错缝砖
 */
export function createWallTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  // 纵向明暗渐变
  const gradient = ctx.createLinearGradient(0, 0, 0, size);
  gradient.addColorStop(0, '#f8f2e6');
  gradient.addColorStop(0.55, '#efe5d3');
  gradient.addColorStop(1, '#e2d4bc');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  // 砖缝
  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  ctx.strokeStyle = 'rgba(175, 152, 118, 0.35)';
  ctx.lineWidth = 2.5;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
    const offset = (r % 2) * (colW / 2);
    for (let k = 0; k <= cols; k++) {
      const x = k * colW + offset;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + rowH);
      ctx.stroke();
    }
  }

  // 砖块轻微明暗变化
  for (let i = 0; i < 80; i++) {
    const rx = Math.floor(Math.random() * cols) * colW;
    const ry = Math.floor(Math.random() * rows) * rowH;
    ctx.fillStyle = `rgba(255, 252, 245, ${0.1 + Math.random() * 0.12})`;
    ctx.fillRect(rx + 2, ry + 2, colW - 4, rowH - 4);
  }

  return toRepeatingTexture(canvas);
}

/**
 * 天蓝星空穹顶贴图：淡蓝渐变 + 金肋 + 星点
 */
export function createCeilingTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  const gradient = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size * 0.72);
  gradient.addColorStop(0, '#b4e4f8');
  gradient.addColorStop(0.55, '#cdebf9');
  gradient.addColorStop(1, '#e8ddc8');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  // 金肋
  ctx.strokeStyle = 'rgba(230, 184, 80, 0.72)';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, size - 8, size - 8);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  // 星点
  ctx.fillStyle = 'rgba(255, 252, 230, 0.85)';
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 3 + Math.random() * 5;
    ctx.beginPath();
    for (let p = 0; p < 8; p++) {
      const angle = (p / 8) * Math.PI * 2;
      const radius = p % 2 === 0 ? r : r * 0.38;
      const px = x + Math.cos(angle) * radius;
      const py = y + Math.sin(angle) * radius;
      if (p === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  return toRepeatingTexture(canvas);
}

/**
 * 红毯贴图：红底金边 + 中心菱形纹样（沿走廊重复铺陈）
 */
export function createCarpetTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#b32238';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#e8bc52';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, size - 16, size - 16);
  ctx.strokeStyle = 'rgba(255, 210, 215, 0.32)';
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 22, size - 44, size - 44);

  // 中心金色菱形
  ctx.fillStyle = '#e8bc52';
  ctx.beginPath();
  ctx.moveTo(size / 2, 62);
  ctx.lineTo(size - 62, size / 2);
  ctx.lineTo(size / 2, size - 62);
  ctx.lineTo(62, size / 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c93b52';
  ctx.beginPath();
  ctx.moveTo(size / 2, 92);
  ctx.lineTo(size - 92, size / 2);
  ctx.lineTo(size / 2, size - 92);
  ctx.lineTo(92, size / 2);
  ctx.closePath();
  ctx.fill();

  return toRepeatingTexture(canvas);
}

/**
 * 自适应字号：文字超出最大宽度时按比例缩小字号，保证标牌文字完整展示
 * @param {CanvasRenderingContext2D} ctx 画布上下文
 * @param {string} text 文本内容
 * @param {number} baseSize 初始字号
 * @param {number} maxWidth 允许的最大文字宽度
 * @param {string} fontFamily 字体族
 * @returns {number} 实际使用的字号
 */
function fitFontSize(ctx, text, baseSize, maxWidth, fontFamily = '"Microsoft YaHei", sans-serif') {
  let size = baseSize;
  ctx.font = `bold ${size}px ${fontFamily}`;
  const measured = ctx.measureText(text).width;
  if (measured > maxWidth) {
    size = Math.max(12, Math.floor(size * (maxWidth / measured)));
    ctx.font = `bold ${size}px ${fontFamily}`;
  }
  return size;
}

/**
 * 分区 / 导览标牌贴图
 * @param {string} title 主标题
 * @param {string} subtitle 副标题
 * @param {number} width 画布宽
 * @param {number} height 画布高
 * @param {string} accent 分区强调色（内线 / 副标题）
 */
export function createSignTexture(title, subtitle = '', width = 800, height = 176, accent = '#0075de') {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // 米白底 + 金色外框 + 分区色内线
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#d9a441';
  ctx.lineWidth = Math.max(6, height * 0.06);
  ctx.strokeRect(6, 6, width - 12, height - 12);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, width - 32, height - 32);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const maxTextWidth = width - 72; // 左右各留 36px 安全边距

  // 主标题：超宽时自动缩小字号，避免被画布裁切
  ctx.fillStyle = '#3a2a1c';
  fitFontSize(ctx, title, Math.round(height * 0.38), maxTextWidth);
  ctx.fillText(title, width / 2, subtitle ? height * 0.40 : height * 0.5);

  if (subtitle) {
    ctx.fillStyle = accent;
    fitFontSize(ctx, subtitle, Math.round(height * 0.19), maxTextWidth);
    ctx.fillText(subtitle, width / 2, height * 0.75);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/**
 * 墙面分区色带贴图：分区主色底 + 金色上下饰边 + 白色分区名，沿走廊重复铺陈
 * @param {string} label 分区名（如「2026 年」）
 * @param {string} accent 分区主色
 */
export function createZoneBandTexture(label, accent) {
  const width = 1024;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // 分区主色底
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, height);

  // 上下金色饰边
  ctx.fillStyle = '#f0c75e';
  ctx.fillRect(0, 0, width, 9);
  ctx.fillRect(0, height - 9, width, 9);

  // 两侧菱形装饰
  ctx.fillStyle = 'rgba(255, 248, 236, 0.55)';
  [150, width - 150].forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, height / 2 - 20);
    ctx.lineTo(x + 20, height / 2);
    ctx.lineTo(x, height / 2 + 20);
    ctx.lineTo(x - 20, height / 2);
    ctx.closePath();
    ctx.fill();
  });

  // 分区名（超宽时自动缩小字号，避免被裁切）
  ctx.fillStyle = '#fff8ec';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitFontSize(ctx, label, 78, width - 400); // 两侧留出菱形装饰位置
  ctx.fillText(label, width / 2, height / 2 + 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/**
 * 柱身竖向凹槽贴图：沿圆周方向按余弦明暗绘制槽影，配合几何凹槽强化古典柱式质感
 * @param {number} flutes 凹槽数量（需与柱身几何凹槽数一致）
 */
export function createFluteTexture(flutes = 9) {
  const width = 512;
  const height = 8;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(width, height);

  for (let x = 0; x < width; x++) {
    // 槽心最暗、柱棱最亮，与几何起伏同步
    const groove = 0.5 - 0.5 * Math.cos((x / width) * flutes * Math.PI * 2);
    const shade = groove * groove;
    const r = Math.round(250 - 50 * shade);
    const g = Math.round(244 - 54 * shade);
    const b = Math.round(232 - 60 * shade);
    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      image.data[idx] = r;
      image.data[idx + 1] = g;
      image.data[idx + 2] = b;
      image.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/**
 * 画框正面雕花贴图：金属金渐变 + 珠饰 / 菱形 / 角部玫瑰花纹 + 倒角高光
 * 贴图按画框正面 1.2×1.7 比例设计，边框约 43px，内侧区域被海报覆盖
 */
export function createFrameTexture() {
  const width = 512;
  const height = 736;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // 金属金渐变底
  const baseGradient = ctx.createLinearGradient(0, 0, width, height);
  baseGradient.addColorStop(0, '#c99a3d');
  baseGradient.addColorStop(0.25, '#f0d488');
  baseGradient.addColorStop(0.5, '#b8862b');
  baseGradient.addColorStop(0.75, '#e9c86e');
  baseGradient.addColorStop(1, '#9c6f1f');
  ctx.fillStyle = baseGradient;
  ctx.fillRect(0, 0, width, height);

  // 中心区域（被海报覆盖）压暗为纯金底
  ctx.fillStyle = '#8a651f';
  ctx.fillRect(44, 44, width - 88, height - 88);

  // 珠饰：径向高光球
  const drawBead = (x, y, r) => {
    const gradient = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.12, x, y, r);
    gradient.addColorStop(0, '#fff4c8');
    gradient.addColorStop(0.55, '#e2b44b');
    gradient.addColorStop(1, '#8a611c');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90, 60, 15, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  // 菱形花纹：旋转方块 + 渐变高光
  const drawDiamond = (x, y, size) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    const gradient = ctx.createLinearGradient(-size, -size, size, size);
    gradient.addColorStop(0, '#fff0bc');
    gradient.addColorStop(0.5, '#d9a83f');
    gradient.addColorStop(1, '#8f6419');
    ctx.fillStyle = gradient;
    ctx.fillRect(-size, -size, size * 2, size * 2);
    ctx.strokeStyle = 'rgba(90, 60, 15, 0.6)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-size, -size, size * 2, size * 2);
    ctx.restore();
  };

  // 角部玫瑰圆花：8 片花瓣 + 中心珠饰
  const drawRosette = (x, y, r) => {
    ctx.save();
    ctx.translate(x, y);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(255, 238, 180, 0.55)';
      ctx.beginPath();
      ctx.ellipse(r * 0.55, 0, r * 0.42, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    drawBead(x, y, r * 0.45);
    ctx.strokeStyle = 'rgba(110, 76, 20, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  };

  // 沿四条边交替排布菱形与珠饰
  const bandOffset = 22;
  const step = 34;
  for (let x = 62, i = 0; x <= width - 62; x += step, i++) {
    if (i % 2 === 0) {
      drawDiamond(x, bandOffset, 6.5);
      drawDiamond(x, height - bandOffset, 6.5);
    } else {
      drawBead(x, bandOffset, 4.5);
      drawBead(x, height - bandOffset, 4.5);
    }
  }
  for (let y = 62, i = 0; y <= height - 62; y += step, i++) {
    if (i % 2 === 0) {
      drawDiamond(bandOffset, y, 6.5);
      drawDiamond(width - bandOffset, y, 6.5);
    } else {
      drawBead(bandOffset, y, 4.5);
      drawBead(width - bandOffset, y, 4.5);
    }
  }

  // 四角玫瑰圆花
  drawRosette(bandOffset, bandOffset, 15);
  drawRosette(width - bandOffset, bandOffset, 15);
  drawRosette(bandOffset, height - bandOffset, 15);
  drawRosette(width - bandOffset, height - bandOffset, 15);

  // 外沿深色倒角与高光
  ctx.strokeStyle = '#6e4c14';
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, width - 5, height - 5);
  ctx.strokeStyle = 'rgba(255, 240, 190, 0.7)';
  ctx.lineWidth = 2;
  ctx.strokeRect(7, 7, width - 14, height - 14);

  // 内沿深色线与高光线（紧贴海报边缘，形成内凹层次）
  ctx.strokeStyle = '#7a5518';
  ctx.lineWidth = 6;
  ctx.strokeRect(38, 38, width - 76, height - 76);
  ctx.strokeStyle = 'rgba(255, 238, 180, 0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(42, 42, width - 84, height - 84);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * 绘制单个展签格子：象牙底 + 双层金线 + 角饰 + 宋体游戏名（典雅华丽风格）
 * @param {CanvasRenderingContext2D} ctx 画布上下文
 * @param {number} x 格子左上角 x
 * @param {number} y 格子左上角 y
 * @param {number} cellW 格子宽
 * @param {number} cellH 格子高
 * @param {string} name 游戏名称
 */
function drawNameplateCell(ctx, x, y, cellW, cellH, name) {
  const serif = '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif';

  // 象牙色渐变底
  const gradient = ctx.createLinearGradient(x, y, x, y + cellH);
  gradient.addColorStop(0, '#fdf8ea');
  gradient.addColorStop(0.5, '#f6ecd4');
  gradient.addColorStop(1, '#eddfc0');
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, cellW, cellH);

  // 金色外框 + 内侧细线
  const pad = Math.max(3, cellH * 0.07);
  ctx.strokeStyle = '#c99a3d';
  ctx.lineWidth = Math.max(2, cellH * 0.045);
  ctx.strokeRect(x + pad, y + pad, cellW - pad * 2, cellH - pad * 2);
  ctx.strokeStyle = 'rgba(201, 154, 61, 0.55)';
  ctx.lineWidth = Math.max(1, cellH * 0.016);
  const innerPad = pad + Math.max(3, cellH * 0.055);
  ctx.strokeRect(x + innerPad, y + innerPad, cellW - innerPad * 2, cellH - innerPad * 2);

  // 左右金色菱形装饰
  ctx.fillStyle = '#c99a3d';
  const diamondSize = cellH * 0.1;
  const diamondOffset = innerPad + cellH * 0.16;
  [x + diamondOffset, x + cellW - diamondOffset].forEach((dx) => {
    const cy = y + cellH / 2;
    ctx.beginPath();
    ctx.moveTo(dx, cy - diamondSize);
    ctx.lineTo(dx + diamondSize, cy);
    ctx.lineTo(dx, cy + diamondSize);
    ctx.lineTo(dx - diamondSize, cy);
    ctx.closePath();
    ctx.fill();
  });

  // 游戏名：宋体加粗，超宽自动缩小字号
  const textPadding = diamondOffset * 2 + cellH * 0.12;
  const maxTextWidth = cellW - textPadding;
  ctx.fillStyle = '#4a2f14';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitFontSize(ctx, name, Math.round(cellH * 0.46), maxTextWidth, serif);
  ctx.fillText(name, x + cellW / 2, y + cellH / 2 + 1);
}

/**
 * 为一组游戏构建 4×4 展签图集纹理（与封面图集同构，便于实例化渲染）
 * @param {Array} games 游戏数组（最多 16 条）
 * @param {number} cellW 单格宽
 * @param {number} cellH 单格高
 * @returns {THREE.CanvasTexture}
 */
export function createNameplateAtlasTexture(games, cellW, cellH) {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * cellW;
  canvas.height = ATLAS_ROWS * cellH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f6ecd8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  games.forEach((game, index) => {
    const x = (index % ATLAS_COLS) * cellW;
    const y = Math.floor(index / ATLAS_COLS) * cellH;
    drawNameplateCell(ctx, x, y, cellW, cellH, game.name || '');
  });

  const texture = new THREE.CanvasTexture(canvas);
  // 与海报一致：不设置 SRGB，着色器直接透传像素值
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/**
 * 单张展签贴图（检视模式使用，独立一张而非图集）
 * @param {string} name 游戏名称
 * @param {number} width 画布宽
 * @param {number} height 画布高
 */
export function createNameplateTexture(name, width = 512, height = 108) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawNameplateCell(ctx, 0, 0, width, height, name);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/**
 * 检视模式海报贴图：同步返回占位纹理，图片加载完成后重绘并刷新纹理
 * @param {object} game 游戏对象（含 cover）
 * @param {number} width 画布宽
 * @param {number} height 画布高
 * @returns {THREE.CanvasTexture}
 */
export function createInspectPosterTexture(game, width = 512, height = 768) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // 先绘制占位底色
  ctx.fillStyle = '#e7dcc8';
  ctx.fillRect(0, 0, width, height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.userData.disposed = false;

  // 异步加载封面，完成后重绘画布并刷新纹理
  loadCoverImage(game.cover).then((img) => {
    if (texture.userData.disposed) return;
    ctx.fillStyle = '#e7dcc8';
    ctx.fillRect(0, 0, width, height);
    if (img) drawCoverCropped(ctx, img, 0, 0, width, height);
    else drawMissingCell(ctx, 0, 0, width, height);
    texture.needsUpdate = true;
  });

  return texture;
}

/**
 * 加载单张封面图（带 CORS，失败返回 null）
 * 注意：不带 CORS 重试，因为被污染的画布无法上传为 WebGL 纹理
 * @param {string} url 封面地址
 * @returns {Promise<HTMLImageElement|null>}
 */
function loadCoverImage(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * 并发受限的任务执行器，避免瞬间发出过多图片请求
 * @param {Array} items 待处理项
 * @param {number} limit 最大并发数
 * @param {(item: any, index: number) => Promise<any>} worker 任务函数
 * @returns {Promise<Array>} 与 items 顺序一致的结果
 */
async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;

  async function run() {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  }

  const runnerCount = Math.min(limit, items.length);
  const runners = [];
  for (let i = 0; i < runnerCount; i++) runners.push(run());
  await Promise.all(runners);
  return results;
}

/**
 * 将封面居中裁剪并绘制到图集格子中
 */
function drawCoverCropped(ctx, img, x, y, cellW, cellH) {
  const targetRatio = cellW / cellH;
  const sourceRatio = img.width / img.height;
  let sw = img.width;
  let sh = img.height;
  let sx = 0;
  let sy = 0;
  if (sourceRatio > targetRatio) {
    sw = img.height * targetRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / targetRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, cellW, cellH);
}

/**
 * 绘制封面缺失占位格
 */
function drawMissingCell(ctx, x, y, cellW, cellH) {
  ctx.fillStyle = '#dcd1be';
  ctx.fillRect(x, y, cellW, cellH);
  ctx.strokeStyle = 'rgba(130, 100, 65, 0.4)';
  ctx.lineWidth = Math.max(2, cellW * 0.02);
  ctx.strokeRect(x + 8, y + 8, cellW - 16, cellH - 16);
  ctx.fillStyle = '#7a6852';
  ctx.font = `bold ${Math.round(cellW * 0.1)}px "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('封面缺失', x + cellW / 2, y + cellH / 2);
}

/**
 * 为一组游戏构建 4×4 封面图集纹理
 * @param {Array} games 游戏数组（最多 16 条）
 * @param {number} cellW 单格宽
 * @param {number} cellH 单格高
 * @param {() => boolean} isAborted 中止检查（组件已销毁或分块已卸载）
 * @returns {Promise<{ texture: THREE.CanvasTexture, valid: Uint8Array } | null>}
 */
export async function buildPosterAtlas(games, cellW, cellH, isAborted) {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * cellW;
  canvas.height = ATLAS_ROWS * cellH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e7dcc8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 每块图集内限制 6 张图片并发加载
  const images = await mapWithConcurrency(games, 6, (game) => loadCoverImage(game.cover));
  if (isAborted()) return null;

  const valid = new Uint8Array(games.length);
  games.forEach((game, index) => {
    const x = (index % ATLAS_COLS) * cellW;
    const y = Math.floor(index / ATLAS_COLS) * cellH;
    const img = images[index];
    if (img) {
      drawCoverCropped(ctx, img, x, y, cellW, cellH);
      valid[index] = 1;
    } else {
      drawMissingCell(ctx, x, y, cellW, cellH);
    }
  });

  const texture = new THREE.CanvasTexture(canvas);
  // 不设置 SRGB：海报着色器直接透传像素值，保证封面颜色与 2D 页面一致
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return { texture, valid };
}
