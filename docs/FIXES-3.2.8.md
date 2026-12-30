# 3.2.8：条目「触发↔常驻」切换不再造重复条目，自检不再双删

本版只修一条缺陷（用户定性为「数据丢失级」），另一个「缺主语」问题按用户要求不在本轮范围内。

## 一、问题复述

1. 建 1 条**触发**条目（`constant=false`，带触发词）。
2. 在预览面板把它改成**常驻**（`constant=true`）。
3. 「写入酒馆」后读回世界书：**多出一条**条目，除 `constant/strategy` 外与原来那条完全一致（同 name、同 keys、同 content、同 position/depth），但 uid/索引不同。
4. 让 AI 自检：AI 报告「条目重复」，随后发 `::: delete <名称>`；删除实现按归一名称**全量过滤**，同名 N 条被一起删掉 → **一条不留**。

## 二、根因一句话

状态切换只按「原样注释名」找已有条目，名字里多一个空格/全角括号就对不上 → `_tavernWriteWorldbook` 的回调走「未命中就 `list.push(newEntry)`」；而删除侧 `E.applyDeleteOp` 按归一名称 `filter` 全量删除，没有「必须保留一条」的兜底，于是「新建重复」和「一起删光」两步连成了数据丢失。

## 三、三处改动（file:line 为 3.2.8 树内的位置）

| # | 关注点 | 位置 | 原行为 | 3.2.8 行为 |
|---|---|---|---|---|
| ① | 常驻开关的写盘路径 | `src/st/tavern-worldbook.js:579` `_tavernWriteWorldbook`（回调内三级定位起始 `:648` 起；写前快照 `:632`；写后回读对账 `:718-752`） | 只按 `/Worldbooks/<书名>/<name>` 路径匹配；未命中直接 `list.push(newEntry)`，条目数 +1 | uid → 内部 `id` → 名称（原样路径 → **NFKC + 去空白 + 去装饰**归一）三级定位；命中只 `Object.assign` 改 `constant/position/depth/order/keys` 等属性，条目数不变；一条都不命中时先查同核心名，存在则记 `_dupSuspects`、**不追加** |
| ② | 条目合并的匹配键（生效顺序） | `src/st/tavern-worldbook.js:567` `_wiEntryMatch` + 新归一函数 `_wiNormName:555` / `_wiCoreName:561`；编辑器侧同源实现 `src/ui/editor/session-part-09.js:906-1046` `E.applyEntryOp` | 只有 1 级：归一路径（`_normWiPath`），大小写/全半角/空格都算不同条目 | 顺序为 **uid → 内部 id → 归一名称精确匹配**；编辑器侧（AI 的 `::: upsert`）再加一层同核心名守卫：归一名唯一命中 → 原地改；命中多条 → 拒绝并点名；一条不命中但同核心名存在 → 报「疑似同名不同源」，不新建 |
| ③ | 自检里的去重判定 | `src/core/errors.js:104-129`（`seenComments` / `ENTRY_DUPLICATE` / 新增 `ENTRY_DUPLICATE_SUSPECT`）+ 删除侧守卫 `src/ui/editor/session-part-09.js:1303` `E.applyDeleteOp`（同名多条守卫 `:1368-1400`） | 按归一注释名判重（无内容哈希，依据是 `_stripOuterBrackets(comment)` 归一），只 warn 不改结构；但 AI 读到报告后发的 delete 会按名称全量删掉同名 N 条 | 判重按**名称归一 + 正文比对**：正文逐字相同 → `ENTRY_DUPLICATE_SUSPECT`，不同 → `ENTRY_DUPLICATE`；报告点名 `#idx uid=` 与「内容完全相同/同名但内容不同」，并写明「未自动删除，请在预览里确认唯一保留者」。删除侧命中多条直接**拒绝执行**，必须给 `uid:` 或 `keep_index:` 点名唯一保留者才删其余，拒绝原因写进 `changeLog._opErrors` |

补充：写盘后一律回读核对——`before` 快照条数 + `appended` 应等于写回读条数，不等即用快照回滚，并把 `window.__cwLastWorldbookWrite`（`planned / appended / skippedSameName / before / after / ok / rolledBack / duplicateNames`）挂到页面上，同时 `console.warn` 点名异常条目。

## 四、真机复现（before）与回归（after）

环境：SillyTavern 1.19.1（`/home/user/st-dev`，端口 8136）+ 本地 mock LLM（8137）+ 独立 dataRoot `audit3/yaml328/data-328`；不装 JSR/TavernHelper，写盘走扩展自带 REST 兜底（`/api/worldinfo/get` + 单次 `/api/worldinfo/edit` 整份覆盖）。before 用 `git archive 7468b10`（3.2.7）安装，after 用当前 3.2.8 工作树；两轮都由真实「导入卡 → 对话（AI 回 `::: upsert constant=true` / `::: delete` / JSON）→ 顶栏「写入酒馆」→ REST 回读 + 页面内 `getWorldbook`」驱动，源码零改动、零打桩。

> 入口事实：写卡器预览面板**没有**可点的常驻开关（条目行只有只读 `常驻/触发` 徽章、删除 × 与双击改正文；顶部「常驻」是筛选 tab）。把条目从触发改成常驻的真实入口是 AI 操作块 `::: upsert <名称>` + `constant=true`，随后「写入酒馆」。详见 `audit3/yaml328/repro-before.md` §0.1。

### 4.1 before（3.2.7，`7468b10`）：1→2 并双删

