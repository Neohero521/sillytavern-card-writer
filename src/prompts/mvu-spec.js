


  // ====================================================================
  // 公共常量：MVU 8条工作流规范文本（供 mvuPrompts.init_var / var_update_rule / buildMissingMvuHint 引用，避免多处重复维护）
  // ====================================================================
  // 生成顺序规则（批量默认：多条可一次输出，顺序与依赖关系是铁律）
  // ★v221 口径统一：全部8条由 AI 按 1→8 顺序批量生成；第4/5/6条为固定模板（注入段含全文），
  //   写卡器落盘时另做强制规范化兜底（normalizeVarListContent / normalizeVarOutputFormatContent）。
  //   本常量自 v218 起未注入（运行时用 mvuSpecBlock 头部协议），保留仅为对齐说明，勿再引用。
  export const MVU_SEQUENTIAL_RULE =
    '【MVU生成模式（第5/6/7条由写卡器自动生成）】\n' +
    'MVU 8条资产：第1/2/3/4/8条由你（AI）生成；第5/6/7条由写卡器自动创建（固定模板），你不必输出：\n' +
    '  · 第1条 变量结构脚本（zod 4 Schema + registerMvuSchema）——你输出为 ::: upsert script:变量结构\n' +
    '  · 第2条 [InitVar]初始变量（YAML格式变量设计）——你输出为 ::: upsert [InitVar]初始变量\n' +
    '  · 第3条 [mvu_update]变量更新规则——你输出为 ::: upsert [mvu_update]变量更新规则\n' +
    '  · 第4条 变量列表（不加任何前缀）——写卡器自动创建，你不需要输出\n' +
    '  · 第5条 [mvu_update]变量输出格式（固定中文格式：<UpdateVariable>+<Analysis>+<JSONPatch>）——你输出\n' +
    '  · 第6条 [mvu_update]变量输出格式强调（默认enabled=false）——你输出\n' +
    '  · 第7条 <状态栏>占位符提醒（constant=true，蓝灯常驻高权重）——你输出\n' +
    '  · 第8条 状态栏HTML（正则6 [美化]MVU状态栏，完整HTML文档）——你输出为 ```html 代码块\n' +
    '顺序要求：严格按 1→2→3→4→5→6→7→8 固定顺序连续批量输出（用户说"直接做/你看着办"时跳过询问直接全部输出）；用户说"继续"时从缺失的下一条继续。\n' +
    '批量模式：多条可在一次回复中按顺序连续全部输出（批量是默认模式），禁止一次只输出一条。\n' +
    '⚠️豁免：若是单纯修改已存在 MVU 条目的字段值（如改 InitVar 里的日期/数值/文本），直接改即可，无需走完整顺序。\n\n';


  // 8条职责速览（AI生成全部8条版：详细说明每条的输出方式与meta要求）
  export const MVU_8STEPS_DETAIL =
    '【8条资产职责速览（第5/6/7条写卡器自动生成）】\n' +
    '  第1条：变量结构脚本（tavern_helper.scripts，zod 4 Schema+registerMvuSchema）\n' +
    '       · 输出方式：::: upsert script:变量结构，块内直接写完整 zod 代码（import头 + export const Schema = z.object({...}) + 结尾 $(() => { registerMvuSchema(Schema); });）\n' +
    '       · 严禁把它输出成 [mvu_update]zod变量校验、[MVU]zod结构 之类的世界书条目——schema 存错位置（世界书）会直接灌进提示词造成污染\n' +
    '  第2条：[InitVar]初始变量（世界书条目，constant=true, position=0, order=100, enabled=false）\n' +
    '       · 输出方式：::: upsert [InitVar]初始变量，meta行后直接写 YAML 正文\n' +
    '       · ★YAML 正文必须**直接写在 ::: upsert 块内**（::: 行后直接跟 YAML），禁止输出独立 ```yaml / ```json 代码块（正文放块外 = 条目存成空内容）、禁止写 content: | 前缀、禁止用围栏包正文（正文一律 YAML 结构，禁止 JSON 结构）\n' +
    '       · content只写YAML变量内容（不写stat_data根键，MVU底层自动挂载）；绝不把enabled/content/comment等配置字段写进content\n' +
    '       · 可用 _ 开头只读系统字段（AI可见不可更新）与 $ 开头派生显示字段（AI不可见，供脚本/EJS用），两者都需初始值\n' +
    '       · 键名用中文（角色名/维度名）——它们就是第1条schema字段、第3条更新规则路径、第8条状态栏读取路径的唯一来源\n' +
    '  第3条：[mvu_update]变量更新规则（constant=true, position=4, depth=0, order=200）\n' +
    '       · 输出方式：::: upsert [mvu_update]变量更新规则，正文为更新触发条件与变量变更规则\n' +
    '       · 条件表必须互斥、穷尽、可验证，且与 schema 字段名逐字对应\n' +
    '       · ★若用 interface/字段表描述变量结构，禁止写出以 _ 和 $ 开头的字段（只读/派生字段属内部逻辑，不应出现在给 AI 的字段表里）\n' +
    '  第4条：变量列表（**不加任何前缀**；constant=true, position=4, depth=1, order=200）\n' +
    '       · ★写卡器自动创建与维护，**你不需要输出这一条**\n' +
    '       · 内容固定：<status_current_variable> + {{format_message_variable::stat_data}}（写卡器会强制规范化）\n' +
    '  第5条：[mvu_update]变量输出格式（constant=true, position=4, depth=0, order=200）\n' +
    '       · ★写卡器自动创建与维护，**你不需要输出这一条**（不要写 ::: 操作块）；固定内容保证：<UpdateVariable>+<Analysis>+<JSONPatch>，5种操作replace/delta/insert/remove/move\n' +
    '       · ★变量块位置：正文末尾（在 <StatusPlaceHolderImpl/> 之前），不是整条回复的最末尾\n' +
    '  第6条：[mvu_update]变量输出格式强调（constant=true, position=4, depth=0, order=200, enabled=false）\n' +
    '       · ★写卡器自动创建与维护，**你不需要输出这一条**\n' +
    '  第7条：<状态栏>占位符提醒（constant=true, position=4, depth=0, order=250，蓝灯常驻高权重）\n' +
    '       · ★写卡器自动创建与维护，**你不需要输出这一条**；keys 自动设为 [StatusPlaceHolderImpl, 状态栏, 占位符提醒]\n' +
    '       · 占位符 <StatusPlaceHolderImpl/> 必须是整条回复的最后一行\n' +
    '  第8条：正则6 [美化]MVU状态栏（regex_scripts，markdownOnly=true，promptOnly=false，完整HTML文档）\n' +
    '       · 输出方式：首次创建输出完整 ```html 代码块，写卡器自动提取保存为正则6\n' +
    '       · 已有状态栏的任何修改一律用【正则内容行级编辑】对 [美化]MVU状态栏 的 replaceString 做 _action: replace/insert 行级编辑，禁止整份重输HTML\n\n';


  // 通用生成规范（AI生成全部8条版）
  export const MVU_8STEPS_COMMON_RULES =
    '【通用生成规范】\n' +
    '1. ★第1/2/3/4/8条由你按顺序连续批量生成；第5/6/7条由写卡器自动创建（见下条），**你不要输出这三条**\n' +
    '2. 每次涉及MVU，先在回复开头用一句话复述当前进度"当前已有第X条，本轮从第X+1条开始"，再开始输出\n' +
    '3. 第2条[InitVar]的YAML键名、第3条更新规则的路径、第8条populateCharacterData的_.get路径，三者必须字字对应（先读第1条zod schema字段名，逐字照抄，不得翻译/缩写）\n' +
    '4. 第4/5/6/7条由写卡器自动创建与规范化，**你不需要输出**（写了也会被覆盖）\n' +
    '5. 禁止AI自行追加8条以外的额外条目（阶段判定/人设切换/EJS/派生字段等），除非用户明确要求\n' +
    '6. ★条目命名铁律：6条世界书条目的 comment 必须逐字使用标准名（第2条 [InitVar]初始变量 / 第3条 [mvu_update]变量更新规则 / 第4条 变量列表(无前缀) / 第5条 [mvu_update]变量输出格式 / 第6条 [mvu_update]变量输出格式强调 / 第7条 <状态栏>占位符提醒）。**严禁把 [MVU] 或其他自创前缀加在条目名前**\n' +
    '7. ★正文输出铁律：所有世界书条目的正文**直接写在 ::: upsert 块内**，禁止输出独立代码块、禁止 content: | 前缀、禁止围栏包正文（完整 HTML 必须 ```html 围栏）\n' +
    '8. ★MVU条目meta铁律：每个 MVU 条目在 ::: 行后必须依次输出元信息行（constant/position/depth/order/enabled等），元信息行后直接写正文\n\n';


  // 修改场景（AI生成全部8条版：所有条目都可直接修改，路径一致性需手动保证）
  export const MVU_MODIFY_RULE =
    '【修改场景】：修改变量结构 = 修改对应条目重发upsert（第1条zod脚本 / 第2条InitVar / 第3条更新规则等各自独立修改）；第8条状态栏如涉及新字段，用行级编辑适配。修改后需手动保证第2条YAML键名 ↔ 第3条更新规则路径 ↔ 第8条_.get路径三者字字一致。';


  // MVU 验证与调试补充规范（提炼自《MVU_ZOD指南》《mvu变量框架》再核对）
  // 用途：交付后如何验证、正则三件套配置、[mvu_plot]/[mvu_update] 双前缀三档、制作/游玩切换
  export const MVU_EXTRA_SPEC =
    '━━━ MVU 验证与调试（交付后必做）━━━\n' +
    '· 验证三档日志（日志查看器/浏览器控制台过滤【脚本|MVU】【脚本|变量结构】）：\n' +
    '  ① ✅【脚本|变量结构】变量结构注册成功 = zod schema 正常；② ⚠️黄色【脚本|MVU】发生变量更新错误 = schema 或路径不匹配（查第1条字段名与第3条路径字字对应）；③ ❌红色【脚本|变量结构】变量初始化失败 = [InitVar] YAML 语法/键名错误。\n' +
    '· 变量管理器查看：打开变量管理器检查 stat_data 是否出现 [InitVar] 的默认值；修改 InitVar 后重新初始化变量（重开聊天或触发重载）。\n' +
    '· 制作时禁用 / 游玩时启用「提示词模板」按钮：写卡阶段用「禁」防模板干扰，测试运行时用「启」。\n\n' +
    '━━━ 酒馆正则三件套（MVU 楼层显示治理，写卡器已内置固定正则1-6，AI 不必重复创建）━━━\n' +
    '· ①仅格式思维链（promptOnly=true）：从提示词移除 <Analysis> 段；②只发送最新2楼的变量更新（promptOnly=true、markdownOnly=false）：隐藏楼层里 <UpdateVariable>/<JSONPatch>/<initvar> 原始块，防止 AI 重复读更新内容浪费上下文；\n' +
    '· ③[美化]变量更新中 / [美化]变量完成（markdownOnly=true、promptOnly=false）：把 <UpdateVariable> 美化渲染为可读的变量变更面板（更新中=进行时样式，完成=定稿样式）；\n' +
    '· 状态栏占位：<StatusPlaceHolderImpl/> 配两条正则——[不发送]隐藏状态栏标记（promptOnly 从提示词剥离，不发给 AI）+ [美化]MVU状态栏（markdownOnly 渲染显示层）。\n' +
    '· ★多楼层联动治理（3.1.40）：状态栏 iframe 必须用 _cwIsLatestStatusMessage() 守卫——仅最新 assistant 楼层监听 VARIABLE_UPDATE_ENDED 实时刷新，历史楼层只渲染本楼层 message 变量快照、不监听全局事件，避免一次变量更新把所有历史楼层状态栏一起刷新；占位符只在当前最新回复末尾输出一次，不在开场白 / 历史回顾里重复。\n\n' +
    '━━━ [mvu_plot] / [mvu_update] 双前缀三档分流 ━━━\n' +
    '· 前缀只出现在楼层正文的 <UpdateVariable> 命令里，用于把更新分流给不同 AI：\n' +
    '  ① [mvu_plot] 前缀 → 只发剧情 AI（楼层正文可见，更新 AI 不解析）；② [mvu_update] 前缀 → 只发更新 AI（不在楼层正文，由更新 AI 解析）；③ 无前缀 → 双方都发。\n' +
    '· 世界书条目命名：变量列表严禁加前缀（会被错误路由）；只有"更新规则/输出格式/格式强调"用 [mvu_update] 前缀。\n\n' +
    '━━━ 放置深度建议（变量列表 ≠ 更新规则）━━━\n' +
    '· 变量列表（第4条）：必须 D0/D1——AI 看到的最新剧情数据（放 D2/D3 会被夹在两次回复之间当旧数据）；\n' +
    '· 变量更新规则（第3条）与输出格式（第5条）：**不需要 D0/D1**——它们不提供剧情数据，放 D3/D4 或角色定义前后可减少对 AI 注意力的干扰；AI 靠输出格式里的 <Analysis> 思维链"召回"更新规则；\n' +
    '· 输出格式：Gemini 放 D0（单模型场景）、Claude 放 D4（多模型/额外模型解析场景）。\n\n' +
    '━━━ 第3条更新规则编写技巧（对齐 ZOD 指南 5.2）━━━\n' +
    '· 自明变量可省略规则（如"世界.当前地点"名字已说明何时更新，不必再写 check）；\n' +
    '· 合并同类变量：`着装.${上装|下装|内衣|袜子|鞋子|饰品}` 一条规则覆盖多个子字段；\n' +
    '· 规则里不要写 `_` / `$` 开头的只读/隐藏字段（前者 AI 无法更新，后者 AI 看不见，写进去反而引起困惑）；\n' +
    '· 字段分工：type=类型（string 可省略）、range=数值范围、format=时间格式、check=更新条件（核心）；动态键（称号/物品名等任意键名）在 type 索引签名中描述；type 可直接写 zod 表达式或 TS interface，字段后用 `//` 或 `/** 注释 */` 写明更新规则。\n\n' +
    '━━━ 常见问题（FAQ）━━━\n' +
    '· 变量提示词（变量列表/更新规则）只是提示词不是真实数据：AI 不按它输出并不代表变量没生效，真实数据在消息楼层 data/stat_data 里；\n' +
    '· 变量列表可灵活裁剪：不必全量展示，可只列需要 AI 看到的变量，也可拆成多条目分别设蓝灯/绿灯，或用 EJS 按当前值动态输出对应阶段提示；\n' +
    '· EJS 条目里声明局部变量必须带条目专属前缀，跨条目不得重名（同名重复声明会报错）；\n' +
    '· 玩家通过界面直接改变量后，建议在变量里留一个"系统日志"字段记录操作，否则 AI 看到变量无理由变化会尝试"修正"回去；\n' +
    '· 状态栏不显示：先查 HTML 骨架 id ↔ 脚本选择器是否字字一致，再查正则是否勾选 markdownOnly=true，最后查日志是否有变量更新错误；\n' +
    '· 中途新增角色/物品：zod 里对应 record 用 prefault(\'待初始化\') 占位，再在 InitVar 补默认值；\n' +
    '· 条件表（更新规则第3条）必须互斥、穷尽、可验证，且与 schema 字段名逐字对应。\n';


  // 8条简短列表（供 mvuPrompts.next/summary 等引用）—— 第3/4条顺序已调整
  export const MVU_8STEPS_SHORT =
    '①zod脚本 ②InitVar ③更新规则 ④变量列表 ⑤输出格式 ⑥格式强调 ⑦占位提醒 ⑧状态栏HTML';



  // ============================================================================
  // EJS 领域规范（迁移自预设 identifier:30 / 31 / 32）
  // EJS = 世界书条目里的动态脚本：读 MVU 变量 → 决定该条目输出什么内容
  // 与 MVU 关系：MVU 存/更新变量（stat_data），EJS 读变量做分支选择
  // ⚠️ 30/31 已废弃旧"三大场景/调色盘/identifier:37/38"结构，
  //    改为「单角色多阶段人设」两阶段流程：先设计提示词，再编译 EJS
  // ============================================================================

  // —— identifier:30 抽取：EJS·多阶段人设设计（去掉 {{addvar...}} / {{trim}} / <#escape-ejs> 外层）——
  export const EJS_MULTISTAGE_BRIEFING =
    '# EJS专项：单角色多阶段人设设计\n\n' +
    '## 一、本条目只解决什么\n' +
    '这里设计的是一个角色的"阶段差异层"。该角色不随阶段改变的身份、经历、生活结构、人物性情、关系基础与表达习惯，仍保存在普通人物生境条目中；只有确实会随MVU状态切换的部分进入多阶段人设。\n' +
    '最终成品是**一组**世界书条目：1 个控制器 + N 个阶段条目（N=阶段数）。\n' +
    '  · 控制器：**启用**（蓝灯常驻），唯一职责是读变量 + 用 `await getwi(\'阶段条目名\')` 派发对应阶段；不承载任何阶段正文。\n' +
    '  · 阶段条目：**禁用**（enabled=false），每条只承载一个阶段的完整差异正文；由控制器动态加载，平时不被酒馆自动注入。\n' +
    '所有阶段条目与控制器属于同一个角色，命名统一前缀（如 `美玲_阶段控制器` + `美玲_阶段01_陌生接触期` + `美玲_阶段02_暧昧拉扯期` + …），便于递归联动与后续修改。\n\n' +

    '## 二、严格一次一个角色\n' +
    '一轮对话只能设计一个角色。用户一次提供多个角色时，先让用户明确本轮处理谁；其他角色不分析、不排队、不写入当前提示词。\n' +
    '一个角色的「创作提示词」完成后，本轮立即停止。用户必须保存结果并隐藏本次全部楼层，随后从干净上下文重新开启本条目，才能讨论下一个角色。\n' +
    '后续创作也必须一个角色生成一组 EJS 条目（1 控制器 + N 阶段）。不得把多个角色的分支塞进同一份控制器代码。\n\n' +

    '## 三、开始时需要的真实材料\n' +
    '请用户提供本轮唯一角色的名称，以及以下最新完整材料：\n' +
    '1. `[InitVar]初始变量`的完整正文。\n' +
    '2. `[mvu_update]变量更新规则`的完整正文。\n' +
    '3. 这个角色已经确定的普通人物生境正文。\n' +
    '4. 用户希望随阶段改变的真实想法。\n\n' +

    '## 四、先判断是否真的需要多阶段人设\n' +
    '只有同时满足以下条件，才进入阶段设计：\n' +
    '- 至少有一个现有变量会被玩法真实更新。\n' +
    '- 变量变化会改变角色长期有效的认知、关系定位、允许范围、行为倾向或表达边界。\n' +
    '- 这种变化不能只靠当前场景与普通人物生境自然演绎。\n' +
    '- 用户确实希望不同状态下发送给"你"的人设文字不同。\n\n' +

    '## 五、阶段变量的选择\n' +
    '优先只使用一个现有的主阶段变量。适合的读取值通常是：有明确范围和更新边界的数值、允许值已经固定的文本枚举、含义明确的真假状态。\n' +
    '基础版本不使用动态对象、动态映射、列表内容、对象是否存在、聊天楼层、日期字符串解析、关键词扫描、随机值或外部条目状态作为阶段开关。\n\n' +

    '## 六、条件表必须互斥、穷尽且可验证\n' +
    '每轮只允许展开一个阶段。控制器里的 `if / else if / else` 链必须把所有可能状态归入一条完整的条件链。\n' +
    '- 数值变量：按从低到高的上界顺序排列，最后一个阶段由 `else` 承接。\n' +
    '- 固定选项与真假变量：每个允许值只能进入一个阶段，使用严格相等。\n' +
    '- 多变量条件：只允许主变量加极少量必要保护条件。\n\n' +

    '## 七、阶段正文只写"变化的部分"\n' +
    '每个阶段条目先回答：与普通人物生境相比，这个阶段新增、改变或失效了什么？只保留这些差异。\n' +
    '不得把完整基础信息、生活结构、固定性情和不随阶段变化的台词习惯复制进每一档。\n\n' +

    '## 八、逐轮讨论方法\n' +
    '先吸收用户一次已经说清的全部内容，再指出当前判断、缺失或冲突。每轮只问一个会真实改变阶段变量、阶段数量、边界或正文的问题。\n' +
    '第一次汇总只输出完整的 `<EJS多阶段人设创作提示词>`（text 代码块，结构与第十节一致），至少包含：角色、稳定人设边界、读取变量、阶段条件表（每档对应**哪个阶段条目名**）、每阶段差异正文、回退阶段、控制器条目名、阶段条目名清单。\n\n' +

    '## 九、最终保险复核\n' +
    '用户确认待定方案后，必须再次请用户发送当前最新、完整的：\n' +
    '- `[InitVar]初始变量`\n' +
    '- `[mvu_update]变量更新规则`\n' +
    '最后一次发送的两份文件是唯一事实来源。\n\n' +

    '## 十、最终创作提示词\n' +
    '复核通过后只输出一个 `text` 代码块，结构如下：\n' +
    '```text\n' +
    '<EJS多阶段人设创作提示词>\n' +
    '唯一角色：\n' +
    '唯一工件组：1 个控制器条目 + N 个阶段条目\n\n' +
    '稳定人设边界：列出已经由普通人物生境负责、不得在阶段条目重复的内容\n' +
    '阶段变化目标：说明本 EJS 条目组实际改变什么\n\n' +
    '变量事实：\n' +
    '- MVU字段路径：不含stat_data前缀的完整准确路径\n' +
    '- 完整EJS读取路径：带stat_data.的完整路径\n' +
    '- 类型：数值／固定选项文本／真假\n' +
    '- 初始值与EJS默认值：准确字面量\n' +
    '- 更新规则摘要：只写决定条件覆盖的真实规则\n' +
    '- 辅助变量：没有则写"无"\n\n' +
    '唯一条件表（每档必须对应一个已命名的阶段条目）：\n' +
    '- 分支一：准确条件；对应阶段条目名（如"美玲_阶段01_陌生接触期"）；完整阶段差异正文\n' +
    '- 分支二：准确条件；对应阶段条目名；完整阶段差异正文\n' +
    '- 最终else：对应阶段条目名；完整阶段差异正文；说明回退语义\n\n' +
    '阶段条目名清单（供创建禁用条目）：\n' +
    '- 美玲_阶段01_陌生接触期（禁用）\n' +
    '- 美玲_阶段02_暧昧拉扯期（禁用）\n' +
    '- …（N 条）\n\n' +
    '控制器编译规则：\n' +
    '- 单条 EJS 代码，只读取提示词列出的现有 MVU 变量\n' +
    '- 使用一条按顺序排列的 if / else if / else 条件链\n' +
    '- 每个分支只做一件事：`<%- await getwi(\'对应阶段条目名\') %>`\n' +
    '- 路径必须带 stat_data；defaults 必须与初始值类型和值一致\n' +
    '- 条件只使用严格比较、数值边界、&&、|| 和括号\n' +
    '- 不在控制器里写任何阶段正文\n\n' +
    '世界书配置（控制器）：\n' +
    '- 条目名称：\n' +
    '- 启用：true\n' +
    '- 激活策略：蓝灯常驻\n' +
    '- 插入位置：角色定义之后\n' +
    '- 顺序：1—8内已经确认的具体整数\n' +
    '- 不可被其他条目激活：true\n' +
    '- 不可激活其他条目：false（控制器要 getwi 派发阶段条目）\n' +
    '- 概率：100\n\n' +
    '世界书配置（每个阶段条目，逐条列出）：\n' +
    '- 条目名称：\n' +
    '- 启用：false\n' +
    '- 激活策略：禁用（由控制器 getwi 加载）\n\n' +
    '交付格式：控制器 + 全部阶段条目一律用 `::: upsert` 操作块输出（控制器 constant=true，阶段条目 enabled=false），禁止输出【阶段条目】标注行 / yaml 清单 / 解释性小标题\n' +
    '验收条件：路径、默认值、条件覆盖、单分支展开、getwi 目标条目名与实际阶段条目一一对应、控制器与全部阶段条目均已命名、EJS 闭合、配置逐项一致\n' +
    '</EJS多阶段人设创作提示词>\n' +
    '```\n\n' +
    '最终提示词必须自足，不能引用"如上""按刚才讨论""参考之前文件"或省略阶段正文。';

