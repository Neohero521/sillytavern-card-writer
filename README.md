# 我的写卡器 · SillyTavern 扩展（v3）

写在酒馆里的 AI 写卡 Agent：一句需求进去，角色卡字段、世界书条目、正则、脚本各自落到酒馆真正的位置。

> 版本 **3.1.6**：写卡器 329.59 原脚本在酒馆扩展里恢复成原版完整 Agent。UI、存档、悬浮图标、生成循环、行级编辑语义全部照原版；只修了“真实写入酒馆”这一层。
>
> 3.0.11 修复世界书开关落盘：兼容层在原生 `TavernHelper` 可用时改为优先走原生世界书 API，`[InitVar]初始变量` 等条目按 `disabled` 正确落盘；并恢复“世界书名”显式输入（留空跟随角色卡名），不再被旧卡名粘住。仓库内旧 v2 模块与失效测试已删除。

## v3.1.6：不再"写一半就投降"，并把实测数字写进提示

3.1.5 之后仍是"输出被截断且未能续写完整"。查代码找到了两个硬伤，都是我们自己造成的：

- **续写提前停手**。v311 有一条"连续两段新增长度几乎一样 → 判定服务端把上限砍在固定长度 → 立刻停止续写"。本意是省额度，结果就是"写一半就没了 + 弹未续写完整"。现在改为：**照实记录每段长度，但继续续写**，直到写完或累计增量超过 60,000 字符的预算才停。服务端如果每次只给约 4092，那 8 段也能拼出三万字符。
- **finish_reason 用了 30 分钟全局窗口**。上一轮生成残留的 `length` 会在半小时内把后面每一轮都误判成"被截断"（不该续写的乱续、该停的不停）。现在只看"本轮这次请求之后"的记录。

另外，截断提示里直接带实测数字，不再只说"建议提高上限"：

```
⚠️ 输出被单次上限截断，仍未写完（请求上限 max_tokens=30000，服务端结束原因 length，
每段约 4092 字符，已续写 N 段）。若结束原因一直是 length，说明服务端把上限压在了这个值上，客户端改不动
```

同时这条也会写进该轮 AI 消息的执行结果（`📏【实测】…`），不会随 toast 消失——下次你可以直接把那行发给我。

## v3.1.5：不再猜——把真实请求抓下来看（max_tokens 到底发了多少 / 服务端是不是 finish_reason=length）

两次推断都被否掉之后，改成直接测量：给酒馆的 `fetch` 装了一层只读旁听（不改请求），把每次 POST `/api/backends/chat-completions/generate` 的 `max_tokens`、`max_completion_tokens`、`stream`、HTTP 状态，以及响应里最后一个 `finish_reason` 记下来，写卡器面板多出一行「上次请求」。

本地实证（预设 300）：

- 传 `custom_api:{max_tokens:30000}` → 线上真实请求 `max_tokens=30000`（`custom_api` 确实被透传，没被丢）；
- 不传 `custom_api`（auto 跟随预设）→ 线上真实请求 `max_tokens=300`（就是预设值）。

也就是说：**参数链路是通的**。你预设 30000 时，真实请求应当就是 30000；如果输出仍停在 4092，几乎只能是服务端/模型把上限压在了那儿——而那会以 `finish_reason: "length"` 的形式出现。

- **按 finish_reason 触发续写**。以前判断"是否被截断"只看语法（未闭合的 `:::`、代码围栏、`<UpdateVariable>` 等）。状态栏这种纯文本被砍在半句时没有任何语法痕迹，续写根本不触发，用户看到的就是"写着写着没了"。现在只要本轮的 `finish_reason` 是 `length`，即使语法完整也判定为截断并自动续写（最多 8 段，拼接口径不变）。
- 面板「上次请求」行会直接写：`max_tokens=X ｜ 流式/非流式 ｜ 结束原因 length（被截断） ｜ 返回 N 字符`，被截断时标红。

**你要做的**：更新后生成一次，然后看面板那行「上次请求」——`max_tokens` 是不是 30000、结束原因是不是 `length`。这两个值一出来，问题就定性了（如果是 30000 + length，就是服务端压上限，客户端只能靠续写补全；如果不是 30000，就是链路上还有别的地方在改它，我按抓到的实际值继续追）。

## v3.1.4：实测上限改为"证据制"（顺手收紧缓存，但**不是** 4092 的真凶）

> 更正：这一版曾把 4092 归因为"缓存里被污染的实测上限"。用户确认自己从未把预设设成 4096/4092，该推断**不成立**。下面的改动本身是必要的卫生措施，但不是病根。

- 实测上限必须带证据：`{cap, rejected, at}`，只有"更大值被服务端拒过、随后降档成功"才采信；没有 `rejected` 的一律不信。
- 旧格式裸数字直接作废（可能是预设污染或换模型后的过期值），90 天过期。
- 面板新增「重置实测上限」，并显示"当前：X（N 天前，被拒 Y 后降档成功）"。

## v3.1.3：auto 不再被预设的小值锁死（"改了还是只能输出 4092"）

3.1.2 把 auto 改成"完全跟随酒馆预设"，前提是假设预设本身够大。真机上你的预设响应长度本来就是 4092/4096，于是 auto 照抄＝输出永远钉在 4092——**看起来像没修，因为参数确实一个字节都没改**。本次把 auto 从"傻跟随"改成三段式：

