# 第三方扩展合规矩阵（SillyTavern 1.19.1）

审查对象：`sillytavern-card-writer` 分支 `feat/modular-plugin`（起点 commit `9e96fd3`，本轮整改后为 `3.2.1`）。

三条依据，逐条对号：

| 依据 | 取到的证据 |
| --- | --- |
| ① 官方规范文档 | docs.sillytavern.app `for-contributors/writing-extensions`、`for-contributors/`、`administration/`、Agents 指南（共 73 条带英文原文的条款，含 24 条「文档空白点」） |
| ② 本地 ST 源码 | `/home/user/st-dev`（1.19.1，`package.json` 1.19.1）：`src/endpoints/extensions.js`、`public/scripts/extensions.js`、`public/script.js`、`src/server-main.js`、`src/users.js` |
| ③ 真机 | 分支装进 `data/default-user/extensions/sillytavern-card-writer`（1.19.1 的**正确安装位置**），刷新 `http://127.0.0.1:8000/` 抓控制台 + DOM 实测；另做了目录改名复测 |

> 结论标记：**合规** / **待改**（本轮已改或需继续跟进）/ **不适用**（条款不适用于本扩展形态）

---

## 一、manifest.json 字段完整性

| # | 条款 | 依据 | 现状 | 结论 | 动作 |
| --- | --- | --- | --- | --- | --- |
| 1 | `display_name` / `js` / `author` 必填 | ① 官方 writing-extensions 示例 manifest | 三者齐备；`js: "index.js"` 是单字符串（官方只支持单字符串，不支持数组，源码 `extensions.js:781-841` 无数组分支） | 合规 | — |
| 2 | `css` 该不该写、写哪个文件 | ① 官方原文仅一句 `css is an optional style file reference.`，示例全部是相对路径字符串 `"css": "style.css"`，官方 Webpack 模板写的是空串 `"css": ""`；② 源码 `extensions.js:781-805`：有 `css` 就往 `<head>` 追加一个 `<link>`，没有就跳过 | 本扩展**没有**静态 CSS 文件：父页面样式由 `src/ui/float-icon.js`、`src/ui/modal.js`、`src/ui/send-panel.js` 运行时注入 `<style>`（ID 前缀 `#modelo-char-generator-*`），编辑器样式 19.6 万字符全部拼进 iframe 的 `srcdoc` | **不适用（保持不写）** | 不写 `css`。理由：字段只接受「单文件相对路径」，写它等于让宿主额外插一个 `<link>` 去加载一个不存在的文件；官方没有「必须用 css 字段」的条文，空串/省略都合法。已在 `README.md`「合规与宿主适配」表里写明判断依据 |
| 3 | `loading_order` 取值 | ① 官方示例 1/10/100 量级；② 源码 `extensions.js:49,571`：数字排序，缺失/NaN 回退文件名字典序 | 取 `120` | 合规 | 保留。仅影响激活顺序，高于内置扩展（1–100）是刻意为之（要在酒馆设置面板就绪后再挂 UI） |
| 4 | `requires` / `optional` | ① 官方：旧 Extras 模块依赖字段，已不推荐；② 源码 `extensions.js:595-624`：非数组只 warn 不拦 | 都是空数组 | 合规（但属废弃字段） | 保留空数组（删掉会让旧客户端报缺字段），README 注明 |
| 5 | `version` / `homePage` / `auto_update` | ① 官方示例字段；② 源码 `extensions.js:1958,1988-2011`：`auto_update` 只在前端按真值读 | 3.2.2 / GitHub 仓库地址 / `true` | 合规 | 版本从 3.2.0 → 3.2.1 → **3.2.2**，`manifest`/`package`/`package-lock`/`index.js` 兜底/`src/core/meta.js` 五处逐字一致。运行时四处由 `tests/plugin-port.test.mjs` 断言与 `package.json` 相等（`plugin-port.test.mjs:38-39,580-584,1304-1305`）；`README.md`/`docs/ARCHITECTURE-3.2.md`/`tools/split.mjs` 的 `BUILD_VERSION` 也由同一条测试断言（3.2.2 起）；`package-lock.json` 仍靠人工同步 |
| 6 | `minimum_client_version` | ① 官方可选字段，用于版本门禁 | 原来没有 | 待改 → 已改 | 新增 `"minimum_client_version": "1.12.0"`（1.12.7 起用户扩展走 `data/<user>/extensions/`，1.12 起入口按 module 注入） |
| 7 | `hooks`（activate / clean / delete） | ① 官方：hook 必须是**入口模块的导出函数**；② 源码 `extensions.js:385-440`：按 `manifest.hooks[hookName]` 取函数名，再 `import()` 入口模块取该导出 | 原来没有 hooks，禁用/删除时不清理 DOM 与浏览器存档 | 待改 → 已改 | `manifest.json` 增 `hooks: {activate, clean, delete}`；`index.js` 用一行 `export { activate, clean, delete } from './src/patch/lifecycle.js'` 转发（**相对说明符是相对 index.js 自身 URL 解析的**，写成 `./patch/` 会 404 并让整条模块图加载失败，真机踩过，已加测试断言）；实现见 `src/patch/lifecycle.js`（clean = 卸载 UI + 还原宿主 fetch；delete = clean + 清 `szxq_`/`cw_`/`modelo_` 前缀 localStorage 与 `my_carder_db`/`card_writer_v2` 两个 IndexedDB） |

