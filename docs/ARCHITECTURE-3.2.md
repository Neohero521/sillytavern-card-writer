# 写卡器 v3.2.8 模块化架构说明

本文面向维护者，说明 `sillytavern-card-writer` 3.2.8 在 `main` 分支上的模块划分、启动顺序、状态通道、重构工具链与等价性边界。路径相对仓库根目录；模块清单、数量与行数以 `tools/module-manifest.json` 为准，当前记录 **97 个模块**、编辑器 **13 个 part**、S 字段 **20 个**、E 字段 **436 个**。

---

## 1. 形态：从单闭包脚本到第三方扩展

### 1.1 交付形态

3.2.8 在 3.2.7（全仓不截断）基础上只修一件事：世界书条目在「触发↔常驻」之间切换时，写盘不再新建重复条目、删除不再把同名多条一起删光——状态切换按 uid → 内部 id → 归一名称三级定位原地改，同名多条只报告不自动删，写后回读对账不一致即回滚（`src/st/tavern-worldbook.js:579`、`src/ui/editor/session-part-09.js:734`、`src/core/errors.js:115`，补丁登记在 `tools/postgen.mjs`）。它是标准的 SillyTavern 第三方扩展（3.2.7 在 3.2.6 基础上按「凡进入模型的内容一律原文全文」的原则删掉了全仓的提示词侧裁剪——附件 30000 字、附件合计 60000 字、预览 20000 字、历史分层折叠（60 字/摘要行/整条丢弃）、代码围栏替换、上一轮需求 120 字与摘要 1200/800/1800 字、压缩转录 5000/60000 与摘要 8000 字、compact 的 2000 字、插件注入 24000 字，改动全部经 `tools/postgen.mjs` 登记，模块侧与基线侧各一条同形补丁以维持 `tools/equiv.mjs` 0 差异；yaml 恒平铺行为不变）：

- `manifest.json`：`js` 指向 `index.js`，`version` 为 `3.2.4`，`loading_order` 为 `120`，`auto_update` 为 `true`，`display_name` 为「我的写卡器」；没有 `settings.html`，不提供独立设置页。
- `index.js`：薄入口（约 60 行），负责计算扩展基址、缓存戳、重入保护、安装宿主兼容层、动态 `import src/main.js`。
- `src/`：ESM 模块树，`package.json` 声明 `"type": "module"`，浏览器原生 import 加载，**无打包步骤、无构建产物**。
- `src/compat/tavern-helper.js`：宿主兼容层，把 329 时代依赖的酒馆助手 / JS-Slash-Runner 全局 API 垫到当前酒馆页面。
- `tools/`：一次性拆分工具与静态校验、冒烟、等价性比对脚本。

### 1.2 为什么要拆

3.1.66 的全部代码是一个 **49524 行、约 3.4 MB 的单闭包 IIFE**（`src/v329/cardwriter.js`；基线缓存按需落在 `tools/reference/cardwriter.3.1.66.js`，不入库，由 `tools/baseline.mjs` 自动取回）。问题不在能否运行，而在维护成本：

1. **作用域不可见**：顶层 20 个可变 `let/var` 与数百个函数共享闭包，远处逻辑可通过裸标识符互相影响；`cardData` 曾因声明位置与同名遮蔽触发暂时性死区（TDZ）错误，代码注释保留了修复记录。
2. **依赖不可分析**：引用全是闭包内裸标识符，无法用 import/export 检查缺失导出或孤儿模块，重构只能全文搜索。
3. **改动与冲突面大**：单文件每次迭代整体重写，无法按领域隔离评审与合并。
4. **缓存粒度粗**：任何一行改动都使整个 3.4 MB 脚本失效；模块化后浏览器按模块缓存，入口只带一个版本戳。
5. **无法分层测试**：拆分后可在 jsdom 装配整棵模块树冒烟，也可用 AST 工具做作用域回环与标识符等价性比对。

拆分采取**语义保持优先**：业务代码逐字搬迁，允许的文本变化只有补 `export`、给被搬迁的可变绑定加 `S.` / `E.` 前缀、编辑器大 try 块的 part 切分与函数声明相前置（见第 3 节）。

---

## 2. 启动链路

### 2.1 `index.js`：入口四件事

`index.js` 是一个 IIFE，顺序固定：

1. **重入保护**：`window.__cardWriterV329Loaded` 已为真时打印警告并返回；启动失败的 `catch` 会复位该标志，允许重试。
2. **计算 base URL**：优先 `document.currentScript.src`；取不到时在 `script[src]` 中用正则 `/sillytavern-card-writer\/index\.js/` 反查；仍失败回退 `/scripts/extensions/third-party/sillytavern-card-writer/`。
3. **缓存戳**：`VERSION` 依次取 `window.__cwBuildTag`、`document.currentScript.dataset.version`、字面量 `'3.2.4'`，拼成 `?ver=<encodeURIComponent(VERSION)>` 追加到动态 import。
4. **先兼容层后装配**：先 `import(base + 'src/compat/tavern-helper.js' + bust)` 并调用 `compat.installCompat()`（报告写入 `window.__cwCompatReport`），再 `import(base + 'src/main.js' + bust)`；失败时复位重入标志、打印 `[写卡器] 启动失败`，并在 `window.toastr` 存在时弹错。

### 2.2 `src/main.js`：装配顺序

`src/main.js` 由 `tools/split.mjs` 生成，共 101 行，是纯副作用 import 列表，顺序规则只有两条：

1. **`import './core/state.js'` 在最前**：`S` 必须先初始化，其余模块求值阶段就可能引用它。
2. **`import './core/boot.js'` 在最后**：领域模块的函数、常量、模板先定义完，boot 才能注册钩子、读偏好、派发入口。

