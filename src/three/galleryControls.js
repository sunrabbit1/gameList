/**
 * 3D 展厅第一人称控制器
 * - 桌面：点击画面锁定鼠标，WASD / 方向键移动，Shift 加速，空格跳跃，鼠标转向
 * - 移动端：左半屏虚拟摇杆移动，右半屏滑动转向
 * - 位置由走廊边界约束，不会穿墙
 */
import * as THREE from 'three';

const EYE_HEIGHT = 1.62;
const WALK_SPEED = 4.6;
const SPRINT_SPEED = 7.6;
const LOOK_SENSITIVITY = 0.0022;
const PITCH_LIMIT = Math.PI / 2 - 0.06;
const JOYSTICK_RADIUS = 46;
const GRAVITY = 18;      // 跳跃重力加速度（米/秒²）
const JUMP_SPEED = 5.4;  // 起跳初速度（米/秒），最高跳起约 0.8 米

export class GalleryControls {
  /**
   * @param {THREE.PerspectiveCamera} camera 相机
   * @param {HTMLCanvasElement} domElement 画布
   * @param {{ maxX: number, minZ: number, maxZ: number, spawnZ: number }} bounds 活动边界
   * @param {{ onLockChange?: (locked: boolean) => void }} callbacks 回调
   */
  constructor(camera, domElement, bounds, callbacks = {}) {
    this.camera = camera;
    this.domElement = domElement;
    this.bounds = bounds;
    this.callbacks = callbacks;

    this.position = new THREE.Vector3(0, 0, bounds.spawnZ);
    this.velocity = new THREE.Vector2(0, 0); // 平滑后的水平速度（x, z）
    this.yaw = 0;
    this.pitch = 0;
    this.bobTime = 0;
    this.jumpHeight = 0;     // 当前离地高度
    this.jumpVelocity = 0;   // 当前竖直速度

    this.keys = new Set();
    this.isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.enabled = true;     // 检视模式下禁用展厅控制

    // 触摸控制状态
    this.moveTouchId = null;
    this.lookTouchId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.joyVector = { x: 0, y: 0 };
    this.lookLast = { x: 0, y: 0 };
    this.joystickVector = null; // 外部虚拟摇杆按钮输入（左下摇杆）

    this._bind();
  }

  _bind() {
    // ---- 键盘：空格跳跃，其余按键记录用于移动 ----
    this._onKeyDown = (e) => {
      if (!this.enabled) return;
      if (e.code === 'Space') {
        // 焦点在按钮上时保留空格的原生点击行为，避免误触退出
        if (e.target instanceof HTMLElement && e.target.closest('button')) return;
        e.preventDefault();
        if (!e.repeat) this._tryJump();
        return;
      }
      this.keys.add(e.code);
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);

    // ---- 鼠标锁定与转向 ----
    this._onClick = () => {
      if (!this.enabled || this.isTouchDevice) return;
      if (document.pointerLockElement !== this.domElement) {
        this.requestLock();
        return;
      }
      // 已锁定状态下点击：通知场景对当前聚焦海报执行交互（进入检视）
      this.callbacks.onSelect?.();
    };
    this.domElement.addEventListener('click', this._onClick);

    this._onPointerLockChange = () => {
      this.callbacks.onLockChange?.(document.pointerLockElement === this.domElement);
    };
    document.addEventListener('pointerlockchange', this._onPointerLockChange);

    this._onMouseMove = (e) => {
      if (!this.enabled || document.pointerLockElement !== this.domElement) return;
      this.yaw -= e.movementX * LOOK_SENSITIVITY;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - e.movementY * LOOK_SENSITIVITY,
        -PITCH_LIMIT,
        PITCH_LIMIT
      );
    };
    document.addEventListener('mousemove', this._onMouseMove);