## 二、加载方式适配

| # | 条款 | 依据 | 现状 | 结论 | 动作 |
| --- | --- | --- | --- | --- | --- |
| 8 | ST 怎么加载 `js` 指向的入口 | ② 源码 `public/scripts/extensions.js:824-838`：`createElement('script')`、`script.type='module'`、`async`、`appendChild(document.body)`；不是 `$.getScript`，也不是 `import()` | 我们的入口是 IIFE 外壳 + 内部动态 `import()` | 合规 | 真机确认：注入的标签是 `<script id="third-party_sillytavern-card-writer-js" type="module" async src="…/index.js">`，IIFE 在 module 里照常执行，`import()` 可用（同源、无 CSP） |
| 9 | 非 module 加载会不会直接炸 | ① 文档未规定加载器；② 1.19.1 固定 module | 我们的写法 classic / module 双兼容（IIFE 里没有 `export`…本轮加了 hook 导出，因此**现在要求 module**） | 合规（1.19.x 恒 module） | 已在 README 标注：hook 导出意味着入口必须是 ES module，与 1.12+ 一致；`minimum_client_version` 兜底 |
| 10 | `document.currentScript` 在 module 下是否为 null | ② module 脚本规定 `currentScript === null`；真机确认 | 原实现首选 `document.currentScript.src`，**永远拿不到**，于是落到写死目录名的常量；把扩展装到改名目录（`cw-renamed-test`）后真机复现：`Failed to fetch dynamically imported module …/sillytavern-card-writer/src/compat/tavern-helper.js?ver=3.2.0`，浏览器控制台报「写卡器 启动失败」，页面无入口 | **待改（阻断级）→ 已改** | `index.js` 改成三级解析：① `currentScript`（classic 宿主兜底）→ ② 扫 `script[src]` 的 URL 形状 `/extensions/third-party/<任意目录>/index.js`（不认目录名）→ ③ 宿主生成的 `id="third-party_<目录>-js"` 里取出目录名 → ④ 最后的常量兜底 |
| 11 | 兜底常量与真实安装路径是否一致 | ② 源码 `src/users.js:1219` + `createExtensionsRouteHandler`：URL 前缀固定为 `/scripts/extensions/third-party/*`，磁盘目录却是 `data/<user>/extensions/*` | 常量 `/scripts/extensions/third-party/sillytavern-card-writer/` 与**默认**安装一致；改名/子路径反代时会 404 | 合规（默认路径）/ 提示（非默认） | 常量降级为第四级兜底；真机改名复测已通过（下一节给日志） |

## 三、lifecycle