中间按目录字母序排列（`ai/`、`core/`、`edit/`、`harness/`、`mvu/`、`profile/`、`prompts/`、`render/`、`st/`、`styles/`、`templates/`、`ui/`、`worldbook/`），`ui/editor/` 的 `index.js`、13 个 part、`session-parts.js` 连续导入。`main.js` 不直接导入 compat（由 `index.js` 先装），也不导入 `src/st.js`（由 compat 引用）。

### 2.3 `src/core/boot.js`：顶层副作用与入口派发

原 IIFE 中所有「非声明类」顶层语句汇总到 `core/boot.js`，按原行号顺序执行。基线 IIFE 有 **27 条非声明顶层语句**，其中第 3 条是原文件 L120 的 `'use strict';` 指令；ESM 天然严格，该指令生成时省略，因此当前 `boot.js` 含 **14 条 import 与 26 条顶层语句**：

- 1 条版本控制台日志、1 条 `_cwWireInstall()` 请求抓包安装（均有 try 保护）；
- 9 次 `_cwMountGlobal(...)` 注册全局交互函数：`__cwAnswerQuestion`、`__cwAnswerInput`、`__cwApprovePlan`、`__cwCancelPlan`、`__cwJumpToTurn`、`__cwManualCompact`、`__cwRestorePreRevokeBackup`、`__cwSessionReport`、`__cwInjectUserMessage`；
- 5 个偏好读取 try 块共 5 个键：首个块读 `szxq_default_expand_body` 与 `szxq_show_reasoning`，其余四块分别读 `szxq_import_open_char`、`szxq_delete_same_name_before_save`、`szxq_float_badge_when_open`；
- 8 个诊断/调试 try 块：`window.__cwGenDiag`（`cap/plugins/injects/route`）与 `__cwDetectTruncation`、`__cwCloseAngleTags`、`__cwCheckMvuOpeningTags`、`__cwEditMetrics`、`__cwEditMetricsSummary`、`__cwSendToggles`、`__cwOpenSendPanel` 七个 window 钩子；
- 1 条 `_UP_QUESTION_PATTERNS.forEach(...)`：由问题模式表派生 `_UP_FRICTION_WEIGHTS` 的 `question:*` 权重；
- 1 条入口派发：`typeof $ !== 'undefined'` 时 `$(scriptEntryPoint)`，否则尝试 `window.parent.$`，都没有则直接调用 `scriptEntryPoint()`；
- 末尾 1 个 try 注册 `window.__cwV329 = { version: '329.59', entry: scriptEntryPoint, cleanup: cleanupScriptArtifacts }`。

`__cwV329` 是调试与自动化契约：冒烟脚本和控制台都通过 `entry()` 启动、`cleanup()` 卸载。`'329.59'` 是沿用的内部代号，与发布版本 `3.2.4` 是两套版本字符串（见 6.4）。

`scriptEntryPoint`（`src/ui/entry.js`）注册 `pagehide` / `beforeunload` 清理，调用 `addDynamicFloatIcon()` 挂常驻悬浮图标，并调用 `tryInit()`（`src/ui/float-icon.js`）：优先用酒馆助手事件 `registerButton()` 注册脚本按钮；失败则每 500 ms 重试、最多 10 次；仍失败用 `addFloatingButton()` 挂固定兜底按钮。

---

## 3. 三条状态通道

这是理解模块树的核心：搬迁后的绑定按作用域与生命周期分三类，使用三种存放方式。

### 3.1 通道一：模块级纯函数与常量

原 IIFE 顶层的函数声明、`const` 常量、`class` 等**不可变绑定**逐字保留，唯一改动是补 `export`：

```js
// 搬迁前（IIFE 内）
function showToast(msg, type, duration) { /* 原文 */ }
const IFRAME_CSS = `...`;

// 搬迁后（src/core/toast.js、src/styles/iframe-css.js）
export function showToast(msg, type, duration) { /* 原文逐字 */ }
export const IFRAME_CSS = `...`;
```

跨模块引用由 `tools/split.mjs` 用 acorn 建作用域表自动生成 `import { ... } from '...'`，按目标模块分组、名字排序；`verify.mjs` 反向检查每个 import 都能在目标 export 中找到。

### 3.2 通道二：可变模块状态 `S`（20 个顶层 `let/var`）

原脚本顶层 **20 个可变 `let/var`** 统一收进 `src/core/state.js`：

```js
export const S = {};

/* 原脚本顶层的可变 let/var，按原声明顺序初始化 */
S.cardData = { /* 原 cardData 初始化字面量，逐字保留 */ };
S._cwManualCompactBusy = false;
// ... 其余 18 个字段按原声明顺序排列
```

所有引用由工具改写为 `S.xxx`（如 `retryCount++` → `S.retryCount++`）。字段名与顺序记录在 `tools/module-manifest.json` 的 `stateNames`：

`cardData`、`_cwManualCompactBusy`、`_ctxBarRenderTimer`、`_cwDefaultExpandBody`、`_cwShowReasoning`、`_cwImportOpenChar`、`_cwDeleteSameNameBeforeSave`、`_cwFloatBadgeWhenOpen`、`_zoneAHash`、`_sendUIDoc`、`_sendUIConfirm`、`_sendTokCache`、`_sendTokTotal`、`_sendTokMeasured`、`_sendTokBusy`、`_sendTokGen`、`_btnEvtOff`、`_floatIconActive`、`retryCount`、`_initRetryTimer`。

两点维护约定：

- `S` 只收纳「原顶层可变声明」。运行期临时挂到 `S` 的字段（如 `S._storageConflictAt`、`S._welcomeCheck`、`S.i`、`S._tnReduced`）不是搬迁字段，属于历史代码的动态挂载，不要据此反推清单。
- 工具早期按「`let` 就加 `S.` 前缀」宽松改写，误伤过函数内部局部 `let` 与循环变量；现在只有显式标记为模块级的 `let/var` 才迁入 `S`，函数内局部量保持原名。

