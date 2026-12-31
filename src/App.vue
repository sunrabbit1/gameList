<script setup>
import { ref, computed, provide, defineAsyncComponent } from 'vue';
import { useGames } from './composables/useGames.js';
import AppHeader from './components/AppHeader.vue';
import SearchBar from './components/SearchBar.vue';
import GameGrid from './components/GameGrid.vue';
import MonthSection from './components/MonthSection.vue';
import ParticleBackground from './components/ParticleBackground.vue';
import { ElAlert, ElButton } from 'element-plus';

// 3D 展厅按需异步加载：three.js 体积较大，不进入首屏主包，不影响 2D 画廊加载速度
const Gallery3D = defineAsyncComponent(() => import('./components/Gallery3D.vue'));

// 全局状态
const activeYear = ref('all');
const searchQuery = ref('');
const show3D = ref(false);   // 3D 海报展厅开关

// 数据加载
const { games, loading, error, years, reload } = useGames();
provide('reload', reload)   // 注入 reload，子组件可 inject

// 识别 DLC / DEMO 后缀的游戏：有本体时隐藏衍生版
const DLC_DEMO_SUFFIX = /(DLC|DEMO)$/;
const isDlcOrDemo = (name) => DLC_DEMO_SUFFIX.test(name);
const stripDlcDemo = (name) => name.replace(DLC_DEMO_SUFFIX, '').trim();

// 特殊名称别名映射：仅作用于"全部游戏"tab 的展示与搜索，年合集保持原名
const NAME_ALIASES = {
    '神之天平DLC': '神之天平',
    '丝之歌DLC：悲恸之海': '空洞骑士：丝之歌',
};
const applyAlias = (name) => NAME_ALIASES[name] ?? name;

// "全部游戏" tab：搜索 + 按 name 去重 + DLC/DEMO 隐藏 + 按 studio 升序
const sortedGames = computed(() => {
    // 先做别名归一化（仅影响"全部游戏"tab 的展示与搜索）
    let list = games.value.map((g) => ({ ...g, name: applyAlias(g.name) }));
    const q = searchQuery.value.trim().toLowerCase();
    if (q) {
        list = list.filter((g) => g.name.toLowerCase().includes(q));
    }
    // 按 name 去重，保留首次出现（最早一次游玩）
    const seen = new Set();
    list = list.filter((g) => {
        if (seen.has(g.name)) return false;
        seen.add(g.name);
        return true;
    });
    // 收集所有"本体"游戏名
    const baseNames = new Set(
        list.filter((g) => !isDlcOrDemo(g.name)).map((g) => g.name)
    );
    // 隐藏有本体的 DLC / DEMO
    list = list.filter((g) => {
        if (!isDlcOrDemo(g.name)) return true;
        const base = stripDlcDemo(g.name);
        return !baseNames.has(base);
    });
    return [...list].sort((a, b) =>
        (a.studio ?? '').localeCompare(b.studio ?? '', 'zh-Hans-CN')
    );
});

// 单年份游戏 -> 月份分桶
function groupByMonth(yearGames) {
    const buckets = {};
    const unknown = [];
    for (const g of yearGames) {
        let m = g.month;
        if (m !== null && m !== undefined) {
            if (!Number.isInteger(m) || m < 1 || m > 12) {
                console.warn('[App] 非法的 month 字段，视为 null：', g);
                m = null;
            }
        }
        if (m === null || m === undefined) {
            unknown.push(g);
        } else {
            (buckets[m] ||= []).push(g);
        }
    }
    const sections = [];
    for (let i = 1; i <= 12; i++) {
        if (buckets[i]?.length > 0) {
            sections.push({
                label: `${i} 月`,
                games: buckets[i].slice().sort((a, b) =>
                    (a.studio ?? '').localeCompare(b.studio ?? '', 'zh-Hans-CN')
                ),
            });
        }
    }
    if (unknown.length > 0) {
        sections.push({
            label: '月份未知',
            games: unknown.slice().sort((a, b) =>
                (a.studio ?? '').localeCompare(b.studio ?? '', 'zh-Hans-CN')
            ),
        });
    }
    return sections;
}

// 一次性预计算所有年份的分组（v-show 切换时 0 开销）
const groupedByYear = computed(() => {
    const result = {};
    for (const year of years.value) {
        result[year] = groupByMonth(games.value.filter((g) => g.year === year));
    }
    return result;
});

// 按月份降序排序（月份未知排最后，其次按工作室升序）
function compareByMonthDesc(a, b) {
    const monthA = a.month ?? -1;
    const monthB = b.month ?? -1;
    if (monthA !== monthB) return monthB - monthA;
    return (a.studio ?? '').localeCompare(b.studio ?? '', 'zh-Hans-CN');
}