| # | 条款 | 依据 | 现状 | 结论 | 动作 |
| --- | --- | --- | --- | --- | --- |
| 12 | 初始化写法 | ① 官方模板 `jQuery(async () => {})` + `event_types.APP_READY`；② 源码 `script.js:11101` 用 `jQuery(async function)`，`APP_READY` 在 `script.js:790` 触发，**晚于**扩展脚本注入 | 副作用集中在 `src/ui/entry.js` 的 `scriptEntryPoint()`，由 `$()` ready 触发；未订阅 `APP_READY` | 合规 | 保留（1.19.1 注入早于 `#extensions_settings` 就绪，ready 足够；真机 DOM 实测入口正常挂载） |
| 13 | `APP_READY` 之前有没有 DOM 操作 | 同上 | `src/core/boot.js` 顶层有 26 条副作用（含 9 次 `_cwMountGlobal` 写 window），其中会 `querySelectorAll('iframe')` 扇出写全局；DOM 插入（悬浮图标、设置面板）都在 ready 之后 | 可接受（有轻微越界） | 本轮不改（改顶层顺序会破坏与 3.1.66 的逐字等价性，见附录 B）。记录为后续优化点 |
| 14 | 重入保护 `__cardWriterV329Loaded` 会不会和热重载冲突 | ② 源码 `extensions.js:490-500`：禁用扩展只写 `disabledExtensions` 然后 `location.reload()`，不移除 script、不清理 window | 锁只防「同页面重复执行」，成功路径不复位；整页刷新会重置 | 合规（常规路径无冲突） | 在 `clean`/`delete` hook 与启动失败 catch 里都会复位，避免「禁用后同页残留」 |
| 15 | 卸载清理 | ① 官方要求 `disable` 里清理监听器；② 1.19.1 禁用=整页刷新 | `pagehide`/`beforeunload` → `cleanupScriptArtifacts()`：关 iframe、移除悬浮图标/弹窗、注销事件、还原宿主 fetch | 合规 | 本轮新增 hook 入口（clean/delete），并把「宿主 fetch 还原」接到 `__cwV329.cleanup` 之后 |

## 四、设置持久化

| # | 条款 | 依据 | 现状 | 结论 | 动作 |
| --- | --- | --- | --- | --- | --- |
| 16 | 是否必须 `extensionSettings[key]` + `saveSettingsDebounced()` | ① 官方原文：`extensionSettings` 存 JSON 可序列化状态、`saveSettingsDebounced()` 落盘；**同时明确**「小数据用 localStorage」是官方正面示例、大数据建议 `localforage`；② 源码 `extensions.js:1784` 只做浅合并，宿主不会替你建命名空间 | 配置 26 个 key、194 次 `localStorage` 调用；大存档在 IndexedDB `my_carder_db/state`；`extension_settings` 命中 0，`saveSettingsDebounced` 只有一处死包装 | **可接受（有代价）** | 判断：不属违规——官方允许 localStorage 存小数据，且明确禁止「把大数据塞进 extensionSettings」（我们的存档是几百 KB 级卡片数据 + 图标 dataURL，塞进 settings.json 会让每次保存都重写整份设置）。代价写清楚：**不随酒馆「设置导出/导入」与 `data/` 备份迁移**。若要根治需做「导出/导入完整备份 JSON」，列为后续项 |
| 17 | 是否存了密钥/敏感串 | ① 官方：`Never store API keys or secrets in extensionSettings` | 只存界面偏好、卡片存档、技能历史；API key 仍由酒馆自己管 | 合规 | — |

## 五、CSS 作用域

| # | 条款 | 依据 | 现状 | 结论 | 动作 |
| --- | --- | --- | --- | --- | --- |
| 18 | 196KB CSS 注入到哪 | ② 源码：`manifest.css` 才走父页面 `<link>`；其余只能靠扩展自己注入 | 编辑器 19.6 万字符 CSS（2383 行）只拼进同源 iframe 的 `srcdoc`；父页面只注入 3 个 `<style>`（合计约 10.4KB） | 合规 | — |
| 19 | 有无污染 ST 全局的选择器 | ① 官方对扩展 CSS 作用域**没有任何规定**（唯一相关是 Function Calling 页对 `.mes.toolCall` 的建议） | 真机实测父页面那份 10451 字符 CSS：裸 `body` 0、`*` 0、`.mes` 0、`:root` 0、`html` 0；`!important` 2 处（均带 `#modelo-char-generator-` 前缀）；`@keyframes` 4 处全部 `szxq-` 前缀；全部规则挂在 `#modelo-char-generator-*` / `.cw-` 前缀下 | 合规 | 保持「编辑器样式只进 iframe」边界；新增父页面样式必须带前缀（写进 README） |

## 六、API 使用 / 安全