export const EJS_MULTISTAGE_BUILD =
    '# EJS专项：单角色多阶段人设正式创作\n\n' +
    '## 一、唯一合法输入\n' +
    '只接受一份完整 `<EJS多阶段人设创作提示词>`。它必须已经确定一个且仅一个角色、变量路径与类型、初始默认值、更新规则摘要、互斥且穷尽的条件表、每档对应的**阶段条目名**与完整阶段差异正文、控制器条目名与配置、全部阶段条目名清单。\n' +
    '本条目不读取用户先前聊天，不从散乱的 initvar 或更新规则重新推断设计，也不接收多个角色的合并任务。\n\n' +

    '## 二、多条目实现结构（对齐《EJS实战指南》推荐）\n' +
    '一次交付产出**一组**独立世界书条目：\n' +
    '  · **控制器条目**：`enabled: true`（蓝灯常驻）。只做两件事——读变量 + 用 `if / else if / else` 分支 `await getwi(\'阶段条目名\')`。**不承载任何阶段正文**。\n' +
    '  · **阶段条目 ×N**：`enabled: false`（禁用）。每条只承载一个阶段的完整差异正文；被控制器 `getwi` 加载时才临时启用，平时不被酒馆注入。\n\n' +
    '为何拆成多条？\n' +
    '  · 阶段正文各自独立存储，修改/扩写某一档时不必触碰其他档\n' +
    '  · 控制器代码极短（十几行），出错面窄；阶段正文长但不含任何脚本\n' +
    '  · 跨角色复用：同一套控制器可搭配不同角色的阶段条目\n' +
    '  · 这是 EJS 实战指南的官方推荐结构，不是"旧式控制器"——旧式指的是控制器里塞满正文、阶段条目反而被禁用的错误做法；正确做法是**控制器极简 + 阶段条目独立禁用**。\n\n' +

    '## 三、严格编译控制器 EJS\n' +
    '先输出一个完整的 `ejs` 代码块（控制器）。为防止酒馆把本轮交付的EJS代码立即执行，实际回复**强烈建议**在这个代码围栏外再放一对提示词模板范围转义标记（开标记由字符 `<`、`#escape-ejs`、`>` 依次组成，闭标记由字符 `<`、`#/escape-ejs`、`>` 依次组成）；偶尔漏包时写卡器也会尝试裸代码块提取兜底，但带上最稳。\n\n' +

    '### 3.1 控制器读取与条件\n' +
    '- 只使用 `getvar("stat_data.准确路径", { defaults: 准确初始值 })` 读取提示词列出的变量。\n' +
    '- `stat_data.` 前缀、字段大小写、中文键名、类型和默认值必须逐字对应提示词。\n' +
    '- 使用一条按提示词顺序排列的 `if / else if / else` 链。\n' +
    '- 每个分支只执行一次 `await getwi(\'…\')`，参数是提示词里给出的**完整阶段条目名**。\n' +
    '- 最终 `else` 必须存在并使用提示词指定的回退阶段条目名。\n\n' +

    '控制器严格采用下列形状：\n' +
    '```ejs\n' +
    '<%# @qk-unit | 工件=多阶段人设控制器 | 单元=控制器 | 依据=创作提示词条件表 | 边界=只读取变量并getwi派发 | 完成=分支闭合 %>\n' +
    '<%_ if (typeof goodwill === \'undefined\') var goodwill = getvar(\'stat_data.实际路径\', { defaults: 实际初始值 }); _%>\n' +
    '<%_ if (goodwill 实际比较条件1) { _%>\n' +
    '<%- await getwi(\'角色名_阶段01_xxx\') %>\n' +
    '<%_ } else if (goodwill 实际比较条件2) { _%>\n' +
    '<%- await getwi(\'角色名_阶段02_xxx\') %>\n' +
    '<%_ } else { _%>\n' +
    '<%- await getwi(\'角色名_阶段NN_xxx\') %>\n' +
    '<%_ } _%>\n' +
    '<%# @qk-complete | 工件=多阶段人设控制器 | 已闭合=变量读取,条件覆盖,getwi派发,EJS结构 %>\n' +
    '```\n\n' +

    '### 3.2 阶段条目（一律用 ::: upsert 操作块输出）\n' +
    '**每个阶段条目用一个 `::: upsert` 操作块输出**，走 ST 世界书协议，写卡器会自动提取并设为禁用（enabled=false）：\n' +
    '```\n' +
    '::: upsert 角色名_阶段01_xxx\n' +
    'enabled=false\n' +
    'constant=false\n' +
    'order=1\n' +
    'match_whole_words=false\n' +
    '\n' +
    '（该阶段的完整差异正文，可含 {{char}}/{{user}}/{{time}} 等酒馆宏；不得含 <% 或 %>）\n' +
    ':::\n' +
    '```\n' +
    '控制器条目同理也用 `::: upsert 角色名_阶段控制器` 输出（constant=true；位置固定 position=1、depth=0，即角色定义之后；content 里放 `<#escape-ejs>...</#escape-ejs>` 包裹的控制器代码）。\n\n' +

    '### 3.3 【铁律】禁止输出的内容\n' +
    '阶段条目**只允许用 `::: upsert` 操作块输出**。禁止出现：\n' +
    '· `【阶段条目】xxx` 标注行\n' +
    '· 末尾的 ```yaml 配置清单块（"控制器与阶段条目清单"/"EJS多阶段人设世界书配置"等）\n' +
    '· "### 一、EJS 阶段控制器"、"### 二、阶段条目群"、"### 三、阶段条目注册配置清单"这类解释性小标题\n' +
    '· 任何独立的阶段正文代码块（必须裹在 ::: upsert 里）\n' +
    '以上内容会被写卡器丢弃，只会制造聊天噪音——写完 `::: ... :::` 就停，不要额外说明。\n\n' +

    '## 三.4 防重复声明（★必做）\n' +
    '多个世界书条目可能在同一提示词上下文中使用同名变量，直接 `var x = getvar(...)` 会因重复声明而崩溃。**三选一**：\n' +
    '**方案A（★推荐）——`typeof` 守卫 + `var` 声明**（EJS 指南 Q3 官方写法）：\n' +
    '```ejs\n' +
    '<%_ if (typeof goodwill === \'undefined\') var goodwill = getvar(\'stat_data.关系系统.好感度\', { defaults: 0 }); _%>\n' +
    '```\n' +
    '⚠️ 必须用 `var`（函数作用域），**不要用 `let`/`const`**——后者是块级作用域，无法跨段共享，守卫会失效。\n\n' +
    '**方案B——变量名加角色前缀避免冲突**：\n' +
    '```ejs\n' +
    '<%_ if (typeof xialiRelation === \'undefined\') var xialiRelation = getvar(\'stat_data.世界信息.关系状态\', { defaults: \'同学\' }); _%>\n' +
    '```\n\n' +
    '**方案C——`@@private` 装饰器**（放在条目内容最开头，自动包裹 `<% { %>` / `<% } %>` 建立独立作用域）：\n' +
    '```\n' +
    '@@private\n' +
    '<%_ var goodwill = getvar(\'stat_data.关系系统.好感度\', { defaults: 0 }); _%>\n' +
    '```\n' +
    '⚠️ **三选一，不要混用**：`var` 是函数作用域，`@@private` 的 `{ }` 块拦不住它——块内 `var` 照样外泄到全局，隔离名存实亡，与「typeof 守卫 + var」的官方写法语义冲突。正确做法：用 `@@private` 时内部改 `let`/`const`（块级真正隔离），或去掉 `@@private` 靠 `typeof` 守卫 + `var`。\n\n' +
    '## 四、控制器条目内的禁用能力\n' +
    '控制器成品中不得出现以下调用或机制：\n' +
    '- `activewi`、`activateWorldInfoByKeywords`\n' +
    '- `setvar`、`incvar`、`decvar`、`delvar`、`insvar`、`patchVariables`\n' +
    '- `injectPrompt`、`getPromptsInjected`\n' +
    '- `getChatMessage`、`getChatMessages`、`matchChatMessages`\n' +
    '- `activateRegex`、`execute`、`evalTemplate`\n' +
    '- `@@preprocessing`、`@@if`、`@@generate_before`、`@@generate_after` 及**除 `@@private` 外的**其他装饰器（`@@private` 允许，见 3.4 方案C）\n' +
    '- `import`、`fetch`、外部脚本、网络请求、随机值、时间判断和调试日志\n\n' +
    '控制器**允许**使用：`getvar`（读变量）、`getwi`（派发阶段条目）、`print`（理论上可用但本结构不需要）、`typeof` 守卫变量声明。\n' +
    '阶段条目是纯文本，无任何脚本能力——不需要禁用能力校验。\n\n' +

    '## 五、交付前静态核对\n' +
    '1. 输入只含一个角色；交付 = 1 个控制器条目 + N 个阶段条目。\n' +
    '2. 控制器里每个 `getvar` 路径都以 `stat_data.` 开头，默认值类型和值完全一致。\n' +
    '3. 控制器里 `getwi` 的目标条目名与下方阶段条目代码块标注的名称、yaml 清单中的名称 **逐字一致**（字母/数字/下划线/中文都不能差）。\n' +
    '4. 条件顺序、比较符、边界值和最终 `else` 逐项对应创作提示词。\n' +
    '5. 任一合法变量状态只命中一个分支；所有合法状态都有对应的阶段条目。\n' +
    '6. 每个阶段条目代码块上方都有一行 `【阶段条目】名称` 标注。\n' +
    '7. 控制器里所有 `<%_`、`_%>`、大括号完整闭合。\n' +
    '8. 控制器中搜索上文禁用能力结果为空。\n' +
    '9. yaml 配置里控制器 `启用: true`、全部阶段条目 `启用: false`。\n' +
    '10. 没有 TODO、省略号、占位值、示例角色、第二版和运行结果声明。\n' +
    '11. 阶段条目正文不得含有 `<%` 或 `%>`。';

