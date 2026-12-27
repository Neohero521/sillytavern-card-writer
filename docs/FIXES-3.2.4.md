# 3.2.4 修复记录：移动端竖屏发图后输入框打不进字、发送键点不到

- 基线：`feat/modular-plugin` @ `656c340`（3.2.3）
- 交付：3.2.4，只落 `feat/modular-plugin`；`main`（`3a70d70` / 3.1.66）一行未动
- 复现/验收环境：SillyTavern 1.19.1（宿主 `82b64a45c`），实例 8119 + 全新 dataRoot `data-mob-324`，扩件以 `git clone -b feat/modular-plugin` 装入 `default-user/extensions/sillytavern-card-writer`；浏览器 Playwright + `/usr/local/bin/chromium`，视口 **390×844、DPR 3、`is_mobile=true`、`has_touch=true`、iPhone UA**，iframe 内实测 `innerWidth=370`
- 模型桩：扩件直连 `POST /api/backends/chat-completions/generate`（请求体 `chat_completion_source:"openai"`、`stream:false`），由 Playwright `route` 按请求体的 `stream` 开关回标准 JSON / SSE。**这一步是必须的**：早先用无条件 SSE 兜底会把非流式请求解析成空正文，扩件于是走「只产出了思考」的错误分支并弹出常驻 toast，toast 本身会盖住 composer，测出来的「点不进去」是假象。换成按 `stream` 分流的桩之后，发送是真成功路径（会话里出现桩正文「收到你的图片了。…」），复现与回归都在真成功路径上做。

---

## 1. 现象

移动端竖屏（≤480px，iPhone 390×844）在编辑器里「⊕ → 图片」选完图后：

- 输入框变成一条几像素的竖线，点进去打不了字；
- 发送键完全按不动（Playwright 真实点击直接超时：`element is not visible`），只能用 JS `click()` 兜底才发得出去；
- 发出去之后输入区有时整个跑到屏幕左侧外，看起来「输入框消失了」。

## 2. 逐帧 composer 状态（真机实测，3.2.3）

脚本 `audit3/mob324.py`（全链路 9 步快照）、`audit3/probe_layout.py`（盒子深探）、`audit3/reg324.py`（断言矩阵）。下表的 picked = 选完图、图还在待发区；sent = 点发送之后。

| 时刻 | `#chatInput` rect | `.composer-bar` rect | `#sendBtn` | `#composer` scroll/client | `#composer` flex | `.chat-panel` scrollLeft | activeElement |
|---|---|---|---|---|---|---|---|
| ready | x=21 **w=281** | x=308 w=40 | **w=0**（空态设计） | 347/347 | `row`（nowrap） | 0 | `chatInput` |
| **picked** | x=354 **w=8** right=362 | **x=368 w=40 right=408**（composer 右界 359、视口 370） | **w=0**，中心 `elementFromPoint` 命中 `null` | **397/347（溢出 50）** | `row`（nowrap） | 0 | `BODY` |
| sent（残留滚动） | x=-114 | — | — | — | — | **135** | — |

`#composer` 实测 `display:flex; flex-direction:row`（来自 `session-part-03.js` 注入的 `#cw-plus-sheet-style`，非 `iframe-css.js`），预览条 `flex:0 0 100%`，`.chat-input` `flex:1 1 auto`，`.composer-bar` `flex:0 0 auto`——row 且不换行。

## 3. 四类怀疑的判定（按证据，不按猜）

| 怀疑 | 实测证据 | 判定 |
|---|---|---|
| ① `isSending`/锁未复位，发送键一直 disabled、输入被拦 | picked 态 `#sendBtn.disabled=false`、`pointer-events:auto`、`textarea.disabled=false`、`readOnly=false`；「按钮不可点」的原因是 **`width=0` 且 rect 中心在视口外**，不是 disabled | **否**（不是锁的问题） |
| ② 预览层/遮罩未移除，或 `pointer-events:auto` 吃点击 | 预览条 `display:flex` 且 rect 精确覆盖在 composer 内；`#composer` 溢出 50px，`.composer-bar` 右侧 408 已出 composer 右界；`elementFromPoint` 在发送键中心命中的是 `null`（不是遮罩） | **部分**：不是遮罩吃点击，而是**预览条在 row 布局里独占整行，把输入框挤成 8px、把按钮行顶出边界** |
| ③ iOS 上 file input 弹层关闭后焦点被抢、需二次 tap | picked 态 `document.activeElement=BODY`；发送后若焦点确实丢了，真实点击 textarea 需要先 tap 一次 | **是（次要）**：确需焦点恢复，但不解释「按不了发送」 |
| ④ 键盘唤起后用旧 `visualViewport` 把输入区顶出屏 | picked 态根本没进入「键盘已弹」分支（输入框 8px 在其之前就坏了）；`visualViewport.height` 与 `innerHeight` 的差值在 picked 态为 0 | **否**（本条不是根因） |