| # | 条款 | 依据 | 现状 | 结论 | 动作 |
| --- | --- | --- | --- | --- | --- |
| 20 | 发往 ST 后端的请求必须带 CSRF | ① 官方 must 级：非 GET 请求必须带 `getRequestHeaders()`；② 源码 `server-main.js:168-199` csrf-sync 只放行 GET/HEAD/OPTIONS，缺 `X-CSRF-Token` 直接 403 | 兜底建卡的 `POST /api/characters/create`（`src/st/tavern-write.js:281`）**裸 fetch 无头**；正常路径由 compat 层带 token 的 `window.createCharacter` 兜住，属潜伏缺陷 | **待改 → 已改** | 新增 `src/patch/compliance.js`：在 fetch 出口对所有 `/api/` 非 GET 请求补宿主 token（`getRequestHeaders({omitContentType:true})`）；**只补不改**——调用方自带 `x-csrf-token` 一律不动，请求体一字不碰。选这个做法是因为就地改 `tavern-write.js` 会打破逐字等价闸门（见附录 B） |
| 21 | 是否覆写宿主函数 | ① 官方 Agent 指南「常见错误」：建议不要替换 `fetch` 等宿主函数（建议级，非禁令） | 「请求抓包」包装了 `window.fetch`，改写 `/api/backends/chat-completions/generate` 的 `max_tokens` 并 clone 响应嗅探 `finish_reason`，原本没有任何卸载还原 | **待改 → 已改（部分）** | 补丁层在 main.js 之前接管 pristine fetch，`__cwV329.cleanup` / `pagehide` 时把 `window.fetch` 还原为宿主原生实现。改写 `max_tokens` 本身是产品的核心特性（329 时代就有的“对齐上限”），保留但**变成可还原**；后续可评估改用官方 `generate_interceptor` |
| 22 | 是否改 ST 全局变量 / 原型 | ② 源码无禁止；① 官方允许扩展用全局（`generate_interceptor` 就要求定义全局函数） | 只新增自有命名空间（`window.__cwV329`、`__cw*`、`__cardWriterV329Loaded`）；无 `window.$ =`、无 `jQuery.fn` 覆写、无 `SillyTavern.*` 赋值、无 prototype 改动 | 合规 | — |
| 23 | compat 层覆盖宿主全局 | 同上 | `installCompat()` 会 `defineProperty` 28 个宿主全局（`eventOn`/`getVariables`/`generate`/`iframe_events` 等），原生优先、缺失才补 | 可接受（有风险） | 记录风险：`iframe_events` 只枚举 4 个事件，极端情况下会影响依赖它的其他扩展；后续改为「与原生枚举合并」。本轮不动（同属等价性保护范围） |
| 24 | 是否用 eval / new Function | ① 官方：避免 `eval` | 无 `eval`；`new Function` 3 处仅做语法体检（不吃用户输入） | 合规 | — |
| 25 | 是否绕过 CSRF / 改 cookie | ① 官方 must 级 | 无 cookie 读写、无 `/proxy/` 直连 | 合规 | — |

## 七、版本与更新

| # | 条款 | 依据 | 现状 | 结论 | 动作 |
| --- | --- | --- | --- | --- | --- |
| 26 | `manifest.version` 与包体一致 | ① 官方示例；② 宿主不校验版本，只在「更新」时比较 git 落后提交 | 本轮统一到 **3.2.2**（manifest / package / package-lock / index 兜底 / meta.js 五处），运行时四处被 `plugin-port.test.mjs` 断言为 `package.json` 的值 | 待改 → 已改 | `?ver=` 缓存戳按审计 #26 复核只加在 3 个动态 `import()`（compat / host-api / compliance 与 main 入口），**不覆盖静态模块图**——内部模块的更新仍靠浏览器对 `/scripts/extensions/...` 的默认缓存策略，改完请整页刷新；内部代号 `329.59`（`__cwV329.version`、横幅）保留为「脚本血统号」，不进 manifest |
| 27 | `auto_update` 与分支安装 | ① 官方原文：`auto update when the version of the ST package changes`；② 源码 `src/endpoints/extensions.js:195-205`：`/update` 只对**当前分支** `git pull origin <currentBranch>`，不会切回默认分支，无 dirty 检查 | `auto_update: true`，本机装的就是 `feat/modular-plugin` | 合规（需知悉） | 真机实测：ST 启动时打了 `Auto-updating 3rd-party extension: 我的写卡器`，`git fetch` 后 `isUpToDate: true`，工作区未被改动。README 已写明「装分支就更新分支，想跟正式版请先 checkout main」 |
| 28 | 改名/子路径安装能否被 update 处理 | ② 同上 | 目录名与仓库名不一致时，update 仍按 git 远端工作，不受影响 | 合规 | — |