- **预设偏小就抬到地板**。预设 `openai_max_tokens` < 8192 时，auto 主动把 8192 写进 `custom_api`（不再是照抄预设）；预设本身 ≥ 8192 时才真跟随（不覆盖）。
- **已知实测上限优先于地板**。`learned`（只在"撞过一档、随后降档成功"时才记录）低于目标值时按它收敛，不白撞；预设调回 ≤ learned 后自动恢复跟随。
- **只有"撞过再成功"才算实测上限**。原实现任何首枪成功都会写 `learned`，而 `learned` 又优先，等于把上限永久钉死在"当初随手试到的那个值"——这次加了 `_hadReject` 门禁（流式首枪被拒也算）。
- **阶梯按物理值去重**。0 档（不写 `custom_api`）物理上就等于预设值，折半阶梯里可能与它撞车（预设 4092 → 4096 档 vs 0 档），撞车档位只保留一次，不再对同一上限连开两枪。
- 面板文案改为「自动（不低于 8192）」，提示行会直说"预设 4092 偏小，已自动抬到 8192；模型吃不下会自动降档并记住实测上限"。

> 判断是否真的被模型/中转压住：面板提示里的"实测本模型约 X"就是降档后真正成功的上限。如果 8192 撞完降档仍落在 4092，说明是服务端硬上限，客户端参数改不动——那就只能靠自动续写分段产出（或多轮续写）。

## v3.1.2：默认跟随预设（与 329.59 对齐）+ 流式通道补阶梯 + 提示词减噪

同一份「生成状态栏」任务，扩展版仍会被单次输出上限截断、报错后分多次请求、成果不照提示；329.59 脚本版（跑在 JS-Slash-Runner 里）完全不会。逐层取证后确认是四件事，本次逐项改掉：

- **auto 默认不再拔高上限**。3.1.0 让 auto 至少要求 8192，模型/中转只到 4096/8192 时第一枪就报超限；而 329.59 把 `max_tokens` 平铺在 `generate()` 顶层，被酒馆助手白名单丢掉，实际请求上限＝你预设的 `openai_max_tokens`——它不是"没有上限"，而是"上限就是预设、从不报超限"。现在 `auto` 与 `跟随酒馆预设` 完全等价（不写 `custom_api`），要更大必须显式选手动档位（8192/16384/32768/64000）。面板同步改成「自动（跟随酒馆预设）」，并提示"想写更长内容去酒馆调响应长度"。
- **流式通道补上上限阶梯**。v3.1.1 的阶梯只包住了非流式 `callAI`，而界面默认走 `callAIStream`（`szxq_stream_mode` 默认 `on`）。流式一撞上限就落回 `callAI` 把整套提示词再打一遍——这是"报错后分多次请求"的第二个来源。现在抽出共用执行器 `_cwGenerateWithLadder()`，两条通道共用：流式遇 token 超限时**在同一通道内逐档降档**（非流式拿全文），不再换通道重建提示词；流式分支同样记录 `__cwLastReq` 的 `attempts / capRejected / ok`。
- **插件注入桥降级为"参考信息"**。原文案写"由其它插件提供，必须遵守"，与 `::: upsert script:` 输出协议抢优先级。现在标注「仅作背景参考，与本轮任务无关时忽略；与输出协议冲突时一律以输出协议为准」，并按贴近度排序（`IN_CHAT` 且 depth 小的排前），远处的设定不再抢占注意力。
- **宏规范恢复提及门控**。`SYS_MACRO_SPEC` 实测 6.7K 字符，之前只要「宏」开关打开就每轮硬塞（默认还是开的），把 34K 提示词撑到 41K。现在与 329.59 一致：只有本轮消息真的出现 `{{` / 宏 / `getvar` / `/命令` 时才注入。
- **顺带修掉两个半残通道**：`native` 通道原先只看主窗口/父窗口的 `generateQuietPrompt`（酒馆助手环境下主窗口是 `undefined`），改为经 ST 上下文 `ctx.generateQuietPrompt` 调用，`responseLength` 才真的生效；图片视觉通道此前完全不带 `max_tokens`，现在也套上输出上限。

### 复核修复（v3.1.2 定稿）

- **learned 上限不再被预设值污染**。跟随预设成功时原会写入 `learned`，而它在两条兜底路径（`preferRaw`、`generateRaw`）里优先于档位，等于把 raw 通道砍成预设值（如 300）。现在只有手动档真的降到"不覆盖"才记 learned。
- **auto 撞预设也有降档**。预设本身超过模型能力时（如 64000 对 8192），0 档被拒后按 `[0, 预设/2, 预设/4, …]` 继续降（0 档不写 `custom_api`，物理上已经等于"显式写预设值"，所以不再重复一档），`capRejected` 记录真实预设值。
- **流式失败后进阶梯不再白打一枪**。进入阶梯时按"物理值"跳过与刚失败那次请求等价的档位（0 档按预设值参与比较）；若全部档位都被跳过（预设已是最小档），一枪都不打，直接把原始上限错误抛回上层，诊断也如实记成 `generate(stream)`。
- **预设远超模型能力时直接用实测上限**。`learned` 已证明预设过大时，流式首枪与阶梯都从 learned 起，不再每轮从预设顶格重撞整条阶梯；预设调回 ≤ learned 即恢复"真跟随预设"（`effective`/面板提示同步显示 learned，不再写着预设值却实际发 learned）。
- 流式通道诊断补齐 `ok / capReq`；面板下拉去掉与 `auto` 等价的重复「跟随酒馆预设」项（旧 `szxq_output_tokens='follow'` 仍兼容）。

