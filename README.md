# gameList

一个基于 **Vue 3 + Vite + Element Plus** 的个人游戏记录清单（Game List），用于展示「游玩过的游戏」，支持按年份归档、按月份分组、搜索过滤与本地添加游戏。

## 功能特性

- **全部游戏**：以卡片网格展示所有游戏，按工作室名（studio）升序排列
  - 支持按游戏名实时搜索
  - 按 `name` 去重（同一游戏多次游玩只显示一条）
  - 自动隐藏有本体的 `DLC` / `DEMO` 后缀衍生版
  - 内置特殊名称别名映射（如 `神之天平DLC` → `神之天平`）
- **年份合集**：按年份分 Tab 切换，年内游戏按月份分桶展示（1~12 月），月份未知的归入「月份未知」分组
- **游戏数量统计**：每个 Tab 顶部显示去重后的游玩数量
- **上传游戏**：页面内「上传游戏」对话框，支持图片 URL 或本地文件两种封面方式，通过开发服务器 API 写入 `public/games.json`（仅开发环境可用）
- **数据容错**：加载 `games.json` 时对缺字段 / 非法 `month` 的条目仅告警并跳过，不阻断页面；加载失败时提供「重试」按钮

## 技术栈

| 类别 | 技术 |
| --- | --- |
| 框架 | Vue 3（Composition API + `<script setup>`） |
| 构建 | Vite 6 |
| UI 组件 | Element Plus（通过 `unplugin-auto-import` / `unplugin-vue-components` 按需自动引入） |
| 状态 | 组合式函数 `useGames` + `provide/inject` 共享数据重载 |

## 项目结构

```
gameList/
├── public/
│   ├── games.json          # 游戏数据（核心数据源）
│   └── images/             # 本地封面图片
├── src/
│   ├── App.vue             # 根组件：Tab 切换、搜索、去重、月份分桶
│   ├── main.js             # 入口
│   ├── style.css           # 全局样式
│   ├── components/
│   │   ├── AppHeader.vue   # 顶部标题 + 年份 Tab（sticky）
│   │   ├── SearchBar.vue   # 搜索框
│   │   ├── GameGrid.vue    # 全部游戏卡片网格
│   │   ├── GameCard.vue    # 单个游戏卡片
│   │   ├── MonthSection.vue# 年内月份分组区块
│   │   └── UploadGame.vue  # 上传游戏对话框
│   └── composables/
│       └── useGames.js     # 加载 games.json、年份计算、数据校验
├── vite.config.js          # Vite 配置（含 /api/games 开发中间件）
└── .github/workflows/
    └── static.yml          # GitHub Pages 自动部署
```

## 数据格式

数据源为 [public/games.json](public/games.json)，应用会自动检测新旧两种格式：

**新格式（推荐）**：`games` 存游戏本体，`records` 存游玩记录，同一游戏可有多条记录：

```json
{
  "games": [
    { "id": "game_1", "name": "游戏名", "cover": "封面URL", "studio": "工作室" }
  ],
  "records": [
    { "gameId": "game_1", "year": 2024, "month": 6 }
  ]
}
```

**旧格式**：游戏与游玩信息合并在 `games` 数组中，仍然兼容：

```json
{
  "games": [
    { "id": "g1", "name": "游戏名", "cover": "封面URL", "studio": "工作室", "year": 2024, "month": 6 }
  ]
}
```

字段说明：

| 字段 | 说明 |
| --- | --- |
| `id` | 游戏 ID，records 通过 `gameId` 关联 |
| `name` | 游戏名；以 `DLC` / `DEMO` 结尾的名称会被识别为衍生版 |
| `cover` | 封面图片 URL 或相对路径 |
| `studio` | 工作室名，缺省时回退为游戏名，用于排序 |
| `year` / `month` | 游玩年份 / 月份（1-12），可为 `null`（月份未知） |

## 项目 Setup

```sh
# 安装依赖
npm install
```

### 开发模式（编译 + 热更新）

```sh
npm run dev
```

启动后访问 `http://localhost:5173`（已配置 host `0.0.0.0`，局域网可访问）。

### 生产构建

```sh
npm run build
```

### 本地预览生产构建产物

```sh
npm run preview
```

## 上传游戏（开发环境）

开发服务器内置了 `POST /api/games` 中间件（见 [vite.config.js](vite.config.js)），页面右上角「上传游戏」按钮提交后会将数据写入 `public/games.json`：

- 请求体：`{ "game": { "name", "cover", "studio" }, "record": { "year", "month" } }`
- `game.name` 与 `game.cover` 为必填
- 同名游戏复用已有 ID，仅追加一条游玩记录
- 该接口仅存在于 Vite 开发服务器，生产构建为纯静态站点，需手动编辑 `public/games.json`

## 部署（GitHub Pages）

项目已配置 GitHub Actions（[.github/workflows/static.yml](.github/workflows/static.yml)）：

- 推送到 `main` 分支自动触发构建，并将 `dist` 发布到 GitHub Pages
- 构建时通过 `GITHUB_PAGES` 环境变量将 base 路径设为 `/gameList/`，本地构建则使用相对路径 `./`

仓库设置中需将 Pages 的 Source 设为 `gh-pages` 分支（由 `peaceiris/actions-gh-pages` 自动创建）。