## 八、目录与文件卫生

| # | 条款 | 依据 | 现状 | 结论 | 动作 |
| --- | --- | --- | --- | --- | --- |
| 29 | 有无多余文件（`bundle.tar.gz` 类） | ① 官方未规定；② 源码：整个扩展目录可被 HTTP 精确路径取到（`users.js:1092-1120`），无目录列举 | 仓库里曾有误提交的 `bundle.tar.gz` 与 `tools/reference/`（3.4MB 基线）；工作区与 feat 分支已删且 `.gitignore` 覆盖 | 待改 → 部分已改 | 残留（审计 C1/#29）：**`origin/main` 仍跟踪 1,229,722 字节的 `bundle.tar.gz`，feat 历史含该 blob**；`tools/symbols.txt`、`tools/verify-report.txt` 仍被跟踪；`docs/` 等内部文档随 clone 可见。3.2.2 新增 `.gitattributes`（`export-ignore`，`git archive` 实测 126 文件只剩根 7 个 + `src/` 119 个）与 `.gitignore` 生成物规则；**彻底清理需重写历史强推，已列为待你拍板项** |
| 30 | `.gitignore` 会不会让安装少文件 | ① — | 忽略项：`node_modules/`、`*.log`、`.DS_Store`、`tools/reference/`、`bundle.tar.gz`、`tools/verify-report.txt`、`tools/symbols.txt`、`*.tmp`/`*.bak`/`*.swp`/`*~`、`Thumbs.db`；运行时必需文件（`index.js`/`manifest.json`/`src/**`）全部入库；`tools/reference` 缺失时 verify 会自动从 `origin/main` 取基线 | 合规 | — |
| 31 | `node_modules` 会被 ST 扫到吗 | ② 源码 `endpoints/extensions.js:480-534`：只扫一层目录、只认 `manifest.json`，`node_modules` 无 manifest 被跳过并 warn | 仓库内有 21MB `node_modules`（未跟踪；ST 里那份是 clone，没有） | 合规 | 提醒：手动「拷贝整个工作目录」进 ST 时可能带上 `node_modules`/`tools`/`tests`。3.2.2 的口径改为**不物理删除**（`npm test` 依赖 `tools/`、`tests/`），发版走 `git archive`/Release（`.gitattributes` 已排除），整目录拷贝时只需注意 `.git` 与 `node_modules` 的可下载面 |
| 32 | `.git` 暴露 | ② 实测 `.git/config` 走静态路由返回 200（`send@0.19` 只拦 `.gitignore` 这类点文件名的直接请求） | clone 安装必然带 `.git`（update 需要） | **提示 → 安全级**（审计 C1 上调） | 保持 git 安装（官方推荐方式），不要在扩展里放宽路径校验。实测 `send@0.19.0` 的 dotfile 检查只看路径末段（`node_modules/send/index.js:559-577`，调用点 `src/users.js:1103` 未传 `dotfiles`），所以 `/.git/config` 返回 200、`/.gitignore` 反而 404。默认只听 loopback 时风险有限；**公网/反代暴露等于把整仓历史（含已删 blob）给出去**。3.2.2 缓解：README「部署前提与安全边界」+ `.gitattributes`；残留需宿主侧 `dotfiles:'deny'` 或部署隔离 |

## 九、其他官方建议（本轮不改，只登记）

| # | 条款 | 现状 | 结论 |
| --- | --- | --- | --- |
| 33 | `i18n` / 多语言 | 全中文硬编码，无 `locales/`；3.2.2 在 README 顶部加了 9 行 English summary | `i18n` manifest 字段确实可选，但**上架准入不适用判定有误**：SillyTavern-Content 规则 #7 要求名称/描述/README 为英文（可附加其他语言）、#8 要求 README 含安装/用法/截图。全文英译与 `manifest.display_name` 英文化待产品决策 |
| 34 | `dependencies` 软依赖声明 | 依赖酒馆助手的部分能力，但已有 compat 层降级 | 不适用 |
| 35 | 命令注册走 `SlashCommandParser` | 本扩展不注册 slash command | 不适用 |

---

## 附录 A：真机证据