补充证据：纯图片消息即使布局正常，发送键也永远 `width:0`——`#sendBtn` 的展开靠 `.composer.has-text` / `.is-busy`，而 `has-text` 只由 `updateSendBtnPulse()` 刷新，**选图这条路径从头到尾没调过它**（`updateCharCount()` 只切 `empty` 样式）。桌面端也复现这一点（无移动布局问题，但纯图片发送键不可点）。

## 4. 根因（一句话 + 三处）

> **3.1.57 的移动 `#composer` 是 `flex-direction:row` 且不换行，而图片预览条是给 column 布局写的 `flex:0 0 100%`；一旦挂上待发图片，预览条独占这一行，`flex:1 1 auto` 的 textarea 被压成 8px、`.composer-bar` 被挤到 composer 右界（408 > 370）之外，于是既点不到输入框也点不到发送键；叠加上「选图路径从不刷新 `updateSendBtnPulse()`，`has-text` 永不置位，`.btn-send` 一直是 `width:0;opacity:0`」，纯图片消息本来就没有可点的发送键；再加浏览器为露出被聚焦的窄输入框给 `.chat-panel` 留下的 `scrollLeft=135`，预览收掉后 composer 停在 x=-125，看上去「输入区消失」。**

三处的源码位置（3.2.3 基线文件行号）：

1. `src/ui/editor/session-part-03.js:691` `#composer{flex-direction:row;align-items:flex-end;gap:6px;…}`（3.1.57 移动单行胶囊）+ `:524` `.composer .chat-img-preview,.composer .chat-files{flex:0 0 100%;margin:0 0 4px}`（为 column 写的）+ `:694` `.chat-input{flex:1 1 auto}`。
2. `src/ui/editor/session-part-02.js:928-936` 图片 `change` 处理器只改预览条与 `E.pendingChatImage`，**未调用 `updateSendBtnPulse()`**；发送键宽度规则在 `:516/:519/:563`（≤480 为 34px）。
3. `src/ui/editor/session-part-08.js:738-745` `handleSend` 清待发图片时只 `display:none`，未复位 `.chat-panel.scrollLeft`。

## 5. 修复（7 条，全部走 `tools/postgen.mjs` 补丁层）

只补「发图」这条路径，**没有推倒 3.1.54–3.1.57 的移动 composer 展开/键盘/遮挡逻辑**：3.1.57 的 row 单行胶囊保留（无预览时仍是单行），`is-expanded` 全屏编辑布局保留，`is-plus-open` 的 lift/transform 逻辑一行未碰。

| # | 文件 | 补丁 | 作用 |
|---|---|---|---|
| A | session-part-03.js | `#composer` 增加 `flex-wrap:wrap;row-gap:6px` | 预览条独占第一行，输入框与按钮行落到第二行 |
| B1 | session-part-03.js | `#composer .chat-input` 的 `flex:1 1 auto` → `flex:1 1 0;width:auto` | 有预览时按剩余宽度自适应，不再按整行占位 |
| B2 | session-part-03.js | 新增移动规则 `#composer .chat-img-preview,#composer .chat-files{flex:0 0 100%;width:100%;min-width:0;margin:0}` | 预览条在 row 布局里显式钉成整行 |
| C | session-part-03.js | `#composer.is-expanded` 增加 `flex-wrap:nowrap` | 展开态（column）锁回单列，避免 wrap 造成多列 |
| D | session-part-02.js | 图片 `change` 成功后追加 `updateSendBtnPulse()` + `updateCharCount(true)`；移动端在 `activeElement` 确实是 `body` 时把焦点还给 `#chatInput`（`preventScroll`） | 纯图片消息有可点发送键；文件选择器关闭后焦点复位 |
| E | session-part-02.js | `chatImgRemove` 里追加 `updateSendBtnPulse()` | 移除图片后发送键收回，不留悬空蓝键 |
| F | session-part-08.js | `handleSend` 清待发图片后把 `.chat-panel.scrollLeft` 归零 | 清掉残留横向滚动，composer 不再停在屏幕外 |