## v3.1.1：输出上限自适应（不再每次先撞墙）+ 禁止报错后多通道级联

真实使用反馈：同一条状态栏任务，「扩展版」常被单次输出上限截断并多次请求，「329.59 脚本版」不会。排查结论不是"某个参数写错"，而是三件事叠在一起：

- **上限设得比模型能吃的大**。写卡器要求 8192/16384，而模型或中转只管到 4096/8192 时，第一枪必然报 `max_tokens` 超限；旧逻辑报错后**换通道把整套提示词重发一遍**（`generate → generateQuietPrompt → TavernHelper.generate → generateRaw → triggerSlash`），于是一次需求打出 3~5 个请求，每个通道拼装方式不同，产出自然"不照提示"。
- **上限被服务端静默压住时不会发现**。有的预设/中转会把 `max_tokens` 改回预设值，请求不报错、输出却总在同一个长度被砍；旧逻辑只会一轮轮续写（每轮撞同一个墙）。
- **续写轮数与真实上限无关**。旧逻辑只要"没闭合"就续，最多 8 段，费额度且接缝处语义漂移。

现在：

- **上限阶梯**：`16384 → 8192 → 4096 → 2048 → 跟随预设`，只在**同一通道、同一条提示词**内降档重试，绝不换通道重建提示词；成功后把"这个模型真正吃得住的上限"记到 `szxq_model_out_cap`，`auto` 模式下次直接用这个值，不再每轮先撞一次错。手动选档位则完全按你选的值来（显式选择优先）。
- **服务端砍断识别**：续写连续两段新增长度几乎完全一致（≈同一个固定长度）时，判定"真上限被压住"，立刻停止续写、明示「服务端砍在约 N tokens（设定值没生效）」，并自动把后续请求切到 `generateRaw`（raw 不套酒馆预设，`max_tokens` 不会被预设归一化覆盖，从根上绕开这道墙）。手动改一次「单次输出上限」即可清掉这个状态重新探测。
- **禁止多通道级联**：主通道是 API 层失败（4xx/5xx/超时/网络）时，只再给一次 `generateRaw`，不再依次试 `generateQuietPrompt / TavernHelper.generate / triggerSlash`——少打 2~3 个白花钱的请求，也避免两份不一致的产出互相污染。
- **诊断可视化**：`window.__cwLastReq` 记录每轮真正发出的通道、请求上限、实际用的上限、尝试次数、提示词字符数、返回字符数；`window.__cwLastTruncation` 追加 `providerCap` 与本次请求快照。面板「单次输出上限」提示行会显示「实测本模型约 N（超了会自动降档并记住）」。

## v3.1.0：单次输出上限（4096 锁死）+ 插件注入桥（写卡器里用不了其它插件）

- **「单次输出被锁在 4096」——真根因修复**：旧代码把 `temperature / top_p / max_tokens:64000` 平铺进 `generate()/generateRaw()` 的参数对象，但酒馆助手（JS-Slash-Runner）的 `GenerateConfig` **不认这些顶层字段**（只认 `custom_api / overrides / tools / json_schema` 等白名单），所以 64000 从未生效——实际生效的永远是酒馆当前预设的 `chatCompletionSettings.openai_max_tokens`。于是大脚本/长条目一次写不完 → 被截断 → IDE 式续写每轮再切 4096 一段 → 调用次数暴增（费额度）、续写处语义漂移（幻觉、内容对不上）。
  现在的唯一构造点 `_cwBuildGenParams()` 把上限塞进 `custom_api.max_tokens`（酒馆助手唯一会读它的地方，且不写 `apiurl/key` 时「用当前 ST 源 + 只覆盖参数」，不影响你的 API 配置）；`callAI` 与 `callAIStream` 共用它，不存在第二份参数。
- **输出上限可配、可诊断**：「发送内容 → 生成设置」新增「单次输出上限」：自动（不低于 8192，默认）/ 跟随酒馆预设 / 8192 / 16384 / 32768 / 64000，并实时显示「实际生效 N tokens（酒馆预设 M）」，预设偏低时直接提示会被截断。
- **超限自动降级**：模型/中转报 `max_tokens` 超限时，自动去掉覆盖值、退回「跟随酒馆预设」重试同一通道一次，不会连锁失败；诊断记在 `window.__cwTokenCapRejected`。
- **截断明示**：本轮被上限切过时，AI 消息尾部与下轮提示里都会写「当前单次输出上限 N tokens + 酒馆预设 M + 建议提到 16384 以上」，并弹提示；`window.__cwLastTruncation` 留存诊断。同时新增「未闭合 `<UpdateVariable>/<JSONPatch>/<Analysis>/<StatusPlaceHolderImpl>` 也算截断」——这类变量块常常没有围栏也没有 `:::`，旧逻辑漏判会把变量更新静默丢掉，看起来就像幻觉；兜底闭合改为补配对结束标签。
- **「写卡器里用不了其它插件」——插件注入桥**：真根因是写卡器走「直连生成」（自拼 prompt → `/api/backends/chat-completions/generate`），绕开了酒馆 `Generate` 管线，插件用 `setExtensionPrompt()` 注入的内容（`ctx.extensionPrompts`）永远进不了写卡器的提示词——卢克之光这类靠注入防路由/OOC 指令的插件在写卡器里等于隐身。
  现在直连前会收集 `extensionPrompts` 里所有非写卡器自身的注入，明示拼到本轮 user 消息末尾（附「不得改变 `::: ` 操作块交付格式」的约束），并在面板里列出「已接入 N 条：key(字数)」；不想用可一键关闭。