- 安装位置：`/home/user/st-dev/data/default-user/extensions/sillytavern-card-writer`（1.19.1 正确路径；把它放进 `extensions/third-party/` 反而不会被发现，源码只扫一层）。
- `/api/extensions/discover` 返回 `[{"type":"local","name":"third-party/sillytavern-card-writer"}]`。
- 控制台（加载成功）：
  - `Activating extension third-party/sillytavern-card-writer`
  - `[写卡器] 宿主兼容层就绪`
  - `[写卡器] v329.59 已加载（流式失败自动按非流式重取 + 分片/JSON 兼容 + think 内 ::: 修剪）`
  - 0 条 error 级日志（含改名前后各一次完整重载）。
- DOM：`#modelo-char-generator-float-icon`（64×64，左下）、`#modelo-char-generator-float-menu`、`#modelo-char-generator-float-style` 均在父页面；截图 `audit/evidence/load-ok.png`。
- 父页面 CSS 实测：10451 字符，裸 `body`/`*`/`.mes`/`:root`/`html` 命中 0，`!important` 2，`@keyframes` 4（全 `szxq-` 前缀）。
- 改名复测（整改前）：目录改成 `cw-renamed-test` → `Failed to fetch dynamically imported module …/sillytavern-card-writer/src/compat/tavern-helper.js?ver=3.2.0`，入口 DOM 全无。整改后用同样手法复测见附录 C。

## 附录 B：为什么合规修复放在 `src/patch/`，而不是就地改

`src/**` 除 `main.js` 外全部由 `tools/split.mjs` 从 3.1.66 单闭包生成，`tools/equiv.mjs --strict` 要求「标识符 / 字面量 / 注释 / 控制结构 / 顶层声明」与基线**逐字相等**（89264 个标识符、28301 个字面量、1757 个 try 块…）。

实测：就地给 `tavern-write.js` 加一个 `getRequestHeaders` 调用，就会报 51 处差异；把带 CSRF 的 fetch 改成包装、把 fetch 还原写进 `net.js`/`entry.js`，差异扩大到 51–206 处。这些差异本身无害，但会让「与 3.1.66 等价」这条最硬的守门线失去意义。

因此本轮把所有**只涉及宿主边界**的修复收进两个手写文件：

- `src/patch/compliance.js`：出口补 CSRF、接管 pristine fetch、卸载还原；
- `src/patch/lifecycle.js`：官方 `activate` / `clean` / `delete` hook。

两个文件已在 `tools/equiv.mjs` 的 `NOT_IN_BASELINE`（与 `main.js`、`compat/tavern-helper.js`、`st.js` 同类：不属于 3.1.66 的任何片段）与 `tools/verify.mjs` 的 `EXTRA_ENTRY` 里登记，生成树本身保持 0 差异。

## 附录 C：整改后的复测（3.2.1，真机实测记录）

### C.1 门禁（五关，`npm test`）

```
$ npm test
✔ 无回归问题                      （verify：102 个模块，未绑定名字 17 个均为 329 历史遗留，回归 0）
✔ 等价性校验通过：前缀白名单 / 标识符 / 字面量 / 顶层声明 全部对上
v3.2 插件形态检查通过             （102 个模块 / 52323 行 / 最大单文件 session-part-11.js 2894 行）
v329 移植结构检查通过
tests/compliance-patch.test.mjs   （6/6：补头 / 不覆盖调用方 token / GET 与请求体不碰 /
                                  token=disabled 跳过 / restoreHostFetch 还原 / cleanup 挂钩）
== 冒烟结束：全部通过 ==
```

> 说明（3.2.2 更正归因）：`tools/smoke.mjs` 打完「全部通过」后进程不会自己退出，实测是 **2 个 Node
> `Timeout` 常驻句柄**——`src/ui/float-icon.js:357` 的 500ms `_fiBadgeTimer`，入口直调 + jQuery ready 各建一次；
> smoke 没有把 `setInterval` 映射进 jsdom，`dom.window.close()` 清不掉 Node 侧定时器，于是外部 `timeout` 以 124 收尾。
> 「基线 `9e96fd3` 同样 hang」的结论仍成立。3.2.2 已在 smoke 末尾显式 `process.exit(0/1)`：实测
> `13.5s / 14.5s → exit 0`，失败路径 exit 1（审计 D2/#26）。

