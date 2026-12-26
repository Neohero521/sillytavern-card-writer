# 3.2.2 修复清单：独立审计问题的「问题 → 修法 → 证据」

- 分支：`feat/modular-plugin`；起点 `e09ed38`（3.2.1）；本版 **3.2.2**；`main` 未改动。
- 依据来源只有两类：**官方文档原文**（`https://docs.sillytavern.app/for-contributors/writing-extensions/`、
  `https://github.com/SillyTavern/SillyTavern-Content`）与 **SillyTavern 1.19.1 源码 `file:line`**（本地 `/home/user/st-dev`）。
  凡是「官方没写、只有源码行为」的结论，本文都标了 `[源码行为]`；凡是项目自己的取舍，标 `[取舍]`。
- 逐条取证报告（含完整日志与探针原始输出）：
  `audit2/work-fix/A.md`（依赖/兼容层）、`B.md`（生命周期）、`C.md`（CSRF/fetch）、`D.md`（远程资源）、`E.md`（工程卫生）。
- 结构约定：`src/**` 除 `compat/`、`st.js`、`main.js`、`patch/*` 外全部由 `tools/split.mjs` 从 3.1.66 生成。
  所以本轮对生成文件的改动**一律走 `tools/postgen.mjs` 补丁层**（find/replace 登记 → 生成后应用 → `equiv.mjs` 对基线应用同样替换 → `tests/postgen.test.mjs` 断言已生效），
  没有手改任何生成文件。这也是为什么下面很多条目会出现「补丁条目 #n」的编号。

---

## 一、必修六项

### ① `updateCharacterWith` 硬依赖 → 探测 + REST 兜底

**问题**：5 个调用点直接吃 `window.updateCharacterWith`（由酒馆助手 JSR 提供），没装 JSR 就是 `undefined` →
角色卡改写全链路（正则、脚本、写入）直接失败。调用点：`src/st/tavern-regex.js:307,393,458`、`src/st/tavern-write.js:309,368`、
`src/st/tavern-scripts.js:94`（解析器 `src/st/tavern-core.js:15-40` 先查 `window[name]`，其次 `TavernHelper`）。

**修法**（新增 `src/patch/host-api.js`，580 行；`index.js` 在 compat 之后装载）：
- `probeExisting()` 依 `tavern-core.js` 相同顺序探测 `window` / `window.parent` / `TavernHelper` / `window.parent.TavernHelper` / `getContext()`；
  找到就**绝不覆盖**，只在 `window.__cwHostApiReport.source` 里记账。
- 找不到时 `installHostApi()` 装 REST 兜底：`/api/characters/all`（拿完整卡）→ `/api/characters/get`（取原始 `json_data`）
  → `/api/characters/merge-attributes`（**官方推荐的部分更新端点**，服务端 `deepMerge` 语义）。
- 关键正确性点：JSR 的 `updateCharacterWith` 允许 mutator 直接写 `data.description`，而顶层别名（`description` 等）是独立快照。
  兜底实现用 `Proxy` 让顶层别名与 V2 `data` **实时互通**，mutator 怎么改都不会有一侧被旧快照覆盖；
  写回时走**全量回写**而不是只回传被改字段，避免把卡上其它字段冲掉。`extensions` 做浅合并，数组按 `deepMerge` 规则整体替换。
- 装/卸都有账：`window.__cwHostApiReport`（`source: 'rest-fallback' | 'window' | ...`）、`window.__cwHostApi.restore()`（只在确实由我们定义时才 `delete`），
  并处理了 `index.js` 用 `?ver=` 动态 import 与 `tavern-helper.js` 静态 import 产生的**双模块实例**（全局幂等守卫）。
- **没有**加 `manifest.dependencies`：`extensions.js:611-628` 对 `dependencies` 是硬门禁，缺失即「不激活」，兜底永远跑不到；
  1.19.1 的 `optional` 只影响 Extras 模块展示（`extensions.js:972`），不是扩展可选依赖。官方文档对 `dependencies` 的表述也确认了这一点（writing-extensions 的「Dependencies」小节）。
  `[取舍]` 因此选择「JSR 可选 + 自带 REST 兜底」，并在 README 声明能力降级。