- **生成通道可选**：「生成通道」下拉在「直连（默认，不带聊天上下文、可流式）」与「酒馆原生管线（`generateQuietPrompt`，插件 `setExtensionPrompt` 与 `CHAT_COMPLETION_SETTINGS_READY / GENERATE_AFTER_DATA` 请求体钩子全部生效，但会带上当前聊天上下文、不走流式）」之间切换；原生管线同时用 `responseLength` 把输出上限交给 ST 的 `TempResponseLength`（临时改写、结束自动还原，不动你的酒馆设置）。

## v3.0.14：门禁误判 / 状态栏像管理器 / 预览分页 / 搜索划到底部

- **步骤门禁误判**：步骤描述用中文字段标签（“名称、世界观描述、性格、场景、对话范例”）时不再被当成“条目步骤”，AI 不会再被打回后被迫新建 `<设定>名称` 这类垃圾条目；`_TOP_FIELD_NAME_RE` 同步识别中文标签。
- **状态栏总生成成"角色卡管理器/构建器"——根因修复（提示词已还原为原版）**：真实会话里 AI 输出的是完整的「SillyTavern 角色卡构建器」网页（`buildCardV2/createCharPNG/导出V2`），且被当作 `[美化]MVU状态栏` 落盘。两处代码缺口：① `_bigTask` 关键词不含"做MVU/检查一遍然后做MVU"→ 只注入精简版规范（对第8条零信息）→ 现在用户提到"状态栏"或卡里已有 MVU 资产但缺第8条时直接给完整规范；② 状态栏 HTML 没有任何读变量入口时原来只记 🚨 仍落盘 → 现在 `::: upsert regex:` 新建/整份覆盖时直接拒收并把标准写法回给 AI（行级小改动不拦）。
- **预览世界书分页**：条目列表顶部/底部各一个分页器，每页 10 / 25 / 50 / 100 / 500 / 1000 条可选，支持上一页/下一页/跳页；切换筛选、分组、排序后回到第 1 页。
- **搜索框不打断输入法、不再划到底部**：根因是每次重渲染重建所有 `<details open>`，浏览器补发 `toggle` 事件，“展开条目自动滚入视口”的逻辑把最靠下的展开条目依次滚进来，表现为“每输一个字都划到底部”。现在重渲染后 400ms 内的 `toggle` 一律忽略；同时搜索输入 180ms 防抖、输入法组合期间不重渲染、重渲染后用 `focus({preventScroll:true})` 恢复焦点并回设滚动位置。

## v3.0.13：导出正则格式 / mes_example / HTML 提取器 / 状态栏 MVU 校验 / 步骤门禁

- 导出卡 `data.extensions.regex_scripts` 改为酒馆原生 camelCase `RegexScript`（无名正则不再导出），`_convertRegexScript`（snake_case）只用于写入酒馆路径；`mes_example` 补齐到导出卡。
- 状态栏 / 前端正则的 HTML 提取器先剥离 `::: upsert script:/regex:` 操作块，正文美化提取器只接受含 `getMessageData / extractContent / renderPage` 的块；状态栏正则完整 HTML 缺 MVU 特征（`getAllVariables / getVariables / stat_data / populateCharacterData / Mvu.events / waitGlobalInitialized`）记 🚨。
- 步骤门禁：顶层字段步骤与条目步骤分开判定，名单缺失打回时提示用 `::: rename` 改名而非新建重复条目。

## v3.0.11：世界书开关 + 世界书名 + 历史清理

- 世界书写入改为原生优先：`getWorldbook / createWorldbook / updateWorldbookWith / createWorldbookEntries / deleteWorldbookEntries` 在宿主提供时全部走原生，不再被反向守卫跳过。
- REST 兜底补齐字段转换：助手格式 `enabled` → 酒馆 `disable`，并转换 `key / position / role / recursion / effect` 等字段；即使原生缺失也不会写出“全部启用”的坏世界书。
- `[InitVar]初始变量`、`[mvu_update]变量输出格式强调` 落盘 `disable:true`；其余 MVU 条目 `disable:false`，与 329.59 模板一致。
- 「更多 → 世界书 → 书名」新增显式覆盖：留空跟随角色卡名，手填后写入酒馆与 `character_book.name` 均使用该书名；新卡/导入会清空覆盖。
- 删除历史 v2 模块（`agent.js / kernel.js / mvu.js / ops.js / prompt.js / resources.js / store.js`）及其测试；`src/st.js` 与 `src/compat/tavern-helper.js` 为当前唯一宿主桥。

## v3.0.10：原版 Agent 恢复 + 真实酒馆写入