### C.2 真机（SillyTavern 1.19.1，端口 8000，`dataRoot: ./data-audit`）

安装位置 `data-audit/default-user/extensions/sillytavern-card-writer`（`git pull` 到分支头），刷新页面：

```
[Auto-updating 3rd-party extension: 我的写卡器 (third-party/sillytavern-card-writer)]
[写卡器] activate hook 已调用                       ← 官方 hooks 生效，ST 自动 import 入口取导出
[写卡器] 宿主兼容层就绪
[写卡器] v329.59 已加载（流式失败自动按非流式重取 + 分片/JSON 兼容 + think 内 ::: 修剪）
[写卡器] 请求抓包已开启…
```

- 控制台 error 数：**0**
- DOM：`#modelo-char-generator-float-icon` / `-float-menu` / `-float-style` 三者齐备，图标矩形 `(x=8, y=833, 64×64)`
- 父页面注入样式 10451 字符：裸 `body` / `html` / `*` / `:root` / `.mes` 命中 **0**，`!important` 2，`@keyframes` 4（全 `szxq-` 前缀）
- 截图：`audit/evidence/load-ok-3.2.1.png`

### C.3 改名复测（本轮核心修复的直接证据）

把磁盘目录 `sillytavern-card-writer` 改名为 `cw-renamed-test` 后刷新（`third-party` 只是路由前缀，目录名可随意）：

- 3.2.0（整改前）：`Failed to fetch dynamically imported module …/sillytavern-card-writer/src/compat/tavern-helper.js?ver=3.2.0`，`[写卡器] 启动失败`，**入口 DOM 全无**（module 下 `document.currentScript === null`，落到写死目录名的常量）
- 3.2.1（整改后）：`[写卡器] activate hook 已调用` + 三条启动日志、error 0、`#modelo-char-generator-float-*` 三者齐备、图标 `(8,833,64×64)`，manifest 以 `third-party/cw-renamed-test` 识别
- 截图：`audit/evidence/rename-ok-3.2.1.png`；复测后目录已改回原名

### C.4 hooks 行为复测（主世界探针，直接 `import()` 入口调导出）

```
exports            = ["activate","clean","delete"]        ← 只有这三个，符合 manifest.hooks
fetchIsNativeBefore= false                                ← net.js 抓包包装在
iconAfterClean     = false                                ← clean() 卸载了悬浮图标
fetchIsNativeAfterClean = true                            ← clean() 把 window.fetch 还原成原生
lockAfterClean     = false                                ← 重入锁 __cardWriterV329Loaded 复位
delete()：szxq_probe / cw_probe 均被清掉；他应用的 other_app_key 仍为 "keep"（不误伤）
```

### C.5 CSRF 取头的真实形态（重要，与直觉不同）

主世界探针测得：`typeof window.getRequestHeaders === 'function'` 为 **false** —— 1.19.1 里 `getRequestHeaders`
是 `public/script.js` 的 **ESM 具名导出**（`public/script.js:647`），没有挂到 `window`。首版补丁按全局取名，
静默取不到 token，等于没补。已改成三级来源：`window.getRequestHeaders` → `import('/script.js').getRequestHeaders`
（同源、页面早加载过，不会二次执行）→ `<meta name="csrf-token">` 兜底。

另：本机 `GET /csrf-token` 返回 `{"token":"disabled"}`（`src/server-main.js:192-196`，session 未启用时 csrf-sync
给的占位值），所以这台机器上补头分支**不会被触发**，宿主自己也不带 token —— 补丁「token 为 disabled 就跳过」
与宿主行为一致。该分支的正确性由 `tests/compliance-patch.test.mjs` 用假宿主覆盖（真机无法触发）。

### C.6 审查期间发现的两次真实回归（均已修，记在这里防止再犯）

1. `export … from './patch/lifecycle.js'`：相对说明符按 index.js 自身 URL 解析 → 请求 `<扩展根>/patch/…` 404 →
   模块图加载失败，**脚本一条日志都不打、DOM 也不挂**（3.2.1 首版真机现象）。已改 `./src/patch/…`，
   并在 `tests/plugin-port.test.mjs` 增加「入口每个 `./…` 说明符必须落到真实文件」的断言。
2. CSRF 取全局失败（见 C.5）。已在 `tests/compliance-patch.test.mjs` 固化。
