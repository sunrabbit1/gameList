/**
 * 3D 游戏海报展厅场景
 * - 单条无缝长廊：全部海报沿左右墙面连续排布，无房间切换、无传送
 * - 性能策略：画框/背板全量实例化；封面按 16 张一组的图集懒加载，靠近才加载、走远即释放显存；
 *   低帧率自动降级像素比；页面隐藏暂停渲染；所有资源在退出时统一释放
 */
import * as THREE from 'three';
import {
  ATLAS_COLS,
  ATLAS_ROWS,
  buildPosterAtlas,
  createCarpetTexture,
  createCeilingTexture,
  createFloorTexture,
  createFluteTexture,
  createFrameTexture,
  createInspectPosterTexture,
  createNameplateAtlasTexture,
  createNameplateTexture,
  createSignTexture,
  createWallTexture,
  createZoneBandTexture,
} from './galleryTextures.js';
import { GalleryControls } from './galleryControls.js';

// ---- 展厅布局常量（单位：米） ----
const HALL = {
  width: 14,          // 走廊内宽
  height: 7.2,        // 层高
  wallThickness: 0.5, // 墙体厚度
  posterW: 1.0,       // 海报宽（2:3 竖版）
  posterH: 1.5,       // 海报高
  frameBorder: 0.1,   // 画框边框宽（雕花可见区域）
  frameDepth: 0.08,   // 金色画框厚度
  columnStep: 2.0,    // 每列海报沿走廊的间距（为大尺寸半圆柱留出空隙）
  marginZ: 4.2,       // 走廊两端留白
  lowerY: 2.05,       // 下层海报中心高度
  upperY: 4.45,       // 上层海报中心高度
  nameplateW: 1.2,    // 展签宽（与画框等宽）
  nameplateH: 0.25,   // 展签高
  nameplateGap: 0.06, // 展签与画框底边的间距
};

const POSTERS_PER_COLUMN = 4;   // 每列 4 张：左墙上下 + 右墙上下
const CHUNK_COLUMNS = 4;        // 每个图集分块覆盖 4 列
const POSTERS_PER_CHUNK = CHUNK_COLUMNS * POSTERS_PER_COLUMN; // 16 张 = 4×4 图集
const LOAD_RANGE_CHUNKS = 3;    // 玩家前后预加载的分块范围
const UNLOAD_RANGE_CHUNKS = 5;  // 超出该范围的分块释放纹理
const MAX_CONCURRENT_CHUNK_LOADS = 2;
const FOCUS_DISTANCE = 5.5;     // HUD 显示当前注视海报的最大距离
const FPS_FLOOR = 38;           // 平均帧率低于该值时降级像素比
// 分区主题色循环使用：吊牌、墙面色带、地面色条同色，强化年份区分
const ZONE_COLORS = ['#0075de', '#d9822b', '#2f9e8f', '#c93b52', '#7c5cd6', '#b8862b'];

/**
 * 图集实例化着色器：按实例属性从图集中取对应格子，uReveal 控制渐显
 * @param {THREE.Texture} texture 图集纹理
 * @param {number[]} placeholder 未加载完成时的占位色（RGB，0~1）
 */
function createAtlasMaterial(texture, placeholder = [0.29, 0.23, 0.17]) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uGrid: { value: new THREE.Vector2(ATLAS_COLS, ATLAS_ROWS) },
      uReveal: { value: 0 },
      uPlaceholder: { value: new THREE.Vector3(placeholder[0], placeholder[1], placeholder[2]) },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aCell;
      uniform vec2 uGrid;
      varying vec2 vUv;
      void main() {
        // 图集第 0 行在画布顶部，需要翻转 v 坐标
        vUv = vec2((aCell.x + uv.x) / uGrid.x, (uGrid.y - 1.0 - aCell.y + uv.y) / uGrid.y);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uReveal;
      uniform vec3 uPlaceholder;
      varying vec2 vUv;
      void main() {
        vec3 col = texture2D(uMap, vUv).rgb;
        // 未加载完成时显示占位色，加载后渐显为真实内容
        gl_FragColor = vec4(mix(uPlaceholder, col, uReveal), 1.0);
      }
    `,
  });
}

/**
 * 漂浮金粉材质（跟随相机周围，营造展厅氛围）
 */
function createDustMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aSize;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vTone;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.42 + aSeed * 12.0) * 0.34;
        p.x += cos(uTime * 0.30 + aSeed * 8.0) * 0.26;
        p.z += sin(uTime * 0.24 + aSeed * 6.0) * 0.26;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPixelRatio * (8.0 / max(1.0, -mv.z));
        vAlpha = 0.16 + 0.22 * (0.5 + 0.5 * sin(uTime * 1.1 + aSeed * 20.0));
        vTone = aSeed;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vTone;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        vec3 gold = vec3(1.0, 0.90, 0.62);
        vec3 pink = vec3(1.0, 0.78, 0.86);
        vec3 col = mix(gold, pink, step(0.72, vTone));
        gl_FragColor = vec4(col, smoothstep(0.5, 0.05, d) * vAlpha);
      }
    `,
  });
}

/**
 * 创建带竖向凹槽的半圆柱几何体（柱身贴墙，凸向 +X）
 * 半径随角度按余弦起伏：槽心内凹、槽间为柱棱，配合光照形成古典凹槽柱质感
 * @param {number} radius 柱半径
 * @param {number} height 柱高
 * @param {number} flutes 凹槽数量
 * @param {number} depth 凹槽深度
 * @returns {THREE.BufferGeometry}
 */