- `src/v329/cardwriter.js` 保留 329.59 原脚本正文，六个资产函数（脚本 / 正则 / 世界书条目 / 删除 / 字段 / 重命名）逐字恢复原版逻辑，不再经过简化桥接。
- Agent 编辑能力与原版一致：`_action: read/search/replace/delete/insert/insert_before/append`，用 `find:` 逐字原文 + `replace:` 在单个文件任意位置改；保留 `_version` 版本 CAS、语法体检、编辑回显、回滚与观察账本。原版已停用行号替换，行号仅用于阅读。
- 唯一运行时补丁是 `_tavern()`：SillyTavern 1.19 把 `characters/getCharacters/unshallowCharacter/loadWorldInfo` 放在 `getContext()` 里，原版直读 `SillyTavern.characters` 会失败；改为先查全局再委托 `getContext()`，不改 `saveCharacter` 业务。
- 真实写入已修复：新建角色卡、世界书、条目、脚本、正则均可落盘；世界书会绑定到角色卡 `data.extensions.world`。
- 3.0.10 首存绑定：写入流程不再调用 `selectCharacterById` 打开新卡聊天（无聊天文件会 500 且 Promise 可能不 resolve），改为按角色名直接 `POST /api/characters/merge-attributes` 写 `data.extensions.world`；首存即绑定。
- `src/bridge.js` 已删除；`index.js` 只加载兼容层和原脚本。

## v2.18.0：329.59 前端复刻 + 真 Agent 写卡

- 前端不再使用自建 `.cw-*` 近似壳层：顶栏、三栏主区、发送面板、composer、预览、更多菜单与存档列表均按 329.59 原版 DOM/CSS 落地。
- 悬浮图标层级高于全屏面板；去掉右上角关闭按钮，点图标开关面板，长按出「我的存档 / 返回上次 / 新卡创作 / 隐藏图标」。
- 打开即恢复最近一份有内容的存档，没有内容才开新卡；存档列表从标题或「更多 → 我的存档」进入。
- Agent 操作块不再当成正文展示：气泡只渲染 prose，`::: upsert` 操作折叠为类型芯片与原始块，底部保留逐轮运行轨迹。

## v2.17.0：真 Agent 写卡闭环

**不是"让模型一次吐完"，而是每一轮都验证它到底做成了没有。**

- **步骤断言**：从计划步骤里解析「生成 3 条 / 覆盖 A、B、C / name 改成 X / 标题加上 Y」等可核验条件，不靠模型自述。
- **步骤门禁**：每轮写入前后各拍一次资源快照（世界书条目、脚本、正则、卡字段），对比新增/变更/占位/语法/数量/名单，未达成就不是完成；连续 3 次不过才标记 blocked 并跳过，避免死循环。
- **自动修正轮**：模型写「### 完成」但核验没过时，不结束会话；系统按语法 / 定位 / 占位 / 数量 / HTML 分组回传失败项，最多自动修 2 轮，只让它改坏的那几处。
- **先读后改**：行级 replace / insert / delete 必须先 `read`，没读过直接拒绝；read 回显 `_version` + `_stamp`（长度@哈希），同版本但内容被改也会报冲突。
- **原文片段定位**：除了 `_lines`，支持 `find:` 逐字片段 → 精确 / 去缩进 / 首行模糊三级定位；未命中时回传最接近的 3 行候选。
- **编辑回显**：每次行级改完回 ±2 行带行号结果，模型下一轮不用盲改。
- **括号体检**：脚本语法失败时同时给出 `{} / () / []` 净差，便于小范围修。
- **确定性压缩**：历史超过阈值（默认 24000 字）时，把早期消息压成「要点 + 目标 + 待办 + 当前计划步骤 + 卡名」检查点，保留最近 8 条，不额外调模型。
- **逐轮账本**：每轮提示词 token、操作数、失败数、耗时写入 session；输入区显示 `≈x.xkT`，菜单可导出 Markdown 复盘。
- **界面补完**：消息「宽读」、对话字号 0.85–1.35 缩放、计划步骤状态（○◐✓⚠）与门禁结果直接显示在轨迹卡。

## v2.16.0：v329.59 界面与交互深度还原

- 真 Agent 写卡：保留 `read / search / plan / todo / goal / ask / upsert / replace / insert / append / delete` 工具协议，按「读取现状 → 执行写入 → 回灌观察 → 自检/修复 → 完成」多轮运行；不走一次性 JSON。
- 每条消息保留生成前的卡片快照：「撤回 / 重试」不只删对话，还会恢复该消息对应的角色字段、世界书草稿、脚本、正则、变量、计划和目标状态。
- 对话区按 v329.59 去掉头像，补上气泡点按涟漪、长按阅读宽度、「修改 / 复制 / 撤回 / 重试」胶囊操作条和长消息折叠。
- 补上原版思维链折叠行：连接配置返回 `reasoning` 增量时实时展开，生成完成后折叠为「已思考」；没有推理通道时自动隐藏。
- 移动端三页签真正落地为「发送内容 / 对话 / 预览」，支持跟手横滑、顶部进度条和软键盘安全区；桌面端继续用三栏工作台。
- 恢复深色/浅色主题、输入历史、`Ctrl/⌘ + Enter` 发送、`Ctrl/⌘ + S` 写入、`?` 快捷键面板、快捷指令条、附件芯片和代码块复制。
- 预览字段可直接点击编辑；角色卡字段、资产正文和本轮变更仍在同一面板核对。
- 长按悬浮入口的淡紫快捷面板、存档列表电子脉冲长按、左滑删除、拖动/吸附/滚轮缩放保持原脚本交互。

## v2.10.4：写回原卡 + MVU 固定层预检