**证据**：
- 官方文档 Dependencies 小节：声明的是「依赖的扩展必须存在才启用」这个硬语义。
- `src/endpoints/characters.js`：`/merge-attributes` 走 `deepMerge`；`/get` 同时返回规范化对象与原始 `json_data`。
- 真机（ST 1.19.1，独立实例 8110 + 独立 dataRoot `data-fix-a322`）探针 **30/30 通过**：
  `ch_name` 缺失 500 已复现并对齐修复；全字段保留（含 `depth_prompt`/`customExt`/未知字段）；数组整体替换；PNG 头像二进制未被破坏（`chara` 块完整）；世界书并发两次写后顶层 `bookMeta`/`version`/`originalData` 完好。

### ② 世界书写入：整条覆盖 → 读-改-写 + 并发保护

**问题**：`src/compat/tavern-helper.js:87` 的 `writeBook` 把内存里的书**整份** PUT 上去；
宿主 `/api/worldinfo/edit` 是「整份 `data` 落盘」（`src/endpoints/worldinfo.js:151`）。
于是酒馆侧手改的条目、条目级 `extensions`、顶层 `bookMeta`/`version`/`originalData` 会被无脑覆盖掉。

**修法**：
- `readBook` 返回**全量**（不再裁剪）。
- `writeBook` 改为「读 → 按 uid/name 合并条目 → 写」，只覆盖本次真正要改的条目；
  顶层字段（`bookMeta`/`version`/`originalData`/`extensions`）原样保留。
- 并发保护：**按书名串行队列**（同书写入排队），加**顶层指纹冲突重试**（读到→写前指纹变了就重读再合并，最多重试）。
- 相邻加固：旧实现里 `replaceCharacterData` 是必抛桩，旧卡缺 `alternate_greetings` 时会在 `tavern-write.js:164-172` 调用它并立即中断后续保存；
  现复用 host-api 的全量读-改-写把 partial 合并进完整视图再落盘。

**证据**：`worldinfo.js:151`（整份落盘）；新增 `tests/worldbook-merge.test.mjs` 5/5（假 fetch 复刻 `/get`+`/edit`，
覆盖「只改一条不动其它」「并发两次写顶层不丢」「条目级 extensions 保留」）；真机 8110 B2 用例并发写两次后顶层字段完好。

### ③ `disable` hook 与失败清理

**问题**：3.2.1 只有 `activate/clean/delete`，禁用扩展、启动失败时：监听不回退、500ms 定时器还在跑、`fetch` 仍是包装、`window` 上 24+ 个全局还在、重入锁没复位。
审计实测残留：14 个监听 + 1 个定时器 + fetch + 24 个全局 + 锁。

**修法**（重写 `src/patch/lifecycle.js`，774 行）：
- `manifest.hooks` 补齐 `activate / clean / disable / enable / delete` 五个（官方 hook 要求「值是入口模块的导出函数名」，`extensions.js:385-440` 按名 `import()` 取导出；禁用/启用会调 `disable`/`enable` 再 `location.reload()`，`extensions.js:466-500`）。
- 模块**求值即装「记账型」包装**（早于 `main.js` 注册任何监听）：`addEventListener`/`removeEventListener`、`setTimeout`/`setInterval`、`indexedDB.open` 都记 `(target,type,fn,capture)`；
  归属判定看调用栈（跳过 lifecycle 自身帧，匹配 `<扩展根>/src/`），所以只摘自己的、**不会误摘宿主的监听**。