function createFlutedHalfColumnGeometry(radius, height, flutes = 9, depth = 0.04) {
  const segmentsPerFlute = 8;
  const segments = flutes * segmentsPerFlute;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = t * Math.PI;
    // 凹槽轮廓：槽心最深（groove=1），柱棱处为 0
    const groove = 0.5 - 0.5 * Math.cos(t * Math.PI * 2 * flutes);
    const r = radius - depth * groove;
    const x = Math.sin(theta) * r;
    const z = Math.cos(theta) * r;
    positions.push(x, 0, z, x, height, z);
    uvs.push(t, 0, t, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // 朝外（+X 方向）的三角形绕序
    indices.push(a, c, b, b, c, d);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export class GalleryScene {
  /**
   * @param {HTMLCanvasElement} canvas 画布
   * @param {Array<{ label: string, games: Array }>} sections 分区数据
   * @param {{
   *   onZoneChange?: (label: string) => void,
   *   onFocusChange?: (label: string) => void,
   *   onLockChange?: (locked: boolean) => void,
   *   onFirstReady?: () => void,
   *   onInspectChange?: (payload: { active: boolean, game?: object }) => void,
   * }} callbacks 状态回调
   */
  constructor(canvas, sections, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.disposed = false;
    this.disposables = [];

    // 检视模式状态
    this.inspecting = false;
    this.inspectScene = null;
    this.inspectCamera = null;
    this.inspectGroup = null;
    this.inspectDisposables = [];
    this.inspectYaw = 0;
    this.inspectPitch = 0;
    this.inspectVelocityY = 0;
    this.inspectVelocityX = 0;
    this.inspectDragging = false;
    this.inspectPointerId = null;
    this.inspectLastX = 0;
    this.inspectLastY = 0;
    // 检视模式背景虚化资源（复用，不随检视开关销毁）
    this.inspectBgTarget = null;
    this.blurScene = null;
    this.blurCamera = null;
    this.blurMaterial = null;

    this._flattenSections(sections);
    this._computeLayout();
    this._initRenderer();
    this._buildArchitecture();
    this._buildPosterFrames();
    this._initDust();
    this._initChunks();

    // 控制器：活动范围限制在走廊内；鼠标锁定时点击聚焦海报触发检视
    this.controls = new GalleryControls(
      this.camera,
      canvas,
      {
        maxX: HALL.width / 2 - 0.8,
        minZ: this.zNorth + 1.2,
        maxZ: this.zSouth - 1.2,
        spawnZ: this.zSouth - 2.0,
      },
      {
        onLockChange: callbacks.onLockChange,
        onSelect: () => this._handlePosterSelect(),
      }
    );

    // 检视模式拖拽旋转（指针事件同时兼容鼠标与触摸）
    this._onInspectPointerDown = this._onInspectPointerDown.bind(this);
    this._onInspectPointerMove = this._onInspectPointerMove.bind(this);
    this._onInspectPointerUp = this._onInspectPointerUp.bind(this);
    this._onInspectContextMenu = this._onInspectContextMenu.bind(this);
    canvas.addEventListener('pointerdown', this._onInspectPointerDown);
    canvas.addEventListener('pointermove', this._onInspectPointerMove);
    canvas.addEventListener('pointerup', this._onInspectPointerUp);
    canvas.addEventListener('pointercancel', this._onInspectPointerUp);
    canvas.addEventListener('contextmenu', this._onInspectContextMenu);

    // 渲染循环与窗口事件
    this.elapsed = 0;
    this.lastFrameTime = performance.now();
    this._animate = this._animate.bind(this);
    this._onResize = this._onResize.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);
    window.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    this.rafId = requestAnimationFrame(this._animate);
  }

  // ================= 数据与布局 =================

  /** 合并分区为扁平游戏列表，并记录各分区的起始下标 */
  _flattenSections(sections) {
    this.games = [];
    this.sectionStarts = [];
    let cursor = 0;
    for (const section of sections) {
      const list = section.games || [];
      if (list.length === 0) continue;
      this.sectionStarts.push({ label: section.label, start: cursor, count: list.length });
      for (const game of list) this.games.push(game);
      cursor += list.length;
    }
  }

  /** 计算走廊长度、槽位坐标、分区边界与分区标签 */
  _computeLayout() {
    const wallInner = HALL.width / 2;
    const frameDepth = HALL.frameDepth;
    this.zSouth = 2.5; // 南端内墙 z（起点一侧）

    // 按分区排布槽位：每个分区从新的一列开始，使分区边界与列对齐（便于分区装饰）
    this.slots = [];
    this.sectionLayouts = [];
    let columnCursor = 0;
    let posterIndex = 0;
    this.sectionStarts.forEach((section, sectionIdx) => {
      const startColumn = columnCursor;
      for (let i = 0; i < section.count; i++) {
        const column = startColumn + Math.floor(i / POSTERS_PER_COLUMN);
        const slotInColumn = i % POSTERS_PER_COLUMN;
        const side = slotInColumn < 2 ? -1 : 1; // -1 左墙，1 右墙
        const y = slotInColumn % 2 === 1 ? HALL.upperY : HALL.lowerY;
        const game = this.games[posterIndex];
        const meta = game.year != null
          ? ` · ${game.year} 年${game.month != null ? ` ${game.month} 月` : ''}`
          : '';
        // 展签中心高度：画框底边再向下留出间距
        const plateOffset = (HALL.posterH + 0.14) / 2 + HALL.nameplateGap + HALL.nameplateH / 2;
        this.slots.push({
          column,
          side,
          y,
          z: 0, // 走廊起点确定后统一回填
          frameX: side * (wallInner - frameDepth / 2),
          placeholderX: side * (wallInner - frameDepth - 0.004),
          posterX: side * (wallInner - frameDepth - 0.012),
          nameplateX: side * (wallInner - 0.03),
          nameplateY: y - plateOffset,
          rotY: side < 0 ? Math.PI / 2 : -Math.PI / 2,
          label: `《${game.name}》${meta}`,
        });
        posterIndex++;
      }
      const columnCount = Math.max(1, Math.ceil(section.count / POSTERS_PER_COLUMN));
      const endColumn = startColumn + columnCount - 1;
      this.sectionLayouts.push({
        label: section.label,
        count: section.count,
        startColumn,
        endColumn,
        color: ZONE_COLORS[sectionIdx % ZONE_COLORS.length],
      });
      columnCursor = endColumn + 1;
    });

    this.columns = Math.max(1, columnCursor);
    this.hallLength = HALL.marginZ * 2 + this.columns * HALL.columnStep;
    this.zNorth = this.zSouth - this.hallLength; // 北端内墙 z（终点一侧）
    this.firstColumnZ = this.zSouth - HALL.marginZ - HALL.columnStep * 0.5;

    // 回填每个槽位的 z 坐标
    for (const slot of this.slots) {
      slot.z = this.firstColumnZ - slot.column * HALL.columnStep;
    }

    // 每列所属分区标签，用于 HUD 顶部徽标
    this.columnLabels = new Array(this.columns).fill('');
    for (const layout of this.sectionLayouts) {
      const label = `${layout.label} · 共 ${layout.count} 款`;
      for (let column = layout.startColumn; column <= layout.endColumn; column++) {
        this.columnLabels[column] = label;
      }
    }
  }

  // ================= 渲染器与场景 =================

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#e8dfce');
    // 指数雾：远处自然淡入米色背景，同时弱化未加载分块的占位感
    this.scene.fog = new THREE.FogExp2('#e8dfce', 0.024);

    this.camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.15, 190);
    this.camera.position.set(0, 1.62, this.zSouth - 2.0);
  }

  /** 记录需要手动释放的几何体 / 材质 / 贴图 */
  _track(...items) {
    for (const item of items) {
      if (item) this.disposables.push(item);
    }
  }

  // ================= 建筑结构 =================

  _buildArchitecture() {
    const { width, height, wallThickness } = HALL;
    const length = this.hallLength;
    const centerZ = (this.zSouth + this.zNorth) / 2;

    // ---- 地板：奶油大理石 ----
    const floorTex = createFloorTexture();
    floorTex.repeat.set(width / 4.2, length / 4.2);
    const floorGeo = new THREE.PlaneGeometry(width, length);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.42,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, centerZ);
    this.scene.add(floor);
    this._track(floorTex, floorGeo, floorMat);

    // ---- 穹顶：天蓝星空 ----
    const ceilTex = createCeilingTexture();
    ceilTex.repeat.set(width / 7, length / 7);
    const ceilGeo = new THREE.PlaneGeometry(width, length);
    const ceilMat = new THREE.MeshStandardMaterial({
      map: ceilTex,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    const ceiling = new THREE.Mesh(ceilGeo, ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, height, centerZ);
    this.scene.add(ceiling);
    this._track(ceilTex, ceilGeo, ceilMat);

    // ---- 墙体：奶油石砖 ----
    const wallTex = createWallTexture();
    wallTex.repeat.set(length / 3.2, 1.9);
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const sideWallGeo = new THREE.BoxGeometry(wallThickness, height, length);
    const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
    leftWall.position.set(-width / 2 - wallThickness / 2, height / 2, centerZ);
    const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
    rightWall.position.set(width / 2 + wallThickness / 2, height / 2, centerZ);
    this.scene.add(leftWall, rightWall);
    this._track(wallTex, sideWallGeo, wallMat);

    // 两端端墙（单独贴图重复率，避免砖块比例拉伸）
    const endTex = createWallTexture();
    endTex.repeat.set((width + wallThickness * 2) / 3.2, 1.9);
    const endMat = new THREE.MeshStandardMaterial({
      map: endTex,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const endWallGeo = new THREE.BoxGeometry(width + wallThickness * 2, height, wallThickness);
    const southWall = new THREE.Mesh(endWallGeo, endMat);
    southWall.position.set(0, height / 2, this.zSouth + wallThickness / 2);
    const northWall = new THREE.Mesh(endWallGeo, endMat);
    northWall.position.set(0, height / 2, this.zNorth - wallThickness / 2);
    this.scene.add(southWall, northWall);
    this._track(endTex, endWallGeo, endMat);

    // ---- 中央红毯 ----
    const carpetLength = Math.max(4, length - 6);
    const carpetTex = createCarpetTexture();
    carpetTex.repeat.set(1, Math.max(2, Math.round(carpetLength / 3)));
    const carpetGeo = new THREE.BoxGeometry(2.6, 0.012, carpetLength);
    const carpetMat = new THREE.MeshStandardMaterial({
      map: carpetTex,
      roughness: 0.85,
    });
    const carpet = new THREE.Mesh(carpetGeo, carpetMat);
    carpet.position.set(0, 0.008, centerZ);
    this.scene.add(carpet);
    this._track(carpetTex, carpetGeo, carpetMat);

    // ---- 墙裙与金色腰线 ----
    const skirtingMat = new THREE.MeshStandardMaterial({ color: '#c93b52', roughness: 0.55 });
    const goldLineMat = new THREE.MeshStandardMaterial({ color: '#e0ae42', roughness: 0.32, metalness: 0.65 });
    const skirtingGeo = new THREE.BoxGeometry(0.06, 0.26, length);
    const goldLineGeo = new THREE.BoxGeometry(0.07, 0.07, length);
    [-1, 1].forEach((side) => {
      const skirting = new THREE.Mesh(skirtingGeo, skirtingMat);
      skirting.position.set(side * (width / 2 - 0.03), 0.13, centerZ);
      const goldLine = new THREE.Mesh(goldLineGeo, goldLineMat);
      goldLine.position.set(side * (width / 2 - 0.035), 0.30, centerZ);
      this.scene.add(skirting, goldLine);
    });
    this._track(skirtingMat, goldLineMat, skirtingGeo, goldLineGeo);

    // ---- 壁柱与穹顶横梁（按分块边界布置，形成节奏感） ----
    const pilasterZs = [];
    const boundaryCount = Math.ceil(this.columns / CHUNK_COLUMNS);
    for (let k = 0; k <= boundaryCount; k++) {
      const z = this.firstColumnZ + HALL.columnStep * 0.5 - k * CHUNK_COLUMNS * HALL.columnStep;
      if (z > this.zNorth + 0.8 && z < this.zSouth - 0.8) pilasterZs.push(z);
    }
    if (pilasterZs.length > 0) {
      this._buildPilasters(pilasterZs);
      this._buildBeams(pilasterZs);
    }

    // ---- 顶部暖光灯带 ----
    const stripMat = new THREE.MeshBasicMaterial({ color: '#fff4d6' });
    const stripGeo = new THREE.BoxGeometry(0.16, 0.04, Math.max(2, length - 4));
    [-3.4, 3.4].forEach((x) => {
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(x, height - 0.03, centerZ);
      this.scene.add(strip);
    });
    this._track(stripMat, stripGeo);

    // ---- 分区装饰：顶部吊牌 + 墙面色带 + 地面色条 ----
    this._buildZoneDecor();

    // ---- 两端导览牌 ----
    this._buildEndSigns();

    // ---- 灯光：暖阳环境光 + 天光半球光 + 主方向光 ----
    this.scene.add(new THREE.AmbientLight('#fff7ea', 0.5));
    this.scene.add(new THREE.HemisphereLight('#e6f2ff', '#cdb28c', 0.95));
    const dirLight = new THREE.DirectionalLight('#fff0cf', 1.05);
    dirLight.position.set(6, 14, 10);
    this.scene.add(dirLight);
  }

  /**
   * 两侧半圆柱壁柱：大尺寸奶油大理石凹槽半圆柱 + 金色柱础 / 柱头 / 箍环（实例化绘制）
   * 柱身贴墙凸向走廊，竖向凹槽通过真实几何起伏呈现古典柱式质感
   */
  _buildPilasters(pilasterZs) {
    const { width, height } = HALL;
    const total = pilasterZs.length * 2;

    // 柱身：半径 0.28 的半圆柱，带 9 道竖向凹槽（凸向 +X；右墙旋转 180° 凸向 -X）
    // 几何起伏 + 竖向槽影贴图双重表现凹槽，保证远近距离都能看清
    const fluteCount = 9;
    const shaftGeo = createFlutedHalfColumnGeometry(0.28, height, fluteCount, 0.05);
    const fluteTex = createFluteTexture(fluteCount);
    const shaftMat = new THREE.MeshStandardMaterial({
      map: fluteTex,
      roughness: 0.42,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const shaftInst = new THREE.InstancedMesh(shaftGeo, shaftMat, total);

    // 金色柱础 / 柱头（半径更大的半圆柱）
    const capGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.34, 20, 1, false, 0, Math.PI);
    const capMat = new THREE.MeshStandardMaterial({ color: '#e0ae42', roughness: 0.32, metalness: 0.62 });
    const capInst = new THREE.InstancedMesh(capGeo, capMat, total * 2);

    // 柱础上方与柱头下方的金色箍环
    const ringGeo = new THREE.CylinderGeometry(0.315, 0.315, 0.08, 20, 1, false, 0, Math.PI);
    const ringInst = new THREE.InstancedMesh(ringGeo, capMat, total * 2);

    const dummy = new THREE.Object3D();
    let index = 0;
    pilasterZs.forEach((z) => {
      [-1, 1].forEach((side) => {
        const wallX = side * (width / 2);
        const rotY = side < 0 ? 0 : Math.PI;
        dummy.rotation.set(0, rotY, 0);

        // 柱身
        dummy.position.set(wallX, 0, z);
        dummy.updateMatrix();
        shaftInst.setMatrixAt(index, dummy.matrix);

        // 柱础（下）与柱头（上）
        dummy.position.set(wallX, 0.17, z);
        dummy.updateMatrix();
        capInst.setMatrixAt(index * 2, dummy.matrix);
        dummy.position.set(wallX, height - 0.17, z);
        dummy.updateMatrix();
        capInst.setMatrixAt(index * 2 + 1, dummy.matrix);

        // 箍环：紧贴柱础上沿与柱头下沿
        dummy.position.set(wallX, 0.38, z);
        dummy.updateMatrix();
        ringInst.setMatrixAt(index * 2, dummy.matrix);
        dummy.position.set(wallX, height - 0.38, z);
        dummy.updateMatrix();
        ringInst.setMatrixAt(index * 2 + 1, dummy.matrix);

        index++;
      });
    });

    [shaftInst, capInst, ringInst].forEach((inst) => {
      inst.instanceMatrix.needsUpdate = true;
      inst.frustumCulled = false;
      this.scene.add(inst);
    });
    this._track(shaftGeo, shaftMat, fluteTex, capGeo, capMat, ringGeo);
  }

  /** 穹顶横梁（实例化绘制） */
  _buildBeams(pilasterZs) {
    const beamGeo = new THREE.BoxGeometry(HALL.width + 0.3, 0.18, 0.22);
    const beamMat = new THREE.MeshStandardMaterial({
      color: '#f8f3e8',
      roughness: 0.6,
      metalness: 0.08,
    });
    const beamInst = new THREE.InstancedMesh(beamGeo, beamMat, pilasterZs.length);
    const dummy = new THREE.Object3D();
    pilasterZs.forEach((z, index) => {
      dummy.position.set(0, HALL.height - 0.09, z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      beamInst.setMatrixAt(index, dummy.matrix);
    });
    beamInst.instanceMatrix.needsUpdate = true;
    beamInst.frustumCulled = false;
    this.scene.add(beamInst);
    this._track(beamGeo, beamMat);
  }

  /**
   * 分区装饰：每个分区用同一主题色贯穿三处，让年份/月份分区一目了然
   * 1. 分区起点顶部大吊牌（分区名 + 数量）
   * 2. 两侧墙面整段分区色带（重复印分区名）
   * 3. 地面横向分区色条（跨走廊，标出分区边界）
   */
  _buildZoneDecor() {
    const { width, height } = HALL;
    const signW = 6.4;
    const signH = 1.6;
    const signY = height - 1.35; // 吊牌中心高度，上下范围 5.05 ~ 6.65
    const rodHeight = height - (signY + signH / 2);
    const bandH = 0.8;
    const bandY = 5.85; // 位于上层画框顶部（5.27）之上
    const bandRepeatLength = 6.4; // 墙面色带每隔 6.4 米重复一次分区名

    const signGeo = new THREE.PlaneGeometry(signW, signH);
    const rodGeo = new THREE.BoxGeometry(0.05, rodHeight, 0.05);
    const goldMat = new THREE.MeshStandardMaterial({ color: '#d9a441', roughness: 0.36, metalness: 0.55 });
    // 地面色条做成有厚度的扁平盒体，整体高于红毯表面，避免掠射角度下与红毯互相覆盖
    const stripGeo = new THREE.BoxGeometry(width - 0.2, 0.01, 0.8);
    this._track(signGeo, rodGeo, goldMat, stripGeo);

    this.sectionLayouts.forEach((layout) => {
      const startZ = this.firstColumnZ - layout.startColumn * HALL.columnStep;
      const endZ = this.firstColumnZ - layout.endColumn * HALL.columnStep;
      const gateZ = startZ + HALL.columnStep * 0.5; // 分区起点前的列间隙
      const spanLength = (layout.endColumn - layout.startColumn + 1) * HALL.columnStep;
      const spanCenterZ = (startZ + endZ) / 2;

      // ---- 1. 顶部大吊牌（分区主题色背板 + 金框标牌） ----
      const signTex = createSignTexture(layout.label, `共 ${layout.count} 款`, 800, 200, layout.color);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex });
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(0, signY, gateZ);

      const backingMat = new THREE.MeshStandardMaterial({ color: layout.color, roughness: 0.5 });
      const backingGeo = new THREE.BoxGeometry(signW + 0.16, signH + 0.16, 0.08);
      const backing = new THREE.Mesh(backingGeo, backingMat);
      backing.position.set(0, signY, gateZ - 0.05);

      const leftRod = new THREE.Mesh(rodGeo, goldMat);
      leftRod.position.set(-2.4, height - rodHeight / 2, gateZ);
      const rightRod = new THREE.Mesh(rodGeo, goldMat);
      rightRod.position.set(2.4, height - rodHeight / 2, gateZ);

      // ---- 2. 两侧墙面分区色带（沿该分区整段铺陈，重复印分区名） ----
      const bandTex = createZoneBandTexture(layout.label, layout.color);
      bandTex.repeat.set(Math.max(1, Math.round(spanLength / bandRepeatLength)), 1);
      const bandMat = new THREE.MeshBasicMaterial({ map: bandTex });
      const bandGeo = new THREE.PlaneGeometry(spanLength, bandH);
      [-1, 1].forEach((side) => {
        const band = new THREE.Mesh(bandGeo, bandMat);
        band.position.set(side * (width / 2 - 0.02), bandY, spanCenterZ);
        band.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        this.scene.add(band);
      });

      // ---- 3. 地面横向分区色条 ----
      const stripMat = new THREE.MeshBasicMaterial({ color: layout.color });
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(0, 0.024, gateZ);

      this.scene.add(sign, backing, leftRod, rightRod, strip);
      this._track(signTex, signMat, backingMat, backingGeo, bandTex, bandMat, bandGeo, stripMat);
    });
  }

  /** 走廊两端导览牌 */
  _buildEndSigns() {
    const total = this.games.length;

    // 北端（终点）
    const northTex = createSignTexture(`共 ${total} 款游戏 · 展厅尽头`, '点击右上角按钮返回 2D 画廊', 800, 250);
    const northMat = new THREE.MeshBasicMaterial({ map: northTex });
    const northGeo = new THREE.PlaneGeometry(6.4, 2.0);
    const northSign = new THREE.Mesh(northGeo, northMat);
    northSign.position.set(0, 4.1, this.zNorth + 0.04);
    this.scene.add(northSign);
    this._track(northTex, northMat, northGeo);

    // 南端（起点背面欢迎牌）
    const southTex = createSignTexture('游戏游玩博物馆', `共 ${total} 款 · 沿红毯向前浏览`, 800, 250);
    const southMat = new THREE.MeshBasicMaterial({ map: southTex });
    const southGeo = new THREE.PlaneGeometry(6.4, 2.0);
    const southSign = new THREE.Mesh(southGeo, southMat);
    southSign.position.set(0, 4.1, this.zSouth - 0.04);
    southSign.rotation.y = Math.PI;
    this.scene.add(southSign);
    this._track(southTex, southMat, southGeo);
  }

  // ================= 海报画框与占位背板 =================

  _buildPosterFrames() {
    const total = this.slots.length;
    if (total === 0) return;

    // 画框材质：正面雕花贴图 + 侧面金属金（检视模式复用同一套材质）
    this.frameTexture = createFrameTexture();
    this.frameFrontMat = new THREE.MeshStandardMaterial({
      map: this.frameTexture,
      roughness: 0.38,
      metalness: 0.45,
    });
    this.frameSideMat = new THREE.MeshStandardMaterial({
      color: '#d4a744',
      roughness: 0.32,
      metalness: 0.55,
    });
    // BoxGeometry 材质顺序：+X, -X, +Y, -Y, +Z(正面), -Z
    this.frameMaterials = [
      this.frameSideMat, this.frameSideMat,
      this.frameSideMat, this.frameSideMat,
      this.frameFrontMat, this.frameSideMat,
    ];
    this._track(this.frameTexture, this.frameFrontMat, this.frameSideMat);

    // 金色雕花画框（全量实例化；正面使用雕花贴图）
    const frameGeo = new THREE.BoxGeometry(
      HALL.posterW + HALL.frameBorder * 2,
      HALL.posterH + HALL.frameBorder * 2,
      HALL.frameDepth
    );
    const frameInst = new THREE.InstancedMesh(frameGeo, this.frameMaterials, total);

    // 深色背板：海报未加载时显示为空画板，避免露出墙面
    const panelGeo = new THREE.PlaneGeometry(HALL.posterW, HALL.posterH);
    const panelMat = new THREE.MeshStandardMaterial({ color: '#4a3a2c', roughness: 0.9 });
    const panelInst = new THREE.InstancedMesh(panelGeo, panelMat, total);

    const dummy = new THREE.Object3D();
    this.slots.forEach((slot, index) => {
      dummy.rotation.set(0, slot.rotY, 0);
      dummy.position.set(slot.frameX, slot.y, slot.z);
      dummy.updateMatrix();
      frameInst.setMatrixAt(index, dummy.matrix);

      dummy.position.set(slot.placeholderX, slot.y, slot.z);
      dummy.updateMatrix();
      panelInst.setMatrixAt(index, dummy.matrix);
    });

    frameInst.instanceMatrix.needsUpdate = true;
    panelInst.instanceMatrix.needsUpdate = true;
    frameInst.frustumCulled = false;
    panelInst.frustumCulled = false;
    this.scene.add(frameInst, panelInst);
    // 保存引用：聚焦悬停时画框与背板需要随海报一起浮动
    this.frameInst = frameInst;
    this.panelInst = panelInst;
    this._track(frameGeo, panelGeo, panelMat);
  }

  // ================= 金粉氛围 =================

  _initDust() {
    const count = 160;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 26;
      positions[i * 3 + 1] = Math.random() * 5.6 + 0.3;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 26;
      seeds[i] = Math.random();
      sizes[i] = 1.5 + Math.random() * 2.0;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    this.dustMat = createDustMaterial();
    this.dustPoints = new THREE.Points(geometry, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);
    this._track(geometry, this.dustMat);
  }

  // ================= 分块图集懒加载 =================

  _initChunks() {
    const chunkCount = Math.ceil(this.games.length / POSTERS_PER_CHUNK);
    this.chunkCount = chunkCount;
    this.chunks = [];
    for (let i = 0; i < chunkCount; i++) {
      this.chunks.push({ index: i, state: 'idle', mesh: null, material: null, texture: null, reveal: 0 });
    }

    // 移动端使用更小的图集格子，降低显存与带宽
    const isMobile = window.innerWidth < 768;
    this.cellW = isMobile ? 160 : 256;
    this.cellH = isMobile ? 240 : 384;
    // 展签图集格子尺寸（宽高比约 4.75:1，与 1.14×0.24 的展签一致）
    this.plateCellW = isMobile ? 384 : 512;
    this.plateCellH = isMobile ? 80 : 108;

    this.activeLoads = 0;
    this.chunkTickTimer = 0;
    this.focusTimer = 0;
    this.focusIndex = -1;
    this.currentZone = '';
    // 聚焦海报悬停反馈状态
    this.hoverIndex = -1;
    this.hoverProgress = 0;
    this.hoverDummy = new THREE.Object3D();
    this.firstReadyNotified = false;
    this.degraded = false;
    this.fpsTime = 0;
    this.fpsFrames = 0;
  }

  /** 玩家当前所在列（0 为入口第一列） */
  _getPlayerColumn() {
    const z = this.controls.position.z;
    const column = Math.floor((this.firstColumnZ - z) / HALL.columnStep);
    return THREE.MathUtils.clamp(column, 0, this.columns - 1);
  }

  /** 分块调度：卸载远处分块、按距离加载附近分块、推进渐显动画 */
  _updateChunks(dt) {
    if (this.chunkCount === 0) return;

    const column = this._getPlayerColumn();
    const currentChunk = Math.min(this.chunkCount - 1, Math.floor(column / CHUNK_COLUMNS));
    this.currentChunk = currentChunk;

    // 渐显动画（每帧）
    for (const chunk of this.chunks) {
      if (chunk.state !== 'ready' || chunk.reveal >= 1) continue;
      chunk.reveal = Math.min(1, chunk.reveal + dt * 2.6);
      const eased = chunk.reveal * chunk.reveal * (3 - 2 * chunk.reveal);
      chunk.material.uniforms.uReveal.value = eased;
      chunk.plateMaterial.uniforms.uReveal.value = eased;
    }

    // 加载调度节流，避免每帧遍历
    this.chunkTickTimer -= dt;
    if (this.chunkTickTimer > 0) return;
    this.chunkTickTimer = 0.2;

    // 超出范围的分块释放纹理，控制显存占用
    for (const chunk of this.chunks) {
      if (Math.abs(chunk.index - currentChunk) <= UNLOAD_RANGE_CHUNKS) continue;
      if (chunk.state === 'ready') this._disposeChunkMesh(chunk);
      else if (chunk.state === 'loading') chunk.state = 'aborted';
    }

    // 附近空闲分块按距离由近到远排队加载
    const candidates = [];
    const start = Math.max(0, currentChunk - LOAD_RANGE_CHUNKS);
    const end = Math.min(this.chunkCount - 1, currentChunk + LOAD_RANGE_CHUNKS);
    for (let i = start; i <= end; i++) {
      if (this.chunks[i].state === 'idle') candidates.push(this.chunks[i]);
    }
    candidates.sort((a, b) => Math.abs(a.index - currentChunk) - Math.abs(b.index - currentChunk));
    for (const chunk of candidates) {
      if (this.activeLoads >= MAX_CONCURRENT_CHUNK_LOADS) break;
      this._loadChunk(chunk);
    }
  }

  /** 加载单个分块的 4×4 图集并生成实例化海报网格 */
  _loadChunk(chunk) {
    chunk.state = 'loading';
    this.activeLoads++;

    const start = chunk.index * POSTERS_PER_CHUNK;
    const games = this.games.slice(start, start + POSTERS_PER_CHUNK);
    const isAborted = () => this.disposed || chunk.state !== 'loading';

    buildPosterAtlas(games, this.cellW, this.cellH, isAborted)
      .then((atlas) => {
        if (!atlas) {
          if (chunk.state === 'aborted') chunk.state = 'idle';
          return;
        }
        if (this.disposed || chunk.state !== 'loading') {
          atlas.texture.dispose();
          if (chunk.state === 'aborted') chunk.state = 'idle';
          return;
        }
        this._attachChunkMesh(chunk, atlas.texture);
        if (!this.firstReadyNotified) {
          this.firstReadyNotified = true;
          this.callbacks.onFirstReady?.();
        }
      })
      .catch(() => {
        // 异常时恢复空闲状态，下一轮调度可重试
        if (chunk.state === 'loading') chunk.state = 'idle';
      })
      .finally(() => {
        this.activeLoads--;
      });
  }

  /** 用图集纹理创建该分块的实例化海报网格与展签网格 */
  _attachChunkMesh(chunk, texture) {
    const start = chunk.index * POSTERS_PER_CHUNK;
    const count = Math.min(POSTERS_PER_CHUNK, this.games.length - start);
    const dummy = new THREE.Object3D();

    // ---- 海报网格 ----
    const geometry = new THREE.PlaneGeometry(HALL.posterW, HALL.posterH);
    const cells = new Float32Array(count * 2);
    const material = createAtlasMaterial(texture);
    const mesh = new THREE.InstancedMesh(geometry, material, count);

    for (let i = 0; i < count; i++) {
      const slot = this.slots[start + i];
      dummy.position.set(slot.posterX, slot.y, slot.z);
      dummy.rotation.set(0, slot.rotY, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      cells[i * 2] = i % ATLAS_COLS;
      cells[i * 2 + 1] = Math.floor(i / ATLAS_COLS);
    }

    geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);

    // ---- 展签网格：画框下方象牙底金边展签，显示游戏名称 ----
    const games = this.games.slice(start, start + count);
    const plateTexture = createNameplateAtlasTexture(games, this.plateCellW, this.plateCellH);
    const plateGeometry = new THREE.PlaneGeometry(HALL.nameplateW, HALL.nameplateH);
    const plateMaterial = createAtlasMaterial(plateTexture, [0.96, 0.92, 0.84]);
    const plateMesh = new THREE.InstancedMesh(plateGeometry, plateMaterial, count);

    for (let i = 0; i < count; i++) {
      const slot = this.slots[start + i];
      dummy.position.set(slot.nameplateX, slot.nameplateY, slot.z);
      dummy.rotation.set(0, slot.rotY, 0);
      dummy.updateMatrix();
      plateMesh.setMatrixAt(i, dummy.matrix);
    }

    // 展签与海报共用同一套图集格子索引（独立数组，避免共享属性被释放两次）
    plateGeometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells.slice(), 2));
    plateMesh.instanceMatrix.needsUpdate = true;
    plateMesh.frustumCulled = false;
    this.scene.add(plateMesh);

    chunk.state = 'ready';
    chunk.mesh = mesh;
    chunk.material = material;
    chunk.texture = texture;
    chunk.plateMesh = plateMesh;
    chunk.plateMaterial = plateMaterial;
    chunk.plateTexture = plateTexture;
    chunk.reveal = 0;
  }

  /** 卸载分块网格并释放其显存 */
  _disposeChunkMesh(chunk) {
    if (chunk.mesh) {
      this.scene.remove(chunk.mesh);
      chunk.mesh.geometry.dispose();
      chunk.material.dispose();
      chunk.texture.dispose();
    }
    if (chunk.plateMesh) {
      this.scene.remove(chunk.plateMesh);
      chunk.plateMesh.geometry.dispose();
      chunk.plateMaterial.dispose();
      chunk.plateTexture.dispose();
    }
    chunk.mesh = null;
    chunk.material = null;
    chunk.texture = null;
    chunk.plateMesh = null;
    chunk.plateMaterial = null;
    chunk.plateTexture = null;
    chunk.reveal = 0;
    chunk.state = 'idle';
  }

  // ================= 分区提示与注视海报 =================

  /** 节流更新：当前分区标签 + 当前注视的海报名称 */
  _updateFocusAndZone(dt) {
    this.focusTimer -= dt;
    if (this.focusTimer > 0) return;
    this.focusTimer = 0.12;
    if (this.slots.length === 0) return;

    const column = this._getPlayerColumn();

    // 分区徽标
    const zoneLabel = this.columnLabels[column];
    if (zoneLabel !== this.currentZone) {
      this.currentZone = zoneLabel;
      this.callbacks.onZoneChange?.(zoneLabel);
    }

    // 当前注视海报：附近三列内、距离足够近且位于视线锥内得分最高者
    const { yaw, pitch } = this.controls;
    const cosPitch = Math.cos(pitch);
    const forwardX = -Math.sin(yaw) * cosPitch;
    const forwardY = Math.sin(pitch);
    const forwardZ = -Math.cos(yaw) * cosPitch;
    const eye = this.camera.position;

    let bestIndex = -1;
    let bestScore = 0;
    const firstPoster = Math.max(0, column - 1) * POSTERS_PER_COLUMN;
    const lastPoster = Math.min(this.games.length, (Math.min(this.columns - 1, column + 1) + 1) * POSTERS_PER_COLUMN);
    for (let i = firstPoster; i < lastPoster; i++) {
      const slot = this.slots[i];
      const dx = slot.posterX - eye.x;
      const dy = slot.y - eye.y;
      const dz = slot.z - eye.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist > FOCUS_DISTANCE) continue;
      const dot = (dx * forwardX + dy * forwardY + dz * forwardZ) / dist;
      if (dot < 0.88) continue; // 准星锥形范围，聚焦更精准
      const score = dot / (0.5 + dist * 0.2);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }

    if (bestIndex !== this.focusIndex) {
      this.focusIndex = bestIndex;
      this.callbacks.onFocusChange?.(bestIndex >= 0 ? this.slots[bestIndex].label : '');
    }
  }

  /**
   * 设置左下虚拟摇杆输入（移动端使用）
   * @param {number} x 横向输入（右为正，-1 ~ 1）
   * @param {number} y 纵向输入（下为正，-1 ~ 1）
   */
  setJoystick(x, y) {
    this.controls.setJoystick(x, y);
  }

  // ================= 聚焦海报悬停反馈 =================

  /** 聚焦海报的悬停反馈：轻微离开墙面、上下浮动并略微放大 */
  _updateHover(dt) {
    // 聚焦目标变化时先复位上一张海报
    if (this.hoverIndex !== this.focusIndex) {
      if (this.hoverIndex >= 0) this._applyPosterTransform(this.hoverIndex, 0, 0, 1);
      this.hoverIndex = this.focusIndex;
      this.hoverProgress = 0;
    }
    if (this.hoverIndex < 0) return;

    this.hoverProgress = Math.min(1, this.hoverProgress + dt * 7);
    const eased = this.hoverProgress * this.hoverProgress * (3 - 2 * this.hoverProgress);
    const lift = 0.1 * eased;
    const bob = Math.sin(this.elapsed * 3.2) * 0.018 * eased;
    const scale = 1 + 0.04 * eased;
    this._applyPosterTransform(this.hoverIndex, lift, bob, scale);
  }

  /** 按槽位基准重新计算海报实例矩阵，叠加悬浮位移与缩放 */
  _applyPosterTransform(index, lift, bob, scale) {
    const slot = this.slots[index];
    const dummy = this.hoverDummy;
    // 画框与海报法线朝向走廊中心：左墙（side=-1）朝 +X，右墙朝 -X
    dummy.rotation.set(0, slot.rotY, 0);
    dummy.scale.setScalar(scale);

    // 画框随海报一起悬浮（全量实例，始终可更新）
    if (this.frameInst) {
      dummy.position.set(slot.frameX - slot.side * lift, slot.y + bob, slot.z);
      dummy.updateMatrix();
      this.frameInst.setMatrixAt(index, dummy.matrix);
      this.frameInst.instanceMatrix.needsUpdate = true;
    }

    // 占位背板随画框一起悬浮（海报未加载完成时保持整体一致）
    if (this.panelInst) {
      dummy.position.set(slot.placeholderX - slot.side * lift, slot.y + bob, slot.z);
      dummy.updateMatrix();
      this.panelInst.setMatrixAt(index, dummy.matrix);
      this.panelInst.instanceMatrix.needsUpdate = true;
    }

    // 海报网格仅在所在分块已加载时存在，跟随同一位移与缩放
    const chunk = this.chunks[Math.floor(index / POSTERS_PER_CHUNK)];
    if (!chunk || chunk.state !== 'ready' || !chunk.mesh) return;
    dummy.position.set(slot.posterX - slot.side * lift, slot.y + bob, slot.z);
    dummy.updateMatrix();
    chunk.mesh.setMatrixAt(index % POSTERS_PER_CHUNK, dummy.matrix);
    chunk.mesh.instanceMatrix.needsUpdate = true;
  }

  // ================= 交互式物品检视模式 =================

  /** 鼠标锁定状态下点击聚焦海报：进入检视模式 */
  _handlePosterSelect() {
    if (this.inspecting || this.focusIndex < 0) return;
    this.enterInspect(this.focusIndex);
  }

  /**
   * 进入物品检视模式：以独立检视场景展示画框 + 海报 + 展签，可拖动旋转
   * @param {number} index 海报下标（默认取当前聚焦海报）
   */
  enterInspect(index = this.focusIndex) {
    if (this.inspecting) return;
    const game = this.games[index];
    if (!game) return;

    this.inspecting = true;
    this.controls.setEnabled(false);
    this._buildInspectScene(game);
    this.callbacks.onInspectChange?.({ active: true, game });
  }

  /** 退出检视模式，返回展厅 */
  exitInspect() {
    if (!this.inspecting) return;
    this.inspecting = false;
    this.inspectDragging = false;
    this.inspectPointerId = null;
    this._disposeInspectScene();
    this.controls.setEnabled(true);
    // 退出检视时自动恢复鼠标锁定，无需再点击画布即可继续控制视角
    this.controls.requestLock();
    this.callbacks.onInspectChange?.({ active: false });
  }

  /** 构建检视场景：雕花画框 + 海报 + 展签（透明背景，叠加在虚化的展厅画面之上） */
  _buildInspectScene(game) {
    this._ensureInspectBlurResources();

    const scene = new THREE.Scene();
    scene.background = null; // 透明背景，由虚化的展厅画面作为背景
    this.inspectScene = scene;

    const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 40);
    camera.position.set(0, 0.05, 5.4);
    camera.lookAt(0, -0.02, 0);
    this.inspectCamera = camera;

    // 展台灯光：暖色环境光 + 主方向光 + 暖色点光 + 冷色轮廓光
    scene.add(new THREE.AmbientLight('#fff4e0', 0.7));
    const keyLight = new THREE.DirectionalLight('#fff0d0', 1.3);
    keyLight.position.set(2.5, 3.5, 5);
    scene.add(keyLight);
    const warmPoint = new THREE.PointLight('#ffd9a0', 16, 16, 2);
    warmPoint.position.set(-2.6, 1.4, 3.2);
    scene.add(warmPoint);
    const rimPoint = new THREE.PointLight('#bfd9ff', 6, 14, 2);
    rimPoint.position.set(2.6, -1.4, 2.0);
    scene.add(rimPoint);

    const group = new THREE.Group();
    scene.add(group);
    this.inspectGroup = group;
    this.inspectYaw = 0;
    this.inspectPitch = 0;
    this.inspectVelocityY = 0;
    this.inspectVelocityX = 0;

    // 雕花画框（复用展厅画框材质）
    const frameGeo = new THREE.BoxGeometry(1.78, 2.53, 0.1);
    const frame = new THREE.Mesh(frameGeo, this.frameMaterials);
    frame.position.set(0, 0.2, 0);
    group.add(frame);
    this.inspectDisposables.push(frameGeo);

    // 海报
    const posterGeo = new THREE.PlaneGeometry(1.5, 2.25);
    const posterTex = createInspectPosterTexture(game, 512, 768);
    const posterMat = new THREE.MeshBasicMaterial({ map: posterTex });
    const poster = new THREE.Mesh(posterGeo, posterMat);
    poster.position.set(0, 0.2, 0.056);
    group.add(poster);
    this.inspectDisposables.push(posterGeo, posterMat, posterTex);

    // 展签
    const plateGeo = new THREE.PlaneGeometry(1.7, 0.36);
    const plateTex = createNameplateTexture(game.name, 768, 162);
    const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(0, -1.305, 0.056);
    group.add(plate);
    this.inspectDisposables.push(plateGeo, plateMat, plateTex);
  }

  /** 初始化检视模式背景虚化资源：离屏渲染目标 + 全屏模糊着色器（只创建一次） */
  _ensureInspectBlurResources() {
    if (this.blurScene) return;

    const targetWidth = Math.max(2, Math.floor(window.innerWidth / 2));
    const targetHeight = Math.max(2, Math.floor(window.innerHeight / 2));
    this.inspectBgTarget = new THREE.WebGLRenderTarget(targetWidth, targetHeight, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });

    this.blurMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.inspectBgTarget.texture },
        uTexel: { value: new THREE.Vector2(1 / targetWidth, 1 / targetHeight) },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec2 uTexel;
        varying vec2 vUv;
        void main() {
          // 中心 + 8 方向两圈采样，形成柔和虚化
          vec3 sum = texture2D(uMap, vUv).rgb * 0.20;
          vec2 d1 = uTexel * 2.2;
          sum += (
            texture2D(uMap, vUv + vec2(d1.x, 0.0)).rgb +
            texture2D(uMap, vUv - vec2(d1.x, 0.0)).rgb +
            texture2D(uMap, vUv + vec2(0.0, d1.y)).rgb +
            texture2D(uMap, vUv - vec2(0.0, d1.y)).rgb
          ) * 0.125;
          vec2 d2 = uTexel * 4.4;
          sum += (
            texture2D(uMap, vUv + vec2(d2.x, d2.y)).rgb +
            texture2D(uMap, vUv - vec2(d2.x, d2.y)).rgb +
            texture2D(uMap, vUv + vec2(-d2.x, d2.y)).rgb +
            texture2D(uMap, vUv - vec2(d2.x, -d2.y)).rgb
          ) * 0.075;
          // 轻微压暗并偏暖，让前景展品突出，同时保留展厅氛围而非纯黑底
          vec3 col = sum * vec3(0.84, 0.82, 0.79);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });

    const quadGeometry = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(quadGeometry, this.blurMaterial);
    quad.frustumCulled = false;
    this.blurScene = new THREE.Scene();
    this.blurScene.add(quad);
    this.blurCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this._track(this.inspectBgTarget, quadGeometry, this.blurMaterial);
  }

  /**
   * 渲染检视模式一帧：
   * 1. 将当前展厅画面渲染到低分辨率离屏目标
   * 2. 全屏模糊输出为背景（保留展厅内容并虚化，不使用黑色背景）
   * 3. 清空深度后叠加检视物体
   */
  _renderInspectFrame() {
    const renderer = this.renderer;
    const target = this.inspectBgTarget;
    if (!target || !this.inspectScene || !this.inspectCamera) return;

    // 1. 展厅画面 → 离屏目标
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);

    // 2. 模糊背景全屏输出 + 3. 叠加检视物体（关闭自动清屏避免覆盖背景）
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.blurScene, this.blurCamera);
    renderer.clearDepth();
    renderer.render(this.inspectScene, this.inspectCamera);
    renderer.autoClear = prevAutoClear;
  }

  /** 释放检视场景资源（画框材质由展厅共用，不在此释放） */
  _disposeInspectScene() {
    for (const item of this.inspectDisposables) {
      if (item?.userData && 'disposed' in item.userData) item.userData.disposed = true;
      item?.dispose?.();
    }
    this.inspectDisposables.length = 0;
    this.inspectScene = null;
    this.inspectCamera = null;
    this.inspectGroup = null;
  }

  /** 检视模式每帧更新：拖拽惯性旋转 + 轻微悬浮 */
  _updateInspect(dt) {
    if (!this.inspectGroup) return;
    if (!this.inspectDragging) {
      const damping = Math.max(0, 1 - dt * 3.2);
      this.inspectYaw += this.inspectVelocityY * dt;
      this.inspectPitch += this.inspectVelocityX * dt;
      this.inspectVelocityY *= damping;
      this.inspectVelocityX *= damping;
    }
    this.inspectPitch = THREE.MathUtils.clamp(this.inspectPitch, -1.05, 1.05);
    this.inspectGroup.rotation.y = this.inspectYaw;
    this.inspectGroup.rotation.x = this.inspectPitch;
    this.inspectGroup.position.y = Math.sin(this.elapsed * 1.5) * 0.035;
  }

  _onInspectPointerDown(e) {
    if (!this.inspecting) return;
    this.inspectDragging = true;
    this.inspectPointerId = e.pointerId;
    this.inspectLastX = e.clientX;
    this.inspectLastY = e.clientY;
    this.inspectVelocityY = 0;
    this.inspectVelocityX = 0;
    this.canvas.setPointerCapture?.(e.pointerId);
  }

  _onInspectPointerMove(e) {
    if (!this.inspecting || !this.inspectDragging || e.pointerId !== this.inspectPointerId) return;
    const dx = e.clientX - this.inspectLastX;
    const dy = e.clientY - this.inspectLastY;
    this.inspectLastX = e.clientX;
    this.inspectLastY = e.clientY;
    const deltaYaw = dx * 0.008;
    const deltaPitch = dy * 0.006;
    this.inspectYaw += deltaYaw;
    this.inspectPitch = THREE.MathUtils.clamp(this.inspectPitch + deltaPitch, -1.05, 1.05);
    // 记录角速度（约按 60fps 换算为每秒弧度），松手后产生惯性
    this.inspectVelocityY = deltaYaw * 60;
    this.inspectVelocityX = deltaPitch * 60;
  }

  _onInspectPointerUp(e) {
    if (e.pointerId !== this.inspectPointerId) return;
    this.inspectDragging = false;
    this.inspectPointerId = null;
    this.canvas.releasePointerCapture?.(e.pointerId);
  }

  /** 检视模式下右键返回展厅（同时屏蔽浏览器右键菜单） */
  _onInspectContextMenu(e) {
    if (!this.inspecting) return;
    e.preventDefault();
    this.exitInspect();
  }

  // ================= 渲染循环 =================

  _updateDust() {
    this.dustMat.uniforms.uTime.value = this.elapsed;
    // 金粉域跟随相机移动，让长廊任何位置都有氛围粒子
    const pos = this.controls.position;
    this.dustPoints.position.set(pos.x, 0, pos.z);
  }

  /** 连续 90 帧平均帧率过低时降低像素比并关闭金粉，优先保证流畅度 */
  _monitorFps(dt) {
    this.fpsTime += dt;
    this.fpsFrames++;
    if (this.fpsFrames < 90) return;

    const fps = this.fpsFrames / this.fpsTime;
    this.fpsTime = 0;
    this.fpsFrames = 0;
    if (this.degraded || fps >= FPS_FLOOR) return;

    this.degraded = true;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.dustPoints.visible = false;
  }

  _animate(now) {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this._animate);

    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;
    this.elapsed += dt;

    // 检视模式：暂停展厅控制与分块调度，以虚化展厅为背景渲染检视物体
    if (this.inspecting) {
      this._updateInspect(dt);
      this._renderInspectFrame();
      return;
    }

    this.controls.update(dt);
    this._updateChunks(dt);
    this._updateDust();
    this._updateFocusAndZone(dt);
    this._updateHover(dt);
    this._monitorFps(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _onResize() {
    if (this.disposed) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.inspectCamera) {
      this.inspectCamera.aspect = width / height;
      this.inspectCamera.updateProjectionMatrix();
    }
    if (this.inspectBgTarget) {
      const targetWidth = Math.max(2, Math.floor(width / 2));
      const targetHeight = Math.max(2, Math.floor(height / 2));
      this.inspectBgTarget.setSize(targetWidth, targetHeight);
      this.blurMaterial.uniforms.uTexel.value.set(1 / targetWidth, 1 / targetHeight);
    }
    this.renderer.setSize(width, height);
    this.dustMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
  }

  _onVisibilityChange() {
    if (document.hidden) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      return;
    }
    if (!this.disposed && !this.rafId) {
      this.lastFrameTime = performance.now();
      this.rafId = requestAnimationFrame(this._animate);
    }
  }

  /** 释放所有 GPU 资源与事件监听 */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;

    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this.canvas.removeEventListener('pointerdown', this._onInspectPointerDown);
    this.canvas.removeEventListener('pointermove', this._onInspectPointerMove);
    this.canvas.removeEventListener('pointerup', this._onInspectPointerUp);
    this.canvas.removeEventListener('pointercancel', this._onInspectPointerUp);
    this.canvas.removeEventListener('contextmenu', this._onInspectContextMenu);
    this.controls?.dispose();
    this._disposeInspectScene();

    for (const chunk of this.chunks) {
      if (chunk.mesh) this._disposeChunkMesh(chunk);
    }
    for (const item of this.disposables) item?.dispose?.();
    this.disposables.length = 0;
    this.scene.clear();
    this.renderer.dispose();
  }
}