- 「执行写入」不再每次新建卡：会话里已有 `avatar`，或当前角色名与草稿同名时，改走 `/api/characters/merge-attributes` 更新原卡；只有找不到对应卡才 `create`。
- 更新原卡时按 `name` / `scriptName` 合并已有 `tavern_helper.scripts` 与 `regex_scripts`，不会用当前草稿把旧脚本、旧正则冲掉；同时把世界书绑定写回卡上。
- 新卡优先用自己的卡名当世界书名：当前聊天还停在旧卡时，不会把新卡的 MVU 条目写进旧卡绑定的世界书。
- 用户一提交含 MVU 的需求，先自动补齐 6 条世界书、6 条固定正则、`[InitVar]变量结构` 脚本，再让 Agent 只补初始变量、更新规则和状态栏；不再从“读不到资产”开始空转。
- MVU 固定正则强制写进角色卡：旧存档里如果选了「全局正则」，会先把固定条迁回卡内再补缺，避免全局和卡内各一份、预览读不到。
- 若当前停在旧卡、这轮明确要新建卡，MVU 预检会等草稿定名后再铺，避免写错世界书。
- 预览的资源浏览器继续直接展示世界书条目、脚本、正则正文；修完 MVU 后可以立刻核对条数与内容。

## v2.10.3：界面按原写卡器脚本重做（浮窗，不是全屏）

- **顶栏复刻**：金色闪电品牌、版本徽标、`· Agent`、保存状态、阶段胶囊，右侧「设置 / 存档 / 楼层 / 新卡 / 关闭 / 执行写入」按原脚本排布；「执行写入」直接复用建卡链路。
- **图标全套**：改用原脚本同一套 SVG 线性图标（viewBox 24、stroke 1.8），覆盖顶栏、页签、输入区、预览操作、轨迹标题。
- **对话区复刻**：28px 头像、用户右侧浅金气泡、助手无边框阅读流、流式打字点、消息淡入、AGENT 轨迹卡。
- **输入区复刻**：圆角 composer、聚焦金色光晕、附件按钮、Ctrl+Enter 提示、圆形发送键；生成中发送键变为停止方块。
- **移动端页签**：≤1080px 收成「对话 / 内容 / 预览」三页签，带滑动指示块；≤760px 面板保留 8px 外边距，不铺满屏幕。
- **预览操作图标化**：建卡、导出、导入、MVU、正则体检、设头像全部补图标，移动端三列排布不折行。

## v2.10.2：预览能直接看正文，脚本不再被代码围栏卡死

- **资源正文浏览器**：预览页新增「资源内容」分组，世界书条目、脚本、正则都能展开看到完整正文，带条目顺序、启用/禁用、关键词、正则位置等元信息，并支持一键复制正文。
- **脚本围栏清洗**：模型把脚本包进 ```javascript 代码块时，入库前自动拆掉首尾围栏再校验，避免 `Invalid or unexpected token`；`import` / `export` 仍按模块脚本放行。
- **MVU 资产可见**：点「MVU 八件套」后，6 条世界书、1 个脚本草稿、6 条卡内正则会立刻出现在资源浏览器里，不用再猜有没有生成。
- **移动端适配**：390px 宽度下分组折叠、正文长按滚动、复制按钮和吸底操作栏都不互相遮挡。

## v2.10 修复：Agent 生成半天却没写进去

这版专门处理「点发送后转很久、卡上什么都没变」：

- **整卡一个操作块**：`::: upsert character:角色名` 下面直接跟 `name / description / personality / scenario / first_mes / mes_example / tags`，一轮就能把卡写完；不再要求一个字段一轮。
- **解析器放宽**：全角冒号 `：`、中文动作 `创建/更新/添加`、中文类型 `角色/世界书/正则/脚本`、省略 action、`content` 后不带缩进、YAML `|` / `|-`、`### 完成` 截断正文，都能认。
- **空转熔断**：连续两轮解析不到操作块就停，不再把 `maxSteps` 跑满；流式返回空正文会自动改走整段生成重试。
- **生成链路不再依赖当前聊天**：优先用连接配置非流式（和流式同一套 profile），再退 `generateRaw()`，最后才 `generateQuietPrompt()`；没开角色卡也能写。
- **流式 150 秒超时**：超时直接中止并提示，不会无限转圈。
- **写完自动切预览**：本轮只要有成功写入，收工后自动跳到「预览」，不用自己找。

## 安装

**酒馆内安装**

扩展 → Install Extension → 粘贴 `https://github.com/Neohero521/sillytavern-card-writer` → 刷新页面。

**手动**

```bash
git clone https://github.com/Neohero521/sillytavern-card-writer.git \
  "<SillyTavern>/public/scripts/extensions/third-party/sillytavern-card-writer"
```

刷新后页面右下角出现写卡器圆形入口。

## 它和旧单文件版的区别

旧版是「酒馆助手脚本」：跑在隐藏 iframe 里，靠 `window.parent` 桥接、自带 mini jQuery、自己注入样式、自己维护 localStorage + IndexedDB 存档。搬成扩展后这些东西全部去掉，改成酒馆原生接口：