- `teardown(reason)` 幂等，顺序：`__cwV329.cleanup()` → `restoreHostFetch()`（+ 防御性 `__cwComplianceRestore`）→ `__cwCompatRestore` → `__cwHostApi.restore()` → 清定时器/监听 → 删自有 DOM（`[id^=modelo-char-generator]`、`#cwSendStyle`）→ 清 `__cw*`/`__cardWriter*`/`__modelo*` 全局与 19 个编辑器存储键 → 重入锁复位为**非枚举 `false`**。
- 启动失败：`index.js` 的 `catch` 依次调 `__cwLifecycleTeardown('startup-failure')` / `__cwComplianceRestore()` / `__cwCompatRestore()`。
- 真机 bug 修正：`flushTimers` 原先用 `t.clear(t.id)`，`this` 是记录对象，WebIDL 原生 `clearInterval` 抛 `Illegal invocation` 被 catch 吞掉 → 26 个句柄没被标记。改为绑定 realm 调用 + `window` 兜底，并按「已清/待清」区分记账。
- `enable()` 不做半成品重挂：`enableExtension(name,false)` 不 reload、脚本只在初始化注入（`extensions.js:473-483,813-838`），ESM 缓存也在，所以只 toast「需整页刷新」并返回 `{requiresReload:true}`。`[取舍]` 不假装能同页复活。
- `delete`：先完整 teardown，再清 localStorage（补 `cw-` 前缀与 `userPersona`/`aiPersona`/`userAvatar`/`aiAvatar`——已取证宿主不读这四个键）与 IndexedDB（`my_carder_db`、`card_writer_v2`，`onblocked` 主动 close 跟踪连接 + 1.5s 超时）。

**证据**（真机 ST 1.19.1，独立实例 8108 + `data-lifecycle-b`，用 CDP `DOMDebugger.getEventListeners` 取真实附加监听作为金标准）：
| 指标 | 禁用前 | 禁用后 |
| --- | --- | --- |
| `__cw*`/`__cardWriter*`/`__modelo*` 前缀全局 | 62 | **0** |
| window 上本扩展监听 | 11（window 总数 78） | **0**（总数 67，降幅恰等于 11） |
| document 上本扩展监听 | 6（总数 96） | **0**（总数 90） |
| `window.fetch` | 包装 | **=== 装前 pristine** |
| 重入锁 | `true` | `false`（非枚举） |
| `[id^=modelo-char-generator]` DOM | 6 | **0** |
| 本扩展 interval | 2 | **0**（32 个定时器句柄全部 handled：26 flush + 6 扩展自清），`errors=[]` |

启动失败路径（`main.js` 404）：`reason=startup-failure`，同样全净。`delete` hook 真机删掉 8 个扩展 LS 键与 `my_carder_db`，酒馆自己的两个 IDB 与无关键完好。

### ④ `fetch` 替换与 28 个宿主全局可还原

**问题**：`src/patch/compliance.js` 覆盖了 `window.fetch`（CSRF 头注入）且不可逆；`tavern-helper.js` 往 `window` 挂了 28 个宿主 API 全局，禁用后仍在。
另有两个行为 bug：`fetch(Request)` 单参时补的头被丢弃（`arguments.length===1` 分支）；`fetch(req, init)` 用合成 `init.headers` **整体替换**了 Request 自带头；数组形态的头被 `Object.assign` 写成 `0:`/`1:` 坏头。

**修法**：
- `buildCsrfForward()`：以 `new Headers(input.headers)` 为底、叠加 `init.headers`（统一归一化数组 / `Headers` / 普通对象 / `URLSearchParams`），大小写不敏感判重，**token 只补不覆盖**，body 一个字节不动，`GET/HEAD` 不进分支。
- Request 单参：补头后**始终两参** `pristine.call(self, input, nextInit)`；`Request + init` 时取并集（显式 `init.headers` 同名键优先），不再整体替换。
- 可还原：`restoreHostFetch()` 复位 `__cwComplianceInstalled` / `__cwWireTapInstalled` 两个标记；模块求值即挂 `window.__cwComplianceRestore`。
  `net.js` 是生成文件且无卸载导出，采用「以装前 pristine 为基准整体覆盖」：一次同时移除外层 net 包装与内层 compliance。（可选卸载 find/replace 写法留在 `audit2/work-fix/C-postgen-requests.md`，本轮不需要改生成文件。）
