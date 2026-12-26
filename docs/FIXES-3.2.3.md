# 3.2.3 修复清单：把 3.2.2 登记的残留清掉

- 分支 `feat/modular-plugin`，起点 `2842cd2`（3.2.2），本版 **3.2.3**；`main` 未改动（仍 `3a70d70`），也未重写任何历史。
- 每条的取证原文：`audit2/work-fix/A323.md`（条目并发）、`B323.md`（头像/重载 + JSR 对账）、`C323.md`（存储前缀）、`D323.md`（卫生/英文文档）、`E323.md`（JSR 共存冒烟）。原始证据都在 `audit2/work-fix/evidence*/`、`audit2/work-fix/b323-avatar/`、`audit2/probe-jsr-*.json`。
- 版本真源仍是 `package.json`；本版五处（package / package-lock / manifest / `src/core/meta.js` / `index.js` 兜底）+ 文档与 `BUILD_VERSION` 统一 **3.2.3**，全部由 `tests/plugin-port.test.mjs` 断言。

---

## 1. 世界书条目级并发：从「最后状态胜出」到「按 uid 三方合并」

**Before**：`writeBook` 已经是「读-改-写 + 同书串行 + 顶层指纹重试」，但**条目级**仍是用调用方内存快照覆盖整份 `entries`。真机复现：A 窗口改条 1、B 窗口改条 2，B 的请求体里条 1 还是旧值 `old1`，落盘后 A 的修改被回滚；同一条目两侧都改时**静默覆盖**（1 次 `edit`、无报错）。

**After**（`src/compat/tavern-helper.js`，+271/−21）：
- 条目指纹 = 稳定序列化（键排序）后 cyrb53；条目先过 `_wbToStEntry` 归一化，磁盘原始条目与调用方条目同域可比。
- 读基线 `wbBaselines` + 不可枚举 `WB_SNAPSHOT`；`readBookRaw` 内部读不污染基线；**只有 `/edit` 成功后**才推进基线。
- 逐条判定：没改的条目一律用**磁盘最新对象**（磁盘删了就不复活、外部新增的保留）；只覆盖本地真正改过的条目；`同 uid 两侧同改` / `改 vs 删` / `新增撞新增` 判冲突 → 重读重合并，首发 + 3 次重试共 4 轮，仍失败抛 `WB_ENTRY_CONFLICT`，**点名 `uid + comment + 期望/本地/磁盘指纹前 8 位`**（结构化 `err.conflicts`）。
- 顶层以 `Object.assign({}, fresh)` 为底，`bookMeta`/`version`/`originalData`/`extensions` 全保留；指纹全等走 `skipped:true` 快路径，不发 `edit`。
- API 签名不变（只加字段），同进程多流程用 `callSnapshots` WeakMap + `entriesObject` 传递各自 readBook 快照。

**证据**：单测 5 → **11/11**；真机独立 8113 / `data-wb-c323`（两个独立 BrowserContext）：before 磁盘条 1 = `old1`（被回滚）、after 条 1 = `A-条1新值` / 条 2 = `B-条2新值` 且 B 的 `edit` 请求体里条 1 已刷新为 A 的值；同条冲突 before 静默覆盖、after **0 次 `edit`** 并报 `uid=1 条目名「条目甲-并发」期望 00031722 本地 0017b5e3 磁盘 001b79d3`。

---

## 2. REST 兜底补全：头像二进制 + 写后角色重载

**Before**：host-api 明确不处理头像二进制（注释里写着「不属于本兜底」），写完后只调一次 `getOneCharacter`，界面上的卡有时还是旧的。

**After**（`src/patch/host-api.js`）：
- **先 merge 后换图**：字段走 `/api/characters/merge-attributes`（它本身会重写 PNG 的 `chara` 块，`characters.js:1277-1305`），头像再走 `POST /api/characters/edit-avatar`（`characters.js:1143-1183`）——该端点「读现有 PNG 的卡数据 → 嵌进上传的新图 → 写成同名 PNG」，所以顺序反过来会把旧字段写回。`FormData` 的文件字段名严格是 `avatar`（宿主是全局 `multer(...).single('avatar')`，`src/server-main.js:269`），另带 `avatar_url=<文件名>`。
- 校验：PNG 魔数 `\x89PNG`、base64 字符集/长度、解码后 ≤8MB；任何不合法都在**写盘前**拒绝（不该发的 merge/edit 一次都不发），非 PNG（jpeg/webp 改后缀）明确报错。
- 卡 JSON 里**永不**残留 `data:`（merge 体里 `avatar` 恒为文件名，并把 `data.avatar` 上的 dataURL 删掉），返回视图也归一为文件名。
- **写后重载**：`getCharacters()` 定位 chid → `getOneCharacter(avatar)`（`public/script.js:1223`）→ 缺失/抛错时按宿主同样的 `/get` 替换数组元素兜底 → 发 `character_edited`（`detail:{id,character}`，与 `script.js:9902` 同形，事件名定义在 `public/scripts/events.js:44`）→ 头像按 `script.js:7518-7545` 的 `cache:'reload'` 重设 `<img>`（不自造时间戳）。
- 记账：`__cwHostApiReport` 增 `avatarReplaced`、`reloaded: 'getOneCharacter'|'event'|'none'`、`eventEmitted`、`charactersUpdated`、`manualPatch`、`lastAvatarError`；并修掉真机发现的「`?ver=` 与无 query 两条模块记录」导致 report 不回写的问题。