### 3.3 通道三：编辑器会话状态 `E`（每次打开新建，436 个局部量）

`openEditor` 是原脚本最大函数：基线本体位于 L24423–45602，其中一个跨度超过 20000 行的 `try` 块承载整个编辑器会话，块内 **436 个局部声明**（函数、变量、常量混合）不能放进模块级 `S`——编辑器可反复打开、重入，每次会话必须独立。

每次调用 `openEditor()` 新建会话对象：

```js
export async function openEditor() {
  const E = {};
  part01.defs(E);
  // ... part02..part13 的 defs(E)
  // 重入锁、会话 ID、storage 监听等 openEditor 本体语句
  try {
    await part01.run(E);
    // ... 顺序 await part02..part13.run(E)
  } catch (e) {
    console.error('我的写卡器 Error:', e);
    showToast('打开失败: ' + e.message, 'error');
    try { closeModal(true); } catch (_) {}
  } finally {
    // 释放重入锁：window.__cwEditorOpening = false
  }
}
```

**声明相（defs）与语句相（run）分离**是等价性关键：

1. 原 try 块内 **312 个 `function` 声明**因函数提升在整块执行前已可用；拆分后转为 `E.fn = function fn() {};` 赋值，放进各 part 的 `defs(E)`，由 `ui/editor/index.js` 在所有 `run(E)` 之前按序执行一遍，等价于提升。
2. 其余语句（变量声明、表达式、控制流）保持原顺序，按约 1400 行切分预算切成 **13 个 part**（`session-part-01.js` … `session-part-13.js`）。每个 part 导出 `export function defs(E)`（函数声明相）与 `export async function run(E)`（语句相，async 为兼容原代码 `await`）。
3. `ui/editor/session-parts.js` 用 `export * as partNN from './session-part-NN.js'` 聚合；`index.js` 先跑完全部 `defs(E)`，再在同一个外层 `try` 中顺序 `await` 全部 `run(E)`，任一 part 抛错都进入同一 `catch`（打印错误并关闭半成品 iframe），`finally` 中释放 `__cwEditorOpening` 重入锁。
4. 1400 行是切分预算而非硬上限，不可分割的大函数会让单 part 超限：最大的 `session-part-11.js` 为 2893 行，`session-part-12.js` 为 2009 行；13 个 part 合计 21553 行。

`E` 字段共 436 个，记录在 manifest 的 `editorLocals`；`E` 随每次打开新建、关闭后随闭包释放，不进入 `S`，也不持久化（存档仍走原有 localStorage / IndexedDB 键）。

---

## 4. 目录地图

以下与 `tools/module-manifest.json` 的 97 个模块一致，每项一句话说明职责，依据文件头注释、导出符号与调用关系。

### 4.1 装配与兼容（入口与清单外文件）

- `index.js`：扩展薄入口，基址与缓存戳、重入保护、安装 compat、动态导入 `src/main.js`。
- `src/main.js`：97 个模块的装配清单，state 最先、boot 最后。
- `src/compat/tavern-helper.js`：329.59 宿主兼容层 `installCompat()`，把旧酒馆助手全局 API 代理到 `getContext` / REST，缺失时最小内存兜底，并转换世界书 `enabled`/`disable`、position、role 等字段。
- `src/st.js`：酒馆原生适配底层（`getCtx`、事件总线、生成与流式接口、REST 封装），供 compat 引用；不在 97 个拆分模块清单内，`verify.mjs` 将其与 compat 列为直接加载入口。

### 4.2 `core/`（10 个）

- `core/state.js`：20 个原顶层可变绑定的唯一容器 `S`，按原声明顺序初始化。
- `core/meta.js`：`SCRIPT_ID`、内部代号 `CARDER_VERSION`（`v329.59`）、版本读取 `_cwExtVersion()`、`WRITER_DEBUG` 开关。
- `core/net.js`：请求抓包，旁听酒馆真实 chat-completions 请求体，记录 `max_tokens`、`finish_reason` 供「上次请求」诊断，安装入口 `_cwWireInstall()`。
- `core/toast.js`：统一提示与日志 `showToast`/`logWarn`/`logError`；编辑器打开时优先用 iframe 内提示条。
- `core/errors.js`：错误类型 `CwErrors`、`classifyError`、`safeObj`/`safeArr`、不可信对象清洗、内联图片载荷提取、`validateCardData`。
- `core/validate.js`：MVU 路径一致性校验 `_validateMvuPathConsistency`、思考标记修剪 `cwTrimThinkOpMarkers` 等纯校验。
- `core/events.js`：事件总线 `_cwEvents`（订阅、注销、清空）与 token 统计用中英文正则常量。
- `core/tokens.js`：`countTokens` 等本地 token 估算。
- `core/boot.js`：原 IIFE 尾部全部顶层副作用：全局钩子、偏好、诊断对象、入口派发、`__cwV329` 注册。
- `core/changelog.js`：原文件头部超长版本变更记录归档，仅查阅、不参与运行。

### 4.3 `harness/`（14 个，Agent 循环与观察状态机）