| 用例 | 结果 | 证据 |
|---|---|---|
| A1 基线：1 条触发 | n=1，uid 0，`constant=false`，`key=["测试","A"]`，position 0 / depth 4 / order 100 | `evidence/before/requests/before-17-worldinfo_edit.json`、`shots/A1-baseline.png` |
| A2 触发→常驻（AI 回写名带空格） | **1→2**：uid0 触发 / uid1 空格名常驻，正文均 18 字；写盘为多次 get + 单次整份 `/edit`，无独立 add/delete | `before-summary.json → A2`、`shots/A2-duplicate.png` |
| A3a 自检 `::: delete` | **世界书条目 2 → 0（-2）、「🗑️删除2条」**，预览清零 | `evidence/before/requests/` #67 前后、execnotes 原文 |
| A3b 自检 JSON `deleted_entries` | 同样 **删 2 条**、预览 0 | `before-summary.json → A3b` |
| A5 反复切换 | 1→2→2→**3**（每漂移一次就再加一条） | `before-summary.json → A5`、edit #119/133/147/161 |

### 4.2 after（3.2.8 工作树）：8 条用例

| # | 用例 | ST 条目数 | 卡内条目数 | 新增重复 | 自检双删 | uid 稳定 | `__cwLastWorldbookWrite` |
|---|---|---|---|---|---|---|---|
| 1 | 单条 触发→常驻 | **1→1** | 1→1 | 否（`appended=0`） | n/a | 是（{0}） | `planned1/before1/after1/ok=true` |
| 2 | 连续改三条 | **3→3** | 3→3 | 否 | n/a | 是（{0,1,2}） | `planned3/before3/after3/ok=true` |
| 3 | 名称带空格（单空格 baseline → AI 回双空格） | **1→1** | 1→1 | 否 | n/a | 是（{0}） | `planned1/appended0/ok=true`，命中靠归一 |
| 4 | 名称全角（全角 `Ｃ（）` → 回写半角 `C()`） | **1→1** | 1→1 | 否 | n/a | 是（{0}） | 同上 |
| 5 | 同名不同内容，改其中一条为常驻 | 1→1（写层折叠） | 2→2 | 否（未追加第 3 条） | n/a | ST {0} 稳定 | `planned2/appended1/ok=false` + `skippedSameName`（疑似同名不同源） |
| 6 | 两条内容相同、id 不同 → 自检 | 1→1 | 文本协议 **2→2（删 0）** / JSON 协议 **2→2（删 0）** | 否 | **不双删** | 是 | 守卫点名 `#idx uid=` |
| 7 | 改完立刻自检 | 1→1 | 切换 1→1，自检 1→0（删唯一那条） | 否 | 无双删 | 卡内 uid0 正常删除 | — |
| 8 | 改回触发再自检 | 1→1 | 切换 1→1，自检 1→0 | 否 | 无双删 | 同上 | — |

判定：8/8 满足「数量不变、无重复、自检不双删、uid 稳定」。逐例读回数组（含 uid/comment/key/constant/position/depth/order 全字段）、写盘请求字节数、hook 原始 JSON 见 `audit3/yaml328/repro-after.md` 与 `evidence/after/results/B01–B08.json`。

增量复验（`audit3/yaml328/repro-after.md` §9）暴露并已修的自身缺陷：`_batchAdded`（批内同名拦截记录）原声明在 `for` 循环体内、每轮被重置，导致「同批同名不同内容」守卫是死代码、后一条仍覆盖前一条（真机 hook `planned2/appended1/after1/ok=true`、存活者是后一条）。已把 `_batchAdded` 提到循环外（`src/st/tavern-worldbook.js:652-656`），hook 现在会给出 `skippedSameName=[{reason:'同批同名不同内容（疑似同名不同源，未覆盖、未追加）'}]` 且 `ok=false`。

三条已知边界（已记入报告 §9，不在本轮范围内，留给 3.2.9）：
- JSON `deleted_entries` 多同名屏障**在数据层已拦**（卡内 2→2、`console.warn` 有原话），但 UI 在「零修改」时只显示通用「comment 不精确，未产生修改」，没把 `_deleteFailures` 的「同名 N 条…已拒绝」原话渲染出来；
- 「点名保留者」`keep_index=0` 数据正确（2→1，保住 #0），但成功文案仍被渲染成「参数校验失败/已跳过」（渲染通道未拆）；
- 角色卡导入白名单（`src/ui/editor/session-part-04.js:216-279`）不保留 `uid`，所以条目内 `uid=` 选择器在卡片流程不可达，实际可用的是 `keep_index=`；另外点名保留者只在自带 `uid` 的条目上可用。
- 卡内条目删空后点「写入酒馆」仍跳过世界书写盘（保护用户自己的世界书条目不被空集合覆盖），ST 侧需人工删。


1. 同名不同内容的那一对，写层只保留先出现的一条（对账 `ok=false` 并点名），不会静默覆盖；
2. 卡内条目删空后点「写入酒馆」仍跳过世界书写盘（保护「用户自己的世界书条目不被空集合覆盖」），ST 侧保留旧条目，需要人工在酒馆里删。

## 五、补丁登记

三处改动全部登记在 `tools/postgen.mjs`（`why` 含 `3.2.8`）：模块侧 7 条 + 基线侧同形 `baselineOnly` 7 条，共 14 条；`node tests/postgen.test.mjs` 3/3、`node tools/equiv.mjs --strict` 0 差异、`node tools/verify.mjs --strict` 0 回归、`npm test` 全绿、`BRANCH=main bash tools/ci-fresh.sh` exit 0。