| 事项 | 旧脚本做法 | v2 扩展做法 |
| --- | --- | --- |
| 运行环境 | 沙箱 iframe + 父窗口探测 | 酒馆同一页面，直接用 `SillyTavern.getContext()` |
| 生成 | 自己拼 fetch / 多级兜底 / TavernHelper 桥 | 连接配置非流式 → `ctx.generateRaw()` → `generateQuietPrompt()` |
| 世界书 | 写进卡数据或自建副本 | `/api/worldinfo/get` → 改 → `/api/worldinfo/edit` |
| 正则 | 自建格式再转换 | 默认写角色卡 `data.extensions.regex_scripts`（随卡走），显式切全局才写 `extensionSettings.regex` |
| 角色卡 | 手搓 PNG / JSON 导入 | 直连 `/api/characters/create`（multipart，自动刷新角色列表），失败退导出 JSON |
| 样式 | `teleportStyle` 注入 head | 扩展自带 `style.css`，吃酒馆主题变量 |
| 配置 | 自维护 localStorage 键 | `extensionSettings.cardWriter`，随酒馆设置保存 |
| 大存档 | 塞 localStorage | IndexedDB `card_writer_v2` |

## 移动端

窄屏（手机 / 竖屏平板）下面板直接全屏，顶部多一条「对话 / 内容 / 预览」tab 条：

- 悬浮球 42px，贴右下角，避让手机底部操作条（`env(safe-area-inset-bottom)`）
- 窗口缩放或横竖屏切换时坐标自动夹回视口，不会飘到屏幕外
- 三个 tab 单列显示，不再并排挤成一条线

## Agent 内核（v2.5）

不是「一次生成一堆 JSON」，而是按 DSH 那类 Agent 跑法：每步都能读现状、改一处、自检、回滚。

**工具清单**

```
::: read script:状态栏
_lines: 12-40

::: replace script:状态栏
_version: 3
_lines: 12-20
content: |
  替换这几行

::: insert script:状态栏
_version: 3
_lines: 20
_position: after

::: delete script:状态栏
_version: 3
_lines: 30-34

::: append script:状态栏
content: |
  接在末尾
```

- **版本 CAS**：每次写入版本 +1，read 会回 `_version`；改已有内容不报版本、或版本对不上，直接「版本冲突」，逼模型重新读，避免拿陈旧内容整段覆盖
- **行级编辑**：`_lines: a-b` 只动那几行，append/insert 不改别处
- **语法体检**：脚本先剥离 `import/export` 再 `new Function()` 过一遍（允许 MVU zod 模块）、正则 `new RegExp()` 过一遍，不过就当场退回，不落进脚本库/正则扩展
- **重复提醒**：同一操作连续第 3/5/8 次会在执行结果里警告，第 8 次直接跳过
- **计划/待办**：`::: plan:` 一行一步，`::: todo:步骤名` + `_status: doing|done`，右栏实时显示
- **向用户提问**：`::: ask:问题` + `_options: A|B`，Agent 停下等你点选项，点完继续跑
- **楼层快照**：每轮结束自动存一层（最多 12 层），点「楼层」回到当时，不用整份存档回滚

## 只读工具与目标

模型不能只靠记忆改东西，所以给了三件工具：

```
::: read script:状态栏
_lines: 12-40

::: search script:_
_search: getAllVariables

::: upsert goal:写完整卡
_action: create_goal
_objective: 把这张卡写到能直接开聊
_max_rounds: 8
```

- `read` 支持 `script` / `regex` / `worldinfo` / `character`，带行号，一次最多 60 行，超出会提示下一段从哪行继续
- `search` 跨草稿 + 脚本库 + 正则 + 世界书扫关键词，回显资产名、行号和命中行（上限 30 条）
- `goal` 是持久目标：`create_goal` / `get_goal` / `update_goal`（complete、pause、resume、edit、block、clear），轮次随每次生成累加，目标状态会回灌进下一轮提示词

## 怎么用

1. 点右下角悬浮图标打开面板
2. 左边「发送内容」是这轮发给模型的提示词清单，逐项可关，底部能看组装后的全文
3. 中间直接说需求，例如：`做一个冷面药剂师女主，带三条世界观条目和一条隐藏思考的正则`
4. Agent 自己循环：写计划 → 交 `::: 操作块` → 系统执行 → 执行结果回灌 → 接着改，最多 `maxSteps` 轮
5. 右边「预览」实时显示卡字段、资源概况、本轮变更；不满意点「回滚本轮」整体撤回
6. 满意了点「建卡进酒馆」直接进角色列表，或「导出 JSON / 导出 PNG」
7. 中途想换张卡：点「新卡」开新草稿，旧草稿自动留在存档；点「存档」展开本地草稿列表，可随时切回或删掉

## 交付协议

模型只能输出文本，所以约定用 `:::` 操作块当工具调用：

```
::: upsert character:描述
content: |
  正文

::: upsert worldinfo:世界规则
keys: 魔法, 元素
position: before_char
constant: false
content: |
  条目正文

::: upsert regex:隐藏思考
find: <think[\s\S]*?</think>
replace:
flags: g
placement: ai

::: upsert script:浮窗前端
content: |
  脚本正文

::: delete worldinfo:旧条目
```

解析器对缩进、块取值（`|`）、中文字段名（正文/查找/替换/位置…）都做了兼容；缺字段、类型不认识会在执行结果里明确报错，模型下一轮自己修。

## 目录

```
manifest.json          酒馆扩展清单
index.js               入口：加载模块、单实例保护
src/v329/cardwriter.js   329.59 原脚本正文（唯一前端与 Agent 内核）
src/compat/tavern-helper.js  真实宿主代理：TavernHelper / getContext / 世界书 REST 兜底 / 生成兜底
src/st.js                宿主 REST、事件与生成工具（兼容层依赖）
```

## 存档槽位