- `harness/steps.js`：Agent Loop 步数上限（硬 50、软 12，按计划长度取 `min(50, max(12, steps*4))`）与复合步骤拆分。
- `harness/state.js`：`_HARNESS_STATE` 单一状态：观察记录、目标状态机、重复调用检测、ask-user 问答与 plan 计划状态。
- `harness/observe.js`：读操作观察登记 `_hObservePresent`（内容 + 版本戳），落实「先读才能改」。
- `harness/store.js`：持久化 schema 版本 `_STORE_FORMAT_VERSION` 与逐级迁移表、检查点存储。
- `harness/goal.js`：目标加载/保存/状态转换；真源为 localStorage `_GOAL_KEY`，内存不缓存副本。
- `harness/compact.js`：手动/自动压缩链路、检查点列表、空转熔断、压缩标记定位。
- `harness/report.js`：会话 trace、Markdown 回溯报告 `_hBuildSessionReportText`/`_hBuildSessionTrace`、溢出折叠视图。
- `harness/render.js`：`_cwMountGlobal` 全局函数注册、`_cwRemountAll` 动态 iframe 重挂、统计视图。
- `harness/cards.js`：DOM 渲染完成后重挂所有已登记的 `__cwXxx` 钩子，覆盖后期创建的 iframe。
- `harness/planui.js`：plan-mode 执行计划卡片渲染与批准/取消交互。
- `harness/persona.js`：写卡风格预设 `_PERSONA_PRESETS` 与切换 `_hSetPersona`。
- `harness/changes.js`：卡片变更集计算 `_hComputeChanges`。
- `harness/navigator.js`：轮次用量面板 `_hRecordTurnUsage`、轮次跳转等导航辅助。
- `harness/parse.js`：`CONFIG` 调参常量、HTML 转义 `_escapeHtml`、实体名识别、步骤解析。

### 4.4 `ai/`（8 个，生成链路）

- `ai/model.js`：生成参数 `_cwBuildGenParams`/`_cwBuildLadder`、输出上限学习与缓存、`_cwLsRead`/`_cwLsWrite`、模型徽标。
- `ai/bridge.js`：插件桥接：生成路由 `_cwGenRoute`、扩展提示词源枚举、插件注入 `_cwPluginInjections`、自动续写开关。
- `ai/generate.js`：非流式 `callAI`、多级重试与阶梯参数、取消控制、内联图片载荷提取。
- `ai/stream.js`：流式 `callAIStream`、思考链/正文提取（`cwExtractAIReasoning`/`cwExtractAIText`）、流式文本吸收。
- `ai/cwai.js`：`CwAI` 统一调用封装，衔接错误分类与流式/非流式选择。
- `ai/truncation.js`：截断检测 `detectTruncation`、未闭合标签修复 `_cwCloseUnclosedAngleTags`、MVU 开标签检查与续写判定。
- `ai/segment-find.js`：行相似度 `_lineSimilarity` 与代码段模糊定位。
- `ai/context-window.js`：上下文窗口起点 `_ctxWindowStartIndex`（Agent/行级修改从触发消息起发历史）与 `_ctxMarkStart`/`_ctxMarkEndPending` 标记。

### 4.5 `edit/`（6 个，段级编辑与语法守卫）

- `edit/metrics.js`：IDE 式段级编辑核心，对全文执行 replace/delete/insert/insert_before/append，维护 `_EDIT_METRICS`。
- `edit/structured.js`：结构化编辑候选文本、`_applyStructuredEdit`、编辑日志 `_EDIT_JOURNAL` 与内容 hash。
- `edit/segment.js`：代码段健壮定位与段编辑执行 `_applyCodeSegmentEdit`。
- `edit/js-fix.js`：JS 语法修复、括号增量 `_bracketDelta`、hunk 摘要、回滚守卫 `_rollbackGuard`。
- `edit/lines.js`：行级读写 `_readLinesWithNumbers`、行差异 `_diffLinesStat`、语法检查、正则查找替换、行号区间正则。
- `edit/exec.js`：MVU 8 条工作流前 7 条完成度检查 `checkMvu8Entries` 等执行辅助。

### 4.6 `mvu/`（5 个，MVU 变量系统）

- `mvu/check.js`：结构化观察快照 `_buildStructuredObservation` 与缺失条目提示 `buildMissingMvuHint`。
- `mvu/yaml.js`：简易 YAML 解析 `parseInitVar`、元组值规范化 `normalizeTupleValues`。
- `mvu/initvar.js`：`[InitVar]` YAML 生成 `generateInitVarYaml`、内容中性化、`stat_data` 根节点剥离。
- `mvu/varlist.js`：变量列表与输出格式内容规范化、`generateVarListContent` 等生成函数。
- `mvu/statusbar.js`：状态栏 HTML `generateMvuStatusBarHtml`、角色名提取 `extractCharNames`、完成/思考中模板。

### 4.7 `st/`（5 个，酒馆原生写入适配）

- `st/tavern-core.js`：API 适配核心 `_tavern`/`_tavernFn`、`_tavernRetry` 重试、角色列表刷新、中止错误判定。
- `st/tavern-write.js`：角色卡创建/写入（multipart）、头像真实 PNG 魔数校验、失败导出 JSON 兜底。
- `st/tavern-scripts.js`：酒馆助手脚本对象规范化、按 id/name 去重更新、脚本树同步。
- `st/tavern-regex.js`：内部正则与 SillyTavern `RegexScript`（camelCase）双向转换与同步，含自动剥壳开关。
- `st/tavern-worldbook.js`：世界书条目格式转换（v2 条目到酒馆助手 `WorldbookEntry` 新格式）与写入。

### 4.8 `prompts/`（5 个，提示词构建）

- `prompts/sys.js`：系统提示词五段拆分：A 区恒定的身份与输出协议，加按写条目/智能匹配门控注入的段落。
- `prompts/mvu-spec.js`：MVU 8 条工作流规范公共文本，供 init_var、var_update_rule、缺失提示引用。
- `prompts/domain-spec.js`：领域规范全文（周回/跨周回记录、CG 收藏、编年史等），按意图注入 C 区动态尾。
- `prompts/mvu-spec-2.js`：MVU 规范补充文本与前端界面 HTML 基准模板常量。
- `prompts/build.js`：`buildPrompt` 统一构建：A 区静态前缀、B/C 区动态内容、token 计数，复用 YAML 解析。

### 4.9 `render/`（5 个，聊天界面渲染）