// 3D 展厅分区数据：数量口径与网页版各页面完全一致
// - 全部游戏：沿用 sortedGames（跨年按 name 去重、隐藏有本体的 DLC/DEMO），总数等于页面计数
// - 年份合集：整年内按 name 去重（保留首次出现的月份），总数等于页面「游玩过的游戏数量」
const gallerySections = computed(() => {
    if (activeYear.value === 'all') {
        const byYear = new Map();
        for (const game of sortedGames.value) {
            const key = game.year ?? '未知';
            if (!byYear.has(key)) byYear.set(key, []);
            byYear.get(key).push(game);
        }
        const yearKeys = [...byYear.keys()].sort((a, b) => {
            if (a === '未知') return 1;
            if (b === '未知') return -1;
            return b - a;
        });
        return yearKeys.map((key) => ({
            label: key === '未知' ? '年份未知' : `${key} 年`,
            games: byYear.get(key).slice().sort(compareByMonthDesc),
        }));
    }
    // 年份合集：跨月份全局去重，避免同一游戏在多个自然月重复计数
    const sections = groupedByYear.value[activeYear.value] || [];
    const seen = new Set();
    const result = [];
    for (const section of sections) {
        const uniqueGames = [];
        for (const game of section.games) {
            if (seen.has(game.name)) continue;
            seen.add(game.name);
            uniqueGames.push(game);
        }
        if (uniqueGames.length > 0) {
            result.push({
                label: `${activeYear.value} 年 · ${section.label}`,
                games: uniqueGames,
            });
        }
    }
    return result;
});

// 每年合集的游戏总数（按 name 去重，月份展示仍保留所有重复项）
const countByYear = computed(() => {
    const result = {};
    for (const year of years.value) {
        const sections = groupedByYear.value[year] || [];
        const seen = new Set();
        let count = 0;
        for (const s of sections) {
            for (const g of s.games) {
                if (!seen.has(g.name)) {
                    seen.add(g.name);
                    count++;
                }
            }
        }
        result[year] = count;
    }
    return result;
});
</script>

<template>
    <!-- 星尘粒子背景层（z-index: 0，不遮挡内容）；3D 展厅打开时卸载以释放性能 -->
    <ParticleBackground v-if="!show3D" />

    <!-- 错误状态 -->
    <div v-if="error" class="app-error">
        <el-alert title="数据加载失败" type="error" :closable="false" show-icon>
            <p>请检查 <code>public/games.json</code> 是否存在或格式正确。</p>
            <p class="error-detail">错误详情：{{ error }}</p>
            <el-button type="primary" size="small" @click="reload">重试</el-button>
        </el-alert>
    </div>

    <!-- 正常状态：header (sticky) + main 简单堆叠 -->
    <template v-else>
        <AppHeader :years="years" v-model:activeYear="activeYear" @open-3d="show3D = true" />
        <main class="app-main" v-loading="loading">
            <!-- 全部游戏 -->
             <Transition name="fade">
                 <section v-show="activeYear === 'all'" class="tab-section">
                     <h1 class="count-title">游玩过的游戏数量：{{ sortedGames.length }}</h1>
                     <div class="pane-toolbar">
                         <SearchBar v-model="searchQuery" />
                     </div>
                     <GameGrid :games="sortedGames" :searchQuery="searchQuery" />
                 </section>
             </Transition>

            <!-- 每个年份合集 -->
            <Transition v-for="year in years" :key="year" name="fade">
                <section v-show="activeYear === year"  class="tab-section">
                    <h1 class="count-title">游玩过的游戏数量：{{ countByYear[year] }}</h1>
                    <MonthSection v-for="(section, i) in groupedByYear[year]" :key="`${year}-${i}`"
                        :monthLabel="section.label" :games="section.games" />
                    <div v-if="groupedByYear[year].length === 0" class="empty">
                        <el-empty description="该年份还没有游戏" />
                    </div>
                </section>
            </Transition>
        </main>
    </template>

    <!-- 3D 海报展厅：全屏无缝长廊，关闭即销毁场景释放资源 -->
    <Gallery3D v-if="show3D" :sections="gallerySections" @close="show3D = false" />
</template>

<style scoped>
.app-error {
    padding: 40px;
    max-width: 600px;
    margin: 0 auto;
    position: relative;
    z-index: 1;                     /* 内容层位于粒子层（z-index: 0）之上 */
}

.error-detail {
    color: #615d59;                  /* 暖灰次级文字 */
    font-size: 12px;
    margin: 4px 0 8px;
}

.app-main {
    max-width: 1400px;
    margin: 0 auto 24px;
    padding: 16px 40px;
    min-height: calc(100vh - 60px - 40px);
    position: relative;
    z-index: 1;                     /* 海报内容位于粒子层（z-index: 0）之上 */
}

@media (max-width: 600px) {
    .app-main {
        padding: 12px;
        margin: 12px 8px 16px;
        min-height: calc(100vh - 48px - 24px);
    }
}

.empty {
    padding: 60px 0;
    text-align: center;
}

.pane-toolbar {
    display: flex;
    justify-content: flex-end;
    padding: 0 4px 8px;
}

.count-title {
    text-align: center;
    font-size: 24px;
    font-weight: 700;
    margin: 28px 0 20px;
    color: rgba(0, 0, 0, 0.95);      /* 暖近黑 */
    letter-spacing: -0.25px;          /* Notion 标题微压缩 */
}

@media (max-width: 600px) {
    .count-title {
        font-size: 18px;
        margin: 16px 0 12px;
        letter-spacing: 0.5px;
    }
}

.fade-enter-active {
    transition: opacity 0.25s ease;
}

.fade-leave-active {
    transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
    opacity: 0;
}
</style>