补丁写法（这是本轮唯一的技术难点，前一版就是在这里翻车的）：`applyToBaseline` 只对**基线里逐字命中**的 `find` 做替换，而 `applyToText` 要求模块里 `find` 已消失、`replace` 存在。所以每条补丁的 `find` 必须是**基线里逐字存在的整行片段**（不带模块缩进、不带 `E.` 前缀），`replace` 写成**模块树文本**（含 `E.`、含模块缩进），并且 `find` 不能是 `replace` 的子串——否则 `tests/postgen.test.mjs` 会判「补丁残留（find 仍存在）」。为此 B2 顺带把 `.composer-bar` 的声明顺序重排、E/F 把单行 `if` 改成块语句，这些改动语义等价，只是让 `find` 不再是子串。

结果：`node tools/equiv.mjs --strict` 零差异——标识符 `89381/89381`、字面量 `28334/28334`、注释丢失 0、TryStatement `1767/1767`、catchBlock `1765/1765`、Return `3337/3337`、Throw `73/73`、顶层声明缺失 0 / 额外 0；`node tools/verify.mjs --strict` 检查 104 个模块、回归问题 0。

> 注意：**不要跑 `node tools/split.mjs` 重新生成 `src`**。它末尾的 postgen 存在性检查用的是 `outFiles` 的模块相对名（`core/net.js`）去对比 `POSTGEN[].file`（`src/...`），必然抛 `[postgen] 登记的补丁文件不存在`，而抛错前它已经把 `src` 重写回裸基线，会抹掉全部补丁。正路是「登记 postgen + 把 `src` 直接编辑到与 `replace` 逐字一致」，再用 `equiv --strict` 守门。

## 6. 真机回归矩阵（8 条覆盖，22 条断言全绿）

脚本 `audit3/reg324.py`，每条都产出截图（`audit3/shots-324/`）与结构化 JSON（`audit3/reg324-after.json`）。同一套脚本对 3.2.3 跑一遍做 before（`audit3/reg324-before-323.json`）。

| 场景 | 状态 | 关键数字（真机） |
|---|---|---|
| 纯文本发送 | PASS | 输入框 x=21/w=281→247、`sendBtn.w=34`、发送后 `value=""`、气泡 +1、随后仍能打字发送 |
| **纯图片发送** | PASS | picked：`input w=247`（before `8`）、`sendBtn w=34 @x=314`（before `w=0 @x=408`）、composer 溢出 **0**（before **50**）；真实 `click("#sendBtn")` 成功（before 超时 `element is not visible`）；发送后 `msgImgs=1`、`panelScrollLeft=0` |
| 图片 + 文本一起发 | PASS | 选图后 `value` 仍为「这张图配一句话」、输入框 w=247；发送后 `msgImgs=1`；之后还能输入 |
| 连续两次发图 | PASS | 两次 picked 态输入框都 w=247；两轮都发出（`msgImgs=2`）；之后仍能打字 |
| 发图后切后台再回来 | PASS | CDP `Page.setWebLifecycleState` frozen→active 后 `vvH/vh` 一致、输入框 w=281、打字成功、发送键可点 |
| 横屏（844×390） | PASS | picked：`input w=757`、`sendBtn w=36 @x=744`、溢出 0；发送成功并可继续输入 |
| 桌面端不受影响（1280×900） | PASS | `#composer` 仍是 `flex-direction:column;flex-wrap:nowrap`；预览条 bottom 759.5 ≤ 输入框 top 763.5（仍在输入框上方）；发图发送成功、之后可输入 |
| 无图（空态）/ 初始可用 | PASS | `sendBtn w=0`（空态不变）、输入框 w=281 可点 |

before/after 同一断言（`S2 选完图：输入框没有被挤扁、发送键可见可点`）：

```
before(3.2.3): {"input_x":354,"input_w":8,"input_right":362,"send_w":0,"send_x":408,"send_in_view":false,"send_visible":false,"composer_overflow":50}
after (3.2.4): {"input_x":21,"input_w":247,"input_right":268,"send_w":34,"send_x":314,"send_in_view":true,"send_visible":true,"composer_overflow":0}
```

## 7. 门禁

- `npm test` 十关全绿：`verify --strict`（104 模块，回归 0）→ `equiv --strict`（零差异，见 §5 数字）→ `postgen.test.mjs`（3/3）→ `plugin-port`（21）→ `compliance-patch`（11）→ `worldbook-merge`（13）→ `storage-migrate`（12）→ `host-api-avatar`（6）→ `host-api-reconcile`（12）→ `smoke --strict`（全部通过），共 78 个用例 0 失败。
- 浅 clone 复跑：`SRC=<repo> bash tools/ci-fresh.sh`（全新 `git clone` → `npm ci` → `npm test`）**9s，exit 0**，末行 `OK: 全新 clone 上 npm ci && npm test 全绿且进程正常退出`。

## 8. 这个 bug 在 main（3.1.66）上是否存在