- `render/shell.js`：界面外壳 HTML 纯函数 `buildShell`/`buildWelcome`，不做 DOM 操作。
- `render/cwrender.js`：正文与气泡渲染 `CwRender`、iframe HTML 渲染 `renderHtmlToIframe`、预览 mock 脚本。
- `render/messages.js`：消息列表渲染、反馈按钮与溢出折叠 `_spillWrap` 接入。
- `render/preview.js`：预览辅助、`getStatDataForRender`、`parseStatusblock`。
- `render/think-row.js`：思考内容折叠行渲染与首行提取。

### 4.10 `templates/` 与 `styles/`（4 个）

- `templates/mvu-html.js`：世界书条目通用模板、MVU 状态栏美化 HTML（完成态/思考态）。
- `templates/entries.js`：`ENTRY_TEMPLATES` 条目模板集合与 `MVU_STATUS_BAR_HTML` 别名。
- `templates/frontend-base.js`：前端结构化面板基准 HTML `FE_STRUCTURED_BASE_HTML`。
- `styles/iframe-css.js`：编辑器 iframe 全部样式 `IFRAME_CSS` 模板字符串。

### 4.11 `worldbook/`（8 个，推断、匹配与合并）

- `worldbook/infer.js`：条目配置推断 `inferEntryConfig`/`_inferAtDepth`，识别 `[InitVar]` 前缀并推断深度与启用状态。
- `worldbook/names.js`：comment 核心提取 `_entryCommentCore`、阶段条目判定 `_isEjsStageEntry`、外层括号剥离、MVU comment 规范化。
- `worldbook/keys.js`：触发词派生 `_deriveEntryKeys`、`isMVUEntry` 判定、从内容剥离条目配置。
- `worldbook/regex.js`：`regex_scripts` 格式转换 `normalizeRegexScripts`、展示分组、自动剥除误加的 markdown 围栏。
- `worldbook/fixed-scripts.js`：MVU/EJS 固定脚本 id 与内置 EJS 插件脚本常量、EJS 内容判定 `_hasEjsContent`。
- `worldbook/match.js`：条目匹配 `findMatchingEntry`、差异计算 `computeEntryDiff`、comment 前缀提取。
- `worldbook/normalize.js`：世界书 JSON 规范化 `normalizeWorldInfoJSON`、depth/position/role 归一，以及增量合并 `mergePartial`。
- `worldbook/deletes.js`：删除声明收集 `collectEntryDeletes`、删除屏障与「删写同轮=替换」配对。

### 4.12 `ui/` 顶层（11 个）

- `ui/icons.js`：内联 SVG 图标库 `svgIcon`，统一 viewBox 与 currentColor 描边。
- `ui/modal.js`：通用 iframe 模态 `createModalIframe`/`closeModal`、样式注入、编辑器全局访问器释放 `_releaseEditorGlobals`。
- `ui/prompt-modal.js`：应用内更新日志弹窗、生成超时下拉与出错自动重试等设置弹窗。
- `ui/regex-manager.js`：正则脚本可视化管理，支持手动编辑与代码围栏剥壳。
- `ui/send-config.js`：发送区生成设置与「三区协议」领域规范目录（A 区静态前缀组成部分）。
- `ui/send-panel.js`：嵌入式发送内容面板 `_sendPanelHtml` 与样式，桌面居左、移动端为左滑页。
- `ui/send-bind.js`：发送面板事件绑定、`_openSendPanel`、生成设置与插件注入开关。
- `ui/send-stats.js`：发送 token 测量、缓存失效 `_sendInvalidateTokens` 与统计标签刷新。
- `ui/buttons.js`：酒馆助手事件按钮注册 `registerButton` 与固定兜底按钮 `addFloatingButton`。
- `ui/float-icon.js`：SECTION 11.5 动态悬浮图标：头像、长按菜单、拖拽与边缘吸附、任务角标、`tryInit` 重试。
- `ui/entry.js`：`scriptEntryPoint` 入口与 `cleanupScriptArtifacts` 卸载清理（DOM、定时器、事件总线、悬浮图标、编辑器访问器）。

### 4.13 `ui/editor/`（15 个，编辑器会话）

- `ui/editor/index.js`：`openEditor` 装配：新建 `E`、依次执行 13 个 `defs(E)`、重入锁与 storage 监听、顺序 `await run(E)`、标准外层 `try/catch/finally`（catch 报错并关闭 iframe，finally 释放重入锁）。
- `ui/editor/session-parts.js`：`part01`–`part13` 命名空间再导出。
- `session-part-01.js`（1572 行）：主题切换与明暗偏好、当前消息读写、编辑器基础状态。
- `session-part-02.js`（1462 行）：工作区菜单渲染、事件绑定、输入清空、偏好初始化、主面板切换与滑动手势。
- `session-part-03.js`（1496 行）：停止生成的长按保持交互、振动/提示与停止进度状态。
- `session-part-04.js`（1506 行）：旧存储迁移 IndexedDB、存档候选信息与 `_pickBestIdbArchive` 选择。
- `session-part-05.js`（1455 行）：存档读写 `saveToStorage`/`loadFromStorage`、卸载快照同步、继续存档。
- `session-part-06.js`（1526 行）：Agent 选项栏、导出文本文件、导出角色卡 JSON `exportCardJson` 与导出兜底弹窗。
- `session-part-07.js`（1677 行）：撤回压缩、消息重渲染、消息编辑、流式预览与思考行设置。
- `session-part-08.js`（1554 行）：停止 Agent 循环、会话报告建议、自动分析、文件读取与大小格式化。
- `session-part-09.js`（1602 行）：目标/脚本/正则操作、MVU 状态栏校验与代码围栏检查。
- `session-part-10.js`（1558 行）：状态栏写回卡片、前端美化正则提取保存、前端 HTML 匹配。
- `session-part-11.js`（2893 行）：MVU 固定资产补齐、工作流条目自动派生、JSON 修复、自动修复失败收集与步骤结果校验（最大 part）。
- `session-part-12.js`（2009 行）：进度条 `calcProgress`/`updateProgress`、模块启用状态、MVU 状态栏预览。
- `session-part-13.js`（1243 行）：状态栏预览分区、吸顶条挂载、预览交互绑定与预览编辑弹窗。