- 28 个全局：`define/defineEnum` 改为**描述符记账**（记录原有描述符 → `buildCompatLedger` 出 28 行账），`restoreCompat()` 按账还原/删除；事件枚举按键合并而不是整对象替换。

**证据**：`compliance-patch.test.mjs` 6 → **21/21**（覆盖 Request 单参、`Request+undefined`、数组头、`Headers` 实例、disabled、还原标记复位、同页重装、幂等、取头失败/ getter 抛错/ URL 异常退化、PUT / `/proxy/` / HEAD 判定）。
真机 ST 1.19.1 @8104，`--disableCsrf false`（日志 0 次 "CSRF protection is disabled"，`/csrf-token` 是 64 位真 token）：
① 裸 POST **403** → ② 补丁后字符串 POST **400**（已过 CSRF，缺业务字段） → ③ `fetch(new Request(...))` 单参 **400**（修复前同用例 **403**、无 token） → ④ `__cwComplianceRestore()` 后裸 POST **403**，两标记 `false`、`fetch === pristine`。
真实 `net.js` 两层包装 + 完整 `index.js` 自动加载链都验过：两层在位 → 400；全局 restore → 原生 + 标记复位 → 403；重装不嵌套；cleanup 幂等；无 pageerror。
`__cwHostApiReport` 在无 JSR 实例下为 `"rest-fallback"`，28 行记账表见 `audit2/work-fix/A.md`。

### ⑤ 远程 CDN 代码：查清、锁死、不内置

**问题**：生成的文件里有多条 `cdn.jsdelivr.net/gh/...` 引用写进用户角色卡（`::: script` 块 / MVU / EJS），版本浮动、不可审计。

**结论**：
- **a 类（扩展自身运行时加载远程代码）= 无**。`index.js:41`、`patch/compliance.js:31` 都是同源 `import`；所有 `fetch` 都走 `/api/...`；没有远程 `<script>`/`iframe`/CSS `@import`；预览 iframe 是 `srcdoc` + `sandbox` 且只注入本地 mock；`src/ui/float-icon.js:19` 的 CDN URL 只存在于注释里且已 pin（运行时用 data URI）。
- **b 类（写进用户卡、由酒馆助手在卡内执行）= 8 个写入位置 / 11 条补丁里的 8 条**：
  `mvu_zod.js` ×4（`initvar.js:146,197`、`normalize.js:376`、`session-part-11.js:1508`）、MagVarUpdate bundle ×3（`user-profile.js:399`、`tavern-scripts.js:151`、`session-part-11.js:193`）、
  以及**审计漏报、本轮全量扫描新发现的 EJS 自动安装器**（`fixed-scripts.js:26`）。
- **c 类（只是提示词文本）= 3 处**（`domain-spec.js:540,554,739`），单列补丁；`initvar.js`/`normalize.js:376`/`session-part-11.js:1508` 的保存归一化对模型旧输出有兜底。
- 口径（很重要）：`writing-extensions` 文档正文**没有**远程代码禁令；「不从其他服务器加载或运行代码」是
  **SillyTavern-Content 的上架规则 10**。宿主 CSP 是关的（ST 1.19.1 `src/server-main.js:104-106`），所以浏览器层面也拦不住。
  **pin 到 commit 只解决供应链浮动，不等于满足规则 10 的字面**——卡内脚本算不算「扩展自身 load/run」需要维护者认定，建议提 PR 时主动说明。
- **不内置本地化**（`[取舍]`，附理由）：`mvu_zod.js` 与 EJS 安装器是 **PolyForm Noncommercial 1.0.0**，与本仓 MIT 的商用分发冲突；
  `mvu_zod` 还依赖 MVU bundle 的全局运行时、自带 5 个远程 ESM 依赖（zod 未锁）；bundle 虽是 MIT，但 599KiB、含 51 个静态远程 import（7 个 npm 包未锁版本），
  内联需按上游 yarn build 维护，且每张卡 +600KB、损害可移植性。改为在 README 披露「这是酒馆助手同级的卡运行时依赖」。