**存在。** 独立复现（另一实例 8120 + dataRoot `data-mob324-main`，`git clone` 自 `origin/main`，HEAD `3a70d703954820be0a2a326c412f91b152454529`，`manifest.json` 3.1.66，安装的 `src/v329/cardwriter.js` sha256 与 `origin/main` blob 一致）拿到同构数字：

- `#composer` computed `display:flex; flex-direction:row; flex-wrap:nowrap`，`scrollWidth 397 / clientWidth 347`；
- `#chatInput` **x=354 w=8**；`#chatImgPreview` x=21 w=327 `flex:0 0 100%`；`.composer-bar` **x=368 w=40 right=408**（超出 composer 右界 359 与 iframe 右界 370）；`#sendBtn` **width=0 opacity=0**，rect x=408，中心 `elementFromPoint` 为 `null`；`activeElement=BODY`；真实点击 `#sendBtn` 超时（`element is not visible`）；
- 源码定位（单文件 `src/v329/cardwriter.js`）：`28115` 移动 `#composer` row 规则（`@media (max-width:480px)` 起于 `28113`）、`28119` input `flex:1 1 auto`、`28123` bar `flex:0 0 auto`、`27948` 预览条 `flex:0 0 100%`；发送键 `27940` `width:0;opacity:0` / `27943` `.has-text/.is-busy{width:36px}` / `27987` 移动 34px；`updateSendBtnPulse` 定义 `28703`、`has-text` 切换 `28713`；图片选择器 `change` 处理器 **`26899–26923`**（`pendingChatImage` 写于 `26905`）**既不调 `updateSendBtnPulse()` 也不调 `updateCharCount()`**——与 feat 分支同源缺陷（feat 侧是同一段代码被拆进 `session-part-02.js`）。

即：main 上的根因与 3.2.4 修的完全一致（①移动 row 布局 × 预览条整行 ②选图路径不刷发送键），只是代码在单体文件里。

### 只针对 main 的最小补丁方案（**尚未执行**）

不动结构、不加文件，一个 commit 三处，全部在 `src/v329/cardwriter.js`：

1. **布局**（`28115`）：`#composer{flex-direction:row;` → 追加 `flex-wrap:wrap;row-gap:6px;`；
2. **基宽 + 预览条钉整行**（`28119` / `28123` 附近）：`#composer .chat-input{flex:1 1 auto;` → `flex:1 1 0;width:auto;`；并在 `28123` 的 `.composer-bar` 规则后同层加一行 `#composer .chat-img-preview,#composer .chat-files{flex:0 0 100%;width:100%;min-width:0;margin:0}`；`#composer.is-expanded{flex-direction:column;` 追加 `flex-wrap:nowrap;`；
3. **发送键 + 焦点 + 残留滚动**：`26899–26923` 的图片 `change` 成功分支里，在设好 `pendingChatImage` 与预览之后补 `updateSendBtnPulse(); updateCharCount(true);`，再按移动端判定（`activeElement` 为 `body` 时）`chatInput.focus({preventScroll:true})`；`26936` 的移除分支补 `updateSendBtnPulse();`；发送清理处（`31864` 附近清 `pendingChatImage`）补 `.chat-panel` 的 `scrollLeft = 0`。

风险与 feat 侧相同量级：都是 CSS 属性追加与两处函数调用，不改状态机；但 main 是单体 49524 行文件，没有 `equiv` 守门，**必须靠真机 390×844 picked 态复测 `input w≥200`、`sendBtn w≈34`、`composer 溢出 0`、真实 `click("#sendBtn")` 不超时**四项才算过。按用户要求，**此方案先不动手**。

## 9. 收尾

- 版本五处统一 3.2.4：`package.json`、`package-lock.json`（root + `packages[""]`）、`manifest.json`、`src/core/meta.js` 的 `CW_EXT_VERSION`、`index.js` 兜底；`tools/split.mjs` 的 `BUILD_VERSION` 与 `README.md` / `README.en.md` / `docs/ARCHITECTURE-3.2.md` 同步。
- 未推倒 3.1.54–3.1.57：`is-plus-open` 的 lift/transform、`is-expanded` 全屏编辑、`can-expand` 展开钮定位、键盘/遮挡补偿全部原样；本轮只加了 `flex-wrap` 与三条补充规则。
- 遗留（与本 bug 无关，登记备查）：早先用「无条件 SSE 桩」测出的「发完图点不进去」有一部分是**错误分支的常驻 toast 盖住 composer** 造成的假象；真实用户若遇到同样症状且屏幕顶部有红色 toast，那是另一条路径（模型没返回正文），与本次布局/发送键缺陷不是同一件事。