**证据**：新增 `tests/host-api-avatar.test.mjs` **12/12**；真机 8131 / `data-av-c323`（无 JSR）：同一张 `B323AvatarTest.png` sha256 `2e4a44b5…`（64×64 红，中心 [220,40,40]）→ `214793bb…`（32×32 蓝，[40,80,220]），新 PNG 的 `chara` 块 name/data.name 是新名、全文无 `data:image`；浏览器**不刷新页面**时 `getContext().characters[0]` 已是新名/文件名，report `avatarReplaced=true, reloaded=getOneCharacter, eventEmitted=true, charactersUpdated=true`；网络顺序 merge（`bodyAvatar` 是文件名、无 dataURL）→ edit-avatar（FormData keys `["avatar","avatar_url"]`）；jpeg dataURL 被拒并 toast，merge/edit 计数不变、磁盘未动。

---

## 3. localStorage 前缀：四个裸键迁到 `cw_`，失败不丢存档

**Before**：`userPersona`/`aiPersona`/`userAvatar`/`aiAvatar` 是**无前缀**键（`src/ui/editor/session-part-06.js:758,802,820-821,1128-1129,1145,1147,1172`），跨扩展同名会互踩；直接改名等于把老用户的存档丢掉。

**After**：
- 新增 `src/patch/storage-migrate.js`：`migrateLegacyKeys()` 幂等，**先写新键成功才删旧键**；读旧失败 / 写新失败（QuotaExceeded / SecurityError）/ 删旧失败都**保留旧键**，返回 `{migrated, failed, kept, skipped, conflicts, details, summary}`；暴露 `window.__cwStorageMigrate`（可手动复跑）与 `__cwStorageMigrateReport`；`readWithFallback` / `writeWithFallback` 让读写侧永远 `cw_ ?? 旧键`、写新键失败改写旧键。
- 生成文件 `session-part-06.js` 只能走补丁层：`tools/postgen.mjs` 追加 **8 条** find/replace（8 个字面量改前缀 + 读取/写入回退），`import { migrateLegacyKeys }` 由 `index.js` 在 compat 之后、host-api 之前调用一次（失败只 warn）。
- `src/patch/lifecycle.js` 的 `clearStoredData()` 补 `LS_EXPLICIT_CW_KEYS` 四个新键（旧键保留，删除时两边一起清）。
- `tools/equiv.mjs` / `tools/verify.mjs` 各加一行白名单登记新 patch 模块。

**证据**：新增 `tests/storage-migrate.test.mjs` **13/13**（含 quota、SecurityError、删旧失败、空串不复活、幂等、新键优先）；`equiv --strict` 0 差异（标识符 89346、字面量 28327 全等）。真机 8117 / `data-ls-c323`：播种 4 个 `OLD` → 刷新后旧键全删、`cw_*`=`OLD`、`migrated=4`；CDP 对 4 个新键注入 `QuotaExceededError` → `failed=4/kept=4`、旧键全留、`failSetCalls` 恰 4，页面内 `??` 表达式与**动态 import 真实模块跑 `getPersonaHeader()`** 都读到 `OLD`；移除 trap 后刷新恢复 `migrated=4`，全程 `pageErrors=[]`。

---

## 4. 真实 JSR 共存：探测走 JSR，并修掉两条真缺陷

**Before**（只有推断，没真机）：假设「JSR 会往 window 注入 `updateCharacterWith`」，共存没验过。