- `tests/plugin-port.test.mjs` 新增断言：扫描 `src/**` 里所有 `cdn.jsdelivr.net/gh/` 引用，未带 `@<sha>` 直接失败。

**证据**（2026-12-26，curl 全部 HTTP 200，带 `x-jsd-version-type: commit` + `immutable`）：
`StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6`（mvu_zod.js 4607B `e540ab99…`；EJS installer 1640B `66c1349a…`）、
`MagicalAstrogy/MagVarUpdate@008f155167284a2201dd68c700199eef195845cb`（= tag v0.201.0，bundle.js 613702B `67a07d2b…`）。
浮动漂移实测：testingcf 边缘 mvu_zod→0.3.464、EJS→0.3.471，canonical 主机 mvu_zod→0.3.471（**同一时刻三处版本不一致**，正好证明必须锁 commit）。
原始 24 个响应头/体证据在 `audit2/work-fix/curl-evidence/`，条目清单在 `audit2/work-fix/entries.json` + `postgen-snippet.js`。

### ⑥ 工程硬伤

| 问题 | 修法 | 证据 |
| --- | --- | --- |
| `README.md:5`、`tools/split.mjs:19` 仍写 3.2.0，与 `package.json` 漂移 | 全部 → 3.2.2；README 写明「版本真源只有 `package.json`」；**补了断言**：`tests/plugin-port.test.mjs` 要求 README / `docs/ARCHITECTURE-3.2.md` 含当前版本、`tools/split.mjs` 的 `BUILD_VERSION` 逐字相等 | `npm test` 通过；`grep 3.2.0` 在三处 0 命中 |
| `tools/smoke.mjs` 断言全过后 hang，`npm test` 以 124 收尾 | 末尾显式 `process.exit(real.length ? 1 : 0)` | 实测 **exit=0，13.5s / 14.5s**；失败探针 exit=1。真因不是「jsdom 残留」，而是 `src/ui/float-icon.js:357` 的 500ms `_fiBadgeTimer` 建了 2 个 Node `Timeout`（入口直调 + jQuery ready 各一次），smoke 没把 `setInterval` 映射进 jsdom，`dom.window.close()` 清不掉 Node 定时器 |
| `src/core/net.js:99-103` 的 `finish_reason` 正则只认单引号/双引号内小写 | 补丁层改为 `/"finish_reason"\s*:\s*"([A-Za-z_]+)"/` | `tools/postgen.mjs` 第 1 条；`tests/postgen.test.mjs` 断言已生效；`equiv` 0 差异 |
| 编辑器样式注入宿主页（审计 D6） | `src/ui/send-panel.js` 加 `if (!D \|\| D === document) return;` | postgen 条目；真机确认宿主 `document` 无 `cw` 样式节点 |
| 同页多扩展时基址取错（审计 D9，取最后一个 `script[src]`） | `index.js` 改用 `new URL('./', import.meta.url)`；`lifecycle.js` 里 `deriveOwnerSrc()` 也从自身 URL 推扩展根，兼容目录改名 | 真机把目录改名后仍能加载（见二·真机验收） |

---

## 二、非必修项：结论也要落地

