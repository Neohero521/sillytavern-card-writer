# 3.2.5 修复记录：AI 回复里的 ```yaml 变量块被折叠

- 基线：`main` @ `ab801aa`（3.2.4，即 3.2.0–3.2.4 合入 main 后的头）
- 交付：3.2.5，普通快进推 `main`（不 `--force`、不改写历史）
- 复现/验收环境：SillyTavern 1.19.1（node v22.24.0），两个实例
  - before 实例 8133 + dataRoot `data-merge-324`（扩展 = GitHub `main` @ `ab801aa`）
  - after 实例 8134 + **全新** dataRoot `data-yaml325`（扩展 = 本工作树，manifest 实测 `My Card Writer 3.2.5`）
  - 浏览器：Playwright + `/usr/local/bin/chromium`，视口 **390×844、DPR 3、`is_mobile=true`、`has_touch=true`**（移动端竖屏）
- 模型桩：扩件直连 `POST /api/backends/chat-completions/generate`，由 Playwright `route` **按请求体的 `stream` 分流**回 SSE / 标准 JSON。无条件 SSE 会把非流式请求解析成空正文（3.2.4 记录里踩过），本轮沿用分流桩。
- 脚本：`audit3/yaml325/repro.py`（单条消息 5 种围栏，before/after 各跑一次）、`audit3/yaml325/matrix.py`（15 项回归矩阵）

---

## 1. 现象