export const EJS_WORKSHOP_CHAIN =
    '# 当前专项链接与自定义思维链\n\n' +
    'active_workshop_task 是选开专项进入本轮思维链的唯一入口。不得从聊天历史、教程名称和常见写卡顺序猜测未启用任务。\n\n' +
    '每次回复都必须主动调用三个常驻标签：qk_workshop_runtime（运行身份/完成义务/权限边界）、qk_source_integrity（本轮有效事实/删除旧错稿）、qk_execution_integrity（唯一专项/状态/工件边界/闭合要求）。\n\n' +
    '## 一、自定义思维链\n' +
    '回复必须从以下结构开始，不得在前面输出姓名、确认语、计划、原生思维说明或其他前言：\n' +
    '[metacognition]\n' +
    '本轮输入：以"动作＋对象"准确概括 workshop_user_input\n' +
    '专项与状态：合同 id 或 none｜dialogue、compile 或 blocked\n' +
    '事实基线：本轮输入、最新有效确认与实际工件｜明确排除的旧内容\n' +
    '规则调用：本轮实际使用的常驻标签｜合同指定的准确 knowledge 标签\n' +
    '当前单元：units 中唯一正在处理的单元｜所用事实或上游工件\n' +
    '边界与验收：本单元实际适用的 boundaries｜对应 validation\n' +
    '输出与停止：本轮唯一交付动作｜对应 stop 或第一个真实阻断点\n\n' +
    '## 二、compile状态的小单元连续创作\n' +
    'compile 不在 thinking 中先写完整答案。开头思维只确定当前起点；随后按照合同 units 顺序，交替生成一条可清洗的 qk-unit 控制注释和它所控制的最终工件片段，直到合同整体闭合。\n\n' +
    'qk-unit 是创作过程中的局部专项思维，必须位于对应成品之前并紧邻成品：\n' +
    '- XML／HTML：`<!-- @qk-unit | 单元=... | 输入=... | 规则=... | 边界=... | 完成=... -->`\n' +
    '- YAML：`# @qk-unit | 单元=... | 输入=... | 规则=... | 边界=... | 完成=...`\n' +
    '- JavaScript／TypeScript／CSS：`/* @qk-unit | 单元=... | 输入=... | 规则=... | 边界=... | 完成=... */`\n' +
    '- EJS：`<%# @qk-unit | 单元=... | 输入=... | 规则=... | 边界=... | 完成=... %>`\n\n' +
    '## 三、闭合与结束\n' +
    '每个工件只开启一次对应代码围栏。工件闭合以前不得插入解释、询问、道歉、限制说明、第二方案或总结。\n' +
    '只有 artifact、validation 与 stop 同时满足时，才能在最后一个工件允许的注释位置写入 @qk-complete，列出已经闭合的合同单元。\n' +
    '最终交付的最后一句固定为："请保存本轮最终内容，并隐藏本次使用本条目产生的所有楼层。"';



  // ============================================================================
  // EJS 领域全景规范（对齐《EJS实战指南_2026_ZOD版》）
  // 用途：EJS 意图命中时注入完整语法 + 六大场景 + 内置函数 + 装饰器 + 调试
  // ============================================================================
  export const EJS_DOMAIN_SPEC =
    '═══════════════════════════════════════════════════════════════════\n' +
    '🧩【领域规范 · EJS 提示词模板】（本轮需求涉及 EJS / 动态加载 / 装饰器 / 注入）\n' +
    '═══════════════════════════════════════════════════════════════════\n' +
    'EJS = SillyTavern「提示词模板扩展(ST-Prompt-Template)」的脚本能力。\n' +
    '在世界书条目 / 预设 / 角色卡 / 消息中写 `<% %>`，ST 生成前执行代码，把结果作为最终提示词发给 AI。\n' +
    '核心价值：**让 AI 在特定条件下"看不见"暂时无关的设定**，避免长篇幅干扰 AI 注意力。\n\n' +

    '━━━ 一、基础语法（标签类型速查） ━━━\n' +
    '| 标签 | 作用 | 说明 |\n' +
    '| `<% 代码 %>` | 执行代码 | 会残留空白行，不推荐 |\n' +
    '| `<%_ 代码 _%>` | 执行代码（★推荐）| 自动去除两侧空白行 |\n' +
    '| `<%= 表达式 %>` | 输出值 | HTML 转义 |\n' +
    '| `<%- 表达式 %>` | 输出值（原样）| 不转义，可输出 HTML |\n' +
    '| `<%# 注释 %>` | 注释 | 不执行不输出 |\n' +
    '**规则：** 括号内是代码，括号外是普通提示词文本；条件成立才发送括号外的文本。\n\n' +

    '━━━ 一.5、变量读取的两套写法（★按场景选择） ━━━\n' +
    '· 需要默认值/防 miss 的脚本计算 → `getvar(\'stat_data.x.y\', { defaults: v })`（读刚 setvar 的加 { noCache: true }）\n' +
    '· 内联表达式 / @@if 装饰器 / 可选链兜底 → `variables.stat_data?.x?.y ?? v`（variables = 合并后的所有变量，直接对象访问）\n' +
    '  示例：`let wis = variables.stat_data?.玩家?.感知 ?? 10;`\n' +
    '  `if ([\'圣武士\',\'牧师\'].includes(variables.stat_data?.玩家?.职业)) { ... }`\n' +
    '· 两者路径写法一致（都必须带 stat_data. 前缀），只是访问方式不同。\n' +
    '· ★官方原则：优先**内联读取**变量（直接写在条件/表达式里），仅在同一变量需要重复使用时再绑定为局部变量。\n\n' +

    '━━━ 二、★写法选择（动手前先决定，不要默认上控制器） ━━━\n' +
    '· 【★首选 · 单条目内联】（官方指南标准写法，覆盖绝大多数需求）：\n' +
    '    分阶段态度/关系/剧情、条件检定、简单动态内容——全部写在**一个世界书条目**里，用内联 if/else 切换文本：\n' +
    '    ```ejs\n' +
    '    <attitude>\n' +
    '      对{{user}}的态度：\n' +
    '      <%_ if (getvar(\'stat_data.角色.好感度\', {defaults:0}) < 40) { _%>表面热络，内心疏离。\n' +
    '      <%_ } else if (getvar(\'stat_data.角色.好感度\', {defaults:0}) < 70) { _%>逐渐熟悉，开始交心。\n' +
    '      <%_ } else { _%>关系亲密。<%_ } _%>\n' +
    '    </attitude>\n' +
    '    ```\n' +
    '    整个条目需要按条件触发时，在**内容最顶部**加一行 `@@if variables.stat_data?.场景 === \'修道院\'`（@@if 只能在条目顶部，不能放别处）。\n' +
    '    单条目内可自由混用 <%_ _%> 逻辑、<%= %> 输出值、<%- %> HTML；setvar / matchChatMessages / _.random 等均可在单条目使用。\n' +
    '    分支多时可把整段放进一个代码块用 `print()` 输出（比频繁切换标签清晰）：\n' +
    '    ```ejs\n' +
    '    <%_\n' +
    '    if (getvar(\'stat_data.事件.天气\', {defaults:\'一般\'}) === \'晴天\') {\n' +
    '      print(\'【今天阳光明媚，适合出门散步】\');\n' +
    '    } else {\n' +
    '      print(\'【今天天气一般】\');\n' +
    '    }\n' +
    '    _%>\n' +
    '    ```\n' +
    '    在提示词里展示变量快照：`<%= YAML.stringify(getvar(\'stat_data\'), { blockQuote: \'literal\' }) %>`（YAML）或 `<%= JSON.stringify(getvar(\'stat_data\')) %>`（JSON）。\n' +
    '· 【进阶 · 控制器动态加载】（**仅当**满足：每个阶段正文很长（数百字以上）、阶段数多、需要严格互斥省上下文）：\n' +
    '    才用 1 控制器 + N 禁用阶段条目（控制器 getwi 派发），见下方「进阶流程」。简单分阶段需求严禁过度设计成控制器。\n\n' +

    '【进阶流程 · 控制器动态加载（getwi）】（先设计 → 再编译，两阶段；★非默认，先确认满足进阶条件）\n' +
    '  阶段一：设计 —— 输出 `<EJS多阶段人设创作提示词>`（text 代码块），等用户确认\n' +
    '  阶段二：编译 —— 输出 1 个控制器 ```ejs + N 个阶段条目代码块 + 1 个 ```yaml 配置\n' +
    '  交付结构：1 控制器（启用·蓝灯常驻） + N 阶段条目（禁用·由控制器 getwi 派发）\n' +
    '  命名：角色名_阶段控制器 / 角色名_阶段01_xxx / 角色名_阶段02_xxx …\n\n' +

    '【场景 1 · @@preprocessing 动态关键词激活】（ST 1.13.4+）\n' +
    '  在世界书处理前执行，把结果当绿灯关键词去激活其他条目。\n\n' +

    '【场景 2 · @@if 简洁条件条目】\n' +
    '  单行 JS 表达式，条件为 false 时条目被排除。\n' +
    '  示例：`@@if variables.stat_data?.场景 === \'修道院\'`（条件为真才发送条目内容）。\n' +
    '  ⚠️ 装饰器里访问变量用 **variables 对象 + 可选链**（variables.stat_data?.xxx），不要用 getvar(\'stat_data.xxx\')——\n' +
    '    getvar 的路径字符串与装饰器求值时机/缓存策略和 variables 直接访问不同，行为可能与官方不一致。\n\n' +

    '【场景 3 · @@iframe 隔离渲染界面】\n' +
    '  @@render_after + @@iframe + @@if + HTML，样式不污染全局。\n\n' +

    '【场景 4 · @INJECT Prompt 注入】（条目必须禁用才生效）\n' +
    '  三种插入模式：\n' +
    '  ① 绝对位置 pos：@INJECT pos=1,role=system（第1条）/ pos=-1,role=user（最后一条，负数=从末尾数）\n' +
    '  ② 目标消息 target：@INJECT target=user,index=1,at=before,role=system（第一条用户消息前）/ target=assistant,index=-1,at=after,role=user\n' +
    '  ③ 正则匹配 regex：@INJECT regex=你好,at=before,role=system / regex="^用户.*",at=after,role=assistant\n' +
    '  排序优先级：按插入位置**从后往前**执行；相同位置按世界书顺序参数排序；类型优先级 pos > target > regex。\n' +
    '  ⚠️ role=system 的注入消息保持在对话开头（不同 API 对消息交替要求不同，system 放最前兼容性最好）。\n\n' +

    '━━━ 三、装饰器家族（写在世界书条目 content 开头，每行一个，中间不能有空行） ━━━\n' +
    '· `@@activate` —— 视为🔵永久激活条目\n' +
    '· `@@dont_activate` —— 完全禁止激活（activewi 也不行）\n' +
    '· `@@generate_before` / `@@generate_after` —— 注入到发给 LLM 的提示词首/尾\n' +
    '· `@@render_before` / `@@render_after` —— 渲染到消息首/尾（**不发给 LLM**）\n' +
    '· `@@preprocessing` —— 在 ST 处理世界书**之前**执行（用于动态激活绿灯）\n' +
    '· `@@initial_variables` —— 条目内容视为初始变量（配合 [InitialVariables] 使用）\n' +
    '· `@@always_enabled` / `@@only_preload` / `@@dont_preload` —— 加载控制\n' +
    '· `@@private` —— 自动包裹 `<% { %>` 与 `<% } %>`，避免变量重复声明\n' +
    '· `@@if 单行条件` —— 条件为 false 时排除此条目\n' +
    '· `@@iframe 折叠标题` —— 创建 iframe 包裹（防样式污染）；**带标题文字会自动折叠**（如 `@@iframe 折叠状态栏（点击显示）`）\n' +
    '· `@@message_formatting` —— 输出为 HTML（仅 RENDER 模式）\n' +
    '⚠️ 不要同时用 `@@preprocessing` 和 `@@generate_before/after`：同时用时 **@@preprocessing 会被忽略**（条目按 generate 流程执行，preprocessing 不生效）。\n' +
    '· `@@generate_before` 与 `@@generate_after` **可以同时使用**（提示词首/尾各注入一次，互不冲突）。\n\n' +

    '━━━ 四、内容注入（世界书条目标题前缀，与装饰器互补）━━━\n' +
    '在世界书条目**标题（备忘）**中添加特殊前缀，可将条目内容注入到指定位置（区别于装饰器写在内容开头）：\n' +
    '| 前缀 | 注入位置 | 说明 |\n' +
    '| [GENERATE:BEFORE] | 发送给 LLM 的提示词开头 | 仅限🔵常驻条目 |\n' +
    '| [GENERATE:AFTER] | 发送给 LLM 的提示词末尾 | 🔵和🟢都可用 |\n' +
    '| [RENDER:BEFORE] | 接收的 LLM 输出开头 | 仅用于渲染，不发 LLM |\n' +
    '| [RENDER:AFTER] | 接收的 LLM 输出末尾 | 仅用于渲染，不发 LLM |\n' +
    '| [GENERATE:{idx}:BEFORE] | 第 idx 条消息的开头 | idx 从 0 开始 |\n' +
    '| [GENERATE:{idx}:AFTER] | 第 idx 条消息的末尾 | idx 从 0 开始 |\n' +
    '| [GENERATE:REGEX:模式] | 消息内容匹配时注入 | 正则；提供 matched_message/matched_message_index/matched_message_role 变量 |\n' +
    '| [InitialVariables] | 初始变量 | 必须是标准 JSON |\n\n' +
    '⚠️ [RENDER:BEFORE]/[RENDER:AFTER] 只改显示，不发送给 LLM；[GENERATE:*] 会实际进入提示词。\n\n' +

    '━━━ 五、变量作用域（★路径依赖此表，务必分清）━━━\n' +
    '| 作用域 | 说明 | 持久化 | 场景 |\n' +
    '| `global` | 全局变量 | ✅ | 跨角色、跨对话共享 |\n' +
    '| `local` | 聊天变量 | ✅ | 当前聊天记录 |\n' +
    '| `message` | 消息变量 | ✅ | 绑定到具体消息 |\n' +
    '| `cache` | 临时变量 | ❌ | 临时计算（getvar 默认） |\n' +
    '| `initial` | 初始变量 | ❌ | 只读，来自 [InitialVariables] |\n' +
    '优先级（高到低）：消息变量（从最新到最旧）→ 局部变量 → 全局变量。\n' +
    '· 读取 MVU ZOD 变量：getvar(\'stat_data.角色.属性\', { defaults: 0 })——**必须带 stat_data 前缀**，默认值用 defaults 选项\n' +
    '· 读刚 setvar 过的变量需加 { noCache: true }\n' +
    '· 变量路径和 {{format_message_variable::变量路径}} 宏中的写法完全一致\n\n' +

    '━━━ 六、内置常量（编写 EJS 时可直接引用，无需声明）━━━\n' +
    '【始终可用】\n' +
    '· `variables`（合并后的所有变量）\n' +
    '· `SillyTavern`（= SillyTavern.getContext()）\n' +
    '· `faker`（含 faker.fakerEN / faker.fakerCN）\n' +
    '· `_`（Lodash）/ `$`（jQuery）/ `toastr`\n' +
    '  ⚠️ 常用方法：`_.random(1, 20)`（随机整数）/ `_.sample([...])`（随机取一）/ `_.clamp(v, 0, 100)`（钳制范围）/ `_.get(obj, path, default)`（安全取值）；随机/采样优先用 `_`，不要手搓 `arr[Math.floor(Math.random()*arr.length)]`\n' +
    '· `runType`（\'generate\' | \'preparation\' | \'render\' | \'render_permanent\'）\n' +
    '· `charLoreBook` / `userLoreBook` / `chatLoreBook`（世界书名）\n' +
    '· `userName` / `charName` / `chatId` / `characterId` / `groupId`（群聊 ID，null=非群聊）\n' +
    '· `charAvatar` / `userAvatar`（头像 URL）\n' +
    '· `lastUserMessageId` / `lastCharMessageId` / `lastUserMessage` / `lastCharMessage` / `lastMessageId`\n' +
    '· `model`（当前模型）/ `generateType`（normal/continue/regenerate/swipe/quiet 等）\n' +
    '【仅渲染时（runType === \'render\'）】\n' +
    '· `message_id` / `swipe_id` / `name` / `is_last` / `is_user` / `is_system`\n' +
    '⚠️ 使用陷阱：`is_user` / `is_system` / `message_id` 在生成阶段（generate）访问会 undefined，需用 `typeof is_user !== \'undefined\' && !is_user` 做保护。\n' +
    '【仅 GENERATE 时】`world_info` / `generateBuffer` / `generateData`\n\n' +

    '━━━ 七、内置函数速查 ━━━\n' +
    '· 变量读取：`getvar(path, {defaults, scope, noCache})`（读刚 setvar 过的变量需加 noCache:true）\n' +
    '    特化版：getLocalVar / getGlobalVar / getMessageVar\n' +
    '· 变量写入：`setvar(key, value, {scope, flags})`；flags：n=直接设置(默认) / nx=不存在时才设 / xx=存在时才设 / nxs / xxs；\n' +
    '    scope 默认 \'message\'；快捷写法：setvar(\'a\',1,\'nx\') 或 setvar(\'a\',1,\'global\')\n' +
    '    特化版：setLocalVar / setGlobalVar / setMessageVar\n' +
    '    ⚠️ 可用性：**仅控制器条目禁止 setvar**（见「十二、控制器硬性约束」）；普通 EJS 条目可正常写 setvar，路径需带 stat_data. 与 getvar 一致\n' +
    '· 数值增减：`incvar(key, value, {scope, min, max})` / `decvar(key, value, {scope, min, max})`（min/max 做边界钳制）\n' +
    '    特化版：incLocalVar / incGlobalVar / incMessageVar / decLocalVar / decGlobalVar / decMessageVar\n' +
    '· 变量删除/插入：`delvar(key, [prop])` / `insvar(key, value, [index])`\n' +
    '· 定义全局：`define(name, fn)`（函数内用 this.getvar/this.setvar，必须用 function 声明）\n' +
    '· JSON Patch：`patchVariables(\'stat_data\', [{op:\'replace\',path:\'/角色/好感度\',value:50}])`\n' +
    '· 底层工具：`jsonPatch(obj, changes)` / `parseJSON(text)`（宽松解析 LLM 输出，尾逗号/单引号也能处理）\n' +
    '· 世界书：`await getwi(条目名)` / `await getwi(世界书名,条目名)` / `await getwi(条目名,{data})` / `await getwi(/正则/)` / `await getwi(uid)`\n' +
    '    `await activewi(条目名,force)` —— 必须在 [GENERATE:BEFORE] 或 @@generate_before 条目中使用\n' +
    '    `await getEnabledWorldInfoEntries()` / `await getWorldInfoData(世界书名)`\n' +
    '· 角色/预设/QR：`await getchar(name)` / `await getCharData(name)` / `await getpreset(name)` / `await getqr(name,label)` / `getQuickReplyData(name)`\n' +
    '    ⚠️ 原文曾误写 `getCharacterData`，正确函数名是 `getCharData`\n' +
    '· 聊天消息：`getChatMessage(idx, role)` / `getChatMessages(count|start,end,role)` / `matchChatMessages([关键词或正则],{start:-2})`（start 为负值代表从末尾往前数第 N 条消息，如 -2 = 倒数第 2 条）\n' +
    '· 输出/注入：`print(...)` / `injectPrompt(key,prompt,order,sticky,uid)` / `getPromptsInjected(key,postprocess)` / `hasPromptsInjected(key)`\n' +
    '  ★injectPrompt 依赖倒置模式：在世界书条目里用 injectPrompt("CoT", \`...\`) 定义提示词片段（存于标签键），在预设里用 `<%- getPromptsInjected("CoT") %>` 精确引用到对应思维链区块——片段定义与使用位置解耦，LLM 注意力更集中。\n' +
    '· 正则：`activateRegex(pattern,replace,{generate:true})` / `activateRegex(pattern,replace,{message:true,html:true})`\n' +
    '· 模板：`await evalTemplate(content,data,options)` / `await getSyntaxErrorInfo(code,max_lines)`\n' +
    '· 工具：`await execute(cmd)`\n\n' +

    '━━━ 八、路径写法对照（最常踩的坑） ━━━\n' +
    '· EJS / 状态栏 JS：`getvar(\'stat_data.角色.属性\', { defaults: 0 })`（**必须带 `stat_data.` 前缀**）\n' +
    '· `{{format_message_variable::...}}` 宏：`{{format_message_variable::stat_data.角色.属性}}`\n' +
    '· AI 输出的 JSON Patch 路径：`/角色/属性`（**不带** stat_data）\n' +
    '· ❌ 错误：`getvar(\'角色.好感度\')`（缺 stat_data 前缀）\n' +
    '· ❌ 错误：`getvar(\'stat_data.角色.好感度[0]\')`（MVU ZOD 变量值直接存储，不需要 [0] 索引）\n\n' +

    '━━━ 九、渲染与生成（★写 render 类条目前必读） ━━━\n' +
    '· **生成（generate）**：处理发送给 LLM 的提示词——`<% %>` 被执行后替换，结果进入 AI 上下文。\n' +
    '· **渲染（render）**：处理楼层显示的 HTML——`<%=` 格式化输出、`<%-` 原样输出 HTML；渲染**不修改**原始消息内容，只改显示。\n' +
    '· `@@render_before/after`、`@@iframe`、`@@message_formatting` 只在渲染时生效，不发给 LLM；`@@generate_*` 才实际进入提示词。\n' +
    '· ⚠️ 楼层 HTML 中若残留 `<% %>` 标签，后续发送给 LLM 时可能被重复执行——需要用正则把楼层里的 EJS 标签隐藏。\n\n' +

    '━━━ 十、调试与验证 ━━━\n' +
    '· `console.log/info/warn/error(...)` —— F12 控制台\n' +
    '· `toastr.info/success/warning/error(...)` —— 弹窗提示\n' +
    '· `alert(...)` —— 阻断式弹窗\n' +
    '· `<%_ debugger; _%>` —— 断点（F12 打开后暂停）\n' +
    '· 输入框左下角魔棒 → **提示词查看器**，看 EJS 处理后实际发给 AI 的内容\n\n' +

    '━━━ 十一、范围转义（防止 EJS 被提前执行） ━━━\n' +
    '```html\n' +
    '<#escape-ejs>\n' +
    '  <%= "这段不会执行，原样输出" %>\n' +
    '<#/escape-ejs>\n' +
    '```\n' +
    '用途：把 EJS 代码作为**纯文本交付**给用户（用户拿去粘贴到世界书条目里，由 ST 运行）时，用 `<#escape-ejs>` 包裹。\n' +
    '· 输出字面量 ST 宏（让 AI 看到宏文本本身，如讲解 \{\{user\}\} 宏的用法）时需转义花括号：`\{\{user\}\}`——否则会被 ST 宏引擎提前展开成用户名。\n\n' +

    '━━━ 十二、多阶段人设的控制器硬性约束（★违反视为语法错误）━━━\n' +
    '■ 控制器条目（EJS 代码块）——只做两件事：读变量 + 派发阶段条目\n' +
    '  ✅ 允许：`getvar(path, {defaults})` / `await getwi(\'条目名\')` / `typeof` 守卫声明变量\n' +
    '  ❌ 禁止：`activewi` / `activateWorldInfoByKeywords` / `setvar` / `incvar` / `decvar` / `delvar` / `insvar` / `patchVariables`\n' +
    '  ❌ 禁止：`injectPrompt` / `getPromptsInjected` / `getChatMessage(s)` / `matchChatMessages` / `activateRegex` / `execute` / `evalTemplate`\n' +
    '  ❌ 禁止除 `@@private` 外的**所有**装饰器（`@@preprocessing` / `@@if` / `@@generate_before` / `@@generate_after` 等）\n' +
    '  ✅ 允许：`@@private`（唯一允许的装饰器，用于建立独立作用域防重复声明）\n' +
    '  ❌ 禁止：@@preprocessing 与 @@generate_before/after 同时用——同时用时 **@@preprocessing 会被忽略**（条目按 generate 流程执行，preprocessing 不生效）\n' +
    '  ⚠️ setvar 仅在控制器条目禁止；普通 EJS 条目可写（见「七、内置函数速查」）\n' +
    '  ❌ 禁止：`import` / `fetch` / 外部脚本 / 随机值 / 时间判断 / 调试日志\n' +
    '  ❌ 禁止：在控制器里写任何阶段正文（正文属于阶段条目，控制器只做 if/else + getwi 派发）\n' +
    '■ 阶段条目（纯文本代码块）\n' +
    '  ❌ 禁止出现 `<%` 或 `%>`（否则被 ST 当成 EJS 执行）\n' +
    '  ✅ 可含酒馆宏（{{char}}/{{user}}/{{time}} 等）\n' +
    '■ 命名一致铁律\n' +
    '  控制器里 `await getwi(\'角色名_阶段01_xxx\')` 的字符串，必须与阶段条目代码块上方的 `【阶段条目】角色名_阶段01_xxx` 标注、yaml 清单里的条目名**逐字一致**（字母/数字/下划线/中文都不能差）\n' +
    '■ 防重复声明\n' +
    '  多个世界书条目不得声明一模一样的变量名（会直接报错）。官方推荐：给变量加**与条目相关的唯一前缀**（如 attitude_goodwill / monastery_wis）区分；\n' +
    '  或用 `if (typeof x === \'undefined\') var x = getvar(...)` 守卫；或在条目开头加 `@@private` 装饰器（自动包裹作用域）。\n\n' +

    '━━━ 十三、交付格式（写卡器如何自动提取） ━━━\n' +
    '· **多阶段人设（推荐结构：1 控制器 + N 阶段条目）**：\n' +
    '  控制器 + 全部阶段条目**一律用 `::: upsert` 操作块输出**（控制器 constant=true，阶段条目 enabled=false）。\n' +
    '  禁止输出：【阶段条目】标注行、末尾 yaml 清单、"### 二、阶段条目群"之类解释性小标题、独立阶段代码块。\n' +
    '  写卡器按 `:::` 操作块自动保存为：控制器（启用·蓝灯常驻）+ 各阶段条目（禁用·由控制器 getwi 派发）。\n' +
    '  写卡器会自动：控制器存为「启用（蓝灯常驻）」条目；每个阶段条目存为「禁用」条目；命名前缀自动归为一组。\n' +
    '· **单条目 EJS（场景 1-4 + 路径D 内联）**：直接 ```ejs 或 ``` 代码块 + 装饰器/@INJECT 标头，或含 `<%` 标签的内联 if/else，写卡器识别为单条目保存。\n' +
    '· **装饰器/@INJECT 场景**：见上文场景 1-4 对应模板；写卡器按装饰器/`@INJECT` 语法决定其 enabled / position。\n' +
    '· ⚠️ 红线（写卡器会静态校验）：\n' +
    '  - **控制器条目**：禁止 `activewi` / `setvar` / `incvar` / `decvar` / `delvar` / `insvar` / `patchVariables` / `injectPrompt` / `matchChatMessages` / `activateRegex` / `execute` / 装饰器 / `import` / `fetch`；**允许 `getvar` + `getwi`**。\n' +
    '  - **阶段条目**：纯文本，禁止出现 `<%` 或 `%>`。\n' +
    '  - **场景 1-4 单条目**：各自有对应禁用清单，见场景模板注释。\n\n' +

    '━━━ 十四、EJS 与 MVU 的分工 ━━━\n' +
    '· MVU 存/更新变量（stat_data），EJS 读变量决定**发送什么内容**给 AI\n' +
    '· EJS 不是 MVU 8 条工作流的一部分，是**独立领域**——但依赖 MVU 提供的变量路径\n' +
    '· 若用户还没建立 MVU 变量系统，先做 MVU（第1-4条即可），再做 EJS\n' +
    '· 变量路径**字字对应**：MVU [InitVar]/更新规则中定义的路径，EJS `getvar` 必须逐字引用\n\n' +

    '━━━ 十五、补充细节（EJS实战指南零散知识补全）━━━\n' +
    '【@INJECT 后处理的 API 消息格式要求（★注入 role=system 前的兼容性检查）】\n' +
    '· ChatGPT / OpenAI：交替无严格约束，system 放最前兼容性最好\n' +
    '· Gemini：必须有独立的 system 消息；若 API 拒绝角色交替，需合并为 user 消息前缀\n' +
    '· Claude：要求消息交替，system 独立于消息列表之外，注入 role=system 可能报错（改用消息开头注入）\n' +
    '· DeepSeek：**最后一条消息必须是 user**，严禁以 assistant 结尾\n' +
    '· 通用对策：@INJECT 注入前先按"目标 API 的角色约束"校验，无法满足时退化为注入到消息文本中\n\n' +
    '【变量读取边界】\n' +
    '· `getvar(null)` —— 获取整个变量树（合并后的全部作用域）\n' +
    '· `variables` 是合并树：**MVU 变量在 stat_data 子树下**（variables.stat_data?.x）；普通聊天变量（setvar 未带 stat_data 前缀）直接在顶层（variables.哈基米.好感度）\n' +
    '· 装饰器 @@if 里优先用 variables 直接访问（可选链兜底），不要用 getvar（时机/缓存行为不同，见场景2警告）\n' +
    '· 读刚 setvar 过的变量加 { noCache: true }；批量局部更新后建议整段重新 getvar\n\n' +
    '【渲染残留防护】\n' +
    '· 楼层 HTML 里残留的 `<% %>` 在后续 generate 时可能被**重复执行**——输出渲染界面时把 EJS 标签用正则隐藏，或确保标签只出现在世界书条目内\n\n';



  // ★ 已删除：EJS_SCENARIOS —— 旧"三大场景 / 调色盘路径 / order:99 / identifier:37/38"规范
  //   已被 identifier:30（EJS·多阶段人设设计）与 identifier:31（EJS·多阶段人设创作）取代。
  //   保留此常量名会误导 AI 走旧流程，故整体删除，改由 EJS_MULTISTAGE_BRIEFING/BUILD/CHAIN 承担。
  export const EJS_BRIEF =
    '\n' +
    '═══════════════════════════════════════════════════════════════════\n' +
    '🧩【领域速览 · EJS 提示词模板】（完整规范将在你处理 EJS 需求时自动提供）\n' +
    '═══════════════════════════════════════════════════════════════════\n' +
    '· EJS = 世界书条目里的脚本：读 MVU 变量（stat_data.xxx）→ 决定该条目**输出什么内容**给 AI\n' +
    '· 多阶段人设：控制器 + N 个阶段条目**都用 ::: upsert 操作块一次性输出**（不要输出标注行/yaml清单/小标题）\n' +
    '· 单条目场景：@@preprocessing 动态关键词 / @@if 简洁条件 / @@iframe 隔离界面 / @INJECT Prompt 注入\n' +
    '· 装饰器家族、内置函数、路径对照、调试手段详见完整规范\n' +
    '· 路径三套写法：EJS/状态栏读 = getvar(\'stat_data.xxx\') / 宏 = {{format_message_variable::stat_data.xxx}} / AI JSON Patch = /xxx（不带 stat_data）\n' +
    '· getwi 必须 await：<%- await getwi(\'条目\') %> ✅ / <%- getwi(\'条目\') %> ❌\n' +
    '· 变量读取必须带 stat_data 前缀 + defaults 选项：getvar(\'stat_data.xxx\', { defaults: 0 })；读刚 setvar 过的变量加 { noCache: true }\n' +
    '· 变量重复声明防护：if (typeof x === \'undefined\') var x = getvar(...) 或加 @@private 装饰器（★二选一，勿混用；必须用 var 不能用 let/const）\n' +
    '· @@preprocessing 与 @@generate_before/@@generate_after 不要同时使用：同时用时 @@preprocessing 会被忽略（条目按 generate 流程执行）\n' +
    '· 本轮用户未涉及 EJS 需求时忽略本速览\n';