### 4.14 `profile/`（1 个）

- `profile/user-profile.js`：用户习惯画像 `UserProfile`、摩擦权重表 `_UP_FRICTION_WEIGHTS` 与疑问信号模式 `_UP_QUESTION_PATTERNS`，以及操作失败订阅注销。

### 4.15 `MODULE_RANGES` 中的历史语义名

`tools/split.mjs` 的 `MODULE_RANGES` 是 83 项 `[目标文件, 行号上限]` 映射，按原文件 SECTION 行号分配顶层声明，`moduleFor(line)` 返回第一个满足 `line < end` 的目标。其中 4 个区间没有顶层声明起始行落入，因此不落盘：`render/think-trim.js`、`ui/editor-globals.js`、`worldbook/merge.js`、`st/export-card.js`。对应逻辑保留在相邻模块：思考修剪在 `core/validate.js` 与 `render/think-row.js`，编辑器全局访问器在 `ui/modal.js`，增量合并在 `worldbook/normalize.js`，角色卡导出在 `ui/editor/session-part-06.js` 与 `st/tavern-write.js`。

其余 79 个区间目标落盘，加上 `core/state.js`、`core/boot.js`、`core/changelog.js` 与编辑器 15 个文件共 18 个专门生成文件，合计 **97 个模块**。

---

## 5. 重构工具链

`tools/baseline.mjs` 是四个消费方共用的基线取用器（见下），`tools/split.mjs` 生成、`tools/verify.mjs` + `tools/equiv.mjs` 守门、`tools/smoke.mjs` 运行时冒烟、`tests/plugin-port.test.mjs` 结构回归。

工具均为 Node ESM 脚本，依赖 `acorn`、`jsdom`、`jquery`（`package.json` 的 `devDependencies`）。

### 5.1 `tools/split.mjs`：一次性 AST 变换生成器

- 基线取用统一走 `tools/baseline.mjs`（verify / equiv / split / 测试共用）：显式参数 → `tools/reference/cardwriter.3.1.66.js` → `git show origin/main:src/v329/cardwriter.js` → `git show main:src/v329/cardwriter.js` → `git fetch --depth=1 origin main` 后 `git show FETCH_HEAD:src/v329/cardwriter.js`，取到即回写 `tools/reference/`。基线 3.4 MB 不入库，干净 clone、单分支 / 浅 clone 与 CI 都能自己取回；三条 git 路径都失败才抛「基线缺失」并提示 `git fetch origin main`。
- acorn 解析为 `sourceType: 'script'`，定位 IIFE 函数体，收集顶层函数/类/`const`/`let`/`var` 与非声明语句；作用域解析区分函数与块作用域，只有模块级 `let/var` 标记迁入 `S`，标识符重写按作用域链查找。
- 非声明语句统一进 `core/boot.js`；超长文件头注释块进 `core/changelog.js`。
- `openEditor` 单独处理：定位跨度超 20000 行的大 `try`，本体与 try 块直接声明迁入 `E`；函数声明进 `defs`，其余语句按 1400 行预算切 part；生成 `ui/editor/index.js` 与 `session-parts.js`。
- 落盘时自动生成各文件 import 列表、`src/main.js` 装配顺序，并写出 `tools/module-manifest.json`（`source`、`modules`、`editorParts`、`stateNames`、`editorLocals`）。
- 版本同步：落盘 `core/meta.js` 时把 `CW_EXT_VERSION` 的 `'3.1.66'` 字面量替换为 `BUILD_VERSION`（`'3.2.4'`），与 `manifest.json`、`package.json`、`index.js` 的版本兜底值一致；`tools/reference` 基线文件保持 3.1.66 原文，不回写。
- 注释保真：`openEditor` 自身的前置注释（SECTION 8 头、「主界面」分隔线，经 `openEditorPrefix` 捕获）与大 try 块的前置注释（如「全局 cardData 已上移到 IIFE 最前面」，经 `prefixFor(bigTry)` 捕获）会原样写入生成的 `ui/editor/index.js`，不随语句切分丢失。
- 这是一次性迁移工具；当前 `src/` 已生成并纳入工作区，日常维护直接改模块文件，**不要重跑**（会覆盖手工修改）。

### 5.2 `tools/verify.mjs`：静态守门

对每个 `src/**/*.js` 做 ESM 解析与自研作用域分析，检查：

1. 模块语法可解析；
2. **未绑定标识符回归**：以 3.1.66 基线 IIFE 的未绑定集合为基准，模块树中任何基线没有的未绑定名即回归（通常是漏加 `S.`/`E.` 前缀或漏 import）；
3. import 路径存在且目标确实导出对应名字；
4. 单模块 export 重名；
5. `main.js` 是否挂载全部模块（compat 与 `src/st.js` 作为 `EXTRA_ENTRY` 豁免，由 `index.js` / compat 直接加载）。

基线自带 **17 个历史未绑定名字**，多为 `typeof` 探测或延迟注入的宿主全局，随基线集合豁免：`_cwPreRevokeBackup`、`_isStorageQuotaError`、`activeTab`、`calcProgress`、`currentTab`、`getButtonEvent`、`getCurrentMessages`、`getStreamMode`、`healHtmlFencesInCardData`、`iframe_events`、`lastUserInput`、`progress`、`renderStreamToggleState`、`rerenderChatMessages`、`saveToStorage`、`state`、`uiConfirm`。

当前 `tools/verify-report.txt` 记录「检查模块 100 个，回归问题 0 个」（100 个文件含 `main.js`、compat、`st.js`；清单口径仍是 97 个模块）。`--strict` 下有回归即退出码 1。

### 5.3 `tools/smoke.mjs`：jsdom 运行时冒烟