    // ---- 触摸：左侧摇杆 + 右侧滑动转向 ----
    this._onTouchStart = (e) => {
      if (!this.enabled) return;
      const halfWidth = window.innerWidth / 2;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch.clientX < halfWidth && this.moveTouchId === null) {
          this.moveTouchId = touch.identifier;
          this.joyOrigin = { x: touch.clientX, y: touch.clientY };
          this.joyVector = { x: 0, y: 0 };
        } else if (touch.clientX >= halfWidth && this.lookTouchId === null) {
          this.lookTouchId = touch.identifier;
          this.lookLast = { x: touch.clientX, y: touch.clientY };
        }
      }
    };
    this._onTouchMove = (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch.identifier === this.moveTouchId) {
          this._updateJoystick(touch);
        } else if (touch.identifier === this.lookTouchId) {
          this._updateTouchLook(touch);
        }
      }
    };
    this._onTouchEnd = (e) => {
      if (!this.enabled) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch.identifier === this.moveTouchId) {
          this.moveTouchId = null;
          this.joyVector = { x: 0, y: 0 };
        } else if (touch.identifier === this.lookTouchId) {
          this.lookTouchId = null;
        }
      }
    };
    this.domElement.addEventListener('touchstart', this._onTouchStart, { passive: false });
    this.domElement.addEventListener('touchmove', this._onTouchMove, { passive: false });
    this.domElement.addEventListener('touchend', this._onTouchEnd);
    this.domElement.addEventListener('touchcancel', this._onTouchEnd);
  }

  /**
   * 设置外部虚拟摇杆按钮输入（左下摇杆），x/y 范围 -1 ~ 1
   * @param {number} x 横向输入（右为正）
   * @param {number} y 纵向输入（下为正）
   */
  setJoystick(x, y) {
    if (Math.abs(x) < 0.01 && Math.abs(y) < 0.01) {
      this.joystickVector = null;
      return;
    }
    this.joystickVector = { x, y };
  }

  /**
   * 请求鼠标锁定（部分环境如内嵌页面 / 自动化浏览器会拒绝，忽略其 Promise 拒绝避免控制台报错）
   */
  requestLock() {
    if (this.isTouchDevice || document.pointerLockElement === this.domElement) return;
    const request = this.domElement.requestPointerLock?.();
    if (request?.catch) request.catch(() => {});
  }

  /**
   * 启用 / 禁用控制器（检视模式时禁用，同时释放鼠标锁定与按键状态）
   * @param {boolean} enabled 是否启用
   */
  setEnabled(enabled) {
    this.enabled = enabled;
    if (enabled) return;
    this.keys.clear();
    this.velocity.set(0, 0);
    this.moveTouchId = null;
    this.lookTouchId = null;
    this.joyVector = { x: 0, y: 0 };
    this.joystickVector = null;
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    }
  }

  /** 更新左侧虚拟摇杆向量 */
  _updateJoystick(touch) {
    const dx = touch.clientX - this.joyOrigin.x;
    const dy = touch.clientY - this.joyOrigin.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) {
      this.joyVector = { x: 0, y: 0 };
      return;
    }
    const clamped = Math.min(len, JOYSTICK_RADIUS);
    this.joyVector = { x: (dx / len) * (clamped / JOYSTICK_RADIUS), y: (dy / len) * (clamped / JOYSTICK_RADIUS) };
  }

  /** 更新右侧滑动转向 */
  _updateTouchLook(touch) {
    const dx = touch.clientX - this.lookLast.x;
    const dy = touch.clientY - this.lookLast.y;
    this.lookLast = { x: touch.clientX, y: touch.clientY };
    this.yaw -= dx * 0.0042;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0042, -PITCH_LIMIT, PITCH_LIMIT);
  }

  /** 起跳：仅在地面时允许 */
  _tryJump() {
    if (this.jumpHeight > 0.001) return;
    this.jumpVelocity = JUMP_SPEED;
  }

  /** 跳跃物理：重力减速上升 → 下落 → 落地清零 */
  _updateJump(dt) {
    if (this.jumpHeight <= 0 && this.jumpVelocity <= 0) return;
    this.jumpVelocity -= GRAVITY * dt;
    this.jumpHeight += this.jumpVelocity * dt;
    if (this.jumpHeight <= 0) {
      this.jumpHeight = 0;
      this.jumpVelocity = 0;
    }
  }

  /** 将位置限制在走廊范围内 */
  _clampToBounds() {
    const { maxX, minZ, maxZ } = this.bounds;
    this.position.x = THREE.MathUtils.clamp(this.position.x, -maxX, maxX);
    this.position.z = THREE.MathUtils.clamp(this.position.z, minZ, maxZ);
  }

  /**
   * 每帧更新：输入 → 平滑速度 → 移动 → 相机姿态
   * @param {number} dt 帧间隔（秒）
   */
  update(dt) {
    if (!this.enabled) return;
    // 采集键盘 / 摇杆输入
    let forward = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
    if (this.moveTouchId !== null) {
      forward += -this.joyVector.y;
      right += this.joyVector.x;
    }
    // 合并左下虚拟摇杆按钮输入
    if (this.joystickVector) {
      forward += -this.joystickVector.y;
      right += this.joystickVector.x;
    }

    // 归一化，避免斜向移动变快
    const magnitude = Math.hypot(forward, right);
    if (magnitude > 1) {
      forward /= magnitude;
      right /= magnitude;
    }

    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    // 目标速度 → 平滑插值（帧率无关）
    const targetVx = (-sinY * forward + cosY * right) * speed;
    const targetVz = (-cosY * forward - sinY * right) * speed;
    const smoothing = 1 - Math.exp(-dt * 12);
    this.velocity.x += (targetVx - this.velocity.x) * smoothing;
    this.velocity.y += (targetVz - this.velocity.y) * smoothing;

    // 应用位移并约束边界
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.y * dt;
    this._clampToBounds();

    // 跳跃竖直运动
    this._updateJump(dt);

    // 行走时轻微头部起伏（腾空时取消，避免与跳跃叠加抖动）
    const moveSpeed = Math.hypot(this.velocity.x, this.velocity.y);
    const grounded = this.jumpHeight <= 0;
    const bob = grounded && moveSpeed > 0.4 ? Math.sin(this.bobTime) * 0.02 : 0;
    if (grounded && moveSpeed > 0.4) this.bobTime += dt * 9.5;

    this.camera.position.set(this.position.x, EYE_HEIGHT + this.jumpHeight + bob, this.position.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }

  /** 释放所有监听与鼠标锁定 */
  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    this.domElement.removeEventListener('click', this._onClick);
    this.domElement.removeEventListener('touchstart', this._onTouchStart);
    this.domElement.removeEventListener('touchmove', this._onTouchMove);
    this.domElement.removeEventListener('touchend', this._onTouchEnd);
    this.domElement.removeEventListener('touchcancel', this._onTouchEnd);
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    }
  }
}