| # | 问题 | 结论 | 证据 |
| --- | --- | --- | --- |
| 1 | `/update` 的行为 | **只 pull 当前分支**，不切回默认分支、无 dirty 检查 | `src/endpoints/extensions.js:195-205`；真机日志有 `Auto-updating 3rd-party extension` 与 `isUpToDate: true`，工作区未被改动。README 已写「装分支就更新分支」 |
| 2 | `.git` 可被 HTTP 下载 | **上调为安全级**，本轮只做缓解 | `send@0.19.0` 的 dotfile 检查只看路径末段（`node_modules/send/index.js:559-577`，调用点 `src/users.js:1103` 未传 `dotfiles`）：实测 `/.git/config` 200、`/.gitignore` 404。默认只听 loopback 时风险有限，公网/反代暴露等于整仓历史外泄。缓解：README「部署前提与安全边界」+ `.gitattributes export-ignore`；彻底解决要宿主侧 `dotfiles:'deny'` 或部署隔离 |
| 3 | 浏览器存档不随设置导出 | 属既有设计（编辑器存档在 IndexedDB `my_carder_db`，酒馆的「导出设置」不含它） | `session-part-04.js` 的 IDB 层；已在 README 说明备份靠编辑器的「存档」功能 |
| 4 | `package.json` 缺 `repository`/`homepage`/`license`/`description` | **已补齐**（3.2.2） | 本文件所在提交；`package-lock.json` 同步 |
| 5 | README 非英文 / 上 endorsed 列表 | **部分处理**：README 顶部加 9 行 English summary；全英文改造需 **6–10 人时（最小上架版 250–350 行）/ 1000+ 行（全量）**，且要同时英文化 `manifest.display_name`。SillyTavern-Content 规则 #7 要求 Name/description/README 英文（可附加其他语言）、#8 要求 README 含安装/用法/截图 | `https://github.com/SillyTavern/SillyTavern-Content` 的 submission rules；**是否整篇英译待你拍板** |
| 6 | `main` 上的 `bundle.tar.gz`（1,229,722 字节）与 feat 历史 blob | **未处理**（需要重写历史 + 强推，超出「只推分支」的范围） | `git ls-tree origin/main`。`.gitattributes` 保证 `git archive` 发布包干净（实测 126 文件：根 7 个 + `src/` 119 个） |
| 7 | `tools/symbols.txt`、`tools/verify-report.txt` 被跟踪 | **未 `git rm`**：`verify-report.txt` 是本轮的验证记录，暂时保留可审计；`.gitignore` 已加规则，后续可直接 `git rm --cached` | `git ls-files` |
| 8 | `.git`/内部文档随 clone 分发 | 缓解：`.gitattributes` 把 `docs/ tests/ tools/ .github/ audit*/` 与非 README/LICENSE 的 `*.md` 标 `export-ignore`（**不影响 clone 与 `npm test`**） | `git archive` 实测 |

---

## 三、本轮产出的机制性改动

1. **`tools/postgen.mjs` 补丁层**（新增）：16 条 find/replace，`applyToText` / `applyToBaseline` / `filesTouched`。
   `tools/split.mjs` 生成后应用；`tools/equiv.mjs` 对基线源码应用**同样的替换**再比对（基线未命中的条目会打印 skipped）；
   `tests/postgen.test.mjs` 3 条断言（字段齐全、补丁已生效、互不覆盖）。这是「生成文件也要能修」的唯一合法通道。
2. **`index.js` 重写（76 行）**：导出五个 hook；基址 `new URL('./', import.meta.url)`；装载顺序 compat → host-api → compliance → main；
   全链路 `catch` 依次调三个还原入口并复位 `__cardWriterV329Loaded`。
3. **`manifest.json`**：`version` 3.2.2、`minimum_client_version` 1.12.0 → **1.17.0**（hooks 引入版本：1.17.0 有 15 处 hooks 调用点，1.16.0 为 0，源码取证）、`hooks` 补齐五个。
4. **`tools/ci-fresh.sh`**（新增）：`git clone --depth 1 --branch feat/modular-plugin file://$SRC` → `npm ci` → `timeout 420 npm test`，断言退出码 0（证明「干净 clone 就能跑测试」，不依赖工作区残留）。
5. **测试从 4 个文件扩到 8 个**：`plugin-port`（+版本、+jsDelivr 必须锁 commit、+hooks 必须在 index.js 有导出）、`compliance-patch` 21 条、
   `worldbook-merge` 5 条、`lifecycle-cleanup` 12 条、`postgen` 3 条；`npm test` 串起 verify → equiv → postgen → plugin-port → compliance-patch → worldbook-merge → lifecycle-cleanup → smoke。