在 jsdom 构造酒馆页面骨架（`#top-settings-holder`、`#extensionsMenu`、`#chat` 等），提升 `window`/`document` 等全局，注入 jQuery 与 ST 桩：`eventSource`、`event_types`、`extension_settings`、`power_user`、`oai_settings`、`characters`、`toastr`、`SillyTavern.getContext()`、`generateRaw`、`generate`、`generateQuietPrompt`、`triggerSlash`、`callPopup`、`fetch`（世界书/角色卡 REST 返回空结构）等。

7 步顺序执行：安装 compat；装配 `main.js`；`__cwV329` 已注册且 `entry` 为函数；调用 `entry()`；入口 DOM 出现（HTML 命中 `szxq|cw-`）；调用 `openEditor()`；编辑器 iframe 挂载且内容非空（命中「写卡 / 创作 / card」）。断言失败（步骤内捕获的异常、`window.error` 与 `unhandledrejection`）时进程以退出码 1 结束，全部通过时打印「全部通过」后显式 `process.exit(0)`，并尽力 `dom.window.close()`。此前成功路径没有显式退出，`src/ui/float-icon.js:357` 的 500 ms 常驻 `setInterval`（`_fiBadgeTimer`，Node 定时器，jsdom 的 `window.close()` 清不掉）等句柄使事件循环不退出，`npm test` 挂到外部 timeout（审计 D2，实测 exit=124）；该冒烟可抓到 TDZ、循环 import 求值顺序、`E` 注册表跨 part 失效等问题。

### 5.4 `tools/equiv.mjs`：AST 等价性比对

`node tools/equiv.mjs [基线路径] [--strict]`，基线取用与 `split.mjs`、`verify.mjs`、结构测试同一入口 `tools/baseline.mjs`（见 §5.1）。它把基线单文件与整个 `src/` 模块树归一化后做六项检查：

1. **前缀白名单（0 容忍）**：每一处 `S.x` 的 `x` 必须属于 manifest 的 20 个 `stateNames`；每一处 `E.x` 的 `x` 必须是模块树中真实存在的 `E.x = ...` 赋值字段（声明相与语句相都计入）。越界即说明函数内部局部变量被误加前缀，属于静默语义损坏。
2. **标识符多重集**：每个 Identifier 出现次数一致（顺序无关，因声明相前置、模块按字母序装配）；归一化把 `S.x`/`E.x` 还原为 `x`，`S`/`E`/`defs`/`run`/`partNN` 等骨架名不计。
3. **字面量多重集**：字符串、数字、正则逐个比对，防止文案或常量被改写；所有 `3.x.y` 形式的版本字符串在指纹中归一为 `3.x`，因此生成时把 `CW_EXT_VERSION` 从 `3.1.66` 升到 `3.2.4` 不计差异。
4. **注释集合（软差异）**：用 acorn `onComment` 取注释原文（避免把字符串内的 `/*` 误判为注释），空白折叠后按集合比对，只检查「有没有丢」，重复不算问题；注释差异计入 `soft` 而不导致失败。当前实测基线 7156 条、模块树 7159 条（多出的 3 条为工具生成的装配注释），**丢失 0 条**。
5. **顶层声明名清单**：基线 IIFE 每个顶层 function/const/let/var 名字都必须在模块树 export 或 `S.x = ...` 初始化中找到，防止「函数搬丢但被 `typeof` 兜住」。
6. **控制结构计数**：对 `TryStatement`、`catchBlock`（`TryStatement.handler`）、`finallyBlock`（`TryStatement.finalizer`）、`ReturnStatement`、`ThrowStatement` 五类 AST 节点分别计数，要求与基线完全相等。当前实测（基线/模块树）为 `TryStatement` 1758/1758、`catchBlock` 1756/1756、`finallyBlock` 13/13、`ReturnStatement` 3337/3337、`ThrowStatement` 73/73。标识符与字面量多重集看不到「语句形状」：例如把 `try/catch/finally` 生成成「`catch` 后接一个裸块」时标识符一个都不会少，只有节点计数能发现 finally 结构缺失，这是本项独立存在的理由。

`--strict` 下硬差异（前缀白名单越界、标识符/字面量/顶层声明/控制结构计数不一致）令退出码为 1；注释丢失只计入软差异。

### 5.5 npm scripts 与移植测试

`package.json` 当前脚本：

```json
"test": "node tools/verify.mjs --strict && node tools/equiv.mjs --strict && node tests/postgen.test.mjs && node tests/plugin-port.test.mjs && node tests/compliance-patch.test.mjs && node tests/worldbook-merge.test.mjs && node tests/lifecycle-cleanup.test.mjs && node tools/smoke.mjs --strict",
"verify": "node tools/verify.mjs",
"equiv": "node tools/equiv.mjs",
"smoke": "node tools/smoke.mjs",
"check": "node --check index.js"
```

`npm test` 依次执行严格静态校验、严格等价性比对、补丁层自检（`tests/postgen.test.mjs`）、移植结构测试（含版本与 jsDelivr `gh/` 必须锁 commit 的断言）、CSRF/fetch 边界单测（`compliance-patch`）、世界书读-改-写并发单测（`worldbook-merge`）、生命周期清理单测（`lifecycle-cleanup`）与严格冒烟。`tests/plugin-port.test.mjs` 分三层：A 层在 3.1.66 基线源码上断言原版缺陷修复与关键函数/保护逻辑仍在；B 层依赖 `equiv.mjs` 的 AST 指纹证明模块树与基线等价；C 层断言插件形态（manifest/package 版本、薄入口先装 compat 再装 `main.js`、单模块小于 3200 行、模块合计超过 45000 行、13 个 part 均导出 `defs(E)`/`run(E)`、`session-parts.js` 聚合、`S` 对象与 `__cwV329` 注册）。

---

## 6. 等价性判据与已知差异

### 6.1 功能面

