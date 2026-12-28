# 3.2.6 修复记录：只有 ```yaml 不参与折叠，其它代码块恢复默认折叠

- 基线：`main` @ `5a0f8f2`（3.2.5）
- 交付：3.2.6，普通快进推 `main`（不 `--force`、不改写历史）
- 一句话：3.2.5 把「非 yaml 代码块也默认展开」一起改了，属理解偏差；3.2.6 只撤回这一处，yaml 那部分原样保留。

## 1. 为什么要回退

3.2.5 的补丁 B 把默认值改成了：

```js
const isCollapsed = _isYamlSec ? false : ((cpSectionStates[stateKey] === undefined) ? (_isCodeSec ? false : _defaultCollapsed) : ...)
//                                                                                  ^^^^^^^^^^^^^^^^^^^ 这半句是多余的
```

用户的诉求只有一条：**yaml 永不参与折叠/展开**，其它语言保持原样（3.1.66 与 3.2.4 的行为：默认折叠、点开可看、再点可收）。3.2.5 顺手把非 yaml 也改成默认展开，等于改了用户没要求改的既有行为。

## 2. 改法（只动一处）

补丁 B 的 `isCollapsed` 改为：

```js
const isCollapsed = _isYamlSec ? false : ((cpSectionStates[stateKey] === undefined) ? _defaultCollapsed : (cpSectionStates[stateKey] !== true));
```

即：非 yaml 完全走 3.1.66 原逻辑（`undefined` → `_defaultCollapsed`，而 `_defaultCollapsed` 对代码分区仍是 `true`；用户点过之后才写 `cpSectionStates`，仍不落 localStorage）。

补丁 A（`_isCodeSec` / `_isYamlSec`）与补丁 C（yaml flat 分支、header `data-lang`）**未改**：yaml 依旧不渲染 header / preview / toggle，直接平铺，页面上不存在任何能折叠它的节点。3.1.44「默认展开正文时正文不渲染折叠条」分支也未触碰。

## 3. 三类围栏行为对照（真机 390×844、mock 按 `stream` 分流）

| 围栏 | header | 默认 collapsed | 能否手动折叠 | 3.2.5（before） | 3.2.6（after） |
|---|---|---|---|---|---|
| ```yaml / ```yml | **无**（无 preview、无 toggle） | —（不存在折叠态） | 否 | 同左（3.2.5 已正确） | 同左 |
| ```json | 有 | `true` | 能（点开 → `false`、再点 → `true`） | `false`（被误改） | `true`，恢复 3.1.66 |
| ```javascript | 有 | `true` | 能 | `false` | `true` |
| ```html | 有 | `true` | 能 | `false` | `true` |
| 无语言标记（标签「代码」） | 有 | `true` | 能 | `false` | `true` |
| 正文分区 | 有（受「默认展开正文」开关影响） | 开关关时 `true` | 能 | 未变 | 未变 |

## 4. 真机实测（同一脚本 `audit3/yaml326/matrix326.py`，两个实例各跑一遍）

- before(3.2.5)：实例 8134 + dataRoot `data-yaml325`（扩展 manifest 3.2.5），`EXPECT=record` → `evidence/before325.json`
- after(3.2.6)：实例 8135 + **全新** dataRoot `data-yaml326`（扩展 manifest 3.2.6），`EXPECT=after` → `evidence/after326.json`

| 断言 | before(3.2.5) | after(3.2.6) |
|---|---|---|
| 流式中：yaml 无 header / 无 toggle / 无 preview、`bodyH`>0 | 成立（547 / 94） | 成立（547 / 94） |
| 流式中：json/js/html/无标记 默认 `collapsed` | `false` | **`true`** |
| 结束后：同上两项 | yaml 成立；其它全是 `false` | yaml 成立；其它全是 **`true`** |
| 点 json 头 → 展开 → 再点 → 收起 | 点第一次反而「收起」（原本是展开态），第二次回到展开——语义反了 | 点一次 → `false` + `bodyH=119`，再点 → `true` + `bodyH=0` |
| 开合动作后 yaml 仍平铺 | 成立 | 成立 |
| 关编辑器重开：yaml 平铺 + 其它 `true` | yaml 成立；其它 `false` | 全部成立 |
| 整页重载：同上 | yaml 成立；其它 `false` | 全部成立 |
| pageerror | 0 | 0 |

after 明细（`evidence/after326.json`）：yaml 段 6 个实例全部 `hasHeader=false, hasToggle=false, hasPreview=false, bodyH=547/94`；json/js/html/无标记 12 个实例全部 `hasHeader=true, collapsed="true", hasToggle=true`。

截图：`shots/after326-settled.png`、`shots/after326-reload.png`（390×844@3x）；before 对照 `shots/before325-settled.png`、`shots/before325-reload.png`。

## 5. 门禁

| 项 | 结果 |
|---|---|
| `node tools/equiv.mjs --strict` | 0 差异（标识符 89427/89427、字面量 28369/28369、注释丢失 0、Try 1767、Return 3338、顶层声明 526 缺失 0） |
| `tests/postgen.test.mjs` | 3/3 |
| `npm test` | exit 0，78 用例全 PASS |
| `BRANCH=main bash tools/ci-fresh.sh` | exit 0（浅 clone + npm ci + npm test，见 `audit3/yaml326/ci-fresh.txt`） |
| 版本五处 | `package.json` / `manifest.json` / `index.js` / `src/core/meta.js` / `tools/split.mjs` 全 3.2.6 |

同批还更新了应用内更新日志：新增 3.2.6 条目（说明本次撤回），并把 3.2.5 条目里「其它语言代码块默认展开」那句改正。

## 6. 覆盖边界（与 3.2.5 相同）

「切换会话再回来」用「关编辑器重开 + 整页重载」覆盖（两条路径都会清空 `cpSectionStates` 并从 IDB 重解析历史）。多存档切换未自动化——入口在浮动图标快速菜单/「更多 → 工作区」，没有稳定 selector 且需第二份存档。