**真机结论**（ST 1.19.1 + **JS-Slash-Runner 4.12.2**，独立 8115 / `data-jsr-c323`，CDP + Playwright）：
- 干净 JSR 4.12.2 **不定义 `window.updateCharacterWith`**，只挂 `window.TavernHelper`（160 个 API）。这修正了 3.2.2 时期的假设。
- 同场：`__cwV329`(329.59) 与 `TavernHelper` 都就绪、`pageerror`/CDP 异常 0；`__cwHostApiReport.source = "TavernHelper"`、`degraded:false`；`window.updateCharacterWith` 仍 `undefined`、`defineProperty` 日志为空（我们没覆盖）。
- 不互抢：CDP 按 scriptURL 归属，window `JSR5 / CW4` → 禁用 CW 后 `5 / 0`（总数 79→75），document `JSR2 / CW5` → `2 / 0`（97→92）；禁用后 `TavernHelper` 仍在、`getCharacterNames()` 正常。
- 写入走 JSR：`POST /api/characters/get` → `/api/characters/edit`（multipart），发起栈首帧 `JS-Slash-Runner/dist/index.js`，我们的 `compliance.js` 只做透明包装；**无 `/all`、无 `merge-attributes`**。
- 反向对照：禁用 JSR 重载 → `source="rest-fallback"`、`degraded:true`，写入回到 `/all → /get → /merge-attributes`，证明不是硬编码。

**发现并修掉的两条缺陷**（`src/patch/host-api.js`）：
- **A 一次性探测无对账（会长期遮蔽 JSR）**：JSR 的 `TavernHelper` 在 ready 之后才出现（实测 CW 探测后 0.3–0.5s，基线里 TH 甚至 13s 才就绪）；若探测时没到，我们装 REST，而 `src/st/tavern-core.js:15-40` 的 `_tavernFn` 是 **window 优先**，REST 会永久遮蔽 JSR，写入一直走 `/all + merge` 且报告永远 `degraded`。→ 加**后台对账**（默认 250ms 间隔、30s 上限，可经 `window.__cwHostApiReconcile` 覆盖）：发现非自家（无 `REST_BRAND`）实现且 window 仍是自家 REST 时，换成外部函数、翻正 `report(source/degraded/adoptedLateAt)` 与 `__cwHostApiState`；`updateCharacterWithRest` 入口也先 probe，外部到了就转发（覆盖加载期捕获旧引用的调用方）；`restoreHostApi()` 清 timer，且**只在 window 仍是自家 REST 时**才还原/删除，已对账到外部实现时保留（避免禁用一个扩展把 JSR 的函数删掉）。
- **B 潜在误判**：`probeExisting()` 的 `window.parent` 分支缺 `parent !== window` 守卫、也没跳过 `REST_BRAND`，顶层窗口 `parent===window` 会把自家 REST 误标成 `source:"window.parent"` 并把 degraded 误翻 false。→ 两个条件都补上。

**证据**：新增 `tests/host-api-reconcile.test.mjs` **6/6**（parent 同窗守卫、晚到对账 + 旧引用转发、对账后 restore 保留外部、早到零 timer/零请求、超时不翻案）；真机 8131 / `data-jsr-b323` 影子实验：先无 JSR 启动（`source=rest-fallback`，写入 `/all→/get→merge`），运行期载入 JSR 后 **TH 81ms 出现、对账 109ms 翻正**（≤250ms），`source=TavernHelper`、window 函数变成 JSR 的 `lU`（与 `TavernHelper.updateCharacterWith` 同引用），此后 window 写入 `/get→/edit`、**merge=0、/all=0**；对账后禁用 CW，window 仍是 JSR 函数；同场回归监听 `5/4→5/0`、`2/5→2/0` 与 E323 逐项一致。

---

## 5. 文件卫生

- `git rm --cached tools/symbols.txt tools/verify-report.txt`：两者只是 `tools/symbols.mjs:13` / `tools/verify.mjs:250` 的**写产物**，全仓无读取引用（verify 的结论同时走 stdout 与 `--strict` 退出码），已移出索引、本地保留；`.gitignore` 里那句「已被跟踪，规则只对未跟踪文件生效」的旧注释也一并改掉了。
- 工作树与 feat 分支**无 `bundle.tar.gz`**（`git ls-files | grep bundle` = 0），`.gitignore` 覆盖。
- **`main` 历史不动**：`origin/main`(`3a70d70`) 仍跟踪 blob `c47b46a8…`（1,229,722 B），feat 历史里 `3a70d70`、`7321048` 含该 blob，`2984532` 起删除。彻底清历史要 `git filter-repo`/BFG 重写 + 强推（hash 全变、协作者重 clone、GitHub fork/PR 缓存不保证清），**属需你拍板的操作，本轮不做**——完整步骤写在 `docs/REPO-HYGIENE.md` §1.4。

---

## 6. 双语文档