聊天气泡里 AI 输出的 ```yaml 变量块被折成一条标题栏：条上写着「yaml」，右侧一个「展开/收起」，底下只有首 80 字的预览，正文完全不渲染。用户要的是 **yaml 内容一律不折叠、直接展开**。

## 2. 复现（before，实例 8133 / 扩展 = `ab801aa`）

发一条含 5 种围栏的消息（yaml 20 行、json、javascript、html、无标记），DOM 断言见 `audit3/yaml325/evidence/before.json`：

| 围栏 | 结束后 `collapsed` | `hasBody` | `flat` | `bodyH` |
|---|---|---|---|---|
| yaml（20 行） | `true` | `false` | `false` | 0 |
| json | `true` | `false` | `false` | 0 |
| javascript | `true` | `false` | `false` | 0 |
| html | `true` | `false` | `false` | 0 |
| 无标记（label=`代码`） | `true` | `false` | `false` | 0 |

- **不是语言特殊处理，也不是行数/字节阈值**：五种围栏（含 3 行以内、含 20 行）一律折叠，且与 3.1.44「默认展开正文」无关（正文分区也走折叠，除非开了 `默认展开正文`）。
- **流式中就已经折叠**：第一帧出现 `cp-section-code` 时 `collapsed=true, hasBody=false`，所以「边流边折叠」成立——不是「结束后再折」。
- 手动点 yaml 标题栏后：`collapsed=false, hasBody=true, bodyH=547`，说明折叠条是可展开的普通标题栏，形态与设计一致，只是默认值错。

## 3. 根因

`src/render/messages.js` 的分区渲染里，对所有 `sec.type === 'code'` 一律取默认折叠：

```js
const _defaultCollapsed = (S._cwDefaultExpandBody && _isBodySec) ? false : true;
...
const isCollapsed = (cpSectionStates[key] === undefined) ? _defaultCollapsed : ...
```

`_isBodySec` 只覆盖正文分区，代码围栏永远落到 `true`；标题栏再由 `cp-section-label`（`escHtml(sec.lang || '代码')`）+ `cp-section-preview`（首 80 字）+ `cp-section-toggle` 拼出来。折叠状态存在**内存对象** `cpSectionStates`（`src/render/preview.js:235`，键 `m<msgIdx>-<idx>`，`undefined` 表示用默认值，超 500 键裁到 400），**不落 localStorage**——所以不存在「折叠过一次就永久折叠」，但「默认值 = 折叠」让每次重渲染都回到折叠。

一句话根因：**代码分区的默认折叠值是写死的 `true`，没有区分语言，也没有区分 yaml**。

## 4. 修改（postgen 补丁层，保持 equiv 0 差异）

三条补丁落在 `src/render/messages.js`，一条落在 `src/ui/prompt-modal.js`（应用内更新日志）。全部登记在 `tools/postgen.mjs`（现 35 条），`tools/equiv.mjs --strict` 0 差异。

| # | 文件 | 内容 | 为什么这么改 |
|---|---|---|---|
| A | `src/render/messages.js` | 在 `_isBodySec` 之后插入 `_isCodeSec` / `_isYamlSec`（`/^ya?ml$/i`，兼收 `yml`） | 需要一个「这是 yaml」的判据；用语言标签而不是行数/字节阈值——用户要的是 yaml 无例外展开 |
| B | `src/render/messages.js` | `isCollapsed` 改为 `_isYamlSec ? false : (undefined ? (_isCodeSec ? false : _defaultCollapsed) : 用户值)` | ① yaml 恒展开（链接手动折叠都无效，符合「一律不折叠」）；② 其它代码块默认展开，但用户手动「收起」在本次会话内仍然生效；③ 状态不落 localStorage，刷新/重渲染回默认展开，**不会记成默认折叠** |
| C | `src/render/messages.js` | header 输出前插 yaml flat 分支：`cp-section-code cp-section-flat cp-section-yaml`，转义后平铺并 `return`；header 加 `data-lang` | yaml 不渲染 header/preview/toggle，正文直接铺开；`data-lang` 顺带给选择器断言与 find 稳定锚点 |
| D | `src/ui/prompt-modal.js` | `ENTRIES` 头部补 3.2.5/3.2.4/3.2.3/3.2.2/3.2.1/3.2.0 六条 | 应用内更新日志原来停在 3.1.66，插件里看不到 3.2.x（上一轮遗留项，同批提交） |

3.1.44「默认展开正文时移除折叠条」的逻辑在 `if (S._cwDefaultExpandBody && _isBodySec)` 分支里，**未触碰**；yaml flat 分支在 header 之前 `return`，不改变正文分区路径（回归里 `reload-page` / `reopen-editor` 均验证正文逻辑仍按开关工作）。

## 5. 真机 after（实例 8134 / 全新 dataRoot `data-yaml325` / 3.2.5）

`python3 audit3/yaml325/repro.py after`（`evidence/after.json`），pageerror = 0：

| 围栏 | `hasHeader` | `collapsed` | `hasBody` | `flat` | `isYaml` | `bodyH` |
|---|---|---|---|---|---|---|
| yaml 20 行 | **false** | —（无 header） | true | **true** | **true** | **547** |
| json | true | `false` | true | false | false | 119 |
| javascript | true | `false` | true | false | false | 94 |
| html | true | `false` | true | false | false | 43 |
| 无标记 | true | `false` | true | false | false | 68 |

流式中快照同样成立（yaml 已 flat、`bodyH=547`；其它语言 header 存在且 `collapsed=false`）。

## 6. 回归矩阵（`matrix.py`，15/15 PASS，pageerror 0）

覆盖：yaml20 / yaml3 / json / js / html / 无标记 × 流式中 / 结束后 × 点分区触发的重渲染 / 关编辑器重开 / 整页重载（冷启动从 IDB 重解析历史），视口 390×844。

| 用例 | 断言 | 结果 |
|---|---|---|
| after-send: yaml 恒展开 | yaml 段全部 `hasHeader=false, flat=true, bodyH>20` | PASS（count 6→4 随会话内消息数） |
| after-send: yaml20 正文完整 | `bodyH>200`（实测 547） | PASS |
| after-send: 其它语言默认展开 | json/js/html/无标记 全部 `collapsed=false` 且有 body | PASS |
| streaming: 同上三项 | 流式中第一帧起即成立 | PASS ×3 |
| rerender-after-collapse-json: json 收起生效 | 被点的那条 `collapsed=true`，同会话其它消息的 json 仍 `false` | PASS |
| rerender-after-collapse-json: yaml 仍展开 | 收起动作触发 bubble 重渲染后 yaml 仍 flat、`bodyH>20` | PASS |
| rerender-after-collapse-json: 其它语言不被连带收起 | js/html/无标记 全 `false` | PASS |
| reopen-editor: 三项 | 关编辑器再打开（会话内重进）后 yaml 仍 flat、其它仍默认展开 | PASS ×3 |
| reload-page: 三项 | 整页重载冷启动后同上 | PASS ×3 |

截图：`audit3/yaml325/shots/after-msg.png`（发送后）、`shots/325-after-msg-mobile.png`、`shots/325-after-reload-mobile.png`（重载后），before 对照 `shots/before-msg.png`，均 1170×2532（390×844@3x）。

**覆盖边界**：用户点名的「切换会话再回来」本轮用「关编辑器重开 + 整页重载」覆盖（两者都会走同一 `cpSectionStates` 清空 + 从 IDB 重解析路径）。多存档切换未自动化——入口在浮动图标快速菜单 / 「更多 → 工作区」，探针没拿到稳定 selector，且需要第二份存档；如需原样复测，建议下一轮补。

## 7. 门禁

| 项 | 结果 |
|---|---|
| `node tools/equiv.mjs --strict` | 0 差异：标识符 89425/89425、字面量 28366/28366、注释丢失 0、Try 1767/1767、Return 3338/3338、顶层声明 526/526（缺失 0/额外 0），前缀白名单 S 20 / E 436 越界 0 |
| `tests/postgen.test.mjs` | 3/3 |
| `npm test` | exit 0，**78 用例全 PASS**（含 smoke 7 步：compat 安装 / main 装配 / `__cwV329` 注册 / entry / 浮动按钮 / 打开编辑器 / iframe 挂载） |
| `BRANCH=main bash tools/ci-fresh.sh` | 见 `audit3/yaml325/ci-fresh.txt`（`git clone --depth 1 --branch main` + `npm ci` + `npm test`，断言退出码 0） |
| 版本五处 | `package.json` / `manifest.json` / `index.js`（`__cwBuildTag || '3.2.5'`）/ `src/core/meta.js` / `tools/split.mjs` 全 3.2.5 |

## 8. 同批提交的遗留项

- 应用内更新日志 `ENTRIES` 补 3.2.0–3.2.5 六条（补丁 D）。
- `README.md`：加 3.2.5 说明与「## v3.2.5：```yaml 变量块不再被折叠」小节；安装/目录段把已不存在的 `src/v329/cardwriter.js` 改成模块树描述；存档槽位 IDB 名更正为 `my_carder_db` / `state`。
- `docs/ARCHITECTURE-3.2.md`：标题与描述对齐 3.2.5 / `main`。
- `tools/baseline.mjs`：3.2.4 合入 main 后，`main:src/v329/cardwriter.js` 全部落空导致 `ci-fresh` 取不到 3.1.66 基线。新增回退：`git fetch --depth=60` 后按 `git rev-list --max-count=1 ... -- src/v329/cardwriter.js` 找最后一次触碰该路径的提交，取它或其父提交（实测命中删除提交 `7321048` 的父提交，49525 行）。`tools/ci-fresh.sh` 同时把本地 `tools/reference/cardwriter.3.1.66.js` 缓存复制进 clone，保证 `--depth 1` 下也能取到基线。