迁移目标是功能面无删减：业务函数体、模板字符串、提示词文本、存储键、REST 路径、CSS 逐字保留。`verify.mjs` 保证未绑定标识符集合不新增回归，`equiv.mjs` 以前缀白名单加标识符、字面量、注释、顶层声明名、控制结构计数等指纹比对代码体，`tests/plugin-port.test.mjs` 把基线行为断言与插件形态断言固化下来，`smoke.mjs` 保证模块树能装配、入口能跑、编辑器能打开并挂载 iframe。

### 6.2 允许的文本层差异

相对 3.1.66 基线，差异仅限机械变换：

1. 模块级声明注入 `export`，跨模块引用注入 `import`；
2. 20 个顶层可变绑定引用加 `S.` 前缀，436 个编辑器局部量加 `E.` 前缀；
3. `openEditor` 大 try 块按序切成 13 个 part，函数声明前置为 `defs(E)` 中的 `E.fn = function fn(){}` 声明相；外层 `try/catch/finally` 结构按原文拼接（`} ${handlerSrc} finally ${finallySrc}`）；
4. 原 L120 的 `'use strict';` 省略（ESM 天然严格），故 `boot.js` 为 26 条顶层语句而非基线 27 条非声明语句；
5. 落盘 `core/meta.js` 时 `CW_EXT_VERSION` 由 `'3.1.66'` 改为 `'3.2.4'`，与 manifest/package/index 版本一致；该版本串在 `equiv.mjs` 中按 `3.x` 归一，不计为字面量差异，基线 reference 文件仍保留 `3.1.66`。

### 6.3 运行环境差异（非代码改写）

- **IndexedDB 缺失**：jsdom 不提供 `indexedDB`。存档恢复时 `_pickBestIdbArchive` 因 `E._IDB` 不可用提前返回 `null`；若打开 IndexedDB 抛错，则被 `catch` 记录为 `storage.pickBestArchive` 警告并返回 `null`，恢复链路回退 localStorage 快照（含 `:lite` 键），不阻断编辑器打开。真实浏览器中 IndexedDB 可用，按 current / prev / local / unload 候选的时间戳与来源优先级选择存档。
- **宿主 API 差异**：旧脚本运行在酒馆助手隐藏 iframe，依赖 `window.parent` 桥接与自带 mini jQuery；3.2.4 作为同页面扩展，由 compat 把旧 API 代理到 `getContext()` 与原生 REST，兼容层只补 API、不改业务分支。

### 6.4 版本标识口径

发布版本在 `manifest.json`、`package.json`、`index.js` 兜底值与 `core/meta.js` 的 `CW_EXT_VERSION` 中均为 **3.2.4**：`split.mjs` 落盘 `core/meta.js` 时把基线的 `'3.1.66'` 字面量替换为 `BUILD_VERSION`（`'3.2.4'`），`tools/reference` 基线文件保持 3.1.66 原文；`equiv.mjs` 把所有 `3.x.y` 版本串归一为 `3.x`，该替换不计入等价差异。代码内部仍保留历史代号：`core/meta.js` 的 `CARDER_VERSION = 'v329.59'`、`boot.js` 控制台日志与 `window.__cwV329.version = '329.59'`，它们是脚本内部代号，不代表扩展清单版本。运行时 `_cwExtVersion()` 优先读 `window.__cwBuildTag`；当前仓库没有写入 `__cwBuildTag` 的位置，未被外部注入时使用 `CW_EXT_VERSION`（3.2.4）。

### 6.5 README 口径差

`README.md`「安装」段仍保留旧版描述（`public/scripts/extensions/third-party` 路径、右下角圆形入口、`style.css`、`card_writer_v2` IndexedDB 等），对应更早的 v2 扩展形态。3.2.4 分支的权威安装与入口以第 7 节和实际代码为准；README 功能说明可作背景，目录与存储细节可能已过时。

---

## 7. 安装与更新

### 7.1 安装

方式一：酒馆扩展面板（魔法棒图标）→ Install Extension / 安装扩展，填入仓库地址：

```
https://github.com/Neohero521/sillytavern-card-writer
```

安装后刷新页面。

方式二：手动克隆到当前酒馆用户数据目录的第三方扩展目录：

```bash
git clone https://github.com/Neohero521/sillytavern-card-writer.git \
  "<SillyTavern 用户数据目录>/data/<user>/extensions/third-party/sillytavern-card-writer"
```

`<user>` 为当前用户句柄；也可下载仓库 ZIP 解压到同一目录，确保目录内直接可见 `manifest.json` 与 `index.js`。旧教程中的 `public/scripts/extensions/third-party` 是较早路径，多用户数据目录版本以 `data/<user>/extensions/third-party` 为准。

### 7.2 进入方式

安装后扩展出现在魔法棒「扩展」面板的第三方扩展列表，显示名「我的写卡器」，可启用或更新。本扩展没有独立设置页，功能入口是页面内**动态悬浮图标**：单击打开/关闭编辑器；长按弹出快捷菜单（返回上次会话、新卡创作、隐藏图标）；可拖拽、拖到屏幕边缘吸附、滚轮缩放。酒馆助手事件桥可用时 `registerButton()` 还会注册同名脚本按钮；桥不可用时按 500 ms 重试至多 10 次，之后挂载固定兜底按钮。编辑器在独立 iframe 打开，`E` 会话状态随每次打开新建、关闭后释放。

### 7.3 更新

扩展面板执行 Update（`manifest.json` 的 `auto_update` 为 `true`），或在扩展目录 `git pull`，然后刷新酒馆页面。`index.js` 以 `?ver=<版本号>` 给模块 URL 加缓存戳，版本取 `__cwBuildTag`、`script.dataset.version` 或字面量 `3.2.4`；若仍命中旧模块缓存，强制刷新（Ctrl/Cmd+Shift+R）后重开编辑器。