- 新增 `repo/README.en.md`（159 行）：英文名称/描述、Requirements（ST ≥1.17.0，实测 1.19.1，运行时零 npm 依赖）、Install、Features、**Permissions & data touched**（localStorage 键前缀、IndexedDB `my_carder_db`/`card_writer_v2`、会打的 `/api/*` 端点）、**Security & deployment prerequisites**（扩展目录含 `.git`、`/api` 默认只听 loopback、`.git/config` 可下载是宿主 `send` 的 dotfile 行为）、**Remote resources**（卡内脚本引用 jsDelivr 第三方运行时，已 pin 到 commit 并列出 URL 与 sha；**pin 只解决供应链浮动，不等于满足 SillyTavern-Content 规则 10 的字面**，是否算「扩展自身加载远程代码」需维护者认定；不内置的理由是 PolyForm Noncommercial 0.0 与 MIT 冲突 + 体积）、License MIT、Issues、中文 README 链接。
- `manifest.json`：`display_name` 从中文「我的写卡器」改为英文 **`My Card Writer`**（1.19.1 只读这一个字段，`public/scripts/extensions.js:581,917,1949-2009`），新增 `description`（英文一句）。**注意**：`description` 在 1.19.1 里**没有任何代码读取**（grep 全仓 0 命中），它只是给人和上架平台看的元数据，不是宿主字段——所以没有自创字段名。
- `README.md` 顶部 English summary 改成指向 `README.en.md`。
- `tests/plugin-port.test.mjs` 追加断言：README.en.md 存在且含 `Install`/`jsDelivr`/`SillyTavern-Content`；`display_name`/`description` 是 ASCII 英文；manifest **不得出现 `dependencies`**（硬门禁，我们刻意用 REST 兜底替代）；工作树不得有 `bundle.tar.gz`。
- 顺带修了 3.2.2 留下的一个空转断言：jsDelivr 引用扫描原来只匹配 `cdn.jsdelivr.net`，而真实运行时主机是 `testingcf.jsdelivr.net` 等子域，现放宽为 `(?:[a-z0-9-]+\.)?jsdelivr\.net/gh/`。

---

## 七、本轮测试与门禁

`npm test` 串 10 关：`verify --strict` → `equiv --strict` → `postgen`(3) → `plugin-port` → `compliance-patch`(21) → `worldbook-merge`(**11**) → `storage-migrate`(**13**) → `host-api-avatar`(**12**) → `host-api-reconcile`(**6**) → `smoke --strict`。合计 8 个测试文件 **79** 条用例全绿；`equiv --strict` 0 差异（标识符 89346/89346、字面量 28327/28327、控制流计数全等、顶层额外 0）。

---

## 八、3.2.3 产物的最终真机验收（提交 `52b867b` 之后重跑）

环境：ST **1.19.1**，全新 dataRoot `data-final-323`（空目录，扩展用 `git clone -b feat/modular-plugin --depth 1` 真装进去、带 `.git` 以便测更新），独立实例 **8116**，**CSRF 开启**（`--no-disableCsrf`，`/csrf-token` 返回 64 位真 token，日志 0 次 "CSRF protection is disabled"）。
脚本 `audit2/accept_323.py`，结果 `audit2/accept-323.json`，控制台 `audit2/accept-323-console.log`。

| 验收项 | 结果 |
| --- | --- |
| 安装（git clone 分支） | `manifest.version=3.2.3`、`display_name=My Card Writer`、`hooks` 5 个、HEAD=`52b867b` |
| 加载 | `window.__cwV329` 就绪、浮动入口在、`pageerror` **0** |
| CSRF 装前基线（`__pristineFetch` 直连） | `POST /api/characters/create` → **403** |
| 补丁后字符串 POST / `fetch(new Request())` 单参 | **500 / 500**（都已过 CSRF，只缺 `ch_name` 业务校验） |
| `__cwComplianceRestore()` 后 | **403**、`fetch` 原生、`__cwComplianceInstalled`/`__cwWireTapInstalled` 均 `false` |
| 目录改名（`cw-renamed-323`）后重载 | 仍正常加载（`__cwV329` 就绪、入口在）——基址来自 `import.meta.url` |
| 禁用前 → 后：本扩展监听（CDP 归属） | window **4 → 0**、document **5 → 0**（宿主监听总数只减去这些） |
| 禁用后：前缀全局 / `fetch` / 重入锁 / 自有 DOM | **36 → 0** / 回 pristine / `false` / **3 → 0** |
| 编辑器已打开时禁用（补充探针） | 禁用前 `[id^=modelo-char-generator]` = 6 → 禁用后 **0**，`__cwV329` undefined，前缀全局 **0** |
| 启用 → 整页刷新 | `enableExtension` 返回 ok，刷新后 `__cwV329` 就绪（`enable()` 只提示需刷新，符合 `extensions.js:473-483`） |
| 更新 | `POST /api/extensions/update` → **200**、`shortCommitHash=52b867b`、`isUpToDate=true` |
| 干净 clone 门禁 | `tools/ci-fresh.sh`：`git clone --depth 1` → `npm ci` → `npm test` 全绿，**8s，退出码 0** |
| 8000 端口实例 / `config.yaml` | 全程未触碰；验收实例已停 |

`main` 仍未改动（`3a70d70`），没有重写任何历史。
