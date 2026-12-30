# 我的写卡器 · SillyTavern 扩展（v3）

写在酒馆里的 AI 写卡 Agent：一句需求进去，角色卡字段、世界书条目、正则、脚本各自落到酒馆真正的位置。

> **English summary**
>
> **My Card Writer** is an AI character-card authoring extension for [SillyTavern](https://docs.sillytavern.app/): describe the character in natural language, and it writes card fields, world-info entries, regex scripts and embedded scripts directly into SillyTavern.
>
> - **Requirements:** SillyTavern **≥ 1.17.0** (lifecycle hooks; verified on 1.19.1). The runtime has no external npm dependencies; Node.js is only needed for the optional test/toolchain (`npm test`).
> - **Install:** in SillyTavern open **Extensions → Install Extension**, paste `https://github.com/Neohero521/sillytavern-card-writer`, and refresh the page.
> - **License:** MIT. **Issues:** <https://github.com/Neohero521/sillytavern-card-writer/issues>
> - The full README is available in **[English](README.en.md)**; this Chinese README remains the primary documentation. This extension must be installed in a SillyTavern instance protected by access control — see [部署前提与安全边界](#部署前提与安全边界).

> 版本 **3.2.8**：**修掉一条数据丢失级缺陷**——把世界书条目从「触发」改成「常驻」，以前写盘时会多出一条「除常驻/触发外完全一样」的重复条目，接着让 AI 自检时两条被一起删光、一条不留。现在状态切换一律原地改（uid → 内部 id → 归一名称逐级定位，命中只改 constant/position/depth，条目数不变）；定位不到时若已有同名条目就报「疑似同名不同源」交给人确认、不自动新建；同名多条时删除操作拒绝执行，必须点名 uid / 唯一保留者；每次写盘后回读世界书核对条目总数（状态切换必须 n→n），不一致立刻回滚并点名异常条目；自检只出报告、不改结构。详见 [`docs/FIXES-3.2.8.md`](docs/FIXES-3.2.8.md)。
>
> 版本 **3.2.7**：**全仓不截断**。凡是会进入模型请求体的内容——附件正文、整本粘贴的文本、聊天历史与前文、世界书条目、人物设定与示例对话、参考卡、记忆与摘要，以及任何拼进提示词的字段——一律原样全文送入；本地不再有「超过 N 字就砍掉」的代码。界面上的省略只留在显示层（折叠条、文件名 chip），可以点开、不写回存档、不影响提示词；原来的「内容过长已截断 / 仅预览前 20000 字」改成如实回报载入字数（「已载入全文 N 字（约 N 章/节）」）；上下文真的不够时由后端按真实原因报错，不再先悄悄裁剪。逐条清单与各通道字数对账表见 [`docs/FIXES-3.2.7.md`](docs/FIXES-3.2.7.md)。3.2.6 的「只有 ```yaml 不折叠」行为不变。
>
> 版本 **3.2.6**：只有 AI 回复里的 ```yaml 变量块不再折叠——它直接平铺渲染，连折叠条都不出现、页面上不存在任何能折叠它的节点。```json / ```javascript / ```html / 无语言标记的代码块恢复 3.1.66 的原行为：默认折叠成一条带标签的标题栏（点一下展开、再点收起），折叠态只存内存 `cpSectionStates`、不落 localStorage，所以刷新或重渲染一定回到默认折叠、不会被记忆成「展开」。3.1.44 的「默认展开正文时正文不渲染折叠条」与「默认展开正文」开关行为不变。（3.2.5 曾把非 yaml 代码块也改成默认展开，属过度改动，3.2.6 已撤回。）
>
> > 版本 **3.2.4（模块化插件版）**：把 3.1.66 那个 49524 行的单闭包脚本（`src/v329/cardwriter.js`）整体重写成真正的 SillyTavern 扩展形态——`manifest.json` + 薄入口 `index.js`（只做扩展基址解析、缓存戳、重入保护，然后装宿主兼容层并 `import src/main.js`）+ `src/` 下 103 个 ES 模块（core / harness / ui / worldbook / ai / prompts / edit / mvu / st / templates / styles / render / profile，编辑器另拆 13 个 part）。功能面与 3.1.66 一对一，没有删减也没有新增玩法，改的只是组织方式：模块级纯函数与常量原样 `export`（唯一改动是补 `export` 关键字，import 由工具按作用域解析生成），20 个模块级可变量收进 `S`（`src/core/state.js`），`openEditor` 那个 21180 行 try 块里的 436 个局部量收进每次打开新建的 `E`，块内 312 个 function 声明改为「声明相」`defs(E)`（等价函数提升）、其余语句按原顺序切成 13 个 `run(E)` 依次 await，外层 `try/catch/finally` 原样复刻。等价性由工具链守门：`node tools/verify.mjs` 以 3.1.66 基线做未绑定标识符回环比对（当前 0 回归），`node tools/equiv.mjs` 做 AST 指纹比对（标识符 89316 对 89316、字面量 28313 对 28313、S/E 前缀 0 越界、注释丢失 0 条、try/catch/finally/return/throw 结构计数全等），`node tools/smoke.mjs` 在 jsdom 里装出酒馆页面、装配整棵模块树、注册 `window.__cwV329`、调 `entry()`、打开编辑器并挂上 iframe（7 个步骤断言全部通过）。`npm test` 跑的就是这三关加结构测试。架构说明见 `docs/ARCHITECTURE-3.2.md`。
>
> **版本真源**：只有 `package.json` 的 `version`。运行时版本位置（`manifest.json`、`index.js` 的版本兜底、`src/core/meta.js` 的 `CW_EXT_VERSION`）由 `npm test` 中的 `tests/plugin-port.test.mjs` 断言与 `package.json` 逐字一致；`README.md`、`docs/ARCHITECTURE-3.2.md` 与 `tools/split.mjs` 的 `BUILD_VERSION` 同样由 `tests/plugin-port.test.mjs` 断言（前两者要求「包含当前版本」，`BUILD_VERSION` 要求逐字相等）；同一条测试还会扫描 `src/**` 里所有 jsDelivr `gh/` 引用，未锁 commit 直接失败（审计 D1/C4）。
>
> 版本 **3.2.3 的清残留清单**：世界书**条目级**三方合并（按 uid 指纹、冲突点名报错）、REST 兜底补上**头像二进制替换**与写后角色重载、四个裸 localStorage 键迁到 `cw_` 前缀（失败回退不丢存档）、**真实 JSR 4.12.2 共存**真机验证 + 探测对账、生成物移出索引、新增 `README.en.md` 与 manifest 英文字段。逐条「问题 → 修法 → 证据」见 [`docs/FIXES-3.2.3.md`](docs/FIXES-3.2.3.md)。
>
> 版本 **3.2.2 的合规整改清单**：独立审计查出的 6 项必修（`updateCharacterWith` 硬依赖、世界书写入被整份覆盖、缺 `disable` hook、`fetch`/28 个宿主全局不可还原、CDN 远程代码未锁、工程硬伤）与全部非必修结论，逐条「问题 → 修法 → 官方文档/源码 `file:line` 证据 → 真机实测」写在 [`docs/FIXES-3.2.2.md`](docs/FIXES-3.2.2.md)。
>
> 版本 **3.1.66**：前端正则保存后不再丢 ` ```html ` 包裹——「自动剥壳」（默认开）此前把查找式与替换内容的首尾代码围栏一起剥掉，替换内容里的 ` ```html ` 界面外壳在保存到卡、写入酒馆时被吃掉，界面退化成纯文本。现自动剥壳只作用于「查找」，替换内容原样保留；正则管理器的单条「剥掉查找式外壳」与「一键剥查找外壳」同样只处理查找。
>
> 版本 **3.1.65**：写入酒馆不再吃掉你在酒馆里手调的深度，出口条目也能真正生效了——此前每次「写入酒馆」都按条目名整条覆盖（position/depth/order 全量覆盖酒馆侧现值），你在酒馆里把某条调到 @D5，回写卡器改一句话就被压回卡内旧值；现加内部标记 `_depthExplicit`，只有 AI 在操作块里显式写 depth 才允许覆盖，推断/模板带入的值一律沿用酒馆侧现值。position=7（出口）条目此前被降级成 P4 深度注入、`{{outlet::名称}}` 完全不生效，且兼容层没写酒馆要求的 `outletName` 顶层字段（会被「no outlet name」整条跳过），现三处补 `7→outlet` 并写入 `outletName`。条目 order 只存在于 `extensions.order` 时会塌成默认 100，现三处做顶层/扩展双向同步。另：写入时不再自动给条目正文包裹 `<名称_idN>` 标签，正文原样落库。
>
> 版本 **3.1.64**：世界书条目的 @D 注入深度改为按语义自动分配，修复「手调好的深度一改内容就被打回 4」——酒馆机制里只有位置 P4（at_depth）会读 depth（0=插在最后一条消息之后、离生成点最近最强；1=最后一条之前；2-3=近期场景；4=默认；5-8=远期伏笔），此前新建条目一律兜底 4、AI 的 upsert 示例也写死 depth=4 并被每轮照抄。现按语义推断（当前状态/任务→@D2、紧急/正在进行→@D1、伏笔/回忆→@D5、其余 4，MVU 系统条目仍由模板固定），upsert 示例不再预填 depth、修改时禁止顺手重写 position/depth/order，条目正文注入时回显当前「定位:P/@D」，预览卡片的深度标签也改为只在 P4 显示 @Dn 且读 extensions.depth。
>
> 版本 **3.1.63**：预览「世界设定集」条目卡片紧凑化——~Token 字数、常驻/触发徽章、P 优先级、删除钮全部移到条目标题右侧同一行，标题过长以省略号让位，手机竖屏 / 横屏 / PC 窄窗不再换行占高；删除钮由垃圾桶 emoji 改为常显 × 叉叉（触屏可直接点），P 标签增加悬停说明。
>
> 版本 **3.1.62**：消息导航弹层改为以用户消息为目录——只列「我」发送的消息（.chat-msg.user）并按发言顺序编号、统一「我」标签与摘要，AI 思考 / 执行消息不再混入；当前视口附近的用户消息高亮，点击平滑滚动并闪烁定位，无用户消息时显示空态；相邻上一条 / 下一条仍在全部消息间逐条跳转。
>
> 版本 **3.1.61**：修复移动竖屏软键盘弹出、多行输入时主输入框右侧空出一条竖白——移动 row 布局下展开钮已在右侧按钮列上方、与文本框不重叠，却仍沿用 PC 纵向布局的 38px 右内边距；现移动竖屏收为 4px、文本占满，PC / 手机横屏（>480px）保留 38px 避让右上展开钮，移动单行与展开全屏态不变。
>
> 版本 **3.1.60**：「更多操作」面板全端统一为 4 列等大平铺网格——PC / 手机横屏 / 平板与移动竖屏一致，拍平分组与子网格、隐藏头部 / 状态行、去掉宽屏 auto-fill 分散列；PC / 横屏改宽幅大圆角浮卡并提升层级修复底部被输入栏遮挡，移动竖屏保留等宽对齐与同步抬升动画。
>
> 版本 **3.1.59**：修复移动竖屏顶部模型徽章详情弹层左缘溢出被裁切——旧移动规则 `right:0 + 固定 282px` 相对左侧徽章定位，弹层左缘被推出屏幕；改为视口内悬浮卡（CSS 宽度 clamp 兜底，JS 打开按徽章 rect 做 fixed clamp 定位、下方不足上翻），窄屏可滚动、按钮可换行，PC 不变。
>
> 版本 **3.1.58**：移动竖屏加号「更多操作」面板复刻豆包样式与动效——去掉顶部拖拽条、「更多操作」标题、头部 × 与 0%/已保存状态行，关闭统一收敛到输入栏右端 ⊕ 展开后旋转成的 ×（另保留遮罩点击与 Esc）；面板改为与输入栏左右严格等宽对齐的悬浮圆角卡片（JS 按输入栏实测左右边距校准），高度随按钮内容自适应、超高内部滚动，输入栏按「面板高度 + 间距」同步平滑上移、收起同步回落；补全输入栏收起过渡，关闭延迟到滑出动画结束再移回面板，避免打断动画。PC 布局不变。
>
> 版本 **3.1.57**：移动竖屏主输入栏初始改为单行胶囊（输入框与 ⊕/发送同行，不再两行堆叠）；点 ⊕ 时输入栏平滑抬到更多操作面板（软键盘区）正上方且保持可见，面板高度贴合键盘、关闭平滑回落；更多操作按钮在移动端统一尺寸、四列平铺，去掉分组标题与子分组，不再分散。PC 布局不变。
>
> 版本 **3.1.56**：修复移动端点击历史消息编辑并展开全屏后，软键盘弹出把收起钮/输入框顶出屏幕点不到的问题——展开态改用 visualViewport 可视高度铺满可见区、顶部对齐并取消抽屉 margin 推高，composer 弹性收缩、操作栏固定底部，收起钮始终在正文右上方可点；抽屉态与 PC 布局不变。
>
> 版本 **3.1.55**：修复移动展开后缩放按钮点不动、输入区点不出键盘的真机回归——移动 `.chat-panel` 的 transform 形成嵌套堆叠上下文，遮罩跨容器盖住面板；移动展开时遮罩改挂 `.chat-panel` 与 composer 同上下文，PC 保持挂 `.app`。展开态仍仅缩放按钮可收起。
>
> 版本 **3.1.54**：修复移动展开时键盘先收再弹（展开/收起钮 mousedown 不抢焦点、键盘已呼出时在展开手势内保持焦点、动画结束不重复 focus）；展开态移除遮罩/空白点击收起，仅右上角缩放按钮可收起（PC 保留 Esc）。
>
> 版本 **3.1.53**：修复移动竖屏展开 / 收起时聊天界面被带走——保留移动三栏 `.chat-panel` 的滑入 transform（不再强制解除），composer 相对聊天栏从底部输入栏向上平滑扩展、收起向下缩回；展开期间锁定输入区占位，消息区位置与滚动全程不动。PC 继续 FLIP 居中大卡。
>
> 版本 **3.1.52**：移动竖屏展开 / 收起改为豆包式整页 slide（上滑进入、下滑退出，transform GPU 合成，避免 FLIP 几何插值在移动端重排掉帧）；PC 保留 FLIP 原地变形，打断 / 减少动态 / 收尾防闪沿用同一状态机。
>
> 版本 **3.1.51**：彻底重做展开 / 收起动画为 WAAPI FLIP 原地连续变形（PC 底部卡→居中大卡、移动底部卡→近全屏，收起反向缩回）；修复展开态收起钮被遮罩 / 文本遮挡——遮罩改挂 `.app` 堆叠上下文使面板稳定在上，收起钮固定文本右上留白区并提层加底。
>
> 版本 **3.1.50**：优化主输入区展开 / 收起动画为双向连贯过渡——移动上滑进入 / 下滑退出，PC 居中大卡缩放淡入 / 缩小淡出，图标弹性切换；收起先播退出动画再复位，快速反复开合可正确打断，遮罩同步淡入淡出。
>
> 版本 **3.1.49**：对照手机豆包真机录屏细化主输入区展开态——展开大编辑面板时底部只留蓝色 ↑、隐藏 ⊕（收起回内嵌后恢复）；移动端展开改为近全屏白色编辑页贴边显示（去圆角与压暗遮罩、自底部上滑进入、顶 / 底留安全区），超 3 行内部滚动显示 5px 细滚动条；PC 仍为居中大卡。
>
> 版本 **3.1.48**：修复编辑靠前用户消息点 ↑（修改并重试）未撤回后续内容（现无条件截断该消息之后全部消息再重发）；主输入区复刻豆包长方形圆角 composer（文本区 + 底部按钮行、⊕ 粗描边圆圈），按行数自适应（1/2/3 行分档、≥3 行显示展开钮、超 3 行滚动），展开按钮上扩为大面板并变收起钮（手机 / PC 统一）。
>
> 版本 **3.1.47**：输入区改豆包风胶囊（空态仅 ⊕，有字 ⊕ 左移 + 蓝色 ↑ 发送）；⊕ 展开图三风底部图标网格面板，深度思考 / 资料优先 / 上下文 / 附件 / Agent 动作 / 写入酒馆 / 导入 / 发送内容 / 阶段与保存状态全部收纳，顶栏仅留更多与关闭（手机 / PC 统一）。
>
> 版本 **3.1.46**：生成中发送按钮去掉黄色暂停方块（改 spinner + 长按进度条）；长按停止真正中断底层生成（stopGenerationById + stopAllGeneration + stopGeneration 多通道兜底 + 6s 看门狗强制解锁）。
>
> 版本 **3.1.44**：「更多 → 偏好 → 默认展开正文」开启后正文直接平铺、不再显示折叠条（代码 / 操作块 / 思考仍可折叠）；强化 Agent 聊天正文 Markdown 规范（标题 / 列表 / 表格 / 强调 / 代码标记成对闭合，禁止糊段），操作块内卡片正文仍遵循各自字段规范。
>
> 版本 **3.1.43**：Agent 聊天对齐手机豆包视觉——用户消息改豆包蓝实心气泡 + 白字 + 白色多行下划线，AI 消息改淡灰圆角卡片；用户消息单击气泡直接进入编辑（AI 保留操作条）；消息编辑弹窗升级为 composer 大圆角卡片（相机 / ⊕ / 蓝色圆形 ↑、空态禁用、多行自适应、右上展开全屏），窄屏变底部抽屉 + 键盘避让，主按钮「修改并重试」、次按钮「仅保存」。
>
> 版本 **3.1.42**：放宽 MVU 开场白口径——不再强制 `<UpdateVariable>` 内变量非空、移除空值 warn 与导出告警（空值合法性由本卡第3条更新规则与 zod schema 决定）；开场白改为遵循本卡第5条变量输出格式（`<UpdateVariable>+<Analysis>+<JSONPatch>`、replace/delta/insert/remove/move）与第3条变量更新规则，规则允许的 `{}`/`[]`/null/空串可保留、不编造，禁止非法 JSON/未知操作/路径错位。
>
> 版本 **3.1.41**：MVU 开场白 `<UpdateVariable>` 内变量强制非空——新增空变量检测（`<initvar>` YAML 叶子空值 / `<JSONPatch>` 空 value，父容器键与数值 0、布尔 false 不误报），校验 warn + 导出 console 告警；主提示词、手动开场白模板、MVU InitVar 规范同步要求开局块填实，静态 `[InitVar]` 条目的 `{}` 动态占位不受影响。
>
> 版本 **3.1.40**：开场白改为按需生成（默认不主动写，明确要求或点「生成开场白」才生成）；MVU 卡开场白强制含 `<UpdateVariable>` 开局初始化块与 `<StatusPlaceHolderImpl/>`（校验 warn + 导出告警，不自动编造变量块）；修复 MVU 状态栏一次更新刷新全部楼层——状态栏 iframe 加楼层守卫，仅最新楼层监听变量更新事件，历史楼层保留快照。
>
> 版本 **3.1.39**：AI 回复最终清洗新增尖括号开标签补全——AI 偶发漏写 `<Analysis` 结尾的 `>` 时，在下一个标签前或全文末尾自动补上；仅处理 `<字母` / `</字母` 标签形态，三反引号代码围栏、`:::` 操作块内 script/regex 与行内代码整体跳过，避免误伤 `i<n` 等比较运算符。
>
> 版本 **3.1.38**：「更多 → 偏好」新增「展开时显示任务角标」开关（默认关闭、勾选启用）：开启后主面板展开、AI 生成或写入酒馆时，左下角悬浮球也显示橙红运行角标，方便边看面板边切窗时保持任务状态可见；关闭则维持仅面板收起 / 后台运行时显示。
>
> 版本 **3.1.37**：「更多 → 偏好」新增「写入前删除同名角色」开关（默认关闭、勾选启用）：写入酒馆时若存在同名角色，先经当次确认删除旧角色卡（保留聊天记录）并连带删除其绑定旧主世界书，再全新写入，避免旧世界书条目残留。
>
> 版本 **3.1.36**：「更多 → 偏好」新增「写入后打开角色」开关（默认关闭、勾选启用）：写入酒馆成功后自动关闭写卡器并在酒馆打开该角色聊天。
>
> 版本 **3.1.35**：模型徽章新增「自动刷新」开关（可关闭 4s 轮询与生成前刷新，仅手动同步或重开更新）；悬浮图标 PC 首次默认停靠左侧、长按菜单可手动切换左 / 右并记忆，修复长按菜单点击编辑器内部不自动关闭；正则管理新增「自动剥壳」与「写入酒馆时自动同步」两个开关。
>
> 版本 **3.1.34**：PC 端左上角新增当前酒馆模型徽章（模型名 / 来源 / 状态点 + 详情弹层、立即同步与复制模型名，生成始终跟随酒馆当前模型）；修复右侧预览世界书条目在窄窗口下名称被标签挤没（弹性换行 + 最小宽度省略）；世界书条目头支持独立吸顶悬浮，并修复条目折叠 / 展开后预览滚动跳到下方的问题。
>
> 版本 **3.1.33**：在 3.1.32 基础上修复 PC 端四分类标签横滚到头误带整栏纵向滚动、Agent 静默生成收不到原生思考（新增酒馆核心 reasoning 完成事件兜底，参考 chatbox-lite 多厂商字段解析）、悬浮图标靠右刷新+最大化跑回中间与最大化闪烁（自由位置比例记忆 + rAF 逐帧重定位）。
>
> 版本 **3.1.32**：写卡器 329.59 原脚本在酒馆扩展里恢复成原版完整 Agent。UI、存档、悬浮图标、生成循环、行级编辑语义全部照原版；只修了“真实写入酒馆”这一层。
>
> 3.0.11 修复世界书开关落盘：兼容层在原生 `TavernHelper` 可用时改为优先走原生世界书 API，`[InitVar]初始变量` 等条目按 `disabled` 正确落盘；并恢复“世界书名”显式输入（留空跟随角色卡名），不再被旧卡名粘住。仓库内旧 v2 模块与失效测试已删除。

## v3.2.8：条目「触发↔常驻」切换不再造重复条目，自检不再双删

问题（数据丢失级）：在预览面板把一条世界书条目从「触发」改成「常驻」，写进酒馆后会多出一条除 `constant` 之外完全一样的重复条目；接着让 AI 自检，AI 看到两条同名条目，就会把两条一起删掉（一条不留）。

根因一句话：状态切换只按「原样注释名」找条目，名字多一个空格或全角括号就匹配不上，于是 upsert 走「未命中→新建」；而删除侧按名称归一后**全量过滤**，同名 N 条一起消失，没有「保留一条」的兜底。

三处改动（file:line 见 `docs/FIXES-3.2.8.md`）：

| 位置 | 原行为 | 3.2.8 |
|---|---|---|
| 写盘定位 `src/st/tavern-worldbook.js:579` `_tavernWriteWorldbook` | 只按路径名匹配，未命中直接 `list.push(newEntry)` | uid → 内部 id → 名称（原样路径 → NFKC/去空白归一）三级定位，命中只 `Object.assign` 属性；一条都没命中且存在同核心名 → 报「疑似同名不同源」不新建 |
| 写入前条目操作 `src/ui/editor/session-part-09.js:734` `E.applyEntryOp` | 精确名未命中即新建 | 归一名称唯一命中 → 原地改；命中多条 → 拒绝并点名；同核心名存在 → 拒绝新建并点名 |
| 自检去重判定 `src/core/errors.js:115` / 删除 `session-part-09.js:1303` `E.applyDeleteOp` | `seenComments` 报重复（只读），但 AI 随后发 delete 时按名称全量删 | 报告里点名每条（`#idx uid=`）与「内容完全相同 / 同名不同内容」，删除侧命中多条时拒绝执行，必须点名 `uid:` 或 `keep_index:` 唯一保留者 |

写盘后回读对账：`_tavernWriteWorldbook` 写前快照、写后 `getWorldbook` 回读，期望 `before + appended`；不一致立刻用快照回滚并把报告挂到 `window.__cwLastWorldbookWrite`（含 `planned/appended/skippedSameName/before/after/ok/duplicateNames`）。

## v3.2.7：全仓删除截断，素材一律原文全文

问题：30 万字的小说当附件发进去，模型只看到前 3 万字；用户看到「内容过长已截断」，再去翻预览只能看到前 2 万字。把范围查全（`audit3/yaml327/scan-A/B/C.md` 三份清单）后发现，同样的裁剪散布在附件解析、附件总量校验、预览浮层、聊天历史分层折叠、代码围栏替换、压缩转录与摘要、插件注入桥六七个地方。

修法：**只删裁剪，不做任何新设计**。附件 30000 字截断删除、附件合计 60000 字硬上限改为提示放行、预览 `20000` 切片删除；历史分层折叠整条停用（`_layeredHist = false`）；近区把代码围栏替换成「已保存的 X 块，约 N 行」的那条 `replace` 删除；历史关闭时的 120 / 1200 / 800 / 1800 字四处裁剪删除；压缩转录的 5000 字/条、60000 字/轮、代码块占位与摘要 8000 字删除；`compact.js` 的 2000 字/条删除；插件注入桥的 `CW_PLUGIN_INJECT_MAX_CHARS=24000` 与「以下因长度上限被截断」删除。

| 通道 | 3.2.6 行为 | 3.2.7 行为 |
|---|---|---|
| 附件正文 | >30000 字 slice + 「内容已截断」 | 全文送达，note 报「已载入全文 N 字（约 N 章/节）」 |
| 单条消息附件合计 | >60000 字直接拒绝加入 | 提示并照常加入 |
| 附件预览浮层 | 只显示前 20000 字 | 与原文逐字一致（footer 注明未截断） |
| 聊天历史 | >20 条分层折叠，中远区只留 60 字/摘要行 | 全部按近区全文装配 |
| 历史里的代码围栏 | 替换成「已保存的 X 块，约 N 行」 | 围栏与内容原样进入提示词 |
| 对话压缩 | 5000 字/条、60000 字/轮、摘要 8000 | 转录与摘要都不裁 |
| 插件注入桥 | 24000 字上限 + 截断标记 | 原样并入 |

边界：`FILE_MAX_BYTES=30MB`、`FILE_MAX_UNCOMPRESSED_BYTES=64MB`、`FILE_MAX_COUNT=6` 保留（内存/解压炸弹保护与附件条数，超限会明确报错，不属内容裁剪）；唯一保留的内容变换是 assistant 历史进提示词前的**协议提取**（剥离已执行的 `::: upsert/update/delete/set/rename` 操作块、`<details>`、`<statusblock>`，属界面/协议层，不是长度裁剪，user 内容与所有素材字段都不经过它）；「导出/导入白名单、`mes_example` 写酒馆不同步、MVU 模板覆盖、降级备份副本丢消息」属于字段问题而非截断，记录在 `audit3/yaml327/scan-C.md`，本版不动。

## v3.2.6：只有 ```yaml 不参与折叠，其它代码块保持默认折叠

问题：AI 回复里的 ```yaml（MVU 变量块）与其它代码围栏一样，被渲染成一条「yaml」折叠条 + 80 字预览，用户每次都要点开才能看到变量块，20 行以上的块基本等于被藏起来。

根因：`src/render/messages.js` 的分区渲染对所有 `type==="code"` 的分区一律 `_defaultCollapsed = true`（与语言、行数、字节数都无关），折叠状态存在内存对象 `cpSectionStates`（键 `m<msgIdx>-<idx>`），不落 localStorage。

修法：```yaml 走 flat 分支直接平铺渲染（无 header / 无 preview / 无 toggle，本来就没有「折叠/展开」这回事）；**其它代码围栏一行不改**，仍按 3.1.66 的 `_defaultCollapsed = true` 折叠，用户可以点开、再点收起，状态只记在内存里。

| 围栏 | 折叠条（header） | 默认 collapsed | 能否手动折叠 |
|---|---|---|---|
| ```yaml / ```yml | 无 | —（不存在折叠态） | 否 |
| ```json / ```javascript / ```html | 有 | `true` | 能（点开/收起） |
| 无语言标记（标签「代码」） | 有 | `true` | 能（点开/收起） |

3.2.5 的教训：当时顺手把非 yaml 代码块也改成默认展开，属于理解偏差（用户只要 yaml 不被折叠），3.2.6 已把那段还原。

## v3.1.66：前端正则的 ```html 包裹不再被剥掉

3.1.35 引入的「自动剥壳」为了修 AI 把正则包进代码块，把 `findRegex` 和 `replaceString` 一起剥了。替换内容里的 ` ```html ` 往往是界面外壳（写卡器自己的状态栏/前端界面正则就是这么存的），被剥后保存到卡、写入酒馆都少一层包裹，界面就退化成纯文本。

现在收敛为**只剥查找**：

| 位置 | 行为 |
|---|---|
| 保存到卡 / 导入卡（`normalizeRegexScripts`） | 只剥 `findRegex`，`replaceString` 原样 |
| 写入酒馆（`_convertRegexScript`） | 同上 |
| 单条「剥掉查找式外壳」 | 只处理 `findRegex` |
| 「一键剥查找外壳」 | 只处理 `findRegex`，提示里注明替换内容未改动 |

替换内容确实需要清理围栏时，直接在正则管理器的替换框里手改即可。

## v3.1.65：写入不再吃掉手调深度、出口条目真正生效、去掉自动标签

真机实测（非 MVU 卡，5 条目直接写入 `worlds/*.json` 读回）确认了三条链路问题，全部修掉：

| 问题 | 实测现象 | 根因 | 处理 |
|---|---|---|---|
| 手调深度被覆盖 | 酒馆里把条目改成 `depth=5`，点一次「写入酒馆」→ 读回 `depth=1` | 写入按条目名 `Object.assign` 整条覆盖，newEntry 必带 depth | 条目加 `_depthExplicit`；仅 AI 显式写 depth 时覆盖，否则沿用酒馆侧现值 |
| 出口条目降级 | `position=7` 写入后变成 `position=4`，`{{outlet::X}}` 无输出 | 位置转字符串缺 `7→outlet`（convert/sanitize）、兼容层 `_wbPosNum` 也无 outlet | 三处补 `7→outlet` |
| 出口条目被丢弃 | 即便位置对了也会 `no outlet name` 跳过 | 兼容层没写酒馆顶层 `outletName` | `_wbToStEntry` 输出 `outletName` |
| order 塌成 100 | 只写 `extensions.order=300` 的条目落盘 100 | 导出/写入只读顶层 `order`/`insertion_order` | 三处双向同步顶层与 `extensions.order` |

另外**写入时不再自动包裹 `<名称_idN>` 标签**：此前每个条目正文都会被套一层 `<自定义条目_id1>…</自定义条目_id1>`，导入酒馆后满屏都是这类标记；现在只做浅拷贝、正文原样落库，AI 自己写进内容的标签保留，MVU 系统条目不受影响。

> `_depthExplicit` 是纯内部标记，不会落进 `worlds/*.json`。

## v3.1.64：世界书条目 @D 注入深度按语义分配

酒馆里 `depth` 是 **位置 P4（at_depth）专用**的注入坐标，不是"扫描深度"（那是 `scanDepth`），而且**只有 P4 的条目才会读它**：

| depth | 实际落点 | 适用内容 |
|---|---|---|
| 0 | 聊天最后一条消息**之后** | 当前事件、紧急状态（离生成点最近，影响最强） |
| 1 | 最后一条消息**之前** | 本轮强时效约束 |
| 2–3 | 倒数第 2–3 条之前 | 场景级：当前地点、在场人物、任务进度 |
| 4 | 倒数第 4 条之前（默认） | 一般条目 |
| 5–8 | 更靠前 | 伏笔、回忆、远期线索 |

同 depth + 同 role 的多条会**合并成一条消息**，`order` 决定拼接顺序（小的在前）；预算不足时按 order 从低到高先裁。

改动：
- **新建条目自动推断 @D**：当前状态/任务/进度 → @D2，紧急/正在进行 → @D1，伏笔/回忆 → @D5，其余保持 4；MVU 系统条目仍由模板固定（变量列表 1、更新规则/输出格式 0），推断不介入。
- **不再被打回 4**：upsert 示例删掉预填的 `depth=4`，修改原则明确禁止改内容时顺手重写 position/depth/order；条目正文注入时每条回显当前「定位:P/@D」，让 AI 有据可依。
- **预览卡片**：深度标签改读 `extensions.depth`（卡内条目主存位），且只在 P4 显示 `@Dn`，悬停可看深度语义。

## v3.1.63：世界书条目元信息移到标题右侧 + 删除改叉叉

- **问题**：预览面板「世界设定集」每条条目此前分两行——第一行是 `▶ 标题`，第二行才是 `~373T 常驻/触发 P- 🗑`；手机竖屏（命中 `@media(max-width:1400px)`）下标签组被强制 `flex:1 1 100%` 换到标题下方整行，条目卡片偏高、横向空间利用差；删除钮是 emoji 垃圾桶且默认仅 hover 显示，触屏不易点。
- **修复**：① 世界书条目 `<details>` 增加专属 `pv-entry-wb` class，summary 改为 `flex-wrap:nowrap` 单行；标题主区 `.pv-entry-summary-main` 改为 `flex:1 1 0;min-width:56px` + 省略号，右侧 `.pv-entry-summary-tags` 与 `.sec-right` 改为 `nowrap` 不换行、空间不足时标签组内部收缩，删除钮置于标签组末尾始终可见；② 删除钮由 `🗑` emoji 换成 `svgIcon('close')` 叉叉，常显 22×22 淡灰按钮、hover 红底，保留原 `data-pv-entry-del` 事件委托（stopPropagation + 按 comment 精确定位 + 确认后删除）；③ 反转 3.1.34 在 `@media(max-width:1400px)` 把标签组强制换到第二行的规则，PC 窄窗 / 手机竖屏 / 横屏统一单行；④ `P` 标签（ST 插入位置 position，`P-` 表示未显式设置）增加 title 悬停说明。脚本、正则等其他 `<details class="pv-entry">` 条目结构不同，沿用原布局不受影响。
- **验证**：bu PC 1852、移动 390、横屏 844×390 向「世界设定集」注入 4 条临时条目（常驻 / 触发、P-、~T），三态下标题与元信息均同一行、summary 无横向溢出、× 常显（22px），移动标题省略号生效，PC 展开体正常；全量单测通过。

## v3.1.62：消息导航改为以用户消息为目录

- **问题**：写卡器 Agent 聊天右下角「消息导航」弹层（3.1.26 引入）此前按 `#chatMessages` 内全部 `.chat-msg` 顺序列出，AI 的「💭思考本喵…」「✅ Agent 执行完成」等消息占了多数条目（截图 10 条里 AI 占 7 条），真正想跳转的用户发言被淹没，导航效率低。
- **修复**：`_cwBuildMsgNav()` 改为只收集 `.chat-msg.user`，按用户发言顺序编号 `#1..#N`、统一渲染蓝色「我」角色标签与消息摘要；当前视口 40% 线附近的用户消息加 `is-current` 高亮（`_cwCurrentMsgIndex` 复用于用户子集）；点击条目时重新过滤取最新用户节点，`_cwScrollToMsgNode()` 平滑滚动居中并加 `cw-msg-flash` 闪烁，随后关闭弹层；没有任何用户消息时列表显示「暂无你的消息」空态。头部计数改为用户消息条数，按钮 title / aria-label 同步为「跳转我的消息」。
- **保持不变**：右下角相邻「上一条 / 下一条」按钮（prevMsgBtn / nextMsgBtn）仍在全部 `.chat-msg` 间逐条跳转，方便顺序浏览 AI 回复；弹层定位、动画、Esc / 外部点击关闭逻辑不变。
- **验证**：bu PC 1852 向 `#chatMessages` 注入 3 条 user + 3 条 assistant 临时消息，打开导航仅列 3 条用户消息（#1/#2/#3、全「我」、计数 3 条），AI 消息被过滤；点击 #2 弹层关闭、目标用户气泡加闪烁并滚动定位；空态样式与全量单测通过，console 零错误。

## v3.1.61：移动竖屏多行输入 composer 右侧留白修复

- **问题**：真机安卓 WebView（软键盘弹出、textarea 多行）下，Agent 输入框文本右侧到滚动条 / ⊕ 按钮之间空出一条竖白（红圈标注）。桌面 bu 移动 390 复现几何：移动竖屏（≤480px）`#composer` 为 `flex-direction:row;align-items:flex-end`，textarea 在左、`.composer-bar`（⊕/发送）贴底，而 3.1.57 沿用了 PC 纵向布局的 `#composer.can-expand .chat-input{padding-right:38px}`。该 38px 本是为 PC / 横屏 column 布局中绝对定位在 textarea 右上的展开钮预留；移动 row 布局下展开钮位于右侧按钮列上方（x 与 textarea 不重叠），padding 纯属多余，使每行文本右侧内缩 38px（真机约 109px）形成竖白。
- **修复**：移动竖屏块把 `#composer.can-expand .chat-input` 右内边距收为 `4px`（与左内边距对称），文本占满 textarea；PC / 手机横屏（>480px，column 布局）保留基础规则 `.composer.can-expand .chat-input{padding-right:38px}` 避让右上展开钮；移动单行（未达 3 行、展开钮隐藏）与移动展开全屏态（`#composer.is-expanded .chat-input` 显式 46px）均不受影响。
- **验证**：bu 移动 390×844 多行：textarea `padding-right:4px`、文本延伸至滚动条前，展开钮仍在右侧按钮列上方不重叠；PC 1852 与横屏 844×390（column）textarea 仍为 38px、展开钮压在右上预留区；移动单行 390 胶囊同行、展开钮隐藏；console 零错误，全量单测通过。真机中部蓝色半圆为安卓光标 / 选择手柄或 App 原生输入辅助钮（不在写卡器 DOM，桌面无法复现），写卡器侧留白已消除，建议真机软键盘态复验。

## v3.1.60：更多操作面板全端统一平铺网格（PC / 横屏 / 平板）

- **问题**：3.1.57 / 3.1.58 只在移动竖屏（≤480px）把加号「更多操作」面板拍平成 4 列；PC、手机横屏、平板（>480px）仍保留拖拽条、「更多操作」头部、0% / 已保存状态行与三个分组标题（输入与附件 / Agent 与生成动作 / 卡片与发送），内层 grid 在 `min-width:560px` 用 `auto-fill minmax(96px,1fr)` 随宽度变列数，按钮按栏目分栏、宽屏分散；且 PC 端 sheet（z-1100）低于 composer（z-1200），面板底部按钮被输入栏遮挡。
- **修复**：① 把移动版拍平规则提升为全端基础样式：`.cw-sheet-body` 直接作为 `repeat(4,1fr)` 网格，`.cw-sheet-group / .cw-sheet-grid / .ctx-actions / .attach-menu` 全部 `display:contents` 拍平，分组标题、拖拽条、头部、状态行全端隐藏，删除 `min-width:560px` 的 auto-fill 不定列数；② PC / 横屏（≥640px）面板改为 `width:min(1060px,100vw - 48px)`、28px 大圆角、`max-height:84vh`，叶子按钮 84px 高 / 22px 圆角 / 26px 图标，宽屏更饱满；③ `@media(min-width:481px)` 把 `.cw-plus-sheet` 提到 `z-index:1250`（高于 composer 1200），模态覆盖输入栏，修复底部遮挡；移动竖屏（≤480px）保持 z-1100 + JS 挂入 `.chat-panel` + composer z-1202 抬升的 3.1.58 联动，不受影响。
- **边界**：移动竖屏的等宽对齐、composer 同步抬升 / 回落、340ms 锁高收起、⊕→× 与遮罩 / Esc 关闭全部保留；PC / 横屏关闭走遮罩点击、Esc、输入栏 ⊕（展开旋转为 ×）。附件菜单（上传图片 / 文件）与 Agent 动作条（检查 / 继续 / 重做等）拍平后按 DOM 顺序进入同一网格，功能与事件不变。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增全端 body 4 列、contents 拍平、头部隐藏、auto-fill 移除、>480 z-index、PC 1060 宽断言）。bu 实测：PC 1852×925 面板 1060×500 居中（391,401→1451,901），17 个按钮 4 列 × 5 行全部 248×84 等宽等高，group / grid / ctx / attach 均 contents、head / grab / status 为 none，末行「导入角色卡」中心 elementFromPoint 命中 sheet 内 svg（不再被 composer 遮）；移动 390×844 面板 359×378 与 composer 等宽（inline 10px）、composer 抬升 380px、底 456 与面板顶 466 间隙 10、parent=chat-panel；横屏 844×390 面板 796×328（max-height 327.6）、body 500→328 内部滚动、z-1250、Esc 后 translateY 收起；console 372 条零 error / warn。

## v3.1.59：移动模型徽章详情弹层窄屏溢出修复

- **问题**：真机移动竖屏（约 372css 宽）点顶部模型徽章（pg-gemini-…）展开详情弹层时，弹层左缘被屏幕裁切，模型名首字母、「同步」按钮左半、接口地址开头（`https://`）不可见。根因是 `@media(max-width:900px)` 把 `.cw-mb-pop` 从基础的 `left:0;width:312px` 改成 `left:auto;right:0;width:282px`：弹层右缘对齐定位祖先 `.cw-model-badge`（位于顶部栏左侧，右缘约在视口 150css 处），282px 宽的弹层左缘因此落到约 -120css，整体移出左屏。
- **修复**：① 900px 块改为 `left:0;right:auto;width:min(282px,calc(100vw - 24px));max-width:calc(100vw - 24px)`，弹层左对齐徽章且宽度不超视口；② 新增 `@media(max-width:480px)` 移动竖屏兜底：弹层 `position:fixed` 视口内悬浮卡（`left/right:12px`、`max-height:calc(100dvh - 84px)` 内部滚动、隐藏相对徽章的小箭头、操作按钮可换行、说明文字断词）；③ JS `_cwInitModelBadge` 的 `setOpen` 打开时调用 `positionPop()`，移动态按徽章 `getBoundingClientRect()` 写 `fixed` 的 `top/left/width`，`left = clamp(12, badgeLeft, vw - pw - 12)`、下方空间不足时上翻，resize/scroll 捕获重定位，关闭时清除内联定位；PC（>480px）走原 absolute 相对徽章布局，完全不变。
- **边界**：仅移动窄屏（≤480px JS 守卫 + ≤900px CSS 块）改变定位；PC/平板宽屏保持 312px 左对齐弹层与箭头。弹层内容（模型名/来源/地址/同步/复制/自动刷新/说明）与交互不变。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增窄屏 clamp / fixed 兜底 / JS 定位 / 上翻 / resize 重定位断言）。浏览器 390×844 移动模拟实测：点开徽章后弹层 `position:fixed`、inline `left:36px / top:45.5px / width:340px`，rect `36,46 → 376,265` 完全在视口内（left≥0、right≤390），`scrollWidth=clientWidth=338` 无横向溢出；视口缩到 360px 时 resize 监听自动重算为 `left:12px / width:336px`（rect `12→348`），恢复 390 回到 `36/340`；Esc 关闭后 `display:none` 且内联定位清空。PC 1852 宽回归：弹层保持 `position:absolute;width:312px`、相对徽章左对齐（弹层 left 319 对徽章 left 318）、小箭头保留、无内联残留；console 247 条消息零 error/warn。

## v3.1.58：移动加号面板复刻豆包（删头部 + 与输入框等宽 + 同步动画）

- **问题**：① 3.1.57 移动面板仍保留顶部拖拽条、「更多操作」标题、头部关闭 × 与 0%/已保存状态行，真机截图红圈标注这些头部元素都不需要；② 移动面板 `left:0;right:0` 全宽贴屏幕两边，而 composer 因父级 `.chat-input-area` 内边距形成左右留白，二者左右边界与宽度不一致；③ composer 的 transform 过渡只写在展开态 `is-plus-open` 上，收起移除 class 后过渡消失、输入栏瞬切回落，且 close 立即把 sheet 从 `.chat-panel` 移回 `.main`，会打断 panel 的下滑收起过渡；④ 面板高度沿用键盘兜底固定值，无键盘主路径与按钮内容实际高度不匹配。
- **修复**：① 移动 `@media(max-width:480px)` 下 `.cw-sheet-grab / .cw-sheet-head / .cw-sheet-status` 全部 `display:none !important`，关闭入口收敛到 composer 右端 `#chatAttachBtn`（open 时 plus 旋转 45° 成 ×，点击 toggle 关闭），另保留遮罩点击、Esc 与点输入框聚焦收起；② open 时 JS 在同一 `.chat-panel` 坐标系测量 composer 与 chatPanel 的 rect，给 `.cw-sheet-panel` 写 `style.left/right` 使其与 composer 左右严格对齐，面板改为底部贴屏、顶部圆角的悬浮卡片（`height:auto;max-height:66vh`，body 内部滚动）；③ 测 `panel.offsetHeight` 得内容高 H，按 `lift = max(0, H + 10 - (innerHeight - composerBottom))` 校准 composer 上移量，composer 与 panel 统一 `.32s cubic-bezier(.32,.72,0,1)` 同步开合，composer 非展开态 `:not(.is-expanded)` 补 transform 过渡保证收起平滑；close 延迟 340ms（滑出动画结束）再把 sheet 移回原父节点，open 时清除 pending 定时器，快速反复开合不丢动画；④ 移动遮罩减淡为 `rgba(15,23,42,.16)` 并去掉模糊，贴近豆包轻遮罩。
- **边界**：以上仅在 `max-width:480px` 移动媒体查询与 `_cwIsMobileComposer()` 守卫内生效；PC（≥640px 居中悬浮卡、面板头部/分组/状态行保留）与平板布局完全不变；面板内容超高时 body 内部滚动；真机软键盘弹出/收起时序仍以 visualViewport 为准，点输入框聚焦即收起面板并由本次点击自然呼出键盘。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增移动头部隐藏 / 面板等宽对齐 / 抬升校准 / 打开测量时序 / 右边距 computed 边框 / 关闭锁高与定位释放 / 延迟移回 / 收起过渡断言）。390×844 移动模拟（iframe `innerWidth=390`）实测：初始 composer 单行 rect `10,784,359×52`（left,top,width×height）；点 ⊕ 后 composer `translateY(-380px)` 上移至 `10,404,359×52`（底 456），面板 `10,466,369×378` 贴底（底 844），左右与 composer 偏差均为 0、二者间隙 10px（`lift=378+10−(844−836)=380`），拖拽条/头部/状态行 computed `display:none`，遮罩 `rgba(15,23,42,.16)`，右端 ⊕ 旋转为 ×；关闭 120ms 时面板内联高度锁定 `378px`、transform 平滑下滑，670ms 后 composer 回落原位（`transform:none`、底 836）、面板释放高度与左右定位并移回 `.main`；快速重开无残留，右端 × 与遮罩点击关闭均正常。PC 1852×925 回归：composer 不抬升（无 `is-plus-open`、transform none），头部拖拽条/标题/状态行保留（`flex/block`），面板 `760×740` 居中悬浮（`541,161`）、无移动内联残留，头部 × 可关；console 无写卡器 error/warn。Esc 关闭沿用既有绑定（与 ×/遮罩同走 `_cwClosePlusSheet`）。

## v3.1.57：移动竖屏输入栏单行化 + ⊕ 面板抬升 + 更多操作按钮平铺

- **问题**：① 移动竖屏主输入栏初始为「文本行 + 底部 ⊕ 按钮行」上下堆叠，卡片占两行高，与豆包式单行胶囊不符；② 点 ⊕ 后更多操作面板是 86vh 大面板加全屏遮罩，composer 原地浮在面板中部重叠，没有抬到键盘上方，输入栏被面板/遮罩压住、可见性差；③ 更多操作内三个分组标题加 Agent 子分组标签把按钮切成多段，按钮高 62/68/74、宽 36/77/162 不一，附件跨两列、动作条嵌套网格，视觉分散。
- **修复**：① 移动 `@media(max-width:480px)` 下 `#composer` 改横向 flex，textarea 弹性占满、`.composer-bar`（⊕/发送）贴右同行，多行时按钮贴右下；展开全屏态恢复纵向列布局，PC 不变；② 打开面板时 composer 加 `is-plus-open`，按 `--cw-composer-lift` 平滑 `translateY` 上移到面板顶边上方，面板高度 `--cw-plus-h` 贴合打开瞬间 visualViewport 实测软键盘高度（内存记忆、无实测按 46vh 兜底并 clamp 250–420px），lift 按 composer 原底边到视口底留白 `kb-gap` 校准使二者精确贴合，关闭移除 class 平滑回落；③ 移动下面板 `.cw-sheet-body` 改四列网格，`.cw-sheet-group/.cw-sheet-grid/.ctx-actions/.attach-menu` 全部 `display:contents` 展平，隐藏 `.cw-sheet-group-title/.qa-group-label`，所有叶子 `width:100%;min-height:64px` 统一尺寸、图标 22px；点输入框聚焦即收起面板并自然呼出键盘。
- **边界**：以上均在 `max-width:480px` 移动媒体查询内，PC（≥640px 居中大卡、面板原分组网格）与平板布局完全不变；面板内容超出高度时内部滚动，键盘高度为打开瞬间实测/记忆值，真机键盘动画期间以实际 visualViewport 为准。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增移动单行 / 抬升变量 / 展平平铺 / 聚焦收起断言）；390px 移动模拟初始 composer 单行高约 52px，点 ⊕ 后 composer 上移至面板顶边上方、17 个按钮统一 79×64 四列平铺、分组标题隐藏，关闭回落；PC 回归面板分组与 composer 上下结构，console 无写卡器错误。

## v3.1.56：修复历史消息编辑展开全屏在移动键盘下溢出（收起钮点不到）

- **问题**：移动端点击历史消息（用户消息单击气泡，或 AI 消息操作条「修改」）进入消息编辑弹窗，再点右上展开全屏后，一旦软键盘弹出，整个编辑卡片被顶出屏幕上方：移动全屏态 `.cw-edit-card.is-expanded{height:100vh}` 仍叠加底部抽屉的 `margin-bottom:var(--cw-kb)`，flex 底部对齐下卡片占位为 `100vh + 键盘高`，顶部与收起钮 `#cwEditExpand` 溢出视口（390px 模拟注入 300px 键盘时收起钮中心 y=-183、`elementFromPoint` 命中视口外），输入框与「仅保存 / 修改并重试」也被带走。
- **修复**：① 移动/触屏展开全屏态改用 `height/max-height:var(--cw-vh,100vh)`（visualViewport 可视高度）并 `margin-bottom:0`，遮罩 `.cw-edit-mask.is-expanded` 改为顶部对齐，卡片始终从可视区顶部铺到键盘上方；② 展开态 composer 改为弹性纵向布局（`flex:1;min-height:0`），textarea `flex:1` 内部滚动、底部操作栏 `flex:0 0 auto` 固定在卡片底部，收起钮保持在正文右上方；③ visualViewport 监听持续写 `--cw-vh`，展开按钮点击瞬间也按当前可视区校准，键盘弹出/收起实时收缩/恢复。
- **边界**：未展开的底部抽屉仍沿用 `margin-bottom:var(--cw-kb)` 上移避让；PC 端编辑弹窗（居中大卡、`max-height:96vh`）不使用该变量与移动规则，布局不变。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增编辑全屏 `--cw-vh` / 顶部对齐 / mask class 同步 / visualViewport 写入断言）；390px 移动模拟注入 300px 键盘，展开态卡片 `y=0,h=544`、收起钮与「仅保存 / 修改并重试」均在可视区内且 `elementFromPoint` 命中，收起后恢复抽屉，PC 回归编辑开合与命中，console 无写卡器错误。

## v3.1.55：修复移动展开遮罩遮挡按钮与输入框（真机回归）

- **问题**：3.1.54 移除遮罩点击收起后，真机移动展开态出现「右上角缩放按钮点不动、点击输入区无法呼出键盘」。根因是移动三栏 `.chat-panel` 为保留滑入定位而带有 `transform`，会形成独立堆叠上下文；composer 的 `z-index:1250` 被困在该上下文内，而遮罩 `#cwComposerExpandMask` 挂在 `.app` 下以 `z-index:1240` 跨容器层叠，实际盖在整个移动面板之上。3.1.53 时遮罩绑定了点击关闭，点哪都触发收起而掩盖了命中问题；3.1.54 删掉关闭后，透明遮罩仍拦截全部触摸却无动作，按钮与文本框因此失灵。
- **修复**：`_cwFlipMountRoot()` 按端解析遮罩挂载根——移动（`max-width:480px`）挂到 composer 最近的 `.chat-panel`，与 composer 处于同一堆叠上下文，面板 `z-1250` 稳定高于遮罩 `z-1240`；PC 端 `.chat-panel` 无 transform，继续挂 `.app` 保持全屏压暗遮罩。遮罩首次创建时的默认挂载也统一复用该函数，避免首次展开落在错误上下文。
- **交互不变**：展开态仍仅右上角缩放按钮可收起，遮罩/空白点击不收起（PC 保留 Esc）；3.1.54 的键盘保持（按钮 `mousedown` 不抢焦点、键盘已呼出时在展开手势内同步 `focus`、动画结束不重复 focus）保留。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增移动遮罩挂载根 / 初始化复用 / changelog 断言）；390px 移动模拟用 `elementFromPoint` 确认展开态按钮中心命中收起钮、输入框中心命中 `#chatInput`，真实点击按钮可收起、点击输入框可聚焦；PC 回归展开大卡命中、遮罩不关闭、按钮收起与 console 无写卡器错误。

## v3.1.54：移动展开键盘保持 + 仅缩放按钮收起

- **键盘先收再弹**：移动端点展开按钮时，按钮的 `mousedown` 默认把焦点从输入框移到按钮，软键盘先收起；而 `ta.focus()` 原本放在 340ms 动画结束的 `onDone` 才执行，造成“先收起再重新呼出”。修复：展开/收起按钮在 `mousedown` 阶段 `preventDefault()` 阻止抢焦点，并记录展开前输入框焦点；键盘已呼出时在展开同一用户手势内同步 `focus({preventScroll:true})` 保持，动画结束后的 `focusM` 仅在焦点确实丢失时补聚焦，不再重复触发键盘与页面跳动。
- **点屏幕误收起**：展开态遮罩 `#cwComposerExpandMask` 原本绑定 `click` 直接关闭，移动下遮罩透明但铺满全屏，点空白区域即缩回。修复：遮罩仅作视觉层与点击拦截，不再响应点击收起；展开态仅右上角缩放按钮可收起（PC 保留 Esc 快捷键）。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增 3.1.54 焦点保持 / 遮罩不关闭断言）；390px 移动模拟复核展开 / 收起几何与聊天区零位移、按钮可收起而遮罩点击不收起，PC 回归 FLIP 开合。

## v3.1.53：移动展开聊天区不动 + 输入栏向上扩展

- **问题**：3.1.52 移动整页 slide 展开时，移动三栏聊天栏 `.chat-panel` 本靠 `transform:translateX(-100%)` 滑到可见位，而 3.1.51 起的 `html.cw-composer-fullscreen .chat-panel{transform:none!important}` 在展开瞬间把它强制复位到 flex 自然位（屏外右侧），整个聊天界面被横向带走；同时 composer 展开 `position:fixed` 脱流使 `.chat-input-area` 塌陷，消息滚动区纵向重排。
- **修复（聊天区零位移）**：① 删除展开时解除 `.chat-panel` transform 的规则，保留三栏滑入定位；② composer 展开态改为相对 `.chat-panel` 的浮层（`top/left/right/bottom:0;height:auto` 填满聊天栏），FLIP 坐标换算为相对 `.chat-panel`（`_cwMobileComposerContext`），从底部输入栏位置向上扩展、收起反向缩回；③ 展开期间用 `_cwLockMobileInputArea` 锁定 `.chat-input-area` 占位高度，composer 脱流后消息滚动区 `.chat-scroll-wrap` 高度与 `scrollTop` 不变，收起收尾 `_cwUnlockMobileInputArea` 解除。
- **端侧分流**：移动（`max-width:480px`）走底部锚定 FLIP 扩展，PC（≥640px）保留 3.1.51 已验证的 FLIP 居中大卡；打断、`prefers-reduced-motion`、兜底定时器与收尾防闪沿用同一状态机。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（更新 3.1.49/3.1.52 移动断言并新增 3.1.53 占位锁 / 相对坐标 / 不解除 transform 断言）；390px 移动模拟复核展开 / 收起全程 `.chat-panel`、消息区 rect 与 scrollTop 恒定、composer 从输入栏向上扩展与缩回、快速打断、按钮命中，PC 回归 FLIP 开合，控制台无写卡器错误。

## v3.1.52：移动竖屏展开 / 收起改为整页 slide

- **问题**：3.1.51 移动竖屏与 PC 共用 WAAPI FLIP，同时插值 `left/top/width/height/border-radius/padding`，近全屏面板在动画中内部 flex 布局（文本区高度、按钮行、内边距）持续重排，移动端主线程压力大、观感为“卡片膨胀”而非原生整页转场；真机软键盘 / visualViewport 下收起测量内嵌目标也易偏移。
- **端侧分流**：`_cwIsMobileComposer()`（与 CSS `@media(max-width:480px)` 一致）判定移动竖屏，展开走 `_cwSlideAnimate` 从 `translateY(100%)` 上滑到 `0`，收起从 `0` 下滑到 `translateY(100%)`，仅动画 transform（GPU 合成），布局由移动全屏 class 提供，流畅且贴合豆包手机端转场；PC（宽屏 / ≥640px）保留 3.1.51 已验证的 FLIP 几何变形。
- **状态机复用**：slide 与 FLIP 共用 `__cwFlipAnim / __cwFlipTimer` 句柄，快速开合打断、`prefers-reduced-motion` 直切、兜底定时器全部沿用；收起收尾调整为先移除 `is-expanded / cw-composer-fullscreen` 再清内联 transform，避免滑出终态 `cancel()` 瞬间闪回全屏。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增移动判定 / slide 关键帧断言，版本同步 3.1.52）；390px 移动模拟复核展开上滑、收起下滑、按钮命中、安全区与复位，PC 回归 FLIP 开合与按钮命中，控制台无写卡器错误。

## v3.1.51：展开动画 FLIP 重做 + 收起钮遮挡修复

- **根因（收起钮被挡）**：遮罩 `#cwComposerExpandMask` 原挂在 `body`（z-index:1240），而 `#composer` 位于 `.app`（`position:fixed + transform + isolation:isolate`）创建的堆叠上下文内，其 z-index:1250 被限制在该上下文，导致 body 级遮罩整体盖在展开面板之上——收起钮与文本区被遮罩拦截点击（移动遮罩透明，视觉未暴露但同样拦截）。
- **层级修复**：遮罩改挂到 composer 最近的 `.app` 堆叠上下文（`_cwFlipMountRoot`，初始化与每次展开时校正父级），与 composer 同上下文比较，面板 z-1250 稳定高于遮罩 z-1240；遮罩仍盖住面板外背景并响应外部点击关闭。
- **收起钮位置**：展开态文本区右上预留 46px（`padding:10px 46px 4px 14px`），按钮 `z-index:6`、32×32 圆角实底 / 毛玻璃，固定在文本右上方（PC `top:10px;right:12px`，移动避让顶部安全区），不再与长文本或滚动条重叠；内嵌态仍为文本右上 30px 轻量图标。
- **动画彻底重做（FLIP）**：弃用 3.1.50 起点不连续的 CSS 关键帧，改由 WAAPI `_cwFlipAnimate` 驱动 `left/top/width/height/border-radius/padding` 从内嵌 rect 到展开 rect（PC 底部卡→居中大卡、移动底部卡→近全屏）连续变形，收起反向缩回测量到的内嵌位置；动画结束清内联交还 class，快速开合通过 cancel 并以当前视觉 rect 为起点打断，`prefers-reduced-motion` 下直接切换，兜底定时器防止结束事件丢失。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增 FLIP / 遮罩挂载 / 按钮预留 / 减少动态断言，版本同步 3.1.51）；PC 与 390px 移动真机复核 `elementFromPoint` 命中收起钮而非遮罩、文本可输入、按钮位于文本右上、展开 / 收起几何连续、快速开合与 Esc / 遮罩关闭，控制台无写卡器错误。

## v3.1.50：展开 / 收起双向动画优化

- **背景**：3.1.49 展开态只有进入动画（移动上滑、PC 高度过渡），收起时直接移除 `is-expanded`——移动端瞬间从全屏回到内嵌、PC 固定高度回到 `auto` 无法过渡，缩小过程生硬；展开 / 收起图标也是瞬切。
- **双向状态机**：收起不再立即移除展开态，而是先加 `is-closing` 播放退出动画，`animationend`（480ms 超时兜底）后由新增的 `_cwFinishComposerClose` 统一移除 `is-expanded / is-closing / cw-composer-fullscreen`、关闭遮罩并恢复内嵌高度；展开中再次点开可立即打断旧收起并重新进入，监听与定时器幂等清理，避免快速反复开合时误关新展开。
- **分端动效**：移动端展开自底部 `translateY(100%)→0` 上滑淡入、收起对称下滑退出（`.30s / .26s`，`cubic-bezier(.32,.72,0,1)` / `.55,.06,.68,.19`）；PC（≥640px）居中大卡 `translateX(-50%) + translateY + scale` 缩放淡入、缩小淡出，关键帧始终保留 `translateX(-50%)` 防止居中位移跳变；展开 / 收起图标替换时播放轻微弹性旋转（`cwComposerIconPop`）。
- **协调与清理**：遮罩淡入淡出与面板进出同步；展开态不再叠加 `height` 过渡，改由 transform / opacity 主导，避免双重动画；3.1.49 的展开隐藏 ⊕、移动近全屏贴边、细滚动条、解除移动三栏 transform 包含块等行为全部保留。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增退出动画 / closing 状态机 / 收尾函数 / animationend / PC 关键帧断言，版本同步 3.1.50）；PC 与 390px 移动视口真机复核展开进入、收起退出、快速反复开合、Esc / 遮罩关闭与收起后再次展开，控制台无写卡器错误。

## v3.1.49：展开态对齐手机豆包（展开隐藏 ⊕ / 移动近全屏 / 细滚动条）

- **背景**：用户提供手机豆包 App 真机录屏（35s，全程无旁白），逐帧还原主输入区在「输入多行 → 超 3 行滚动 → 点展开 → 近全屏编辑 → 收起」全过程的真机规格，据此修正 3.1.48 展开态与豆包不一致的细节。
- **展开态只留发送钮**：进入展开大编辑面板后，底部按钮行隐藏 ⊕（`#composer.is-expanded #chatAttachBtn{display:none}`），仅保留蓝色圆形 ↑ 发送钮并在展开态略放大（PC 38px、移动 42px），按钮行右对齐；收起回内嵌态后 ⊕ 自动恢复，⊕ 更多操作网格面板入口不受影响。
- **移动端近全屏白页**：移动展开由 3.1.48 的「8px 边距 + 22px 圆角浮卡 + 压暗遮罩」改为豆包式近全屏白色编辑页——`left/right/top/bottom:0`、`height:100dvh`、去圆角与投影，顶部与底部按 `env(safe-area-inset-*)` 留安全区，自底部 `translateY(100%)→0` 上滑进入（`.28s cubic-bezier(.32,.72,0,1)`），全屏面板自身盖住遮罩、移动下遮罩不再压暗；PC（≥640px）保留居中 880×74vh 大卡与遮罩点击收起。
- **超 3 行细滚动条**：文本区内部滚动时显示 5px 圆角细滚动条（`::-webkit-scrollbar` + `scrollbar-width:thin`），thumb 用 `color-mix` 取 `--ink` 透明度，明暗主题自适应；展开态 textarea 弹性填满、顶部对齐、独立滚动，进入时 `scrollTop=0`。
- **不变项**：内嵌态 1/2/3 行分档、≥3 行右上角对角展开钮、⊕ 粗描边圆圈与旋转 ×、蓝色 ↑ 滑入、3.1.47 ⊕ 网格 sheet、全部原 id / 事件与幂等初始化均保留；空态仍按既有要求只留最右 ⊕（不引入豆包原生相机 / 语音占位）。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增展开隐藏 ⊕、移动 100dvh 近全屏、上滑动画、细滚动条、3.1.49 日志断言，版本号同步 3.1.49）；PC 与 390px 移动视口真机复核展开 / 收起几何与按钮显隐。移动软键盘弹起时的底部避让沿用既有 `cw-keyboard-open` / `100dvh` 机制，建议在有模型的手机 ST 环境实测一次展开态键盘遮挡。

## v3.1.48：编辑用户消息截断后续 + 豆包风长方形圆角 composer

- **编辑截断修复**：编辑靠前的用户消息后点模态内蓝色 ↑（修改并重试）时，旧 `regenerateAnswerBelow` 仅在 `userIdx+1` 紧邻 assistant 时才 `splice` 截断；若其后第一条是连续用户消息或其他角色消息，会走「不删数组」分支直接 `callAIChat`，导致后续消息残留、新回答追加末尾。现改为先计算其后第一条 AI 回复用于快照回滚，再**无条件 `msgs.length = userIdx+1`** 截断该用户消息之后的全部消息（含后续用户消息与 AI 回复）、清理快照与分区状态，随后基于修改后的内容重新生成；非 silent 的气泡菜单重试仍保留原有二次确认粒度。
- **长方形圆角 composer**：主输入区由 3.1.47 的全胶囊（999px、textarea 与按钮同行）改为豆包式上下结构——文本区在上、底部按钮行在下，圆角 22px（移动端 20px）；⊕ 改为 2.4px 粗描边圆圈 + 2.8 加粗加号（hover 高亮、打开更多面板时旋转 45° 变 ×），蓝色圆形 ↑ 发送钮保留有字 / 生成中滑入。
- **行数分档与展开**：`_cwAutoGrowComposer` 按 computed line-height 与 scrollHeight 计算行数——1 行基础高度、2 行增高、达到 3 行封顶并在文本区右上角显示展开按钮、超过 3 行 textarea 内部滚动；点展开按钮 `#cwComposerExpandBtn` 给 composer 加 `is-expanded`，移动端近全屏（bottom/left/right 8px、height calc(100vh - 16px)）、PC 居中 880px 大卡（74vh），height 过渡向上扩展，按钮图标切为 shrink，遮罩 / Esc / 收起钮关闭后恢复内嵌分档；展开态 textarea 弹性填满并独立滚动。
- **兼容**：保留 3.1.47 的 ⊕ 更多操作底部网格 sheet（深度思考 / 资料优先 / 上下文 / 附件 / Agent 动作 / 写入酒馆 / 导入 / 发送内容 / 阶段与保存状态）、全部原 id 与事件、`has-text` / `is-busy` 发送钮逻辑；新增函数与初始化均幂等，bindEvents 渲染后调用 `_cwInitComposerExpand`。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增截断 / 分档 / 展开 / 粗 ⊕ / 版本断言）；PC 与 390px 移动视口真机验证行数分档、展开收起动画、⊕ sheet 与移动布局。编辑截断为消息数组纯逻辑，由新增单测断言（无条件 `msgs.length=userIdx+1`、首条 AI 快照回滚、快照 / 分区状态清理）加逐行代码复核覆盖；测试酒馆无可用模型，未跑完整重生成流，建议在有模型环境对「靠前用户消息 → 修改并重试」实测一次。

## v3.1.47：豆包风胶囊输入区 + ⊕ 底部网格面板收纳

- **背景**：参考豆包移动端输入区三张截图，把写卡器输入区改成手机 / PC 统一的胶囊形态，并把散落在 composer、聊天顶部工具条与顶栏的操作统一收进 ⊕ 展开的底部图标网格面板。
- **胶囊 composer**：空态只保留最右侧 ⊕（不新增相机 / 语音占位，写卡器本就无语音输入）；输入内容或添加附件后，⊕ 平滑左移、右侧滑入蓝色圆形 ↑ 发送钮（width / opacity 过渡）；生成中发送钮常驻（spinner + 3.1.46 长按停止），输入框聚焦光标、多行自适应与附件预览保留。
- **⊕ 底部面板**：点 ⊕ 图标旋转为 ×、面板自底部上滑（translateY + 遮罩淡入），遮罩 / × / Esc 关闭；4 列图标网格（PC 自适应多列）收纳：深度思考、资料优先、上下文用量（圆环 + 明细弹层）、上传图片 / 文件；Agent / MVU / 前端 / 继续 / 重做 / 查看进度 / 清空等 `#ctxActions` 动态动作；发送内容、写入酒馆、导入角色卡；阶段百分比与保存状态。顶栏仅保留「更多」与「关闭」。
- **安全实现**：所有控件保留原 id 与事件，渲染后由 `_cwMigrateToPlusSheet` 把真实 DOM 节点迁入网格（移动节点不丢监听器，`#ctxActions` 每次重建仍在面板内重绑）；原位置空壳 CSS 隐藏；上下文明细 `#cmPanel` 仍 portal 到 body 并提升层级；开关高亮、附件代理点击、长按停止等行为不变。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增 sheet 骨架 / 迁移 / has-text / 网格 CSS / 版本断言）；PC 与移动视口真机验证空态、有字态、面板开合与收纳动作。

## v3.1.46：去掉黄色暂停钮 + 长按真正停止

- **背景**：用户反馈生成中发送按钮的黄色圆形暂停方块多余，且长按停止后底层生成未真正中断（黄色“停止中”状态长时间挂起）。
- **UI 去黄**：生成中按钮不再注入白色暂停方块图标，改为中性深色底 + 旋转 spinner；长按过程保留底部进度条与按压缩放，进度条 / 光晕由琥珀色改为白色中性色；`is-aborting` 停止态去掉琥珀渐变与脉冲，改为中性深色，停止成功后随 finally 恢复发送态。
- **真停止链路**：`requestAbort` 在视觉 `AbortController`、按 `__cwCurrentGenId` 精准 `stopGenerationById` 之外，无条件兜底 `stopAllGeneration()` 与 ST 原生 `stopGeneration()`，并同步 `stopAgentLoop()`；解决 genId 缺失 / 酒馆助手不可用 / 精准停止失败时只置标志、HTTP 流仍在跑的问题。
- **看门狗兜底**：新增 6s 停止看门狗，若底层请求未在 finally 复位，强制 `setGenerating(false)` + `setEnabled(true)` 并清除停止态 class，避免按钮永久转圈；`_abortRequested` 仍保持 true，旧请求迟到结果在 callAIChat 检查点丢弃、不写入卡片；正常 finally 清除看门狗。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增多通道停止 / 看门狗 / 去黄静态断言）；真机 DOM 与长按钩子验证。

## v3.1.44：默认展开正文去折叠条 + Agent 正文 Markdown 规范

- **背景**：用户反馈两点——①「写卡器正文必须按照 Markdown 规范回答」；②「更多」里勾选「默认展开正文」后，正文仍带一条「答 正文 收起」折叠条，勾选默认展开就应直接平铺、不需要折叠条。
- **默认展开去折叠条**：`renderMessageSections` 在「默认展开正文」开关开启且当前为正文分区（`type` 为空或 `content`）时，跳过 `.cp-section-header` 折叠条，直接输出 `.cp-section-body`（仍走 `fmtBubble` Markdown 渲染）；代码 / 操作块 / 思考 / 标签等其他分区不受影响，仍保留折叠。新增 `.cp-section-flat` 收敛外层 margin 与 body 顶部 padding；开关 title 与「更多」菜单项提示同步更新为「正文直接平铺、不显示折叠条」，切换开关即时 `rerenderChatMessages`。
- **Markdown 规范强化**：系统提示词 `SYS_IDENTITY_CORE` ① 把「跟用户说明的话」从一句话扩成强制清单——`##`/`###` 标题分节、段落空行、`**加粗**` 与行内码、无序 / 有序列表、GFM 表格、引用、分隔线、代码围栏标注语言、标记成对闭合，禁止用 `====`/`【】`/纯缩进代替结构或把要点挤在一行；前端 `fmtBubble` 已支持标题 / 表格 / 列表 / 引用 / 代码等渲染。`:::` 操作块内的世界书条目 `content`、`description`、开场白等卡片正文仍遵循各自字段规范（世界书条目 YAML 中文格式、描述分段分点），不整体套 Markdown 围栏，避免两套结构冲突。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿（新增 3.1.44 平铺分支与 Markdown 规范断言）；真机桌面 / 移动视口验证开关切换与正文平铺。

## v3.1.43：豆包风聊天气泡 + 点击气泡直编 + composer 编辑区

- **背景**：参考手机端录屏与三张编辑区截图（紧凑有字 / 键盘展开多行 / 空态语音），把写卡器 Agent 聊天的消息视觉与编辑交互向手机豆包对齐。
- **气泡皮肤**：用户消息改为豆包蓝 `#0064FC` 实心气泡 + 白字 + 白色半透明多行下划线 + 柔和蓝投影，大圆角、尾角略收；AI 消息改为淡灰 `#F5F5F5` 圆角卡片 + 近黑字 `#1D1D1D`，行内 code 用白底胶囊；窄屏/触屏正文 15px、行高放宽、系统无衬线字体；暗色主题适配（蓝气泡提亮、AI 灰卡转深灰），流式生成中的临时气泡保持透明、完成后再套卡片。
- **点击直编**：用户消息单击气泡主体直接打开编辑（对标视频「点蓝色消息 → 底部修改抽屉」），AI 消息因含思考行 / 代码块 / 折叠分区，保留「修改 / 复制 / 撤回 / 重试」胶囊操作条；PC 精细指针下 hover 用户气泡浮现操作条，复制 / 撤回 / 重试入口不丢；点击图片、链接、代码、折叠头或正在选中文本时不触发编辑。
- **编辑区 composer 化**：旧居中 640px 弹窗升级为参考图一/二/三的大圆角 composer 卡片——白色圆角卡 + 柔阴影、左侧相机、右侧 ⊕ 与蓝色圆形 ↑ 主按钮，空内容时主按钮禁用、有内容高亮，文本框多行自适应高度，右上角展开全屏编辑；窄屏/触屏变为底部抽屉并通过 visualViewport 做键盘避让与底部安全区适配。主按钮为「修改并重试」（支持 Ctrl/⌘+Enter），次按钮「仅保存」；⊕ 菜单兜底提供复制原文 / 撤回本条 / 重试生成 / 展开全屏，移动端用户消息也能访问这些操作。完整复用既有保存校验、图片 payload 保留、AI 改动 diff 反馈与修改后重试语义。
- **本轮未做**：图三的语音输入按钮（写卡器当前无语音输入能力，避免放假按钮）；相机按钮本轮仅保留本条已有图片、不新做图片上传管线（后续可接主输入框图片上传）。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿；真机主世界钩子与 UI 截图验证。

## v3.1.42：MVU 开场白改为「遵循输出格式与更新规则」，不再强制变量非空

- **背景**：3.1.41 曾按「开场白 `<UpdateVariable>` 内各个变量不为空」加入提示词铁律与 `_cwCheckMvuOpeningEmptyVars` 空值检测（保存 warn `MVU_OPENING_EMPTY_INITVAR` + 导出 console 告警）。用户反馈「也不用一定，按照角色卡的变量输出格式和变量更新规则就行」——MVU 协议中动态集合 `{}`/`[]`、nullable `null`、初始空串在该卡 schema 与更新规则允许时是合法初始状态，脱离卡片规则的静态判空会误报。
- **提示词纠偏（4 处）**：主系统提示词开场白1、备用开场白、手动「生成开场白」`prompts.opening` 模板、`MVU_INITVAR_SPEC` 方案A/B，统一从「禁止空值 / 必须填到叶子值」改为「**格式与更新规则合规优先**」：
  - 结构遵循第5条 `[mvu_update]变量输出格式`：`<UpdateVariable>` + `<Analysis>` + `<JSONPatch>`（开场白开局块用 `<initvar>` 全量或 `<JSONPatch>` 增量），JSONPatch 操作限 `replace/delta/insert/remove/move`；
  - 路径 / 类型 / 操作语义遵循第3条 `[mvu_update]变量更新规则`（check/type/range、delta/replace 语义、`_`/`$` 只读字段禁改），并与第1条 zod schema、第2条 `[InitVar]` 字字对应；
  - 值按 schema 与规则填写，**规则允许的 `{}`/`[]`/`null`/空串可正常使用，不强制非空、不为凑满值编造与设定不符的数据**；仍禁止非法 JSON、未知操作、路径错位、改写只读字段与 `待生成/xxx/TODO` 占位。
- **校验层调整**：删除 `_cwCheckMvuOpeningEmptyVars` 函数与 `window.__cwCheckMvuOpeningEmptyVars` 钩子，移除 `validateCardData` 的 `MVU_OPENING_EMPTY_INITVAR` warn 与 `buildExportCard` 的导出空值 console.warn；**保留** 3.1.40 的 `_cwCheckMvuOpeningTags` 标签存在性校验（`<UpdateVariable>` 与 `<StatusPlaceHolderImpl/>` 必须存在，仅 warn 不阻断）。空值是否合法交给该卡自身规则与 MVU 运行时 schema 校验，写卡器不做脱离上下文的判空。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿；3.1.41 空值检测用例随函数移除，新增 3.1.42 断言（函数定义与 warn code 已移除、提示词新口径与 5 种操作、changelog 条目）；真机主世界钩子与 UI 版本号验证。

## v3.1.41：MVU 开场白 UpdateVariable 内变量非空校验

- **需求**：3.1.40 保证 MVU 开场白含 `<UpdateVariable>` 与 `<StatusPlaceHolderImpl/>`，但未约束初始化块内部变量是否填值；AI 偶发产出 `好感度:`（裸键留空）、`物品: []`、`心情: null` 或 `<JSONPatch>` 里 `value:""`，导致 MVU 开局变量为空、状态栏首屏缺数据。本版要求：**有 MVU 时，开场白 `<UpdateVariable>` 标签内的各个变量必须不为空**。
- **检测函数**：新增自包含纯函数 `_cwCheckMvuOpeningEmptyVars(firstMes, altGreetings, hasMvu)`（挂 `window.__cwCheckMvuOpeningEmptyVars` 调试钩子），仅扫描开场白文本内的 `<UpdateVariable>…</UpdateVariable>` 块（未闭合取到文末），分两类载体：
  - `<initvar>` YAML：逐行轻量解析（无外部依赖），识别叶子空值——冒号后无值、`null`/`~`、`""`/`''` 空串、`[]`、`{}`、块标量 `|`/`>` 无内容；**父映射容器键**（如 `世界:` 下一行是更深缩进的 `日期:`）不误报；数值 `0`、布尔 `false`、引号内 `"null"` 均为合法非空；行尾注释（引号外 `#`）先剥离。
  - `<JSONPatch>`：`JSON.parse` 后遍历 `add`/`replace` 操作，`value` 为 `null`/空串/`[]`/`{}` 即报；`remove`/`move` 无 `value` 合法不查；非法 JSON 跳过（交由其他校验）。
  - 非 MVU、空开场白（按需未生成）、无 UpdateVariable 块均返回空数组；`first_mes` 与每条 `alternate_greetings` 分别定位（`开场白1(first_mes)` / `备用开场白N`）。
- **接入**：① `validateCardData` 在 3.1.40 标签检测后追加空变量检测，推 `warn`（code=`MVU_OPENING_EMPTY_INITVAR`，不阻断保存，`errors` 只收 error/fatal）；② `buildExportCard` 导出 / 写入最终关口在标签复核后追加 `console.warn`。与 3.1.40 一致，**只告警不自动编造初始值**（initvar 需与第1条 zod schema / 第2条 InitVar 路径一致，自动填值易产生非法 YAML）。
- **提示词层（让 AI 一次写对）**：主系统提示词开场白1 段新增「3.1.41 开局变量非空铁律」，手动「生成开场白」`prompts.opening` 模板与 `MVU_INITVAR_SPEC` 方案A/B 同步要求每个变量填到叶子值、禁止空值与 `待生成/xxx/TODO` 占位，并给出嵌套对象示例；明确区分两个场景——**静态 `[InitVar]` 世界书条目**里的动态集合仍可用 `{}` 占位（zod `prefault({})`，是 schema 默认模板），而**开场白开局块**代表这一局的具体状态，必须填实。
- **口径说明**：`[]`/`{}` 在开场白块内也会以 warn 提示（贴合字面「不为空」），但 warn 不阻断；若某开局确实从空背包 / 空标志开始，可忽略该条提示。若希望把空变量升级为「必须填完才能保存」的 error 硬拦截，可后续调整级别。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿；新增 3.1.41 用例覆盖 YAML 裸键 / 空串 / null / 空集合 / 父容器 / 0 与 false / JSONPatch add 空 value 与 remove 豁免 / 非 MVU 与空开场白跳过 / 多开场白定位；真机主世界钩子与 UI 版本号验证。

## v3.1.40：开场白按需生成 + MVU 开场白双标签 + 状态栏多楼层联动治理

- **需求1：开场白只有在用户明确需要时生成**。旧主系统提示词把 `::: set first_mes` / `alternate_greetings` 作为默认字段模板，AI 做卡时倾向于默认产出开场白。本版把主提示词开场白段改为「★按需生成，默认不输出」：仅当用户明确要求写开场白 / 开局 / 第一句话 / 开场，或手动点「生成开场白」快捷动作（`prompts.opening`，按钮本身即明确入口，保留）时才输出；未要求直接跳过该字段，不为卡片完整度自动补。同步移除 `FIRST_MES_EMPTY` 校验 warn（按需后空开场白正常，不再黄色告警），结构化观察进度行由 `开场白 ✗` 改为 `—（按需生成）`，欢迎页文案改为「开场白按需生成」。保存 / 合并层（`mergePartial`、40237 正向意图兜底）保持不变——提示词闸门让 AI 默认不输出，用户明确要求时仍正常写入。
- **需求3：有 MVU 时开场白必须含 `<UpdateVariable>` 与 `<StatusPlaceHolderImpl/>`**。主提示词与手动开场白模板均按「MVU / 非 MVU」区分：MVU 卡的开场白1 与每条备用开场白都必须含 `<UpdateVariable>` 开局初始化块（`<initvar>YAML</initvar>` 或 `<JSONPatch>[...]</JSONPatch>`），并以 `<StatusPlaceHolderImpl/>` 作为整条开场白最后一行；非 MVU 卡不手写占位标签（保存时自动补）。新增自包含纯函数 `_cwCheckMvuOpeningTags(firstMes, altGreetings, hasMvu)`（挂 `window.__cwCheckMvuOpeningTags` 调试钩子）：空开场白跳过，MVU 卡逐条检查两个标签，缺失返回可读原因。接入两处：① `validateCardData` 校验面板对缺失项推 `warn`（code=`MVU_OPENING_MISSING_TAGS`，不阻断保存，`errors` 只收 error/fatal）；② `buildExportCard` 导出 / 写入最终关口在 StatusPlaceHolder 兜底追加后复核，缺失 `console.warn`。**不自动注入 `<UpdateVariable>`**：initvar 需合法 YAML 且与第1条 schema / 第2条 InitVar 路径一致，自动编造易致 MVU 开局解析失败；`<StatusPlaceHolderImpl/>` 仍由 `buildExportCard`（hasMVUEntries 门控）与 `saveStatusBarToCard` 装配层幂等兜底追加。
- **需求2：MVU 变量更新不要一更新就刷新全部楼层（状态栏问题）**。根因在显示层：固定正则6 `[美化]MVU状态栏` 对所有楼层的 `<StatusPlaceHolderImpl/>` 做 markdownOnly 替换（`min/max_depth=null`、`run_on_edit=true`），每个楼层的状态栏 iframe 又在 `init` 中无参 `populateCharacterData()`（回退 `getAllVariables()` 全局最新值）并监听全局 `VARIABLE_UPDATE_ENDED`，于是任一楼层变量更新，所有历史楼层状态栏实例一起被事件回调刷新；叠加第7条常驻提醒强制 AI 每层回复末尾输出占位符。本版在**生成资产层**修复（MVU 运行时属外部扩展，写卡器只产出正则 / 状态栏脚本 / 条目 / 提示词）：
  - 状态栏标准模板 `MVU_STATUS_BAR_TEMPLATE` 的 `init` 新增 `_cwIsLatestStatusMessage()` 楼层守卫（`getMessageId()` + `getChatMessages(-1)` 取最后一条 assistant 消息 id 比较；取不到上下文时回退 `true` 保证最新楼层正常）；`init` 优先用 `getVariables({type:"message"})` 当前楼层快照渲染，**仅最新楼层** `eventOn(VARIABLE_UPDATE_ENDED)` 实时刷新，历史楼层不监听全局事件、保持 init 时的楼层快照，不再随最新变量联动。
  - 现行状态栏生成规范（mvuSpecBlock 第8条 init 固定写法 + JS 红线）同步强制该守卫；`MVU_EXTRA_SPEC` 正则三件套说明新增「多楼层联动治理」段。
  - 第7条 `<状态栏>占位符提醒` 正文 `generateStatusPlaceholder()` 的 rule 由「每次回复最末尾必须输出」收紧为「仅当前最新一条回复末尾输出一次，不在开场白 / 历史回顾 / 非最新楼层重复」。
  - 固定正则6 的 `run_on_edit=true` 与深度保持不变：`run_on_edit` 仅在编辑历史消息时按当前变量重渲染该楼层（既有修复，注释明确），与「变量更新事件跨楼层联动」是两条路径；正则深度（min/maxDepth）在 display/prompt 路径基准不同且历史注释存在歧义，本版不贸然限制，避免误伤最新楼层状态栏。若希望历史楼层**完全不显示**状态栏（而非保留快照），可后续在正则6 加经真机验证的深度限制。
- **验证**：`node --check` 与 `tests/v329-port.test.mjs` 全绿；新增 3.1.40 用例覆盖 `_cwCheckMvuOpeningTags`（非 MVU 跳过 / 空开场白跳过 / MVU 缺标签 / alt 多条）与三条需求的提示词、模板、第7条 rule、守卫字符串断言；真机重启酒馆、cp 四文件后经主世界钩子与 UI 版本号验证。

## v3.1.39：AI 回复尖括号开标签自动补全（cleanAIReply）

- **需求**：AI 输出 XML 风格标签（`<Analysis>`、`<UpdateVariable>`、`<JSONPatch>` 等）时偶发漏写开标签结尾的 `>`，例如 `<Analysis` 后直接换行或紧接下一个 `<UpdateVariable`，导致后续正则 / 解析器匹配失败、前端渲染吞掉后续内容。本版在 AI 回复最终清洗 `cleanAIReply` 中新增字符级补全，保证进入解析 / 渲染的文本标签尖括号闭合。
- **补全规则（用户明确）**：① 文本不含 `<` 时原样返回，不做任何处理；② 仅对标签形态的 `<` 生效——`<` 后可选 `/` 再跟字母起始的标签名（`<Tag`、`</Tag`），`a < b`、`<=`、`<1` 等非标签 `<` 不进入标签态；③ 标签态中遇到下一个标签形态 `<` 时，先在其前面补 `>`（闭合前一个漏写的开尖括号）；④ 全文扫描结束仍处于标签态时，在末尾补 `>`。
- **代码区域保护**：写卡器生成大量 script / regex 代码，其中 `<` 常是比较运算符（`i < n`）或箭头 / HTML 片段。扫描器对三类代码区整体原样跳过、不做补全：三反引号代码围栏（含未闭合围栏）、行首 `:::` 动作操作块（`::: upsert/update/delete/set/rename` 到闭合 `:::`，块内 JS 整体保护）、行内反引号代码；代码区跨越时保留外层标签态，代码块本身不作为标签边界。
- **与既有截断兜底的分工**：本函数只补「开标签自身的结尾 `>`」（`<Analysis` → `<Analysis>`），不补 `</Analysis>` 配对闭合标签；后者仍由 `detectTruncation`（位置法检测开 / 闭标签缺失）与 `salvageUnclosedBlocks`（文末追加 `</Tag>`）负责，两者互补、幂等。
- **接入与验证**：`cleanAIReply` 在所有标签剥离 / 空行收敛之后、`trim()` 之前调用 `_cwCloseUnclosedAngleTags`（try/catch 兜底，异常不阻断回复）；新增 `window.__cwCloseAngleTags` 调试钩子，单测覆盖无 `<`、正常成对 / 自闭合 / 闭合标签、文末缺 `>`、跨标签补 `>`、围栏 / 操作块 / 行内代码保护、非标签 `<` 与跨代码块混合场景。

## v3.1.38：更多→偏好「展开时显示任务角标」开关（默认关，勾选启用）

- **需求**：3.1.23 起悬浮球在面板收起、后台生成 / 写入时显示橙红转圈角标，但原显示条件 `show = busy && _hidden` 使主面板一展开就移除角标（旧设计认为“界面内已有状态，不重复打扰”）；重度用户边看面板边切换窗口时会失去任务状态锚点。本版在偏好中提供可选开关，开启后面板展开且任务运行中也在悬浮球显示角标。
- **位置与交互**：顶栏「更多」浮层 →「偏好」分组（紧接「显示思考内容」）新增 `#floatBadgeWhenOpenBtn` 整行开关，复用 `.mm-item[aria-pressed=true]` 激活高亮与右侧 `✓` 样式；初始 `aria-pressed="false"`，点击持久化到 `localStorage.szxq_float_badge_when_open`（`'1'` 开 / `'0'` 关，缺省关），切换 toast 反馈，刷新后保留。
- **显示逻辑**：悬浮球 500ms 轮询 `_cwUpdateFloatBadge` 复用既有忙碌探测（iframe `__cwIsBusy`、`composer.is-busy` / `sendBtn.is-waiting` / `streamPreview` / `.typing` DOM 信号、`saveBtn.disabled` 写入态）；显示条件由 `busy && _hidden` 改为 `busy && (_hidden || _badgeWhenOpen)`——收起态行为完全不变（始终显示），开关仅放行「面板展开」这一新增场景；展开态角标 title 标注「面板展开中，任务运行中」。
- **边界**：开关默认关闭（opt-in），不改变老用户既有体验；角标为 `pointer-events:none` 纯指示，不拦截悬浮球点击 / 拖拽；本版仅覆盖运行中橙红角标，「任务完成后变绿 + 点击界面其他地方消失」的完成态通知留待后续版本。

## v3.1.37：更多→偏好「写入前删除同名角色」开关（默认关，勾选启用）

- **需求**：旧卡重新写入时世界书不按原结构填充、清空后旧条目仍残留；根因之一是写卡器步骤1「创建或获取角色卡」对同名角色只复用不删除，且世界书写入为 upsert（覆盖命中条目、追加未命中条目），不会删除本次未包含的旧条目。本版在偏好中提供可选的「写入前删除同名角色」能力，勾选后写入酒馆前先干净删除同名旧卡及其绑定主世界书，再走全新写入。
- **位置与交互**：顶栏「更多」浮层 →「偏好」分组（紧接「写入后打开角色」）新增 `#deleteSameNameBtn` 整行开关，复用 `.mm-item[aria-pressed=true]` 高亮与右侧 `✓` 样式；初始 `aria-pressed="false"`，点击持久化到 `localStorage.szxq_delete_same_name_before_save`（`'1'` 开 / `'0'` 关，缺省关），切换 toast 反馈，刷新后保留。
- **执行链路（saveCharacter 步骤0，步骤1 创建/获取之前）**：开关开启时调用新增 `_cwDeleteSameNameBeforeSave(name)`：① 从 `SillyTavern.getContext().characters` 收集所有同名角色（ST 允许同名不同 avatar，逐个处理），无同名直接返回、不弹窗不打扰；② 有同名先 `uiConfirm` 当次确认，列出角色名 / avatar、将连带删除的主世界书名，并明确「聊天记录保留」，用户取消则中止写入（不删不写，finally 恢复按钮）；③ 角色删除走 `POST /api/characters/delete`，body `{ avatar_url, delete_chats:false }`（保留历史聊天文件，不依赖酒馆助手扩展）；④ 读取旧角色 `data.extensions.world`（兜底 `data.character_book.name`）得到绑定主世界书，去重后 `POST /api/worldinfo/delete {name}` 连带删除，使步骤5 世界书全新创建；世界书删除失败仅告警并入 `_saveWarnings`，不阻断角色删除与后续写入；⑤ 删除后 `_refreshCharacterList()` 刷新角色列表，确保步骤1 走新建分支。
- **安全边界**：开关默认关闭（opt-in）构成第一层授权；仅在「确实存在同名卡」时弹第二次当次确认，无同名不打断；删除角色时 `delete_chats=false` 保留聊天记录；世界书可能被其他角色共用，确认框已明确提示连带删除范围；删除失败（HTTP 非 2xx）直接抛错中止，避免半删状态下继续创建同名卡。开关关闭时完全维持旧行为（同名复用 + 世界书 upsert）。
- **与参考脚本关系**：参考酒馆助手脚本「删除角色卡时删除绑定的主要世界书」通过监听 `CHARACTER_DELETED` 事件、按 `data.character_book.name` 调 `deleteLorebook` 实现；本版在写卡器主动写入链路中等价实现「删角色 + 删绑定主世界书」，但不依赖酒馆助手、改为写入前显式确认与 REST 直连，并额外保留聊天记录。

## v3.1.36：更多→偏好「写入后打开角色」开关（默认关，勾选启用）

- **需求**：把角色卡写入（导入）酒馆后，写卡器界面自动关闭，并直接在酒馆里打开该角色，省去手动切回酒馆、在角色列表里找卡的步骤；该行为属于强打扰收尾，必须**默认关闭、勾选才启用（opt-in）**。
- **位置与交互**：顶栏「更多」浮层 →「偏好」分组（与「默认展开正文」「显示思考内容」同组）新增 `#importOpenCharBtn` 整行开关，复用 `.mm-item[aria-pressed=true]` 激活高亮与右侧 `✓` 样式；初始 `aria-pressed="false"`，点击切换并持久化到 `localStorage.szxq_import_open_char`（`'1'` 开 / `'0'` 关，缺省关），切换时 toast 反馈，刷新后保留。
- **触发时机**：仅在顶栏「写入酒馆」`saveCharacter` 主流程全部成功（角色卡主体写入、世界书 / 脚本 / 正则同步完成，成功或部分资产警告 toast 之后、`catch` 之前）才判断开关；写入失败走 `catch` 提示，不关闭界面。
- **执行顺序**：开关开启时先调用新增 `_cwOpenCharacterInTavern(name)`——按角色名在 `SillyTavern.getContext().characters` 中定位索引（带短重试，兼容列表尚未刷新），经 `_tavernFn('selectCharacterById')` 间接取得酒馆原生切换函数并触发（不使用 `await st.selectCharacterById` 字面，兼容既有源码结构测试）；切换调用以 6s 竞速、失败仅 `console.warn` 并以宿主 toastr 提示，不阻断收尾；随后 `closeModal(true)` 立即销毁写卡器 iframe，露出酒馆主界面，角色切换在父文档继续完成。开关关闭时完全维持旧行为（写入后停留在写卡器）。
- **边界**：新建卡尚无聊天文件时，酒馆 `selectCharacterById` 内部加载聊天可能较慢或偶发 500（3.0.10 曾因此刻意不在写入流程切换）；本版把切换放在所有写入步骤之后且不阻塞关闭，即使切换失败也不影响已落库的角色卡，用户可在酒馆角色列表手动打开。

## v3.1.35：模型自动刷新开关 / 悬浮球左右停靠与点外关闭 / 正则自动剥壳与写入同步开关

- **模型徽章「自动刷新」开关**：3.1.34 的徽章默认每 4s 轻量轮询、每次构造生成参数前再刷新一次，部分用户希望手动掌控刷新时机。本版在徽章详情弹层新增 switch「自动刷新当前模型」（持久化 `cw_model_auto_refresh`，默认开）；关闭后停止轮询与生成前 render，仅在点「立即同步」或重开写卡器时更新，徽章状态点变灰提示暂停态；重新开启立即刷新一次。写卡器仍不单独切换模型，生成始终走酒馆当前模型。
- **悬浮图标左右停靠与菜单点外关闭**：PC 端写卡器预览面板在右侧，悬浮球默认右侧会遮挡预览（Andy 截图红箭头所指）。本版首次使用（无位置存档）且为精细指针 / 宽屏时默认完整停靠左侧（`edge=left, gap=8`，非半隐藏 dock）；长按快捷菜单在「上传图标」后新增「停靠左侧 / 停靠右侧」两个单选项，当前 `dock/edge` 锚定侧高亮、描述变为「当前停靠位置」，点击调用 `placeSide()` 锚定并持久化，窗口缩放由既有 edge/ratio 锚定逻辑保持同侧；老用户已有位置记忆不迁移，移动端保持右侧。同时修复长按菜单只能点按钮关闭的问题：菜单与 `onDocClick` 挂在父文档，点击写卡器编辑器 iframe 内部时事件不冒泡，本版在菜单打开时向编辑器 `contentDocument` 注册 capture 阶段 `pointerdown` 监听，点外部即 `closeQuickMenu()`，关闭 / 卸载时解绑，Esc 关闭保留。
- **正则自动化两个开关**：正则脚本管理弹窗底部（「一键剥外壳」右侧）新增两个 switch（持久化，默认开）：①「自动剥壳」`cw_rx_auto_strip`——在 `normalizeRegexScripts`（弹窗保存 / 导入 / 导出汇聚）与 `_convertRegexScript`（写入酒馆转换）两处对 `findRegex/replaceString` 调 `_cwStripRegexMarkdown`，仅剥除首尾成对 markdown 围栏，幂等无损；②「写入时同步」`cw_rx_auto_sync_on_save`——顶栏「写入酒馆」主流程的三个正则写入函数（`_tavernWriteRegexScripts/_tavernWriteCustomRegexes/_tavernWriteFrontendRegexes`）在 `opts.auto` 且开关关闭时跳过并 toast 提示，角色卡本体 / 世界书 / 脚本 / 封面不受影响；正则弹窗内「保存并同步酒馆」为手动强制同步，不传 `auto`，始终可用。

## v3.1.34：左上角当前模型徽章 / 世界书条目窄窗防挤压 / 条目吸顶与折叠滚动定位

- **左上角「当前酒馆模型」徽章（PC 优先设计）**：写卡器本身不单独切换模型，生成经酒馆 `generate` 接口、`_cwBuildGenParams` 不写 `model`，始终跟随酒馆当前配置；旧版顶栏完全看不到当前用的是哪个模型，酒馆换模型后只能靠刷新页面感知。本版在主顶栏左上角（标题旁）新增胶囊徽章：AI 图标 + 状态点 + 模型名（超长省略）+ 来源标签（OpenAI 兼容 / Claude / Gemini / DeepSeek 等，由 `ctx.mainApi` 映射）；点击展开详情弹层（模型 / 来源 / 接口 host，不显示密钥），提供「立即同步」（重读 `SillyTavern.getContext()` 的 `chatCompletionSettings.model` 与 `mainApi`，带旋转反馈与 toast）和「复制模型名」；打开写卡器时读取一次、模态可见时每 4s 轻量轮询、每次构造生成参数前再刷新，手动同步即时生效。
- **世界书条目窄窗名称防挤压**：右侧预览面板（`#previewBody`）世界书条目 `<details class="pv-entry">` 的 summary 原为单行 flex，右侧标签组 `flex-shrink:0` 且不换行，PC 窗口收窄 / 三栏压缩时把条目名压到 0 宽、看似「挤没」。本版 summary 允许换行，名称主区 `flex:1 1 140px;min-width:96px` + 省略号，标签组可收缩换行；`@media (max-width:1400px)` 下标签组换到名称下方整行左对齐，名称始终保留可见宽度，并给名称补 `title` 完整提示。
- **条目独立吸顶 + 折叠滚动定位**：旧版只有世界书分区总标题（`.pv-section > h3`）sticky，条目展开长正文后想收起必须滚回顶部；本版让展开态条目 summary `position:sticky` 吸顶，顶部偏移 `--pv-entry-sticky-top` 由 `_pvUpdateStickyBar` 按常驻吸顶条高度实时注入（z-index 低于分区标题与吸顶条，避免层叠遮挡）。同时修复「收起条目后视图跑到下方」：在 doc 捕获层记录 summary 点击前相对 `#previewBody` 视口顶的位置，`toggle` 后用 `requestAnimationFrame` + 320ms 兜底按 `body.scrollTop` 补偿位移（严守预览栏教训：绝不用 `scrollIntoView`，避免 `.main` 三栏横排被横向滚偏）。

## v3.1.33：tab 横滚边界吞掉 / 思考通道核心事件兜底 / 悬浮钮比例记忆

- **四分类标签横滚到头不再误带整栏滚动**：3.1.32 的滚轮逻辑在标签条滚到左右边界时会放行事件，鼠标继续滚动会连带纵向滚动到下方按钮栏、容易误操作；本版改为标签条可横滚时一律 `preventDefault` 并转横向 `scrollLeft`，到边界由浏览器 clamp 停住、绝不冒泡，仅当标签内容不溢出时才放行整栏纵向滚动。
- **Agent 思考通道加固（参考 chatbox-lite）**：Andy 反馈酒馆主聊天与 chatbox-lite 均有原生思考，但写卡器 Agent 诊断 `toggle=true / finalChars=0`。根因是写卡器静默生成（`should_silence`）下只订阅了酒馆助手的 `js_reasoning_token_received_fully`，该事件在部分环境未透传，而流式 `generate` resolve 也不返回 reasoning 字段。本版：
  - 新增订阅酒馆核心 `STREAM_REASONING_DONE`（`stream_reasoning_done`，payload 为完整思考）作为完成态兜底，主流式路径与 FE/Agent 父页面路径同步覆盖；
  - 思考字段提取参考 [lfbear/chatbox-lite](https://github.com/lfbear/chatbox-lite) 补全 OpenAI 兼容 `reasoning_content` / `reasoning` / `thinking`、Anthropic `content[].thinking`、Gemini `parts[].thought` 与 `delta` / `responseContent` 嵌套；
  - 「导出诊断信息 → 思考内容通道」新增核心完成事件是否收到、酒馆助手事件是否触发、`generate` 返回类型与顶层键、当前环境可用的 reasoning 事件名，便于下一轮直接定位是「事件未发」还是「字段未提取」。
  - 说明：云主机无真实模型 key，本批无法在云端复现思考流；请在本机更新后复测，若诊断仍为空，把导出的诊断报告（含新增字段）发回开发者。
- **悬浮图标靠右位置记忆与最大化闪烁**：旧逻辑只在拖到距边 ≤18/96px 时记录 `dock/edge`，靠右但离边较远时只存绝对 `posX`，刷新后窗口最大化变宽，旧坐标相对新视口停在屏幕中间（左侧因 x 很小天然稳定）。本版新增自由位置水平比例 `ratioX` 持久化，未贴边时按 `ratioX × (视口宽 - 图标宽)` 随窗口缩放重算；resize 由 100ms setTimeout 节流改为 rAF 逐帧跟随，消除最大化动画期间图标停留旧位再跳的闪烁；图标首次定位前先 `visibility:hidden`，定位后再显示，避免首帧闪到默认位置。

## v3.1.32：四分类横滚纠正 / 模式记忆 / 修改并重试 / 正则可视化编辑

- **通用提示词四分类横滚纠正**：3.1.28 误把「通用提示词」面板里带开关的发送项卡片横排成卡片行；本版恢复为纵向列表，改为让顶部【通用提示词 / 写作内容 / 发送数据 / 专项规范】四个分类标签像聊天区快捷条一样支持鼠标滚轮横向滚动与按住拖拽，到达边界自动交还整栏纵向滚动，移动端保持触摸滑动。
- **Agent / 正常模式记忆**：模式切换写入本地存储，刷新后不再回到默认 Agent 模式。
- **消息「修改并重试」**：消息编辑弹窗新增按钮，保存后立即重新生成（用户消息以新内容重发并重生下方 AI 回复；AI 回复按既有重试规则重新生成），一次完成，无需先保存再手动重试。
- **正则脚本可视化管理**：「发送内容 → 专项规范」顶部新增「正则脚本管理」入口，可编辑名称 / 查找正则 / 替换字符串 / 停用状态，一键剥除 AI 误加的 markdown 代码外壳，支持新增 / 删除，保存到当前卡并可直接同步到酒馆正则面板。
- **思考诊断补全**：「更多 → 导出诊断信息」新增「思考内容通道」一节，导出显示思考开关状态与最近一次 reasoning 通道的实时 / 原始 / 最终字数，便于区分「开关未开」与「模型 / 中转站未返回思考内容」。

## v3.1.31：顶栏双钮无底色描边 + 黑白主题自适应

- 去掉蓝紫/青绿渐变实心底，「写入酒馆」「导入角色卡」改为透明底描边按钮：边框与文字走写卡器主题变量（`--ink` / `--ink-soft` / `--surface-soft` / `--accent`），浅色、深色主题下都清爽统一。
- 图标由 AI 白色位图换回 `currentColor` 线性 SVG（save/download），随主题自动变色、小尺寸锐利；hover 仅给次级面淡底与轻微上浮，移动端保持 36px 圆形描边钮。

## v3.1.30：顶栏双钮 AI 图标内嵌

- **AI 生成专属图标**：顶栏「写入酒馆」（蓝紫）与「导入角色卡」（青绿）两个主按钮改用 AI 生成的白色透明底 PNG 图标，替换原线性 SVG 字形；图标经裁剪、缩放与小尺寸清晰度校验，在渐变底上保持高对比。
- **base64 内嵌**：两张图标以 data URI 直接内嵌进 `cardwriter.js`（`CW_ICON_SAVE_B64` / `CW_ICON_IMPORT_B64`），模态为 srcdoc iframe，相对路径会 404，内嵌保证单文件可用；PC 16px、移动端 18px 自适应。

## v3.1.29：顶栏双主钮克制化重设计（PC + 移动端）

- **「写入酒馆」与「导入角色卡」双钮重设计**：按复核意见保留两个顶栏主按钮（蓝紫写入、青绿导入），PC 为带文字胶囊、手机端统一为 36px 圆形图标钮；保留品牌渐变、细描边、柔和投影与轻微顶部高光（有质感、不做极简扁平），移除常驻呼吸光晕、周期扫光、图标弹跳、hover 放大与霓虹外扩光环等炫技动效，仅在悬停/按压时给出轻微反馈；`prefers-reduced-motion` 下完全无过渡。
- **恢复顶栏「导入角色卡」按钮**：3.1.28 曾按反馈移除，现保留在「写入酒馆」旁，点击仍打开同一个导入角色卡弹窗；预览头部与「更多 → 工作区」的导入入口保持不变。

## v3.1.28：世界书正文污染修复 / 提示词横向滚动 / 备用开场白编辑 / 图标与动效精修 / 思考链路二次修复

- **世界书条目正文污染根治**：AI 输出的驼峰元信息（`ignoreBudget=true`、`matchWholeWords=false` 等）与蛇形写法现在等价识别并从正文剥离，不再残留在条目第一、二行；`disable`/`keysecondary` 等异形别名同步兼容。新增自创包裹标签清洗：`<铁律_id10>`、`<写作提示词_id3>` 这类「中文名/英文名 + `_id数字`」标签只剥标签、保留内部正文；合法的 `<StatusPlaceHolderImpl/>`、`<UpdateVariable>`、`<story>` 等标签不受影响。
- **通用提示词区 PC 横向滚动**：左侧「通用提示词 / 写作内容 / 发送数据 / 专项规范」卡片行在 PC 端改为横向滑动（类似聊天区顶部快捷按钮条），鼠标滚轮在卡片行上直接横向滚动，到达边界后恢复整栏纵向滚动；手机端保持纵向堆叠。
- **备用开场白可查看可编辑**：预览栏每条备选开场白独立成段、显示字数，双击即可编辑保存；支持「新增备用开场白」手动添加；修复数组字段在编辑弹窗里被 `String(数组)` 逗号拼接的问题，按真实下标读写。
- **图标与顶栏精简**：移除右上角「导入角色卡」大按钮（入口保留在预览头部与「更多 → 工作区」）；导入/导出图标换成托盘下载/上传语义图标（↓ 入托盘 = 导入、↑ 出托盘 = 导出），跨平台一致。
- **「写入酒馆」去闪烁**：主 CTA 去掉常驻呼吸光晕、周期扫光与图标弹跳，改为静态品牌渐变 + 克制的悬停提亮上浮 + 明确按压反馈；`prefers-reduced-motion` 下完全无动画。设计依据：工具类主按钮的无限循环动效会持续抢夺注意力、制造焦虑感，应只在用户交互时回应。
- **思考内容链路二次修复**：摘要合并等增量重绘不再因漏传 reasoning 而清空思考行（缓存回退 + 流式实时思考累积兜底）；当模型/中转站本轮未返回 reasoning 通道时，明确提示「开关只控制显示、无法凭空生成」并写入 `window.__cwReasoningDiag` 诊断，不再表现为「打开没反应」。

## v3.1.27：备用开场白误报截断修复 / 续写上游故障快速失败 / 断点续写协议感知

- **开场白误报根因修复**：截断检测器此前把自闭合占位标签 `<StatusPlaceHolderImpl/>`（备用开场白与 MVU 的标准写法，保存时还会自动补全）当成「有开无闭」，又不排除代码围栏内的标签示例，导致一写备用开场白就弹「变量/标签块未闭合」并触发无意义的自动续写循环。现在自闭合标签与围栏内容均不参与判定；新增酒馆宏 `{{...}}` 断在中间的检测，兜底时自动补 `}}`。
- **续写遇上游故障不再空转**：自动续写过程中若中转站返回 502/503/连接重置或额度不足，立即停止并跳过非流式补枪（同一中转站大概率同样失败），结构化错误上抛到 Agent 消息与 toast：明确告知「上游服务暂不可用、已保留已生成内容，恢复后回复『继续』即可从断点续写」，避免用户看到「第 4/8 段一直写失败」却无法区分是模型截断还是服务故障。
- **续写提示词按断点类型精确化**：操作块 / XML 标签 / 酒馆宏 / 代码围栏分别给出续写规则；在 `::: set alternate_greetings` 块内续写时禁止重发块头、禁止重复已写开场白，块尾按协议闭合，减少接缝重复与反复续写。
- **开场白生成防超长**：备选开场白每条建议 300-500 字、多条用 `---分割---` 分隔、块尾单独 `:::` 闭合；正文不手写系统占位标签（保存时自动追加）、`{{宏}}` 成对闭合，从源头降低单轮输出过长被截断的概率。

## v3.1.26：PC 左栏滚轮 / 思考内容持久化 / 消息导航 / 分区吸顶 / 导入导出集中 / 聊天记录导入

- **PC 左栏鼠标滚动修复**：旧结构只有「通用提示词」列内部可滚，鼠标停在生成设置卡片上滚轮无效；改为整个左栏单一滚动容器，分类标签吸顶、底部预设操作条吸底，滚轮在任意区块都可用（移动端保持 3.1.25 的触摸滚动方案）。
- **思考内容不再丢失**：流式实时思考此前只用于播放，最终返回值漏取导致完成后只剩正文；现在实时思考回退写入最终消息，生成结束可展开回看；「显示思考内容」开关切换后立即重绘已有消息。
- **长对话消息导航**：右侧悬浮按钮组新增消息目录（按顺序列出消息与摘要，点击平滑跳转并闪烁定位）、上一条 / 下一条相邻跳转；回顶 / 回底图标换成箭头带横线语义图标。
- **消息分区标题吸顶**：正文 / 执行结果 / 代码 / 操作块标题栏像右侧预览区一样 sticky 悬浮，长消息滚动时随时可点折叠。
- **导入导出图标集中**：预览头部统一为横箭头出入图标（导入角色卡 / 导出角色卡），「⋯」菜单内聊天记录导出同步换图标。
- **聊天记录可导入**：预览头部「⋯ → 导入聊天记录」选择导出的 chatlog JSON，覆盖前二次确认，自动恢复消息、卡片数据与模块进度并重新渲染、落盘。

## v3.1.25：超时可调 / 出错不自动重试 / 移动端滚动 / 版本号与更新日志 / 预览默认折叠

- **生成超时可自行调整**：生成设置新增「生成超时」下拉（2/5/10/15/30/60 分钟，默认 10 分钟）。旧版固定 5 分钟会把仍在生成（300~400 秒以上）的长任务误判为「模型没回应」强制中断；改设置后下一次生成即生效。
- **「出错自动重试」开关**：生成设置内新增开关（默认开启，保持旧行为）。关闭后空正文、思考停滞、流式失败等场景不再自动补发 1~2 次请求，避免额度浪费；同一次调用内部的多后端降级不受影响。
- **移动端滚动修复**：左侧栏「通用提示词」等按钮区补齐高度链与触摸滚动；提示词查看/编辑弹窗在手机上改为 94dvh 并加固滚动，头部与底部按钮始终可见。
- **版本号可见 + 应用内更新日志**：顶栏与欢迎页显示「扩展 x.y.z」徽标，更新后可直接核对；「更多」菜单新增「更新日志」弹窗（独立滚动、移动端适配）。
- **右侧预览默认折叠**：世界观、开场白等长段落首次渲染默认收起，避免每轮对话结束自动展开一大段；手动展开/折叠状态按 Tab+段落名记忆，刷新页面后仍生效。

## v3.1.24：顶栏导入 / 正文与思考开关 / 检查确认 / 悬浮角标与边缘记忆

- **导入角色卡外移顶栏**：「导入角色卡」放到「写入酒馆」旁边，青绿渐变与蓝紫主按钮区分，窄屏收成图标；复用原工作区导入弹窗。
- **默认展开正文开关**：更多菜单新增「默认展开正文」，开启后 AI 回复的正文分区默认全部展开（代码/操作块/思考仍保持折叠），关闭则回答后折叠。
- **显示思考内容开关**：更多菜单新增「显示思考内容」，关闭后最终消息与流式预览都不渲染思考行；默认开启。
- **检查改为先确认**：点「检查」先弹确认框，且不再预置自动放行标记——AI 出报告与计划后，必须等用户回复「确认」才启动 Agent 自动执行。
- **收起态任务角标**：面板收起后若 AI 生成 / Agent 循环 / 写入酒馆仍在后台运行，悬浮图标右上角显示转圈红点，悬停提示当前任务。
- **悬浮图标边缘距离记忆**：靠近左/右边缘但未贴边收起时，记住实际边距；窗口最大化/还原/分屏时按同侧同间距重锚，不再跳到屏幕中间。

## v3.1.22：「写入酒馆」主按钮显眼化

- 顶栏「写入酒馆」改为蓝紫渐变实心按钮：常驻呼吸光晕、周期性高光扫过、悬停上浮放大+图标弹跳、按下回弹；窄屏自动收成图标按钮。尊重 `prefers-reduced-motion`，写入中（disabled）自动停动画。

## v3.1.22：提示词可看可改 + 修「只显示思考不出正文」+ 弹窗层级/卡顿

- **只显示思考**：两道路径——①正文为空但确实产生过思考 → 用更大上限（≥16384）重试一次；②思考开始后 5 分钟仍零正文 → 中止流式并用更宽上限重取。证据写进 `window.__cwEmptyRetry`。
- **提示词可见可改**：生成设置里新增「查看 / 编辑本轮提示词」，摊开这一轮真正发给 AI 的完整提示词，可直接改，只影响下一次发送。
- **确认弹窗层级**：`uiConfirm`/toast 提到所有 modal 之上（100010/100020），删除写作习惯内容不再被当前界面盖住。
- **左栏收起后可展开**：顶栏左侧出现「发送内容」按钮（仅桌面端收起态）。
- **弹窗卡顿**：移除大模态的全屏 `backdrop-filter` 模糊（PC 上对着几十万行 DOM 做模糊是主要卡顿源）。
- 修 3.1.16 移动端滑动绑定期的 `pWin` 残留问题（本轮前已修）。

## v3.1.16：把"经常显示截断"收窄到真截断，并给自动续写加开关

用户反馈："修了截断自动续写之后，经常提示输出被截断，脚本版从来没截断过"。这轮不是再猜，是把判定证据链逐条收紧：

1. **围栏内的 `:::` 不再算未闭合操作块**：先扫一遍 `\`\`\`` 围栏状态，只有"最后一个 `:::` 开块行在围栏外"才判定。以前 AI 在正文里讲一句「用 `::: upsert script:` 开头」、或在代码示例里写 `:::`，都会被判成截断，白跑一轮续写再打一条红字提示。
2. **变量标签改成位置法**：`<UpdateVariable>` 这类标签原来是 open 计数 > close 计数就报截断，"正文里顺口提一句开标签"就会中招。现在只在"最后一次出现的开标签晚于最后一次闭标签"时才判定。
3. **顺手修了上一版可能引入的隐性收缩**：`follow`（跟随预设）档不再写 learned 上限记录。以前撞过一次墙后，那次"降档成功"的实测值会存下来，后续请求被它收敛，用户感觉是"莫名其妙越来越容易截断"。
4. **新增「自动续写」开关**（生成设置里，默认开）：关掉后检测到截断只提示、不发续写请求，方便对比是不是续写层带来的接缝问题，也给完全不想续写的人一条退路。
5. **新增截断证据日志** `window.__cwTruncLog`（最近 12 条）：每条记录判定类型（opblock/fence/tag/wire）、字符数、服务端 `finish`、请求 `max_tokens` 和末尾 140 字。真出问题时可以直接比对是误判还是真截断。

## v3.1.15：移动端左右滑动切页恢复

**症状**：手机上左滑进预览 / 右滑进发送内容 / 右滑回聊天全部失效，只能用「更多 → 切换预览」这种按钮。

**根因**：滑动手势的 `touchstart / touchmove / touchend` 绑在 `.main` 这个 DOM 节点上，而 `bindEvents` 只在打开编辑器时跑一次。只要 UI 被重建（重开面板、切主题、`renderChatUI` 重新挂载），新的 `.main` 上就一个监听器都没有，而 `bindEvents` 不会重跑 → 手势悄悄消失，且没有任何报错。

**真正的根因（3.1.14 引入）**：给快捷指令条加滚轮/拖拽时误用了一个只在外层闭包里定义的 `pWin` 变量，`ReferenceError` 抛在 `bindScrollControls()` 中间，导致它后面的 `bindSwipeGesture()` 一次都没执行到——所以手势是「整体消失」，不是判定变严。

**修复**：①把 `pWin` 换成 `doc.defaultView`；②手势改绑在 `document`（不会被替换）上，用 `doc.__cwSwipeNavBound` 防重复绑定；每次手势开始时再惰性解析当前的 `.main` 与三栏面板，结束时同样按最新节点收尾（清内联 transform / 读写 `tab-*`）。逻辑本身（10px 起步 + 水平≥1.5 倍垂直、55px 阈值、进度条、回弹、边缘返回保护）完全不变。

## v3.1.14：五个交互缺陷修复

1. **悬浮图标窗口尺寸变化后不再跑位**：普通拖到边缘（未吸附隐藏）的图标现在记「贴边锚定」，全屏/还原/分屏时按当前视口重新贴边，不再停在旧坐标的屏幕中间。
2. **左侧栏「生成设置」可折叠**：默认折叠，标题行直接显示当前档位与实际生效上限（如「跟随预设 · 4096 tokens」），点开才能改上限/通道；状态持久化。
3. **桌面端两个「回到聊天」按钮不再是死按钮**：≥901px 时三栏平铺、`tab-*` 不参与布局，原实现点击无任何效果。现在桌面端点它会收起左侧「发送内容」栏，需要时从「更多 → 发送内容设置」重新打开。
4. **右侧栏标题真正留在屏幕上**：`.pv-section` 的 `overflow:hidden` 会把 h3 的 sticky 限制在 section 自己身上，段落一短标题照样滚走。改为 `overflow:visible`（收起的裁剪交给子元素），并在预览顶部新增常驻吸顶条：显示当前视口所在段落名 + 「收起 / 展开」，点标题可跳回该段落。
5. **顶部快捷指令条在 PC 上可滚可拖**：该条 `scrollbar-width:none`，鼠标既滚不动也没法拖。现在支持滚轮横向滚动（deltaY→scrollLeft）和按住拖拽平移（拖拽结束抑制误触点击），内容溢出时显示抓手光标。

6. **流式输出不再"生成完瞬间变短"**（截断感的主因之一）：部分通道 `generate()` 返回的 content 只是最后一段或被后端裁短的版本，旧版直接采用它，于是眼前刚流出的长文在结束瞬间被替换成短文、随即被判截断。现在只要流式确实收到过正文且累积全文更长，就以累积全文为准（`window.__cwStreamVsGen` 记录 `gen/stream/picked` 三个长度便于核对）。

另外：`window.__cwLastTruncation` 增加 `cont` 字段（续写那一枪的 `{stream, streamed, fallback}`），方便定位「截断」到底发生在主轮还是续写、续写走的是流式还是非流式。

## v3.1.13：自动续写跟主轮共用「流式传输」开关

**问题**：被截断后的自动续写一直走非流式（`CwAI.call`），完全不看面板的「流式传输」开关。在只有流式才保活的通道（例如 gg 站非流式请求约 124 秒上限，配大思考模型必被掐断；该站还有靠「假流式后缀模型」绕过该上限的做法）上，主轮明明正常，续写那几枪一定失败。

**改动**

- 续写改为与主轮读同一个 `getStreamMode()`：开关开 → 先走 `CwAI.stream`（handlers 全空，不接管界面，正文只取返回值）；开关关 → 仍走 `CwAI.call`。
- 流式路径支持 `handlers.noPlugins`，续写照旧不拼插件注入（省 token、避免被注入内容带偏）。
- 流式没拿到正文（流式能力不可用 / 内部已回退且失败 / 空产出）时，再用一次非流式补取；用户已中止则不再补。
- 新增诊断 `window.__cwContinueReq`（`{round, stream, streamed, fallback}`），配合 `window.__cwWire` 的 `stream` 字段，可核对续写那一枪到底是流式还是非流式。
- 其它非流式请求（图片视觉轮、上下文压缩、写作偏好提炼）保持原样。

## v3.1.12：右侧栏不再自己滚动 / 不再自动展开，写入酒馆提到顶栏

**右侧栏（预览面板）**

- 删掉了"展开条目 / 展开段落就把内容滚进视口"的两处自动滚动，以及世界书条目的 `toggle` 自动滚动监听——现在展开、收起、重渲染都不会动滚动位置。
- 段落折叠态按「Tab + 段落标题」持久化：你收起过的段落，下一轮对话重建后仍然是收起的；第一次出现且正文超过 400 字的长段落（开场白、世界观描述、对话示例等）默认收起，不再一对话就铺满整屏。
- 段落标题（`h3`）改为吸顶：滚到再下面，点标题就能直接收起这一节，不用滚回顶部。

**写入酒馆入口（PC + 移动端）**

- 右上角顶栏新增「写入酒馆」主按钮（放在「阶段」和「更多」之间，「更多」紧跟其后）；窄屏只显示图标，节省宽度。
- 「更多」菜单里的「写入酒馆角色卡」移除，避免两个入口重复。
- 底部快捷指令条移除「生成并写入酒馆」和「写入酒馆」两个按钮，只保留「清空」；`Ctrl/Cmd+S` 一键写入照旧。

## v3.1.11：去掉「一次完成」特例，流程回到 329.59 原样

3.1.8 为了压调用次数，加了「一次完成」开关（默认开），会往提示词里塞一段最高优先级的"禁止计划/禁止分步/一次写完"，并在代码里忽略 AI 给出的 `<agent_plan>`、顺手关掉失败自动修正轮。这套东西 329.59 里根本没有，属于插件自造的行为差异。

3.1.11 全部移除：

- 删掉 `szxq_single_shot` 开关与面板那一行，不再往提示词注入任何"单次完成模式"；
- 删掉"忽略 `agent_plan`"的分支，计划怎么处理完全回到 329.59 的原生逻辑（`<agent_plan>` / `<agent:continue>` / 自动修正轮都归 AI 与内核自己决定）；
- 生成设置的请求层保持不变：默认「跟随预设」，与 329.59 发出去的请求完全一致。

结果：插件不再"特地"压成一次调用，走的就是 329.59 本来的流程；上限也仍然是预设值，不会再把正文砍在 4092。

## v3.1.10：更正——329.59 的真实行为是「完全不设上限，跟随预设」

上一版（3.1.9）我读错了文件（那份不是你的写卡器），对着你上传的 `我的写卡器-v329.59.js` 逐行对比后更正：

- 你的 329.59 里写的是 `max_tokens: 64000`，但它是**平铺在 `generate()` 顶层**的；
- 酒馆助手 `oK()` 的白名单只认 `custom_api`/`overrides` 等，**顶层 `max_tokens` 被丢弃**；
- 本地实测：`TavernHelper.generate({max_tokens: 64000})` → 真实请求 `max_tokens` 仍是预设值（本地是 300）。

所以 329.59 的真实行为就是：**一个字都不改请求，上限=酒馆预设**（你那边 30000），既不抬到 32768，也不删字段。

因此默认档位改成 **`跟随预设（默认，与 329.59 一致）`**：

- 不写 `custom_api`、不改请求体、不做阶梯、不按"实测上限"收敛；
- `max_tokens` 原样等于酒馆预设；
- 单次完成（3.1.8）继续保留——一条任务一次请求。

`抬保底 32768/65536`（3.1.9 那套，比预设更激进）和 `不设上限（删字段）` 都还在下拉里，需要时手动切。

## v3.1.9：上限逻辑真正对齐 329.59（保底 32768 / 65536）

把 329.59 原脚本拉出来读了 `lkTokFloor` / `lkClampTok`，发现它一次能写完的真正原因是：
**它在 fetch 层把请求里的 `max_tokens` 抬到保底 32768（gemini-4-hydrogen/carbon/neon 或 4h/4c/4n 类模型 65536），只加不减**，
如果这个渠道曾经 400 暴露过真实上限，就收敛到实测值。不是"跟随预设"，也不是"删字段"。

所以默认档位改成 `对齐 329.59（保底 32768/65536）`：

- 请求里的 `max_tokens` / `max_completion_tokens` 低于保底 → 直接抬到保底；
- 有实测上限（本机 `szxq_model_out_cap`）且更低 → 收敛到实测值，不白撞；
- 不做降档阶梯、不写 custom_api（全部在请求层完成，跟脚本版同一位置）。

旧的「不设上限（删字段）」「自动」「手动数字」仍在，想对比或排障时随时切。

## v3.1.8：默认「一次完成」——不再后台多次调用 AI

你的判断是对的：**这就是 Agent 模式带来的调用膨胀**。插件版移植了 Agent 写卡内核，流程是
"AI 先出 `<agent_plan>` → 写卡器按步逐步执行，每步一次 AI 调用（≤3 步同类合并）"，再加上
"失败自动修正轮（最多 2 轮）"和"截断续写"，一条任务轻松烧到 4~10 次调用。
329.59 脚本版没有这套东西：一次 generate、一次性把全部操作块写完、失败只报告不自动重发。

现在默认回到脚本版的行为，新增开关**「一次完成」（默认开）**：

- 提示词顶部注入最高优先级覆盖段：**禁止 `<agent_plan>` / `<agent:continue>` / `<agent:next>`，禁止分步、禁止先给计划等确认**，要求本轮把全部条目/脚本/HTML/变量以操作块一次写完；
- 即使 AI 还是吐了计划块，写卡器**直接忽略**，不启动逐步循环；
- **不再自动修正轮**：本轮有失败只列出来，不自动再喊 AI 一次（要修就由你决定）；
- 截断续写仍然保留（那属于同一次生成的延续，不是新任务）。

面板「生成设置」里有 `一次完成` 开关。关掉即回到 Agent 逐步执行（每步一次调用，token 更好控但次数多）。
配合 3.1.7 的「不设上限」，一次请求能写多长就写多长。

## v3.1.7：默认「不设上限」

你要的是"默认上限无限"，那就把默认改成真的不设：

- 面板「单次输出上限」默认值变成 **不设上限**（`inf`）。
- 插件不写 `custom_api.max_tokens`；
- 抓包层把**酒馆自己塞进请求体的** `max_tokens` / `max_completion_tokens` **整个删掉**再发出去，服务端按自己的默认（通常=模型最大输出）来；
- 不降档、不按实测上限收敛、不做阶梯——**绝不自己给一个上限**；
- 保留的只有续写：如果服务端仍然以 `length` 结束，就接着写下一段，直到写完。

「上次请求」那行会直接写 `max_tokens 已删（不设上限）`，方便你确认字段真的没发出去。

旧的「自动 / 8192 / 16384 / 32768 / 64000」全部保留，只在手动选具体数字时才走阶梯与实测上限——那是你自己要的上限，不是插件强加的。

**注意**：极少数 OpenAI 兼容后端要求必须带 `max_tokens` 字段，删掉会 400。真遇到就切回「自动」即可，一个下拉不会丢数据。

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

SillyTavern 1.12.7 起，用户扩展落在 `data/<用户句柄>/extensions/<目录名>`（默认用户是 `default-user`）。
页面上的 `/scripts/extensions/third-party/<目录名>/` 只是**静态路由前缀，不是磁盘路径**：

```bash
git clone https://github.com/Neohero521/sillytavern-card-writer.git \
  "<SillyTavern>/data/default-user/extensions/sillytavern-card-writer"
```

旧版（≤1.11）才把扩展放在 `public/scripts/extensions/third-party/`，现在那个位置只服务译「全局扩展」（`public/scripts/extensions/<name>`）。放错位置的表现是：扩展列表里看不到，但文件都在。

刷新后页面**左下角**出现写卡器悬浮头像（默认贴左，可拖拽 / 滚轮缩放，位置记在浏览器本地）。

**目录名可以改**（3.2.1 起）：入口脚本按 URL 形状自解析基址，不再依赖固定目录名；`manifest.json`、`index.js`、`src/` 保持在扩展根目录即可。

**关于 `auto_update`**：`manifest.json` 里是 `true`，酒馆的「更新」会对**当前所在分支**执行 `git fetch` + `git pull`。装的是功能分支（如 `feat/modular-plugin`）就更新该分支；想跟随正式版请先 `git checkout main`。

## 部署前提与安全边界

本扩展是运行在酒馆页面里的第三方代码，拥有与酒馆前端相同的能力（读取聊天与角色卡、调用 `/api/*` 接口、访问浏览器本地存储）。安装与部署前请注意：

1. **必须装在有访问控制的酒馆里，不要把酒馆暴露到公网。** 默认的 loopback 监听 + 酒馆自身的用户认证 / 反向代理白名单是主要边界；不要在无认证的公网反代、内网穿透或临时公网域名后面裸跑。一旦扩展静态路由可达，扩展目录里的文件（包括 `.git`）可能被按精确路径下载。
2. **扩展静态路由会下发整个扩展目录，且点文件拦截只看路径最后一段。** 宿主的扩展路由 `createExtensionsRouteHandler`（`src/users.js:1092-1120`）对磁盘上存在的文件直接 `res.sendFile(filePath, { root: directory })`，**没有传 `dotfiles` 选项**；底层 `send@0.19.0`（`node_modules/send/index.js:559-577`）的点文件检查只判断路径的**最后一段**：最后一段是点文件名（如 `.gitignore`）时按 `ignore` 返回 404，而 `.git/config`、`.git/HEAD`、`.git/objects/pack/*`、`.git/logs/HEAD` 等文件最后一段不是点文件名，会按 `allow` 正常下发。用宿主同版 `send@0.19.0` 在本机实测：`/.git/config → 200`、`/.git/HEAD → 200`、`/.gitignore → 404`、`/README.md → 200`；独立审计在 SillyTavern 1.19.1 真机上另测到 `.git` pack 文件与 reflog 均为 200（见审计 C1）。`git clone` 安装必然带 `.git`（`auto_update` 依赖它），公网暴露时整个仓库历史（含已删除的大体积 blob 与内部审计文档）都可能被拖走。本轮**不修改 SillyTavern 源码**；部署侧只能靠第 1 条（不暴露公网 / 反代加认证与 IP 白名单）缓解，或改用只含发布文件的 `git archive` 包 / Release 资产安装。
3. **`node_modules/`、`tools/`、`tests/`、`docs/` 不进发布包，但仍在 clone 仓库里。** 仓库根的 `.gitattributes` 对 `docs/`、`tests/`、`tools/`、`.github/`、`audit*/` 以及除 `README.md` 外的所有 Markdown（`*.md`，`LICENSE` 无 `.md` 后缀天然保留）设置了 `export-ignore`：执行 `git archive` 或下载 GitHub 自动源码包时会排除这些内部文件（本机 `git archive --worktree-attributes HEAD` 实测发布包仅含根级 7 个文件与 `src/` 运行时模块）。需要注意：
   - `export-ignore` 是 **git archive 语义**，只影响导出的发布包；`git clone` / `git pull` 与本地 `npm test` 仍需要 `tools/`、`tests/`，因此这些目录**不会被物理删除**，仓库中照常存在；
   - 它**不能**阻止运行中的酒馆静态路由下载已 clone 目录里的文件（包括 `.git`），那是第 1、2 条的部署暴露面问题；
   - `node_modules/` 本就不入库（`.gitignore`），且运行时零外部 npm 依赖，仅测试工具链需要 `npm ci` 安装。酒馆只扫描扩展根下一层且要求 `manifest.json`，`node_modules/` 不会被当作扩展加载，但整目录拷贝进扩展目录会增大可下载面。
4. **内部文档含本机路径与排查记录**（如 `docs/COMPLIANCE.md`、`docs/ARCHITECTURE-3.2.md`），随仓库 clone 可见，但不进 `git archive` 发布包；请勿把整个扩展目录直接放到无访问控制的 Web 目录或公网服务器上分发。

## 合规与宿主适配（对照官方扩展规范）

审查依据：官方文档 docs.sillytavern.app（writing-extensions 等页）、本地 SillyTavern 1.19.1 源码、真机安装实测。完整矩阵见 `docs/COMPLIANCE.md`。

| 事项 | 官方 / 宿主实际行为 | 本扩展做法 |
| --- | --- | --- |
| `manifest.css` | 可选字段，单文件相对路径；官方示例为 `"css": "style.css"`，Webpack 模板写空串 | **不写**。样式全部运行时注入（父页面 `<style>` + iframe `srcdoc` 内联），写了反而会让宿主多插一个空 `<link>` |
| 入口加载 | 宿主固定用 `<script type="module" async>` 注入 `js` 指向的文件，**不是** getScript | `index.js` 兼容两种加载：IIFE 外壳 + 动态 `import()`，module / classic 都能跑 |
| 基址解析 | module 脚本里 `document.currentScript` **恒为 null** | 按 `script[src]` 的 URL 形状（`/extensions/third-party/<任意目录>/index.js`）解析，再退到宿主生成的 `id="third-party_<目录>-js"`，最后才用兜底常量 |
| lifecycle | 注入早于 `APP_READY`；`#extensions_settings` 是静态节点 | 顶层只定义，DOM 注册统一在 `scriptEntryPoint()`（由 `$()` ready 触发）；`pagehide`/`beforeunload` 卸载 |
| 设置持久化 | 官方推荐 `getContext().extensionSettings[key]` + `saveSettingsDebounced()`；**小数据用 localStorage 是官方正面示例**，大数据建议 localforage | 配置走 localStorage、大存档走 IndexedDB，不进 `extensionSettings`（避免把几百 KB 存档塞进 settings.json 拖慢每次保存）。代价：不随酒馆「设置导出」迁移 |
| CSRF | `csrf-sync` 校验 POST/PUT/PATCH/DELETE，裸 fetch 缺 `X-CSRF-Token` 直接 403 | `src/patch/compliance.js` 在出口统一补齐宿主 token（只补不改，请求体不动）。token 来源：`window.getRequestHeaders` → `import('/script.js')` 的具名导出（1.19.x 的真实位置，**不是**全局）→ `<meta name=csrf-token>`；宿主返回 `disabled` 时跳过 |
| 宿主函数 | 官方建议不要替换 `fetch` 等宿主函数 | 「请求抓包」确实包装了 `window.fetch`，因此补丁层接管 pristine fetch，卸载 / 禁用 / 热重载时还原 |
| 全局污染 | — | 父页面 CSS 全部挂在 `#modelo-char-generator-*` 前缀下，无裸 `body` / `html` / `*` / `.mes` / `:root` 选择器；`@keyframes` 带 `szxq-` 前缀 |


## 它和旧单文件版的区别

旧版是「酒馆助手脚本」：跑在隐藏 iframe 里，靠 `window.parent` 桥接、自带 mini jQuery、自己注入样式、自己维护 localStorage + IndexedDB 存档。搬成扩展后这些东西全部去掉，改成酒馆原生接口：

| 事项 | 旧脚本做法 | v2 扩展做法 |
| --- | --- | --- |
| 运行环境 | 沙箱 iframe + 父窗口探测 | 酒馆同一页面，直接用 `SillyTavern.getContext()` |
| 生成 | 自己拼 fetch / 多级兜底 / TavernHelper 桥 | 连接配置非流式 → `ctx.generateRaw()` → `generateQuietPrompt()` |
| 世界书 | 写进卡数据或自建副本 | `/api/worldinfo/get` → 改 → `/api/worldinfo/edit` |
| 正则 | 自建格式再转换 | 默认写角色卡 `data.extensions.regex_scripts`（随卡走），显式切全局才写 `extensionSettings.regex` |
| 角色卡 | 手搓 PNG / JSON 导入 | 直连 `/api/characters/create`（multipart，自动刷新角色列表），失败退导出 JSON |
| 样式 | `teleportStyle` 注入 head | 运行时注入 `<style>`（`#modelo-char-generator-*` 前缀）+ iframe 内联，不吃 `manifest.css` |
| 配置 | 自维护 localStorage 键 | 仍在 localStorage（官方允许的小数据用法），不进 `extensionSettings`，不随设置导出 |
| 大存档 | 塞 localStorage | IndexedDB `my_carder_db`（不进 `extensionSettings`，避免 settings.json 膨胀） |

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
src/**                模块树：97 个模块 + 编辑器 13 个 part（core / harness / ui / worldbook / ai / prompts / mvu / st / render / styles / templates / profile / edit）
src/compat/tavern-helper.js  真实宿主代理：TavernHelper / getContext / 世界书 REST 兜底 / 生成兜底
src/st.js                宿主 REST、事件与生成工具（兼容层依赖）
```

## 存档槽位

每份草稿是一个槽位，存在 IndexedDB（`my_carder_db` / 对象仓库 `state`），同页面刷新不会丢：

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