---

## 四、已知残留（如实列出，不是「已修」）

1. REST 兜底路径**不替换头像二进制**、不触发热重载/界面刷新（已用 toast 告知用户）；世界书**条目级**并发是「最后完整状态胜出」（只保证顶层字段不丢 + 同书串行）。
2. `enable()` 不做事后重挂，只提示整页刷新（`extensions.js:473-483` 的源码行为决定的）。
3. 4 个无前缀 localStorage 键（`szxq_` 之外的历史键）跨扩展同名风险未消。
4. 没做「带真实 JSR 4.12.x 的浏览器共存冒烟」（只做了无 JSR 与假 JSR 两条路径）。
5. 生成文件里 3 处可选的加固补丁（modal 样式、匿名 `visibilitychange`、jolt 定时器）已写好 find/replace，但**本轮未采纳**：
   真机 CDP 金标准显示禁用/删除后残留为 0，加补丁的收益小于改动等价性的风险。需要时按 `audit2/work-fix/B-postgen-requests.md` 加进 `postgen.mjs`。
6. `.git` 在线暴露、`main` 历史 blob、README 全文英译三项需要你决策（见二·2/5/6）。

---

## 五、3.2.2 产物上的最终真机验收（提交后重跑）

环境：ST **1.19.1**（`/home/user/st-dev`），全新 dataRoot `data-accept-322`（从 `data-audit` 复制、扩展用提交后的工作树副本、剥掉 `.git`/`node_modules`），
独立实例 **8112**，**CSRF 开启**（`--no-disableCsrf`；`/csrf-token` 返回 64 位真 token，日志 0 次 "CSRF protection is disabled"）。
探针：`audit2/accept_322.py`，结果原文 `audit2/accept-322.json`、控制台 `audit2/accept-322-console.log`。

| 验收项 | 结果 |
| --- | --- |
| 干净 dataRoot 安装后自动加载 | `window.__cwV329` 就绪、浮动入口存在、`pageerror` **0 条** |
| 无 JSR 时的宿主 API 来源 | `__cwHostApiReport.source = "rest-fallback"`（走 REST 兜底，不静默失败） |
| CSRF 装前基线（pristine fetch 直连） | `POST /api/characters/create` → **403** |
| 补丁后字符串/FormData POST | **200**（真实建卡成功，CSRF 已放行） |
| 补丁后 `fetch(new Request(...))` 单参 | **500**（已过 CSRF，只缺 `ch_name` 业务校验；修复前同用例会 403） |
| `__cwComplianceRestore()` 后 | **403**、`fetch` 回到原生、`__cwComplianceInstalled`/`__cwWireTapInstalled` 均 `false` |
| 禁用前 → 禁用后：`__cw*`/`__cardWriter*`/`__modelo*` 全局 | **34 → 0** |
| 禁用前 → 禁用后：window 上本扩展监听 | **4 → 0**（总数 32 → 28） |
| 禁用前 → 禁用后：document 上本扩展监听 | **5 → 0**（总数 77 → 72） |
| 禁用后 `fetch` / 重入锁 / 自有 DOM | 原生 pristine 引用 / `false` / **0**（`[id^=modelo-char-generator]` 3 → 0） |
| 宿主页样式污染 | `hostStyleLeak = 0`（`send-panel` 的 D6 加固生效） |
| 目录改名后加载（D9） | 扩展目录改名为 `card-writer-renamed` 后整页重载：`__cwV329` 正常、入口在、`pageerror` 0 —— 基址确实来自 `import.meta.url` |
| 干净 clone 门禁 | `tools/ci-fresh.sh`：`git clone --depth 1` → `npm ci` → `npm test` 全绿，**6s，退出码 0** |
| 8000 端口实例 / `config.yaml` | 全程未触碰（验收用 8112 + 独立 dataRoot，进程已停） |

本文件对应的提交：`283c23b`（`feat/modular-plugin`）。`main` 未改动。