每份草稿是一个槽位，存在 IndexedDB（`card_writer_v2` / `sessions`），同页面刷新不会丢：

- 每次执行、点「新卡」、切槽位都会落盘，槽位名取草稿里的卡名
- 「存档」下拉按最近修改排序，显示条数与时间，点条目即切过去
- 切槽位前会先存当前槽位，来回切不会串内容
- 删除当前槽位会自动落到剩下的最近一份，没有就开空白槽

## 卡导入导出

- **导入 JSON 卡**：客户端解析 `chara_card_v2` / V1 / 裸 data，直接替换当前草稿，可接着改；兼容 `creator_notes`、`ch_name` 等字段回退
- **导入 PNG 卡**：走酒馆原生 `POST /api/characters/import`（FormData `avatar` + `file_type=png`）进角色列表；同时自己解 PNG 的 `tEXt`/`iTXt` 块，读 `ccv3`（优先）或 `chara` 的 base64 卡数据，UTF-8 解码后直接灌进草稿
- **导出 JSON**：`chara_card_v2` 结构，直接可导入
- **导出 PNG**：`POST /api/characters/export`（`{name, format:'png'}`）拿回 blob 下载，卡必须先「建卡进酒馆」

## 流式输出

设置里勾上「流式输出」（默认开）后，生成走连接配置的流式接口：

- 取 `SillyTavern.getContext().ConnectionManagerRequestService`，挑已选或第一个受支持的连接配置
- `sendRequest(profileId, prompt, 4096, {stream:true, extractData:false})` 返回生成器工厂，逐块 `yield {text}`（累计文本），扩展换算成增量打字
- 对话区出现带光标的实时气泡，状态栏显示第几轮；点「停止」用 `AbortController` 直接掐断
- 连接配置没装、被禁用、没有可用档案，或流中途报错 → 自动退回 `generateQuietPrompt` 整段生成，不打断任务

## 脚本写入（酒馆助手脚本库）

选上 `::: upsert script:` 时，不再只存草稿：

- 检测 `window.TavernHelper`，用 `getScriptTrees({type})` / `updateScriptTreesWith(fn,{type})` 写进 JS-Slash-Runner 的脚本树
- 写的是真实 Script 结构：`{type:'script', enabled, name, id, content, info, button:{enabled, buttons}, data, export_with}`
- 写入范围在扩展设置里选：角色脚本 / 预设脚本 / 全局脚本
- 同名脚本是覆盖（保留原 id），不新建；`::: delete script:` 会连脚本库一起删
- 每次写入前快照整棵脚本树，回滚本轮用 `replaceScriptTrees` 还原；没装酒馆助手时退回旧行为（只存草稿并随卡交付）

## 头像

- **头像提示词**：勾上「头像提示词」段后，模型交 `::: upsert avatar:头像提示词`，内容存进草稿 `avatar_prompt`，预览区单独一栏展示，可一键复制去喂生图模型；导出 JSON 时带在 `data.extensions.cw_avatar_prompt`
- **设头像**：选一张本地图（png/jpg/webp），走原生 `POST /api/characters/edit-avatar`（FormData `avatar` + `avatar_url: <卡名>.png`），直接换掉当前角色头像；角色必须已经在酒馆里

## 变更集与回滚

每次写入都带一条 undo：世界书回滚恢复原条目（新增的删掉），正则回滚恢复原脚本或删除新增，卡字段回滚恢复旧值。整轮结束点「回滚本轮」按倒序撤回，避免模型一次跑偏毁掉攒好的卡。

## 已知边界

- 角色卡建卡依赖 `createOrEditCharacter`；部分酒馆分支没有这个全局函数，会退到 REST，再不行就给导出 JSON 自己导入
- 脚本目前存进会话草稿并随卡交付；装了酒馆助手时才会尝试同步脚本库
- 世界书写入后，酒馆里已打开的条目编辑器要刷新一次才能看到
- 流式依赖 Connection Manager 的连接档案，用它的预设而不是当前聊天预设；不想用就在设置里关掉
- 选上「MVU 变量」段时，模型只交 `::: upsert vars:` 清单与状态栏脚本，变量是否真被 MVU 接管取决于酒馆里装的 MVU 框架版本

### MVU 八件套是怎么落的

点「MVU 八件套」不是只写提示词，而是把这些东西一次补齐，并且保证建卡后随卡走：

- **6 条世界书**：`[InitVar]初始变量`、`[mvu_update]变量更新规则`、`变量列表`、`[mvu_update]变量输出格式`、`[mvu_update]变量输出格式强调`、`<状态栏>占位符提醒`，写进当前绑定/即将绑定的那本世界书，先点 MVU 后建卡也不会丢
- **1 个变量结构脚本**：`[InitVar]变量结构`，zod 4 `registerMvuSchema` 模块脚本；已有同名或内容含 `registerMvuSchema/z.object` 的脚本时保留原稿，不覆盖
- **6 条卡内正则**：不再写酒馆全局正则，写进角色扩展 `regex_scripts`，并把角色加入 `character_allowed_regex` 白名单；旧版留在全局的同名固定条会自动迁进卡内
- **建卡时嵌入**：`extensions.regex_scripts` 与 `extensions.tavern_helper.scripts` 同时进 `json_data`，角色卡导入/导出都带着，不依赖当前聊天
- **已有条目不覆盖**：世界书同名且正文非空的条目保留，只补缺的

## License

MIT © Neohero521
