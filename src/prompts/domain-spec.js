


  // ============================================================================
  // 周回·跨周回记录领域规范（提炼自《周回指南》《酒馆变量》《前端项目改造指南》《项目总解析》）
  // 用途：周回/二周目/CG收藏/成就/永久记录/剧情标签/编年史 意图命中时注入
  // 核心：MVU stat_data 管「当前周回状态」，角色卡变量 {type:'character'} 管「跨周回永久收藏」
  // ============================================================================
  export const ROUND_SPEC =
    '═══════════════════════════════════════════════════════════════════\n' +
    '🔄【领域规范 · 周回与跨周回记录】（本轮需求涉及周回/二周目/CG收藏/成就/永久记录/剧情标签/编年史）\n' +
    '═══════════════════════════════════════════════════════════════════\n\n' +

    '━━━ 一、两种存储的分工（★动手前最先确定）━━━\n' +
    '· **MVU 变量（stat_data，聊天作用域）＝ 当前周回状态**：剧情进度/好感/物品/位置/当前事件等，新开聊天（=新周回）全部重置。\n' +
    '· **角色卡变量（{type:\'character\'}，随角色卡保存）＝ 跨周回永久收藏**：CG解锁、成就、已看剧情标记、永久解锁功能、累计周目数。换聊天不丢。\n' +
    '· 判定原则：会随本周回剧情变化的 → MVU；用户希望"这周目做完、下个周目还记得"的 → 角色卡变量。\n' +
    '· 同一主题可拆两部分：本周回已看剧情 → MVU 记录；累计解锁 CG 图鉴 → 角色卡变量。\n\n' +

    '━━━ 二、变量作用域速查（来自酒馆变量规范）━━━\n' +
    '· global=跨角色卡共享 ✅｜character=随角色卡永久保留 ✅（★跨周回收藏用这个）｜script=脚本临时量 ❌｜chat=当前聊天 ✅｜message=绑定具体消息 ✅\n' +
    '· 读写接口：读 getVariables({type:\'character\'})；写 insertOrAssignVariables({键: 值}, {type:\'character\'})（键已存在则覆盖）。\n' +
    '· ⚠️ 不传 {type:\'character\'} 时，getVariables()/insertOrAssignVariables() 默认操作聊天变量——要跨周回必须显式带 type。\n\n' +

    '━━━ 三、跨周回收藏的推荐实现（★监听写档模式）━━━\n' +
    '1. 在 MVU 变量结构里定义收藏区（如 收藏.CG图鉴 / 收藏.成就），作为普通可见变量，AI 在剧情里正常更新。\n' +
    '2. 主脚本监听 Mvu.events.VARIABLE_UPDATE_ENDED：每次变量更新后检查收藏区，把新增/变化的值用 insertOrAssignVariables({type:\'character\'}) 同步进角色卡变量。\n' +
    '3. 状态栏/界面读角色卡变量展示收藏（getVariables({type:\'character\'})），写入后触发刷新事件让界面更新。\n' +
    '4. 新周回开局时：MVU 当前状态照常从 [InitVar] 初始化；累计收藏从角色卡变量读取（如状态栏显示"已解锁 CG 3/10"）。\n\n' +

    '━━━ 三.5、收藏型记录实现细节（★具体落地规范，参考 CG 解锁实战）━━━\n' +
    '· **键设计**：解锁记录用 `${条目ID}-${图索引}` 格式做 key（如 cgId-imageIndex），值结构为"角色名 → key 数组"映射；避免用裸布尔值（无法记录"哪张图"）。\n' +
    '· **自动解锁**：主脚本定期检查触发条件（如 好感度≥100 → 解锁该角色全部收藏），条件满足即写角色卡变量，不依赖玩家操作。\n' +
    '· **旧数据迁移**：升级时从旧存储（本地存储 / MVU 旧字段如 已解锁CG）一次性读出 → 写入 character 作用域 → 删除旧数据；迁移完成后禁止再写旧字段。\n' +
    '· **界面刷新**：写入/迁移/自动解锁后触发自定义事件（如 cg-unlocked / cg-unlock-records-updated），图鉴/收藏页监听该事件刷新显示。\n' +
    '· **边界**：角色卡变量只随当前角色卡，换卡不共享；角色名需与配置严格匹配（规范化角色名后再写入）；接口不可用（insertOrAssignVariables 失败）时回退旧存储但注明非主路径。\n' +
    '· 跨周回永久记录（成就/已看剧情/永久解锁功能/累计周目数）一律优先角色卡变量，不要写进 MVU。\n\n' +

    '━━━ 四、旧档数据迁移 ━━━\n' +
    '老周回若用聊天变量存收藏（默认作用域），升级时在主脚本一次性读出，insertOrAssignVariables 写入 character 作用域，再删除旧聊天变量。\n\n' +

    '━━━ 五、剧情标签架构（可选：游戏化楼层）━━━\n' +
    '· 让 AI 每条回复按标签输出结构化内容，用正则（markdownOnly=true）提取渲染。常用标签：<maintext>正文</maintext>、<option>选项</option>、<sum>剧情摘要</sum>、<UpdateVariable>变量更新</UpdateVariable>（MVU 自带）。\n' +
    '· **编年史模式**：AI 每条回复末尾输出 <sum>一两句剧情摘要</sum>，脚本提取后追加到世界书"编年史"条目或角色卡变量——长跑剧情不丢、新开聊天也能回顾。\n' +
    '· **开局流程**：0层 = 变量初始化（[InitVar] 条目 / 主脚本），1层 = 开局消息自带初始数据（如 <initvar> 块或开局面板），保证首屏界面有数据。\n' +
    '· **事件监听**：界面脚本用 eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, 刷新) 刷新数据面板；楼层渲染后监听 MESSAGE_UPDATED/MESSAGE_RECEIVED 刷新界面。\n' +
    '· **系统日志字段（推荐）**：在 MVU 里加"系统日志/玩家操作记录"字段，脚本把玩家按钮操作写进去——避免 AI 看到变量被脚本改动却无理由而"帮玩家修正"。\n\n' +

    '━━━ 六、输出形态 ━━━\n' +
    '· 需要脚本 → 按 tavern_helper 脚本输出（写卡器自动保存）；需要界面展示 → 输出 ```html 状态栏/面板代码块；需要开局差异化 → 备用开场白用 <initvar> 包裹（见 MVU 第2条）。\n' +
    '· 本轮未涉及周回/收藏/剧情标签需求时忽略本规范。\n';



  // ============================================================================
  // 酒馆助手运行时·API 速查规范（提炼自《酒馆助手接口》《酒馆变量》《mvu变量框架》）
  // 用途：写 tavern_helper 脚本/状态栏/界面/主脚本/事件监听时，保证调用真实存在的接口、不编造 API
  // 注入时机：runtime 意图命中（脚本/状态栏/事件/楼层/世界书读写/生成请求）
  // ============================================================================
  export const API_SPEC =
    '═══════════════════════════════════════════════════════════════════\n' +
    '🛠️【领域规范 · 酒馆助手运行时 API 速查】（本轮需求涉及脚本/状态栏/事件监听/楼层/世界书读写/生成请求）\n' +
    '═══════════════════════════════════════════════════════════════════\n\n' +

    '━━━ 一、变量 API（★最常用，作用域必须显式传）━━━\n' +
    '· getVariables(options) → 读变量表。options 可省略（默认当前楼层）；跨作用域显式传：{type:\'message\', message_id:\'latest\'|数字} / {type:\'chat\'} / {type:\'character\'} / {type:\'global\'} / {type:\'script\'}\n' +
    '· insertOrAssignVariables(key, value, options) 或 (obj, options) → 写入/覆盖（键存在则覆盖）。跨周回收藏必须 {type:\'character\'}\n' +
    '· replaceVariables(variables, options) → 整体替换变量表\n' +
    '· updateVariablesWith(updater, options) → ★原子更新：updater 接收当前变量表、返回新表，避免并发覆盖其他数据（初始化/多脚本协作时优先用这个）\n' +
    '· 作用域速查：global=跨角色卡共享｜character=随角色卡永久保留（★跨周回收藏）｜script=脚本临时量不保存｜chat=当前聊天｜message=绑定消息楼层\n\n' +

    '━━━ 二、聊天楼层 API（游戏化楼层架构核心）━━━\n' +
    '· getChatMessages(range, options?) → 读楼层消息 [{message, message_id, role, data}]。range 传 -1=最新楼层；options 可 {role:\'user\'|\'assistant\'|\'system\'|...}\n' +
    '· createChatMessages(messages, options?) → ★创建楼层：messages 为 [{role, message, data}] 三元组，data 携带变量表（0层/开局/请求处理器都会用到）；options {refresh:\'none\'|\'affected\'|\'all\'}——界面脚本常设 refresh:\'none\' 由自己刷新\n' +
    '· deleteChatMessages(message_ids, options?) → 删除楼层（生成失败回退时删除已建的 user 消息）\n' +
    '· getLastMessageId() → 最新楼层号（0=仅初始化，开局判断用）｜getCurrentMessageId() → 当前楼层\n\n' +

    '━━━ 三、世界书 API ━━━\n' +
    '· getWorldbook(worldbook_name) → 读世界书全部条目\n' +
    '· replaceWorldbook(worldbook_name, entries, options?) → 整体替换条目（编年史更新用：取出→改→整体写回；options {render:\'debounced\'|\'immediate\'}）\n' +
    '· updateWorldbookWith(updater, worldbook_name, options?) → 原子更新单条/多条条目\n\n' +

    '━━━ 四、生成 API ━━━\n' +
    '· generate({user_input, should_stream}) → 带预设生成（游戏请求处理器用它，先 createChatMessages 建 user 消息再 generate）\n' +
    '· generateRaw({user_input, should_stream}) → 不带预设、但携带世界书与注入的原始生成\n' +
    '· ★选用依据（《酒馆助手接口》）：**需要走角色卡预设/提示词体系（角色人设、系统提示词、预设参数）→ generate**（正剧楼层/界面内完整游玩）；**只想让 AI 直接回答问题或自己拼提示词、绕开预设 → generateRaw**（第二API 回退、后台小请求/工具调用）。\n' +
    '· 流式：generate({should_stream:true, should_return_reasoning:true}) 前先 eventOn(iframe_events.STREAM_TOKEN_RECEIVED_FULLY, (full_text, generation_id) => {...}) 注册流式监听（回调带 generation_id，必须过滤只收本次生成的流；监听返回 {stop} 句柄，完成后 stop() 移除）；返回值可能是 {content, reasoning} 对象——reasoning 走独立通道（不拼入正文），思维链体验对齐 deepseek-harness ReasoningRow：「思考」行（生成中显示 running 摘要+扫光动画，完成后折叠显示首行摘要，点击展开完整内容），正文逐 token 追加\n\n' +

    '━━━ 五、事件与全局 ━━━\n' +
    '· eventOn(tavern_events.MESSAGE_RECEIVED, cb) → LLM 回复完成；eventOn(tavern_events.MESSAGE_UPDATED, cb) → ★消息被修改后（含 replaceMvuData 写回变量），数据刷新优先用这个\n' +
    '· eventOn(tavern_events.CHAT_CHANGED, cb) → 切换聊天文件\n' +
    '· eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, cb) → MVU 变量更新结束（跨周回收藏写档、状态栏刷新用）\n' +
    '· eventOn(Mvu.events.COMMAND_PARSED, cb) → MVU 命令解析完成\n' +
    '· MVU 其余事件：VARIABLE_INITIALIZED（新聊天完成初始化，回调 variables + swipe_id）｜VARIABLE_UPDATE_STARTED（本轮更新开始，回调 variables）｜BEFORE_MESSAGE_UPDATE（写入楼层前最后阶段，回调 context.variables/message_content）\n' +
    '· **MVU 事件高级用法（★后台修正/保护变量的标准手段，schema 做不到的事都在这做）**：\n' +
    '  · COMMAND_PARSED 修复命令：回调三参 (variables, commands, message_content)，在应用前改 command.args[0]（如修 Gemini 在中文间加的 `-`：args[0].replaceAll(\'-\',\'\')；繁转简用 toSimplified()）；commands 可检查、修改、删除或追加命令\n' +
    '  · VARIABLE_UPDATE_ENDED(new_variables, old_variables) 对比前后值：\n' +
    '    - 限制变动幅度：_.update(new, \'stat_data.X.数值\', v => _.clamp(v, old值-3, old值+3))\n' +
    '    - 检测突破阈值：old < 30 && new >= 30 → 触发 toastr/剧情事件\n' +
    '    - **取消 AI 对某变量的更新**：_.set(new, \'stat_data.X.数值\', _.get(old, \'stat_data.X.数值\'))（把新值设回旧值，AI 改了也白改）\n' +
    '    - 死亡/清除：_.get(new,\'stat_data.角色.死亡\')===true → _.unset(new,\'stat_data.角色\')\n' +
    '    - 首破记录：_.get(new,...)>阈值 → _.set(new,\'stat_data.$flag.XXX\',true)\n' +
    '  · 数据修正优先在 schema 里做（zod transform/_.clamp/_.pickBy 数量归零删除/takeRight 保最新N个）；需要旧值对比或与酒馆交互的才用事件监听。\n' +
    '· 前端界面加载时：先 await waitGlobalInitialized(\'Mvu\')，再 await waitUntil(() => _.has(getVariables({type:\'message\'}), \'stat_data\')) 等楼层变量被正确设置后读数据（⚠️状态栏等 srcdoc 隔离 iframe 场景勿写 waitUntil——该全局未注入会 ReferenceError，写卡器会自动注入幂等兜底；脚本场景同样可用 waitUntil 等待变量就绪）。\n' +
    '· Mvu.parseMessage 解析**不会自动写回**：自行选择去向——写回当前楼层（replaceMvuData）或连同 AI 回复创建新楼层（createChatMessages([{role:\'assistant\', message, data}])）。\n' +
    '· waitGlobalInitialized(\'Mvu\') → ★异步等待 MVU 就绪（Promise），一切 Mvu 调用前先 await\n' +
    '· Mvu.getMvuData({type:\'message\', message_id}) → 读 MVU 数据 {stat_data, display_data, delta_data}；Mvu.replaceMvuData(data, options) → 写回；Mvu.parseMessage(message, base) → ★解析消息中的 <UpdateVariable>/<InitVar> 命令并返回新数据（统一请求处理器用它）；读取后可用 Schema.parse(_.get(variables,\'stat_data\')) 做类型校验\n' +
    '· injectPrompts(features, options) → 从脚本侧激活世界书绿灯条目（should_scan 时生效）；hasPromptsInjected()/getPromptsInjected() 检查注入状态\n' +
    '· **injectPrompts 变量激活绿灯（★用变量值动态开阶段条目的标准写法，避免把全部阶段文本塞给 AI）**：\n' +
    '  · 动态阶段激活：VARIABLE_UPDATE_ENDED 里按变量值拼 content（如 依存度<20→"白娅阶段一"、<40→"阶段二"…），injectPrompts([{id:\'激活-白娅依存度\', content, position:\'none\', depth:0, role:\'user\', should_scan:true}])——content 作为预扫描文本去激活对应绿灯条目；\n' +
    '  · 条件激活（filter 字段）：injectPrompts([{id:\'激活-依存度最低事件\', position:\'none\', depth:0, role:\'system\', content:\'【【依存度最低时立即事件】】\', filter: () => _.get(getAllVariables(),\'stat_data.白娅.依存度\')===0, should_scan:true}])——filter 为 true 时才注入；\n' +
    '  · 字段说明：id=唯一标识（重复注入同 id 会覆盖/去重）、position=\'none\' 表示不作为注入文本只做预扫描、depth=注入深度、role=注入角色、should_scan=true 才触发绿灯扫描。\n' +
    '· 按钮：appendInexistentScriptButtons([\'按钮名\']) + eventOn(getButtonEvent(\'按钮名\'), cb) 注册酒馆按钮\n\n' +

    '━━━ 六、硬性约定 ━━━\n' +
    '· ⚠️ 只使用上面列出的真实接口，禁止编造不存在的 API 名（如猜测 STScript/底层函数）。\n' +
    '· 界面脚本先 $(() => {}) 再初始化；Mvu 相关操作全部 await waitGlobalInitialized(\'Mvu\')。\n' +
    '· 写回变量三选一：局部字段 insertOrAssignVariables / 批量原子 updateVariablesWith / MVU 场景 Mvu.replaceMvuData。\n' +
    '· 脚本报错用 console.warn/error 输出【脚本|脚本名】前缀，便于日志查看器定位。\n' +
    '· 本轮未涉及脚本/接口需求时忽略本规范。\n' +

    '━━━ 六.5、补充接口（酒馆助手接口目录补全）━━━\n' +
    '· setChatMessages(message_ids, messages, options) → ★修改已有楼层：ids=[id]，messages=[{role,message,data}]，长度与 ids 对齐；界面脚本改写楼层内容用（替代"删了重建"）\n' +
    '· setVariables(variables, options) → 整体覆盖写入多键（一次传整个变量表对象）；insertOrAssign 适合单键/局部，setVariables 适合整体同步\n' +
    '· getAllVariables() → 读全部作用域合并后的变量\n' +
    '· eventOff(event, cb) → ★移除事件监听（与 eventOn 成对；用完必须移除，否则重复触发）\n' +
    '· getScriptId() / getIframeName() → 当前脚本ID/界面名；**脚本变量必须带 {type:\'script\', script_id: getScriptId()}**（不带 script_id 会被当成普通聊天变量污染作用域）\n' +
    '· defineMvuDataStore(name, mvuDataType) → 注册 pinia store 与 MVU 双向同步（状态栏/面板界面推荐：界面改→MVU写回，MVU变→界面刷新）\n' +
    '· teleportStyle(css) → 把样式注入页面全局（无需挂 iframe；少量补样式用它，整页用 iframe）\n' +
    '· isIdle() → AI 是否空闲（生成中返回 false；排队生成/连点保护用）\n' +
    '· registerMacro(name, value) → 注册酒馆宏（{{name}} 可用）\n' +
    '· mountStreamingMessage(cb) → 流式楼层界面挂载（边生成边渲染，配合 STREAM_TOKEN_RECEIVED_FULLY）\n' +
    '· 按钮注册的完整签名：appendInexistentScriptButtons([{name:\'按钮名\', visible:true|false}])——对象形式可控制按钮显隐（如条件满足才显示）；纯字符串数组则全部可见\n' +
    '· SillyTavern.getCurrentChatId() → 当前聊天ID\n' +
    '· 接口模块索引（需要某能力时按模块找）：audio音频 / builtin内置 / chat_message楼层消息 / displayed_message显示消息 / event事件 / extension扩展管理 / generate生成 / global全局 / import_raw原始导入 / inject注入 / macro_like类宏 / preset预设 / raw_character原始角色卡 / script脚本 / slash命令 / tavern_regex正则 / util工具 / variables变量 / version版本 / worldbook世界书 / exported.ejstemplate(EJS) / exported.mvu(MVU) / exported.sillytavern(ST)\n' +
    '· extension：操作酒馆第三方扩展的**安装/卸载/更新**（extension.d.ts；自动装插件等场景用，可查已装扩展列表）\n' +
    '· **剩余能力补全（写卡器界面/脚本常用）**：\n' +
    '  · tavern_regex：formatAsTavernRegexedString(text) → 把文本按酒馆正则规则格式化（楼层/界面里模拟"正则处理后的显示效果"用）\n' +
    '  · displayed_message：操作楼层在酒馆网页上的显示（获取某楼层的 JQuery 实例、把文本格式化为楼层显示 html）\n' +
    '  · audio：音频播放器（界面/脚本可播放背景音乐、音效——meta 游戏、多媒体玩法用）\n' +
    '  · preset：操作预设（切换预设、调整 AI 请求参数温度/流式、编辑提示词）\n' +
    '  · macro_like：registerMacro(name, value) 注册酒馆助手宏（提示词/楼层显示中出现 {{name}} 即被替换）\n' +
    '  · import_raw：导入角色卡/聊天/世界书/预设（格式与酒馆导出一致，自动更新脚本导入角色卡PNG用）\n' +
    '  · version：getTavernVersion()/getTavernHelperVersion() 获取版本号（兼容性判断用）\n' +
    '━━━ 六.6、接口分层与调用优先级（★来自《项目基本概念》最佳实践）━━━\n' +
    '· @types 两目录：`@types/function` 的接口导出到酒馆网页全局 `window.TavernHelper`；`@types/iframe` 依赖 iframe 环境——**做前端界面或脚本时两者均可直接调用，无须在意区别**。\n' +
    '· 调用优先级：**酒馆助手 @types/function 接口（抽象层次最高）＞ 酒馆内置接口（@types/iframe/exported.sillytavern，抽象层次低，优先用其他接口）＞ STScript 命令**（slash_command.txt 里的命令很难与代码结合，优先其他接口）；能用上层就不用下层，不直接拼 iframe 方法。\n' +
    '· 对应关系速查：聊天楼层用 getChatMessages()/setChatMessages()；世界书用 getWorldbook()/replaceWorldbook()；变量用 getVariables()/replaceVariables()；STScript 命令要转 TS 用 triggerSlash()（命令列表见 slash_command.txt）。\n' +
    '· 尽量用项目参考功能而非手写：DOM 操作用 jquery；拖动用 jqueryui（vue 用 vueuse）；数据校验/纠错用 zod（z.prettifyError() 格式化错误）而不是 if-else；动画（打字机等）用 gsap。\n' +
    '· 代码里可直接使用上述接口，无需导入、无需检查可用性；@types 文件夹为酒馆/插件/MVU 提供了类型定义（如 exported.mvu.d.ts 的 Mvu）。\n' +
    '· ⚠️ 不能用 nodejs 库（浏览器环境）；第三方库以项目 package.json dependencies 白名单为准（dedent/gsap/jquery/jquery-ui/lodash/pinia/pixi.js/toastr/yaml/vue/vue-router/@vueuse/core/react/@pixi/react/async-wait-until/zod），扩展需 pnpm add。\n' +
    '· 界面优先 vue（可用 pinia/vue-router）：vue-router 用 createMemoryHistory()（iframe 内无法用浏览器路由）；createRouter() 不能写在 $(()=>{}) 里，必须在全局执行；vue 响应式数据写入酒馆前先用 klona() 去 proxy 层（ref → replaceVariables(klona(value))）。\n' +
    '· 样式：界面优先 tailwindcss + <style scoped>；大量多媒体资源的游戏化界面可用 @pixi/react + pixi.js（.tsx 编写，资源预加载用 pixi）。\n' +
    '· 加载/卸载时机：加载只在 $(()=>{}) 内执行（禁止 DOMContentLoaded——dist 文件可能以 $(\'body\').load() 或 import 方式载入，该事件不触发）；卸载用 pagehide（禁止 unload）。\n' +
    '· 重载需求：window.location.reload()；聊天文件变更时用 util/script.ts 的 reloadOnChatChange()。\n' +
    '· 界面渲染限制：前端界面只能在所在楼层文本输出完毕后渲染（不支持流式文本）；要流式见「流式楼层界面」规范。\n' +
    '· 项目结构判定：文件夹同时含 index.ts + index.html = 前端界面项目；仅 index.ts = 脚本项目；流式楼层界面 = 调 mountStreamingMessage 的脚本，脚本规则全部适用。\n' +
    '· 编写语言：一律用 typescript（更容易写对），不要用纯 javascript。\n' +
    '━━━ 六.6.5、MVU 统一读写封装（★《项目总解析》mvuStore 模式）━━━\n' +
    '· 多 UI 入口的大型角色卡（开局/正文/战斗/手机页各自独立 index.ts）应建 **shared 层统一封装 MVU 读写**，所有界面只调封装不直接碰 Mvu：waitForMvu（等待就绪）→ getLatestMvuData / getLatestStatData（读最新楼层）→ replaceLatestMvuData（整体替换）→ updateLatestMvuData / updateLatestStatData（回调/路径批量局部更新）→ sanitizeMvuData（清理禁用/废弃路径）。\n' +
    '· ★sanitizeMvuData 用途：版本迁移时旧结构字段（如旧版把魅力/幸运放「核心状态」，新版要求放「基础属性」）在读取/写回时统一搬运与清理，一处实现全局生效。\n' +
    '· 派生属性（装备/永久/临时加成）读取时实时合并计算（statSelectors/statusEngine），不写回基础字段——与「装备加成不落库」原则配套。\n' +
    '━━━ 六.7、数据分层存放决策表（★《项目总解析》实战汇总）━━━\n' +
    '· 玩法/角色状态 → MVU stat_data（楼层变量，AI 可读写，随剧情更新）——战斗耐力/快感、等级经验、背包物品、技能天赋、关系好感、位置时间、任务进度等。\n' +
    '· 跨周回收藏/永久记录（CG 解锁、成就、已看剧情）→ **角色卡变量**（getVariables({type:\'character\'})，随角色卡走、跨聊天可读）。\n' +
    '· 用户信息/当前聊天上下文 → **聊天变量**（{type:\'chat\'}）+ 可选同步世界书 user 条目（userWorldbookSync 模式）。\n' +
    '· 界面折叠偏好等会话配置 → 聊天变量；脚本级设置（开关/偏好/API 参数）→ **脚本变量**（{type:\'script\', script_id}，见上）；两者都不用裸 localStorage 键。\n' +
    '· 图片/头像/插图等二进制素材 → **IndexedDB 存 Blob**，数据里只存内部引用（如 `indexed-image://...`）；正文与图片引用分离存放，避免 stat_data/世界书条目无限膨胀。\n' +
    '· 大量结构化持久内容（聊天线程/归档/设定）→ **世界书条目**（[BACKSTREET_THREAD::xxx::HEAD] 式命名，长线程滚动归档到 [BACKSTREET_ARCHIVE::xxx::idx]）。\n' +
    '· 二级 API 密钥/接口参数等环境配置 → localStorage（不进变量、不进世界书）。\n' +
    '· ★优先级顺口溜：**玩法状态进 stat_data、收藏进角色变量、配置进脚本变量、图片进 IndexedDB、长内容进世界书、环境配置进 localStorage**。\n' +
    '━━━ 六.8、同一功能的三级回退链（★《项目总解析》降级模式）━━━\n' +
    '· 复杂操作（写世界书、同步用户信息、导入角色卡等）按链降级：**① 优先酒馆助手专用接口**（updateWorldbookWith/importRawCharacter 等）→ **② 失败回退通用读写接口**（getWorldbook/replaceWorldbook/getVariables/replaceVariables）→ **③ 再回退 STScript 命令执行器**（triggerSlash / executeSlashCommand）。\n' +
    '· 回退链每级用 try-catch 包住，仅当上级抛错才落到下一级；不要并行执行多条回退（会重复写入）。\n' +
    '· 示例（抖M难度特性写入）：updateWorldbookWith → getWorldbook/replaceWorldbook → triggerSlash；用户信息同步：酒馆助手函数 → 世界书读写 → slash 命令。\n';



  // ============================================================================
  // 脚本与界面编写规约（提炼自《脚本》《前端界面》《项目基本概念》）
  // 用途：与 API_SPEC 配套，约束脚本/界面的运行时机、渲染方式、按钮注册、样式禁则、错误处理
  // 注入时机：runtime 意图命中时，紧随 API_SPEC 注入
  // ============================================================================
  export const SCRIPTUI_SPEC =
    '━━━ 七、脚本运行规约（《脚本》规范）━━━\n' +
    '· 加载时机：用 $(() => { ... }) 包裹初始化（jQuery ready），不要用 DOMContentLoaded。\n' +
    '· 卸载时机：用 pagehide 事件清理（不要用 unload）。切换聊天/退出时回收监听器与定时器，防重复注册。\n' +
    '· jQuery 作用于整个酒馆页面（window.$ = parent.$），可操作聊天区任意元素。\n' +
    '· 三种渲染方式：① 直接 innerHTML 渲染到容器（轻量展示）；② createScriptIdDiv() 建容器 + Vue createApp 挂载（复杂交互 UI，配合 vue/dist/vue.global.js）；③ createScriptIdIframe() 建 iframe 隔离（独立组件，样式不污染酒馆）。\n' +
    '· **挂载与样式隔离（★两种场景二选一，选错则样式不生效/污染酒馆）**：\n' +
    '  · 场景A：组件**补充**酒馆网页（状态栏/面板，需与酒馆样式一致）→ createScriptIdDiv().appendTo(位置) + app.mount($app[0])；**禁止使用 tailwindcss**（类名会与酒馆网页冲突）；自定义样式用 teleportStyle() 复制到酒馆 <head>，pagehide 时调用其返回的 destroy() 卸载。\n' +
    '  · 场景B：组件**独立**（悬浮窗/手机对话界面/大幅改造，需与酒馆隔离）→ createScriptIdIframe().appendTo(位置).on(\'load\', () => { teleportStyle(iframe.contentDocument.head); app.mount(iframe.contentDocument.body); })——**样式必须等 iframe load 完成后再挂载**；此场景优先用 tailwindcss（无需复制样式），有额外样式才 teleportStyle 到 iframe 内部 head。\n' +
    '  · 两场景共用：$(window).on(\'pagehide\', () => { app.unmount(); $app.remove(); destroy(); }) 卸载。\n' +
    '· 按钮注册：appendInexistentScriptButtons([\'按钮名\']) 确保按钮存在（不会重复添加），再 eventOn(getButtonEvent(\'按钮名\'), cb) 绑定点击。\n' +
    '· 状态：eventOn(tavern_events.CHAT_CHANGED, () => 重新初始化)；需要随角色卡保存的设置存脚本变量（getVariables/setVariables），不要存 localStorage 裸键。\n' +
    '· 重载：切换角色卡后 reloadOnChatChange() 或 window.location.reload() 强制重载。\n\n' +

    '━━━ 八、界面样式禁则与响应式（《前端界面》规范）━━━\n' +
    '· iframe 楼层显示：index.html 的 body 只放静态骨架，动态内容全部由脚本生成。\n' +
    '· ⚠️ 禁则：禁止 vh/min-height/overflow:auto/position:absolute 依赖固定屏高；用 width + aspect-ratio 控制比例，避免小屏/嵌入环境错位。\n' +
    '· 适配：容器宽度自适应、无横向滚动；卡片用圆角+描边+透明/半透明背景，不要满幅纯色块。\n' +
    '· 交互：按钮点击走 triggerSlash(\'/send ...|/trigger\') 或界面内回调；生成中禁用选项按钮防连点。\n' +
    '· 刷新：MESSAGE_UPDATED 后防抖 300ms 再刷新数据（replaceMvuData 写回完成后数据才可靠）；MESSAGE_RECEIVED 后延迟 1000ms 兜底刷新；防重复标志位防并发刷新。\n\n' +

    '━━━ 九、错误处理与日志规约（《项目基本概念》规范）━━━\n' +
    '· 入口用 errorCatched(init)() 包裹，未捕获异常统一记录。\n' +
    '· console.info 记录关键节点（保持与最新代码逻辑一致）；console.warn 记录可恢复错误；console.error 记录不可恢复错误。日志前缀【脚本|脚本名】便于日志查看器过滤。\n' +
    '· ★错误分级（《项目基本概念》细化）：可恢复错误用 console.warn/console.error 记录后继续；**让脚本/界面无法继续使用的错误必须 throw Error**，并在入口用 errorCatched 转换顶部函数统一记录（$(() => { errorCatched(init)(); })），而不是只 console 一下。\n' +
    '· 关键步骤 try-catch：初始化失败用默认值继续，生成失败删除已建 user 消息并恢复界面状态。\n' +
    '· 优先用酒馆助手接口（上方 API 速查），不要直接操作 STScript/SillyTavern 底层。\n' +
    '· 数据校验：zod schema 校验（z.prettifyError() 输出友好错误）；复制对象用 klona() 去掉 proxy 副作用。\n' +

    '━━━ 九.5、界面工程补全（酒馆助手接口目录补全）━━━\n' +
    '· **脚本变量必须带 script_id**：getVariables({type:\'script\', script_id: getScriptId()})——不带 script_id 会被当成普通聊天变量污染作用域；脚本级设置（开关/偏好）都存这里，不要裸存 localStorage。\n' +
"· **脚本挂载硬规则**：脚本内 jQuery 就是酒馆页面的 jQuery（扩展用 window.$ = window.parent.$ 注入），挂载 UI 直接 $('body').append(...) 或 createScriptIdDiv().appendTo('body')；**不要用 window.top.document 当宿主**，也不要在取不到 top 时回退脚本自己的 document；需要 iframe 内容时用 createScriptIdIframe()/contentDocument，不要用 window.parent.document 探测/挂载**——沙箱或跨域下拿不到就静默回退到脚本那个隐藏 iframe，界面永远不显示（实况事故）。独立悬浮窗/整页界面用 createScriptIdIframe() 隔离样式；少量补充样式用 teleportStyle() 注入酒馆页面 head。\n" +
    '【脚本范式 · 实跑脚本提炼（宝可梦领航HUD）】\n' +
    '· 入口：$(() => { ... })；开头先 $(`#${ID}`).remove() 与 $(`#${STYLE_ID}`).remove() 清旧实例（防重复挂载）。\n' +
    '· 挂载：$(\'<style>\').attr(\'id\', STYLE_ID).text(css).appendTo(\'head\')；$(\'<div id="...">...</div>\').appendTo(\'body\') —— 直接用父页面 jQuery；不要用 window.parent.document 手动挂普通 div，更不要用 window.top.document。\n' +
    '· 数据：getVariables({type:\'message\'})?.stat_data → getAllVariables()?.stat_data → window.TavernHelper.getVariables()，逐级 try/catch 兜底。\n' +
    '· 事件：const ev = window.Mvu?.events?.VARIABLE_UPDATE_ENDED || (typeof Mvu !== \'undefined\' && Mvu.events.VARIABLE_UPDATE_ENDED); ev && eventOn(ev, sync)；同时监听 window.tavern_events?.MESSAGE_UPDATED / MESSAGE_RECEIVED；再加 1.5s 低频巡检对比 JSON.stringify(stat_data) 兜底（防事件漏发）。\n' +
    '· 清理：$(window).on(\'pagehide\', () => { observer && observer.disconnect(); $(`#${ID}`).remove(); $(`#${STYLE_ID}`).remove(); })。\n' +
    '· 局部刷新：MutationObserver 监听自身 DOM（childList/subtree/attributes），配合防抖统一 triggerSync，避免整块重绘。\n' +
    '· 自检：生成脚本后逐条对照以上 7 点——缺挂载/缺清理/用 window.parent/用裸 import 的，重写后再输出；**接口名必须能在《酒馆助手 API 速查》里找到，没在表里的名字不许用**。\n' +
  '\n【悬浮球 / 悬浮前端标准写法（★用户要悬浮 UI 时必须照此，禁止 top.document 写法）】\n' +
  '· 宿主：脚本内 $ 已是酒馆页面 jQuery；直接 $(\'<style>\').appendTo(\'head\')、$(\'<div id=...>\').appendTo(\'body\')。禁止 window.top.document，禁止「取不到 top 就回退脚本自己的 document」——那会把 UI 挂进隐藏 iframe。\n' +
  '· 简单悬浮球/设置面板：纯 div + position:fixed；不要为了悬浮球建 iframe。\n' +
  '· 完整前端/强样式隔离：优先 createScriptIdIframe().appendTo(\'body\')；手动建 iframe 必须在父页面 document 创建、append 到 body，内容用 contentDocument.write(html)，srcdoc 只做兜底。\n' +
  '· 必须 $(() => { ... }) 或 readyState 检查后执行；$ 缺失时用 window.parent.$ / window.jQuery 兜底；不要裸执行。\n' +
  '· 拖拽：pointerdown 记录起点 + setPointerCapture；pointermove/pointerup 绑父页面 document；移动 >4px 才算拖拽；拖拽后吞一次 click 防误触；clamp 到视口；位置存脚本变量（带 script_id）。\n' +
  '· 重渲染自愈：MutationObserver/低频检查根节点，不存在才重建；禁止重复 append。\n' +
  '· 常见失败：window.top.document 取到隐藏/跨域文档、没等 DOM ready、$ 未定义、iframe 挂在错误 document、z-index 被祖先 transform 限制。\n' +
'· **Vue 挂载 iframe 方式**：createScriptIdIframe() 建隔离 iframe → 引入 vue/dist/vue.global.js → createApp 挂载；iframe 与父页面作用域隔离，需要父页面能力时用 window.parent 显式访问（$ = window.parent.$ 等）。\n' +
    '· **?raw 导入**：Vue 单文件组件可用 `?raw` 把组件源码当字符串导入后运行时挂载（脚本环境无构建步骤时的组件组织方式）。\n' +
    '· **vue-router 必须 createMemoryHistory**：iframe/脚本环境没有地址栏，createWebHistory 会失效；路由切换 = 组件状态切换，不依赖 URL。\n' +
    '· **可用第三方库清单**（酒馆助手环境预置，直接引用无需安装）：jQuery($) / jquery-ui(拖动) / Lodash(_) / toastr / EJS(ejs) / Vue(vue.global.js) / Pinia / zod / gsap(动画/打字机) / pixi.js + @pixi/react(多媒体游戏界面) / @vueuse/core(vue组合工具) / vue-router(createMemoryHistory) / yaml / dedent / showdown(markdown渲染) / klona / async-wait-until / compare-versions 等。\n' +
    '· **响应式数据 ↔ 酒馆变量双向同步模式**（★脚本设置/界面配置的标准写法）：\n' +
    '  · 用 zod 定义设置类型与默认值：const Settings = z.object({...}).prefault({});\n' +
    '  · 读取：ref(Settings.parse(getVariables({type:\'script\', script_id: getScriptId()})))；\n' +
    '  · 写回：watchEffect(() => replaceVariables(klona(settings.value), {type:\'script\', script_id: getScriptId()}))——**必须用 klona() 去除 vue 的 proxy 层**再写入，否则酒馆存的是 proxy 引用；\n' +
    '  · 界面状态栏同理：defineMvuDataStore(name, mvuDataType)（pinia store ↔ MVU 双向同步）或自定义 watchEffect + insertOrAssignVariables。\n' +
    '· **vue-router 硬约束**：createRouter() 必须写在全局作用域（**不能**在 $(() => {}) 内），路由 history 必须 createMemoryHistory()（iframe 无地址栏，createWebHistory 失效）。\n' +
    '· **界面优先用 vue 编写**（比 jQuery/DOM 简单，可配 pinia/vue-router）：tsx 场景（多媒体/游戏界面）用 @pixi/react + pixi.js 预加载资源；样式优先 tailwindcss 直接在 <template> 内书写，无法内联的用 <style scoped>。\n' +
    '· **teleportStyle(css)**：少量补充样式直接注入页面（不建 iframe）；整页/复杂界面才用 iframe 隔离。\n' +
    '· **流式楼层界面**：mountStreamingMessage(cb) 边生成边渲染（配 STREAM_TOKEN_RECEIVED_FULLY）；正文为纯文本（reasoning 独立通道，不含思考标签）。\n' +
    '· **脚本自更新模式**：update-manifest.json 远端版本号 vs 当前版本，定期对比，有更新时提示清理缓存（不自动替换脚本文件）。\n' +
    '· **图标与样式引入**（前端界面规范）：图标可任意使用 fontawesome 免费图标（<i class="fa-solid fa-...">）；样式禁止在 index.html 用 <link> 引入——要么在 vue 组件 <style lang="scss"> 内书写，要么在 TS 里 import \'./index.css\'（打包后插入 <head>）。\n' +
    '· **index.html 硬约束**：body 只写静态骨架（可只有 <div id="app"></div> 交给 vue），不得引用项目其他文件；<img> 禁止 src="" 占位（会导致打包错误），要么引用实际图片要么省略该属性；保留空的 <head> 由打包器插入样式脚本。\n' +
    '· **正则脚本字段速查（生成/检查酒馆正则时对照）**：\n' +
    '  · findRegex=查找正则（必需）；replaceString=替换内容（可含 $1 捕获组；空字符串=删除匹配）；\n  · **捕获组硬规则**：findRegex 里有捕获组（如 `<(scene:male)>([\\s\\S]*?)<\\/\\1>`）时，replaceString 必须用 `$1` 渲染标签内正文，禁止用 getChatMessages() 读整条消息——否则界面显示不到标签里的内容。\n' +
    '  · promptOnly=true → 仅生成时（发送给AI前）生效——用于"隐藏"类（去变量更新块/占位符，AI看不到但玩家看得到原文或美化）；\n' +
    '  · markdownOnly=true 且 promptOnly=false → 仅显示时（楼层渲染）生效——用于"美化"类（变量更新面板/状态栏/界面占位符渲染）；\n' +
    '  · runOnEdit=true → 编辑历史楼层时也执行；minDepth/maxDepth 限制生效深度（如"去除变量更新"最小深度4=保留最近几层原文给AI）；\n' +
    '  · 复杂替换：replaceString 支持函数形式 (match,...args)=>string 做动态处理（自定义宏/条件替换用）。\n' +
    '  · 三分类惯例：`[不发送]`前缀=promptOnly隐藏；`[美化]`前缀=markdownOnly美化；`[界面]`前缀=markdownOnly渲染界面占位符。\n' +
    '  · **MVU 更新正则**（写卡器已内置固定正则，AI 不必重复创建）：\n' +
    '    · 隐藏层（promptOnly）：`只发送最新2楼的变量更新`——把 <UpdateVariable>/<JSONPatch>/<initvar> 在发送给 AI 前替换为空（AI 已由 MVU 解析使用，再发浪费 token 且易照抄/重复更新）；\n' +
    '    · 展示层（markdownOnly）：写卡器内置 `[美化]变量更新中`（进行时）+`[美化]变量完成`（定稿）渲染可变面板；如需折叠/仅提示版本可自行新建（`[折叠]变量更新中`/`[仅提示]变量更新中` 等）；\n' +
    '    · AI 重复更新已做过的变量时，给隐藏正则设**最小深度 4**（只对倒数第 5 楼及以上生效，保留最近 1-2 层发给 AI），代价是浪费少量 token。\n' +
    '【酒馆助手 API 速查（官方 @types 提炼）——函数名与签名照抄，禁止臆造；没列出的名字见最后一行「其余函数」】\n' +
    '· 变量：getVariables(option: VariableOption): Record<string, any>；replaceVariables(variables: Record<string, any>, option: VariableOption): void；updateVariablesWith(updater: (variables) => variables | Promise<variables>, option: VariableOption): variables；insertOrAssignVariables(variables: Record<string, any>, option: VariableOption): Record<string, any>；deleteVariable( variable_path: string, option: VariableOption, ): { variables: Record<string, any>; delete_occurred: boolean }；getAllVariables(): Record<string, any>；registerVariableSchema( schema: z.ZodType<any>, option: { type: \'global\' | \'preset\' | \'character\' | \'chat\' | \'message\' }, ): void\n' +
    '· 消息：getChatMessages(range: string | number, option?: { role?: string; hide_state?: string; include_swipes?: boolean }): ChatMessage[]；setChatMessages( chat_messages: Array<{ message_id: number } & (Partial<ChatMessage> | Partial<ChatMessageSwiped>)>, { refresh }?: SetChatMessagesOption, ): Promise<void>；createChatMessages( chat_messages: ChatMessageCreating[], { insert_before, refresh }?: CreateChatMessagesOption, ): Promise<void>；deleteChatMessages(message_ids: number[], { refresh }?: SetChatMessagesOption): Promise<void>；rotateChatMessages( begin: number, middle: number, end: number, { refresh }?: SetChatMessagesOption, ): Promise<void>\n' +
    '· 显示：retrieveDisplayedMessage(message_id: number): JQuery<HTMLDivElement>；formatAsDisplayedMessage(text: string, { message_id }?: FormatAsDisplayedMessageOption): string；refreshOneMessage(message_id: number, $mes?: JQuery): Promise<void>；formatAsTavernRegexedString( text: string, source: \'user_input\' | \'ai_output\' | \'slash_command\' | \'world_info\' | \'reasoning\', destination: \'display\' | \'prompt\', { depth, character_name }?: FormatAsTavernRegexedStringOption, ): string\n' +
    '· 事件：eventOn(event_type: EventType, listener: Function): { stop: () => void }；eventOnce(event_type: EventType, listener: Function): { stop: () => void }；eventMakeFirst<T extends EventType>(event_type: T, listener: ListenerType[T]): EventOnReturn；eventMakeLast<T extends EventType>(event_type: T, listener: ListenerType[T]): EventOnReturn；eventClearAll(): void；getButtonEvent(button_name: string): string\n' +
    '· 按钮：getScriptButtons(): ScriptButton[]；replaceScriptButtons(buttons: ScriptButton[]): void；updateScriptButtonsWith(updater: (buttons: ScriptButton[]) => ScriptButton[]): ScriptButton[]；appendInexistentScriptButtons(buttons: ScriptButton[]): void\n' +
    '· 生成：generate(config: GenerateConfig): Promise<string | GenerateDetailedResult>；generateRaw(config: GenerateRawConfig): Promise<string | GenerateDetailedResult>；stopGenerationById(generation_id: string): boolean；stopAllGeneration(): boolean；getModelList(custom_api: { apiurl: string; key?: string }): Promise<string[]>；triggerSlash(command: string): Promise<string>\n' +
    '· 注入：injectPrompts(prompts: InjectionPrompt[], options?: injectPromptsOptions): { uninject: () => void }；uninjectPrompts(ids: string[]): void\n' +
    '· 世界书：getWorldbook(worldbook_name: string): Promise<WorldbookEntry[]>；createWorldbook(worldbook_name: string, worldbook?: WorldbookEntry[]): Promise<boolean>；createOrReplaceWorldbook( worldbook_name: string, worldbook?: TypeFest.PartialDeep<WorldbookEntry>[], { render }?: ReplaceWorldbookOptions, ): Promise<boolean>；replaceWorldbook( worldbook_name: string, worldbook: TypeFest.PartialDeep<WorldbookEntry>[], { render }?: ReplaceWorldbookOptions, ): Promise<void>；updateWorldbookWith( worldbook_name: string, updater: WorldbookUpdater, { render }?: ReplaceWorldbookOptions, ): Promise<WorldbookEntry[]>；createWorldbookEntries( worldbook_name: string, new_entries: TypeFest.PartialDeep<WorldbookEntry>[], { render }?: ReplaceWorldbookOptions, ): Promise<{ worldbook: WorldbookEntry[]; new_entries: WorldbookEntry[] }>；deleteWorldbookEntries( worldbook_name: string, predicate: (entry: WorldbookEntry) => boolean, { render }?: ReplaceWorldbookOptions, ): Promise<{ worldbook: WorldbookEntry[]; deleted_entries: WorldbookEntry[] }>\n' +
    '· 正则：getTavernRegexes(option: TavernRegexOption): TavernRegex[]；replaceTavernRegexes(regexes: TavernRegex[], option: TavernRegexOption): Promise<void>；updateTavernRegexesWith( updater: TavernRegexUpdater, option: TavernRegexOption, ): Promise<TavernRegex[]>\n' +
    '· 工具：getLastMessageId(): number；getCurrentMessageId(): number；getScriptId(): string；getIframeName(): string；substitudeMacros(text: string): string；getTavernHelperVersion(): string\n' +
    '· 音频：playAudio(type: \'bgm\' | \'ambient\', audio: AudioWithOptionalTitle): void；pauseAudio(type: \'bgm\' | \'ambient\'): void；getAudioList(type: \'bgm\' | \'ambient\'): Audio[]\n' +
    '· MVU（先 await waitGlobalInitialized(\'Mvu\')）：Mvu.getMvuData(options)；Mvu.parseMessage(message, old_data)；Mvu.replaceMvuData(mvu_data, options)；VARIABLE_UPDATE_ENDED 回调签名 (variables, variables_before_update)\n' +
    '· 其余函数（按需使用，名字必须完全一致）：appendAudioList、createCharacter、createLorebook、createLorebookEntries、createOrReplaceCharacter、createOrReplacePersona、createOrReplacePreset、createPersona、createPreset、deleteCharacter、deleteLorebook、deleteLorebookEntries、deletePersona、deletePreset、deleteTavernFile、deleteWorldbook、errorCatched、eventClearEvent、eventClearListener、eventEmit、eventEmitAndWait、eventOnButton、eventRemoveListener、getAllEnabledScriptButtons、getAudioSettings、getCharAvatarPath、getCharData、getCharLorebooks、getCharWorldbookNames、getCharacter、getCharacterIds、getCharacterNames、getChatHistoryBrief、getChatHistoryDetail、getChatLorebook、getChatWorldbookName、getCurrentAudio、getCurrentCharPrimaryLorebook、getCurrentCharacterId、getCurrentCharacterName、getCurrentPersonaId、getCurrentPersonaName、getExtensionInstallationInfo、getExtensionType、getGlobalWorldbookNames、getLoadedPresetName、getLorebookEntries、getLorebookSettings、getLorebooks、getMessageId、getOrCreateChatLorebook、getOrCreateChatWorldbook、getPersona、getPersonaAvatarPath、getPersonaIds、getPersonaNames、getPreset、getPresetNames、getProxyPresetNames、getScriptInfo、getScriptName、getScriptTrees、getTavernFile、getTavernHelperExtensionId、getTavernVersion、getWorldbookNames、importRawCharacter、importRawChat、importRawPreset、importRawTavernRegex、importRawWorldbook、initializeGlobal、insertVariables、installExtension、isAdmin、isCharacterTavernRegexesEnabled、isInstalledExtension、isPresetNormalPrompt、isPresetPlaceholderPrompt、isPresetSystemPrompt、loadPreset、rebindCharWorldbooks、rebindChatWorldbook、rebindGlobalWorldbooks、registerMacroLike、reinstallExtension、reloadIframe、renamePreset、replaceAudioList、replaceCharacter、replaceLorebookEntries、replacePersona、replacePreset、replaceScriptInfo、replaceScriptTrees、setAudioSettings、setChatLorebook、setCurrentCharLorebooks、setLorebookEntries、setLorebookSettings、setPreset、uninstallExtension、unregisterMacroLike、updateCharacterWith、updateExtension、updateLorebookEntriesWith、updatePersonaWith、updatePresetWith、updateScriptTreesWith、uploadTavernFile、waitGlobalInitialized\n' +
    '━━━ 九.6、特殊导入方式与构建流程（★来自《项目基本概念》）━━━\n' +
    '· 特殊导入语法：import x from \'./文件?raw\' → 文件内容作为字符串导入；**ts/scss 经 ?raw 导入的是 webpack 打包后的纯 js/css**（可直接在 jQuery 里用），html/json 则是原始内容。\n' +
    '· 其他导入：import html from \'./文件.html\'（html-loader，内容最小化后字符串）；import md from \'./文件.md\'（remark-loader，markdown 解析为 html 字符串）；import Comp from \'./组件.vue\'（直接导入 vue 组件，设计界面优先）。\n' +
    '· 全局样式：TS 里 import \'./index.scss\' → 自动打包进最终 dist/**/index.html 的 <head>（不要在 html 里 <link> 引样式）。\n' +
    '· 构建流程：pnpm build（一次性）或 pnpm watch（监听开发）→ 生成 dist/**/index.html（界面）或 index.js（脚本）；产物可先上传到网上，再以 $(\'body\').load(网络链接)（界面）或 import \'网络链接\'（脚本）方式载入酒馆。\n' +
    '· 项目扩展依赖：pnpm add 添加第三方库（浏览器环境，禁止 nodejs 库）；package.json dependencies 是可用库白名单。\n' +
    '· 加载注意：$(\'body\').load()/import 方式载入时 DOMContentLoaded 不触发——初始化一律 $(()=>{})；卸载一律 $(window).on(\'pagehide\', ...)。\n' +
    '━━━ 九.7、流式楼层界面（★《项目基本概念》进阶）━━━\n' +
    '· 限制根因：酒馆框架下前端界面只能在所在楼层文本输出**完毕后**渲染，原生不支持 AI 流式文本边出边渲染。\n' +
    '· 两种流式方案（按需求选）：\n' +
    '  · 方案A「界面内游玩」：不用酒馆输入框，玩家始终在渲染好的前端界面里玩，界面内用酒馆助手 generate/generateRaw 请求 AI 生成新回复——适合完整沉浸式界面；\n' +
    '  · 方案B「替换楼层显示」：继续用酒馆输入框，脚本用 jQuery 操纵酒馆网页，把原本不支持流式界面渲染的楼层显示替换为流式界面——即「流式楼层界面」项目。\n' +
    '· 实现：流式楼层界面 = 调用 util/streaming.ts 的 mountStreamingMessage 的**脚本**（配 STREAM_TOKEN_RECEIVED_FULLY），因此**所有脚本编写规则依旧适用**；示例见「示例/流式楼层界面示例」。\n' +
    '· 生成时注意：流式解析中途 <thinking> 可能未闭合，需先清理残留再提取正文。\n' +
    '━━━ 九.8、调试与热重载（★来自 mcp.md 开发工作流）━━━\n' +
    '· 检查/操控酒馆网页：用 chrome-devtools 连接已打开的浏览器，读取 DOM/Console、点击界面，核对界面与脚本实际运行情况（网页 URL 与 .vscode/launch.json 配置一致）。\n' +
    '· 热重载前提：确认酒馆网页「扩展设置 → 酒馆助手 → 实时监听-允许监听」开关处于**启用**状态；启用后代码变更会热重载到酒馆网页——**无需刷新酒馆、无需手动跑 pnpm build**，直接查看网页即可验证最新代码。\n' +
    '· 调试流程建议：改代码 → 看酒馆网页（热重载已生效）→ Console 查错（errorCatched/【脚本|脚本名】前缀过滤）→ 修正再验证。\n' +
    '━━━ 九.9、前端界面 iframe 适配要求（★《前端界面》规范）━━━\n' +
    '· **高度禁止用 vh 等受宿主影响的单位**：界面高度调整用 `width` + `aspect-ratio` 让高度随宽度动态适配（iframe 高度由内容撑开，vh 会依赖宿主窗口高度导致错位）。\n' +
    '· **避免撑高父容器**：不要用 `min-height`、`overflow: auto` 等强制撑高的样式。\n' +
    '· **主体必须有外部支撑**：内容不能 `position: absolute` 等脱离文档流的写法（否则 iframe 高度塌陷）。\n' +
    '· **横向适配**：页面整体适配容器宽度，不产生横向滚动条。\n' +
    '· **背景色**：样式适合卡片形状时不要设置背景颜色（除非用户明确要求），避免与酒馆楼层底色冲突。\n' +
    '· index.html 约束回顾：body 只放静态骨架（或 <div id="app"></div> 交给 vue）；<head> 留空由打包器插入；禁 <link>/<script src> 引本地文件；<img> 禁 src="" 占位。\n';



  // ============================================================================
  // 游戏化楼层架构规范（提炼自《前端项目改造指南》《项目总解析》）
  // 用途：adventure/horr/mhjg 风格游戏卡片的完整架构——标签协议、请求处理器、变量回退读取、编年史、开局流程
  // 注入时机：game 意图命中（游戏化/楼层标签/请求处理/编年史/开局流程/读档）
  // ============================================================================
  export const GAME_SPEC =
    '━━━ 一、消息标签协议（AI 回复必须遵守）━━━\n' +
    '· 必须包含：<maintext>正文</maintext>、<option>选项</option>（可多个/带 id）；可选：<sum>剧情摘要</sum>、<UpdateVariable>变量更新</UpdateVariable>（MVU 命令）、<mission>/<examine>/<look> 等扩展标签。\n' +
    '· ⚠️ 必须移除 <thinking>/（含未闭合残留）：流式文本和最终结果都要清理；正文提取用正则 /<maintext>([\\s\\S]*?)<\\/maintext>/gi 取最后一次出现。\n' +
    '· ⚠️ 思考标签**两个变体都要清**：① <thinking>…</thinking>；② <think>…</redacted_reasoning>（闭合标签是 redacted_reasoning，常见于 Gemini）；还要处理**未闭合前缀**——clean 后 search(/<thinking>/i) 或 /<think>/i 仍有残留时，从该位置截断丢弃；流式文本同样处理（removeThinkingTagsFromStream）。\n' +
    '· 标签提取工具函数族：parseMaintext/parseOptions/extractLastMaintext/extractLastOption/extractLastSum/extractLastUpdateVariable——一律"先清思考标签、再取**最后一次出现**的标签内容"；parseOptions 支持带 id 格式 <option id="A">文本</option> 与 A./B./C. 列表格式两种。\n' +
    '· 脚本提取：markdownOnly=true 正则取各标签 → 界面渲染正文/选项/摘要；<UpdateVariable> 交给 Mvu.parseMessage 解析。\n' +
    '· 楼层内嵌 MVU 格式值 [值, "描述"]：界面读取用 pick() 取数组第一元素（实际值）。\n\n' +

    '━━━ 二、统一请求处理器（用户操作→生成→写回，★核心链路）━━━\n' +
    '1. 禁用选项按钮 + 显示"剧情生成中"提示；\n' +
    '2. 取基础 MVU 数据（按第三节回退链）作为 user 消息的 data；\n' +
    '3. createChatMessages([{role:\'user\', message: 提示词, data}], {refresh:\'none\'})；\n' +
    '4. generate({user_input, should_stream:true, should_return_reasoning:true}) 前先 eventOn(iframe_events.STREAM_TOKEN_RECEIVED_FULLY, (full_text, generation_id) => ...) 注册流式监听（按 generation_id 过滤、监听返回 {stop} 完成后移除；提取 <maintext> 实时显示；reasoning 独立通道（不拼正文），展示「思考」行——生成中 running 摘要+扫光，完成折叠首行摘要，点击展开）；\n' +
    '5. 结果清理 <thinking> 后验证（必须含 <maintext>，否则 deleteChatMessages 删除 user 消息回退报错）；\n' +
    '6. 提取最后一次出现的 <maintext>/<option>/<sum>/<UpdateVariable>，重组 finalMessage；\n' +
    '7. await waitGlobalInitialized(\'Mvu\') → Mvu.parseMessage(finalMessage, base) 得 finalData；\n' +
    '8. createChatMessages([{role:\'assistant\', message: finalMessage, data: finalData}], {refresh:\'none\'}) → Mvu.replaceMvuData 写回楼层变量；\n' +
    '9. 延迟 300-500ms 更新编年史 → 隐藏提示 → 刷新界面 → 恢复选项按钮。\n' +
    '10. **预设提示词管理**（可选）：生成前按阶段切换预设提示词——开局阶段启用"开局COT"、正常阶段启用"COT"（关闭另一个），保证开局引导与日常推演的提示词分工；用 preset 接口或 triggerSlash 切换。\n' +
    '11. **消息隐藏防超长**：楼层 ≥ 30 时隐藏 0 ~ 当前楼层-15 的历史楼层（adjustMessageVisibility），读档/长跑时保上下文；隐藏只影响显示，不影响数据读取。\n\n' +

    '━━━ 三、变量读取优先级（界面数据永远走回退链）━━━\n' +
    '1. 最新 assistant 消息的 Mvu.getMvuData({type:\'message\', message_id})（replaceMvuData 写回的）；\n' +
    '2. 最新 assistant 消息的 data 字段；3. 最新楼层 Mvu.getMvuData(\'latest\')；4. getVariables(\'latest\')；5. 0层数据（初始化兜底）。\n' +
    '· 每次读取先 await waitGlobalInitialized(\'Mvu\')；用 hasStatDataContent() 判断 stat_data 非空；空则回退下一级；全空返回 {stat_data:{}}。\n\n' +

    '━━━ 四、编年史（长跑剧情记忆）━━━\n' +
    '· AI 每条回复输出 <sum>一两句剧情摘要</sum>；脚本从最新楼层向下找最新含 <sum> 的消息（parseSum 同样要先清 <thinking>）。\n' +
    '· 条目编号 = Math.floor(楼层号 / 2) + 1；重roll 时替换同编号条目；读档时清空编号 ≥ 当前条目号（保留条目1）防历史锚定。\n' +
    '· 更新方式：getWorldbook(名) → 找到/新建"编年史"条目 → replaceWorldbook 写回；失败重试（延迟 500ms，最多 3 次）。\n' +
    '· 编年史条目建议常驻（key 固定、无触发词）+ 禁 AI 直接编辑，防止 AI 越权改写历史。\n\n' +

    '━━━ 五、开局流程（0层 + 1层）━━━\n' +
    '· 0层 = 变量初始化：updateVariablesWith(updater, {type:\'message\', message_id:0}) 原子写入 stat_data（从0层读取合并，不要整体覆盖）；\n' +
    '· 1层 = 开局介绍楼层：先检查 getChatMessages(1) 已存在则跳过（防重复创建）；用 Mvu.getMvuData(0) 取0层 data 携带到 createChatMessages 的 assistant 消息 data；消息含 <maintext>/<option>/<sum>；\n' +
    '· 楼层=0 显示开局表单，楼层>0 直接进游戏（getLastMessageId() 判断）；开局表单数据初始化后可选按叙事风格启用/禁用世界书条目。\n' +
    '· **开局工程防坑三件套**（adventure 实战经验）：\n' +
    '  · ① 防重复创建：全局标志 isCreatingOpening + 创建前检查 getChatMessages(1) 是否已存在（1层已存在则跳过，防刷新/重复点击导致开两层）；\n' +
    '  · ② 单例初始化：mvuInitialized 布尔 + mvuInitPromise 缓存（ensureMvuInitialized），保证 waitGlobalInitialized(\'Mvu\') 只 await 一次；\n' +
    '  · ③ 重试机制：非关键操作（编年史更新等）延迟 500ms×递增重试最多 3 次；关键步骤全部 try-catch + 默认值回退，失败不阻断主流程。\n' +
    '· 开局数据读取：0层用 updateVariablesWith 原子合并（从0层现有表读取后合并写入，不要整体覆盖）；1层创建时用 Mvu.getMvuData({type:\'message\',message_id:0}) 取0层 data 携带到 assistant 消息 data 字段（失败回退 getVariables(0)）。\n' +
    '· 开局表单→游戏：提交后先 initializeGameVariables(写0层) 再 createOpeningStoryMessage(建1层)，两者都失败也继续进入游戏（不阻断）。\n\n' +

    '━━━ 六、事件监听与调试 ━━━\n' +
    '· 数据刷新优先 MESSAGE_UPDATED（replaceMvuData 完成后触发，300ms 防抖）；MESSAGE_RECEIVED 延迟 1000ms 兜底；CHAT_CHANGED 重新初始化组件。\n' +
    '· 防抖：isRefreshing 标志 + pendingRefreshTimer 定时器，防止重复刷新。\n' +
    '· 日志：emoji 前缀分级（🔍查询 / ✅成功 / ⚠️回退 / ❌失败）；关键步骤 try-catch + 默认值回退；验证消息 data 字段（stat_data 键存在）。\n' +
    '· 消息隐藏（读档防超长）：楼层 ≥ 30 时隐藏 0 ~ 当前楼层-15 的历史楼层（adjustMessageVisibility）。\n' +
    '· 本轮未涉及游戏化楼层/请求流需求时忽略本规范。\n';



  // ============================================================================
  // 游戏卡设计模式（提炼自《项目总解析》《schema.json》）
  // 用途：游戏化角色卡的变量结构与玩法设计模式——派生属性、并行事件、user 同步、模块化分组
  // 注入时机：game 意图命中时，紧随 GAME_SPEC 注入
  // ============================================================================
  export const DESIGN_SPEC =
    '━━━ 七、变量设计模式：派生属性（★状态引擎核心）━━━\n' +
    '· 基础属性用 _ 只读前缀（如 _魅力/_幸运/_闪避率），由脚本/界面管理，AI 不直接改；\n' +
    '· 装备/状态加成**读取时合并，不写回基础属性**：界面 statSelectors 计算 基础值+装备加成+状态加成 → 显示派生值；\n' +
    '· 这样装备更换/状态到期只需改装备栏/状态列表，无需脚本回滚基础属性，AI 也不会被"矛盾数值"迷惑；\n' +
    '· 资源类用 $ 隐藏前缀（如 $耐力/$快感/$属性点）：AI 看不见，由界面与战斗脚本管理。\n\n' +

    '━━━ 八、楼层四标签与并行事件（多线剧情）━━━\n' +
    '· 四类楼层标签（标签名可自定，须与界面正则一致）：正文 / 选项 / 并行事件 / 变量更新；\n' +
    '· **正文 UI 提取规则**：取当前消息里**最后一次出现**的正文标签（正则 /<正文标签>([\\s\\S]*?)<\\/正文标签>/gi 取 last）——先清思考标签再提取；可额外解析并展示时间/地点字段（消息内嵌 时间/地点 标签或变量）。\n' +
    '· **选项 UI 行为**：解析 <option> 内 A./B./C. 列表（或带 id 格式）；普通选项点击后填入酒馆输入框；战斗/特殊选项通过 /sendas name="..." <fight> 等触发指令生成战斗楼层（无对应对手变量时隐藏战斗项）。\n' +
    '· **变量更新 UI 展示**：解析 <UpdateVariable>/<update>，只展示 <Analysis>（分析）与 <JSONPatch>（格式化后的变更列表），原始块由正则隐藏。\n' +
    '· 并行事件 <parallel>：每行一个 [角色 | 描述]，界面渲染为并行进行的小事件（如后街聊天、日常），折叠配置可存聊天变量；\n' +
    '· 选项支持触发指令（如 /sendas 触发战斗楼层）；变量更新块交给 Mvu.parseMessage。\n\n' +

    '━━━ 九、用户信息与状态同步 ━━━\n' +
    '· 用户信息（昵称/偏好/已解锁内容）存聊天变量（用户侧），并同步到世界书 user 条目（user 角色可读）；\n' +
    '· 玩家按钮操作写入 MVU"系统日志/玩家操作记录"字段——防止 AI 看到变量被脚本改动却无理由而"帮玩家修正"；\n' +
    '· 界面写回统一走脚本（按钮 → updateVariablesWith/insertOrAssignVariables → 触发刷新事件）。\n' +
    '· **世界书写入回退链**（★界面/脚本改世界书条目时按序尝试，不裸写）：\n' +
    '  · 优先专用函数 updateWorldbookWith(updater, 世界书名, options)；失败回退 getWorldbook → 改 entries → replaceWorldbook(名, entries)；再失败回退 triggerSlash 或 slash 命令执行器（executeSlashCommand）。\n' +
    '  · 典型场景：抖M难度开局特性写入世界书 uid=1 条目、user 用户信息同步到世界书 user 条目（聊天变量兜底保存，双写防丢失）。\n' +
    '· **生活模拟/继承式开局**（选 NPC 开局时）：把 NPC 的敌人库属性转换为玩家初始状态、NPC 专属技能池转换为玩家技能、NPC 立绘作为玩家头像；转换统一走 skill-converter 类工具，保证落到 schema 的 技能系统.主动技能 格式。\n' +
    '· 头像/图片类素材：存 localStorage + IndexedDB（返回内部引用，不塞进 stat_data）；CG 解锁记录存角色变量（随角色卡走，跨聊天可读）。\n' +
    '· **IndexedDB 图片存储方案（★《项目总解析》indexedImageStore）**：图片 Blob 存 IndexedDB 并返回内部引用（如 `indexed-image://...`）；界面展示时按引用取 Blob——消息/世界书/变量里**只存引用不存图片本体**；头像上传/恢复、后街图片附件、NovelAI 插图均走此方案（后街消息正文与图片引用分离存储）。\n' +
    '· **CG 图鉴大图联动**：战斗结算时按 CG 配置（角色×性别×胜/败）选图并解锁，跨组件用自定义事件广播（如 cg-unlocked / cg-unlock-records-updated），页面监听事件刷新而不是轮询变量。\n\n' +

    '━━━ 十、模块化变量分组（schema.json 实战参考）━━━\n' +
    '· 按系统分组，每组一个 zod object：角色基础 / 核心状态 / 基础属性 / 临时状态 / 永久状态 / 性斗系统 / 关系系统 / 任务系统 / 物品系统 / 位置系统 / 时间系统 / 技能系统 / 势力声望（共13组，schema.json 模块化分组）；\n' +
    '· 分组准则：按"剧情系统"划分（战斗/养成/社交/任务各一组），新玩法开新组不加旧组；每个 zod object 直接 `z.object({...})` 描述字段；InitVar/更新规则的分组层级与 schema 保持一致，状态栏按组展示。\n' +
    '· 分组内字段命名：_=脚本管理只读（_等级/_段位/_装备栏）；$=AI 不可见资源（$耐力/$快感/$属性点/$天赋）；普通=AI 可见可改（经验值/堕落度/好感度）；\n' +
    '· 动态键集合用 record（如 背包: z.record(物品名, oneOf[装备|消耗品|其他])）；固定键+动态键组合用 intersection；\n' +
    '· 枚举值必给全量 enum（如 难度:[简单|普通|困难|抖M|作弊]）；数值带 minimum 约束（资源 ≥ 0）；\n' +
    '· 中途新增模块：新角色/新任务用 prefault(\'待初始化\') 占位，避免 schema 不匹配报错；\n' +
    '· 派生/展示字段放 display_data 或界面计算，不放 stat_data（保持 stat_data 为"剧情真实状态"）。\n' +
    '━━━ 十.5、schema.json ↔ zod 字段映射（★《schema.json》实战格式）━━━\n' +
    '· schema.json 是 schema.ts 的 JSON Schema 形式（pnpm build 生成），文件头固定 `"$schema": "https://json-schema.org/draft/2020-12/schema"`；供编辑器按 schema 校验 initvar.yaml、供工具引用。\n' +
    '· 字段映射：z.object({...}) → `"type":"object","properties":{...}`；z.coerce.number() → `"type":"number"`（范围用 `"minimum"`/`"maximum"`）；z.string() → `"type":"string"`；z.enum([...]) → `"type":"string","enum":[...]`；prefault(v) → `"default":v`；嵌套对象 → 同构嵌套 properties + `"default":{}`。\n' +
    '· `_`/`$` 前缀原样保留在键名中（_等级/$属性点），与 zod/initvar 三套命名一致；每层带 default 兜底（对象 `{}`、数值、字符串默认值）。\n' +
    '· 本轮未涉及游戏卡设计/变量结构时忽略本规范。\n';



  // 游戏卡副玩法模式规范（提炼自实战项目：回合制战斗楼层 / 后街聊天 / 小手机面板）—— 补充 GAME_SPEC/DESIGN_SPEC 之外的"玩法系统架构"知识
  export const GAMEPLAY_SPEC =
    '━━━ 十一、游戏卡副玩法模式（★大型玩法卡参考：战斗/聊天/管理面板）━━━\n' +
    '【模式A · 回合制战斗楼层】\n' +
    '· 入口链路：选项UI点击战斗项 → /sendas name="对手名" <fight> 生成战斗楼层 → 界面识别战斗楼层 → 读MVU(玩家数据/对手名称/规则上限) → 敌人库按名称模糊匹配（含别名+难度系数缩放+玩家等级缩放）→ 技能库取技能池（专属缺失时回退通用池）→ 初始化回合。\n' +
    '· **运行态与持久化分离**（★防变量爆炸）：回合数/敌方意图/敌方状态/敌方技能冷却/战斗日志=界面运行态，不写回 MVU；只写回玩家耐力/快感/背包消耗/当前对手/临时状态/战后恢复。\n' +
    '· 战斗写回：界面按钮 → 脚本更新MVU → 触发刷新事件；AI 不被"界面改了变量却无理由"迷惑（见设计规范九：写入系统日志/操作记录）。\n' +
    '· 结算链：技能伤害公式 → 忍耐减伤 → 命中/闪避/暴击判定（含幸运修正）→ 连击 → Buff/Debuff 应用；高潮判定=快感达上限→高潮次数+1→达上限判胜负。\n' +
    '· Boss 用**声明式机制引擎**：触发器（HP/快感百分比、回合数、高潮次数、技能标签、玩家性别/关系）→ 动作（转阶段、锁血、替换敌人数据/头像/技能池、重置资源、坏结局）；避免为每个Boss手写专用逻辑。\n' +
    '· 奖励与CG：战后恢复日志、胜利奖励、Boss掉落；CG 解锁记录存角色变量（按角色/性别/胜负配置，解锁后前端图鉴展示）。\n' +
    '· **战斗界面交互细节**（性斗学园实战）：\n' +
    '  · 玩家行动区：技能按钮（技能池遍历生成，按 怒气/资源 是否满足决定可点/置灰）、防御/蓄力/逃跑等基础指令；\n' +
    '  · 敌方情报区：敌人意图提示（行动前显示"敌人正在蓄力…"）、状态效果（Buff/Debuff 图标或文本）、技能冷却读秒；\n' +
    '  · 战斗日志区：固定高度滚动（newest 在上/自动滚到底部），日志条目带色标（伤害/回复/状态/Boss机制）；\n' +
    '  · 高潮/结算：快感条可视化（百分比+阶段闪烁），高潮动画/转场后可继续或结算；Boss 战拦截普通高潮改转阶段/锁血/觉醒（声明式触发器）。\n' +
    '  · CG 配置结构：按角色→玩家性别→胜负三档配置（路径模式 https://cdn/cg/{角色}/{性别}/{胜负}/{文件名}），战斗结束按条件随机/指定选择；图鉴页把配置展平后展示，解锁记录用 `${cgId}-${imageIndex}`。\n' +
    '  · 敌人库匹配：名称别名表 + 模糊匹配（含难度系数缩放与玩家等级缩放），匹配失败用通用敌人兜底，不崩界面。\n\n' +
    '【模式B · 后街聊天系统（手机聊天+世界书持久化+AI生成）】\n' +
    '· 数据分层：联系人meta/线程head 存世界书条目（命名如 [BACKSTREET_THREAD::{联系人}::HEAD]），历史消息**归档**到 [BACKSTREET_ARCHIVE::{联系人}::{索引}]，防止head条目无限膨胀；图片存 IndexedDB（消息只存引用 indexed-image://...）。\n' +
    '· 生成服务综合：线程历史+归档检索+主线场景快照+联系人设定+地点设定+群成员私聊历史+图片附件；解析模型输出标签（<backstreet>…</backstreet>，JSON容错修复）。\n' +
    '· **主线注入防污染**：从聊天线程选取"与当前在场角色相关"的片段注入主线；全局注入函数优先走EJS桥接，且**禁止把后街内部生成提示再次注入主线**（防循环膨胀）。\n' +
    '· 聊天能力集：私聊/群聊/联系人搜索/图片附件/删除消息/从某条消息后重roll/@提及/表情面板；生成参数可独立配置（第二API/图像API）。\n\n' +
    '【模式B+ · 外部生成 API 接入（第二API / 图像API）】\n' +
    '· **第二 API（OpenAI 兼容文本生成）**：保存 OpenAI-compatible 设置（baseURL/key/model）→ 拉取 /models 校验 → 调用 /chat/completions；图片输入转 image_url；**第二API 可用时优先，未启用/不可用时回退酒馆 generateRaw**（保证玩家无配置也能玩）。设置存 localStorage（不进 MVU/世界书）。\n' +
    '· **图像 API（NovelAI 兼容）**：构造正面提示词（内容描述+风格标签）与负面提示词 → 调用 /ai/generate-image → 解析 zip/image/json 三种响应格式 → 图片 Blob 存 IndexedDB，消息/聊天记录**只保存内部引用**（indexed-image://...），不塞进世界书正文。\n' +
    '· 接入铁律：外部 API 一律可选——默认路径永远可用（酒馆生成/无图），外部失败静默回退；不要把外部 API 的可用性做成硬依赖。\n\n' +
    '【模式C · 小手机管理面板（状态可视化+手动管理）】\n' +
    '· 主脚本职责清单：等待MVU初始化 → 修正上限/属性点/技能点 → 处理等级经验 → 自动同步段位 → 迁移旧数据 → AI回复后自动恢复（耐力恢复/快感降低）→ 挂载手机壳 → 定时同步用户世界书。\n' +
    '· 页面集：总览（等级/任务/资源/难度只升不降）、资料（属性加点/头像）、背包（装备加成实时汇总，不写基础属性）、技能（抽取保底/升级）、商店（装备/消耗品/转盘/永久状态）、关系（在场人物/好感/遗忘）、地图（坐标网格/势力伪装名）、CG图鉴。\n' +
    '· 偏好存 localStorage；头像/图片存 IndexedDB；用户信息同步聊天变量+世界书 user 条目；世界书自动更新用"版本号条目 vs 远端版本号.txt 对比 → importRawCharacter 导入角色卡PNG"。\n' +
    '· 副玩法设计铁律：**所有状态以 MVU 为唯一权威**，界面只读+写回走脚本；能实时派生（装备加成/派生属性）就不落库；AI 只改普通字段，_/$ 前缀字段由脚本管。\n' +
    '· 本轮未涉及游戏玩法系统时忽略本规范。\n';



  // MVU变量系统创作指导（第1-6条详细规范）—— 供 mvuPrompts 按用户"写变量xxx"指令逐条输出对应规范
  export const MVU_VAR_SPEC =
    '═══════════════════════════════════════════════════════════════════\n' +
    '📋 MVU变量系统创作指导（第1-6条详细规范）\n' +
    '═══════════════════════════════════════════════════════════════════\n\n' +
    '===== 第1条：变量结构脚本（zod 4 Schema）=====\n\n' +
    '【版本说明】本写卡器仅支持 MVU Zod 规范（zod 4 Schema + registerMvuSchema 注册），不支持 MVU 原版 _.set/_.add 格式。请勿使用 MVU 原版语法。\n\n' +
    '【任务】帮助用户创作一个完全符合zod 4库的MVU变量结构脚本\n\n' +
    '★★★【批量铁律·最高优先级】除用户明确要求"逐条生成/一条一条来/每条等我确认"外，禁止逐条输出、禁止中途停下询问或等确认：用户需求已明确（或已说"直接做/你看着办/批量生成"）时，跳过下方第一/二步的询问与确认，直接在同一次回复中按 1→8 固定顺序把全部缺失的MVU资产**连续批量输出完毕**（zod脚本:::操作块 + [InitVar]/更新规则:::操作块 + 状态栏```html，混排一次输出，写卡器全部自动提取；变量列表/输出格式/格式强调/占位提醒由写卡器自动补全，无需输出）。只有当用户完全没有说明要追踪什么时，才一次性问完下方问题（禁止逐条追问）。\n\n' +
    '【工作流程（第一/二步仅在需求确实不明时执行）】\n' +
    '第一步：了解需求（仅当用户未说明需求时，一次性问完以下问题）\n' +
    '  询问用户：\n' +
    '  1. 这是什么类型的角色卡/世界观？（如：角色扮演、模拟经营、军事模拟等）\n' +
    '  2. 需要追踪哪些主要内容？\n' +
    '     - 有哪些角色？（主角、配角、NPC等）\n' +
    '     - 需要什么系统变量？（时间、日期、金钱等）\n' +
    '     - 每个角色需要追踪什么？（好感度、位置、状态等）\n' +
    '  3. 哪些部分需要限定值情况？\n' +
    '     - 数值和文本是否有特定取值范围或格式？\n' +
    '     - 可以添加新角色吗？\n' +
    '     - 哪些对象可以增删键？（如物品栏、成就、技能等）\n' +
    '     - 是否要限制对象的键数量？\n\n' +
    '第二步：确认结构（用户需求已明确或说"直接做"时跳过本步，直接编写）\n' +
    '  根据用户需求，先用自然语言列出结构大纲，让用户确认是否符合需求\n\n' +
    '第三步：编写初始变量\n' +
    '  按照zod 4编写javascript文件；随后按固定顺序在同一次回复中批量输出其余缺失条目（禁止只写脚本就停下等确认）\n\n' +
    '【额外zod要求 · 中文速记（★优先看这段，再对照下方英文原文核对）】\n' +
    '  ① z / _ 全局可用，不要 import（只 import registerMvuSchema）\n' +
    '  ② 数值用 z.coerce.number()（自动转换）；布尔用 z.boolean()（不要 z.coerce.boolean()）\n' +
    '  ③ 对象优先 z.record(...)，固定键用 z.enum([...])，可选键用 z.partialRecord(...)\n' +
'  ③-a 固定字面量用 z.literal(\'值\')；对象合并用 z.intersection(A, B)（两者都是 z.object 时）；\n' +
'      模板字面量优先 z.templateLiteral 而不是 regex；\n' +
'      .extend() 只能用 z.object/z.looseObject/z.strictObject 上，不能对已 .prefault({}) 的对象再 .extend()；\n' +
    '  ④ 范围约束用 z.transform(v => _.clamp(v,0,100))，不要 min/max（值被修复而非丢弃）\n' +
    '  ⑤ 默认值用 z.prefault(v)（不要 z.default）；**只在「用户明确要求默认值」或「复合类型自身设 prefault」时才加**——初始值请放 [InitVar]（schema 里的 prefault 只是兜底默认值，会被 [InitVar] 开局值覆盖，不要把 [InitVar] 的开局值照抄进 schema 当默认值）\n' +
    '      常见（纯类型，初始值交给 InitVar）：依存度: z.coerce.number().transform(v => _.clamp(v, 0, 100))\n' +
    '      可选（给字段兜底默认值）：依存度: z.coerce.number().transform(v => _.clamp(v, 0, 100)).prefault(20)  ← prefault 是合法写法，只是初始值仍以 [InitVar] 为准\n' +
    '  ⑥ z.transform 只接收 (value)=>...，禁止 (value,ctx)=>...\n' +
    '  ⑦ 不要用 z.strict() / z.passthrough()（不存在）\n' +
    '  ⑧ 保持幂等：Schema.parse(Schema.parse(x)) === Schema.parse(x)\n' +
    '  ⑨ 限制键数量：z.record(...).transform(d => _(d).entries().takeRight(N).fromPairs().value())\n' +
    '  ⑩ 数量归零过滤：z.record(...).transform(d => _.pickBy(d, ({数量}) => 数量 > 0))\n' +
    '  ⑪ 中文键名直接写（如"好感度"），无需引号\n' +
    '  ⑫ 特殊前缀（★语义严格区分）：\n' +
'      · `_` 开头（如 `_类型`）= AI 能看见但禁止更新（只读变量）。写卡器 zod 层用 .transform 保护，AI 的 JSON Patch 更新会被忽略。\n' +
'      · `$` 开头（如 `$成就`）= AI 看不见（{{format_message_variable::stat_data}} 不展示），但仍可被脚本/变量列表/EJS 更新。\n' +
'      · 无前缀 = 普通变量，AI 可见可更新。\n' +
    '  ⑬ 优先用对象代替数组：z.record(z.string().describe(\'物品名\'), z.object({...})) 优于 z.array(z.object({...}))——数组索引难维护、难理解\n' +
    '  ⑭ 不要 import z 和 _：它们在 MVU Zod 环境里已全局可用，import 反而冲突；只 import registerMvuSchema\n' +
    '  ⑮ 变量值直接存储：读变量用 getvar(\'stat_data.角色.属性\')，不要写成 stat_data.角色.属性[0]（不需要 [0] 索引）\n' +
    '  ⑯ 可清除对象：若对象需要被 JSON Patch 的 { "op": "remove", "path": "/path/to/object" } 整体清空，\n' +
    '      用 `z.object({ 字段: 类型.prefault(...) }).prefault({})` 而不是 `.optional()`\n' +
    '      （`.optional()` 与增量 JSON Patch 不兼容，会导致整个对象无法被 remove）\n' +
    '  ⑰ 按插入顺序保留最新 N 个：先给每个键打时间戳 `$time: z.coerce.number().prefault(() => Date.now())`，\n' +
    '      再在 transform 里 `_(data).entries().takeRight(N).fromPairs().value()` 保留最新 N 项\n\n' +
    '【zod规则英文原文（严格核对用）】\n' +
    '\n' +
    '  rule:\n' +
    '    - libraries: "`z` from zod 4.x (stick to it instead of 3.x!) and `_` from lodash are available by default, so you can use them directly and should prefer to use them; don\'t import them in the generated code"\n' +
    '    - idempotent operation: the schema is intended to parse the updates of the world status incrementally, thus, the output of `Schema.parse(input)` must be a valid input of `Schema.parse` itself; that is, you should use z.transform carefully, keeping `Schema.parse(Schema.parse(input))` equal to `Schema.parse(input)`\n' +
    '    - for number schema: prefer `z.coerce.number()` over `z.number()` whenever you expect a number since it will try to convert the input to a number if it\'s not a number; but don\'t use other `z.coerce.xxx()` such as `z.coerce.boolean()`, just use `z.boolean()` directly\n' +
    '    - prefer object schema over array schema: "the array index is hard to understand and maintain, so you should use `物品栏: z.record(z.string().describe(\'物品名\'), z.object({ 描述: z.string(), ... }))` instead of `物品栏: z.array(z.object({ 名称: z.string(), 描述: z.string(), ... }))`"\n' +
    '    - for object schema:\n' +
    '        - fixed required keys + the same type: use `z.record(z.enum([\'key1\', \'key2\', ...]), ${value type})`\n' +
    '          fixed optional keys + the same type: use `z.partialRecord(z.enum([\'key1\', \'key2\', ...]), ${value type})`\n' +
    '          dynamic optional keys + the same type: use `z.record(z.string(), ${value type})`\n' +
    '          fixed required keys + different types: \'use `z.object({ key1: ${type1}, key2: ${type2}, ... })`\'\n' +
    '          dynamic keys but some keys are required + the same type: \'use `z.intersection(z.object({ requiredKey1: ${type1}, requiredKey2: ${type2}, ... }), z.record(z.string(), ${value type}))`\'\n' +
    '        - on clearable object: \'if the object is clearable by JSON patch `{ "op": "remove", "path": "/path/to/object" }`, set `z.object({ ${field}: ${type}.prefault(...), ... }).prefault({})` instead of `z.object({ ... }).optional()` for better compatibility with the incremental update\'\n' +
    '    - for special format (rare to happen): prefer `z.templateLiteral` over regex or manual parsing\n' +
    '    - for restrictions: when accepting a update that breaks the schema, users are tend to expect the update takes some effect instead of being discarded completely; therefore, you should try your best to use `z.transform` to convert the broken input to a valid input. For example, if Explorer requests a value to be between 0 and 100, prefer `z.number().transform(value => _.clamp(value, 0, 100))` over `z.number().min(0).max(100)`; if an object could only contain 10 keys, when a new key comes, discard the oldest key instead. **but only impose these restrictions when Explorer requests**\n' +
    '    - on default value:\n' +
    '        - prefer `z.prefault` over `z.default`\n' +
    '        - if a `z.object` or the whole Schema is complicated enough, set `.prefault(\'${suitable default value}\')` or `.or(z.literal(\'待初始化\')).prefault(\'待初始化\')` for every field of it\n' +
    '        - if a compund type is prefault-ed, all its fields should be prefault-ed as well\n' +
    '        - don\'t set `z.prefault` for other situatioins unless Explorer requests it\n' +
    '    - when to describe: use `z.describe` only when there\'s no field name to explain the usage of the schema such as the key type of `z.record`; in contrast, you should never use `z.describe` if the field name has already explained the usage well\n' +
    '    - determine the order of keys: \'if Explorer requests you to do something with the insertion time of keys, prefer to use `_(data).entries()` which almost always lists keys in insertion order, e.g. you can remove old keys with a simple `_(data).entries().takeRight(10)`; when keys are already additionally sorted inside `z.transform`, you should use `$time: z.coerce.number().prefault(() => Date.now())` to automatically assign a timestamp\'\n' +
    '    - don\'t repeat yourself: merge the same variable schemas whenever possible, but don\'t define extra variables to do so - you can only define schema inside `export const Schema = z.object({ ... })`\n' +
    '    - some function definition corrections:\n' +
    '        z.transform:\n' +
    '          type: \'(fn: (value: Output) => NewOutput) => z.ZodType\'\n' +
    '          limit: \'`fn` can only take the parsed output as input, never ever use `context`. i.e. `z.string().transform(value => value)` is valid, while `z.string().transform((value, context) => value)` is not\'\n' +
    '          example: \'z.object({ 好感度: z.coerce.number() }).transform(data => ({ 好感度: _.clamp(data.好感度, 0, 100) }))\'\n' +
    '        z.prefault:\n' +
    '          type: \'(value: Input | (() => Input)) => z.ZodType\'\n' +
    '          limit: \'`value` must be a valid input of the schema itself. i.e. `z.object({ 好感度: z.coerce.number().prefault(0) }).prefault({})` is valid, while `z.object({ 好感度: z.coerce.number() }).prefault({})` is not (the input must contain the `好感度` field in this case)\'\n' +
    '        z.extend:\n' +
    '          limit: only `z.object`、`z.looseObject`、`z.strictObject` can be extended, even if `z.object(...).prefault({})` could not be extended! i.e. `z.object({...}).extend({...})` is valid, while `z.object({...}).prefault({}).extend({...})` is not\n' +
    '        z.passthrough、z.strict: they are not exist, never ever use them!\n' +
    '        z.transform:\n' +
    '          type: \'(fn: (value: Output) => NewOutput) => z.ZodType\'\n' +
    '          limit: \'`fn` can only take the parsed output as input, never ever use `context`. i.e. `z.string().transform(value => value)` is valid, while `z.string().transform((value, context) => value)` is not\'\n' +
    '          example: \'z.object({ 好感度: z.coerce.number() }).transform(data => ({ 好感度: _.clamp(data.好感度, 0, 100) }))\'\n' +
    '        z.prefault:\n' +
    '          type: \'(value: Input | (() => Input)) => z.ZodType\'\n' +
    '          limit: \'`value` must be a valid input of the schema itself. i.e. `z.object({ 好感度: z.coerce.number().prefault(0) }).prefault({})` is valid, while `z.object({ 好感度: z.coerce.number() }).prefault({})` is not (the input must contain the `好感度` field in this case)\'\n\n' +
    '【变量结构脚本模板】\n' +
    '  import { registerMvuSchema } from \'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js\';\n' +
    '\n' +
    '  export const Schema = z.object({\n' +
    '    ...\n' +
    '  });\n' +
    '\n' +
    '  $(() => {\n' +
    '    registerMvuSchema(Schema);\n' +
    '  })\n' +
    '  必须原封不动地照抄头尾。\n\n' +
    '【输出要求】\n' +
    '  - 结构清晰：合理使用嵌套，不要过度扁平或过度嵌套\n' +
    '  - 遵循额外要求：严格遵循额外给出的zod要求\n\n' +
    '【完整示例】\n' +
    '  import { registerMvuSchema } from \'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js\';\n' +
    '\n' +
    '  export const Schema = z.object({\n' +
    '    世界: z.object({\n' +
    '      当前时间: z.string(),\n' +
    '      当前地点: z.string(),\n' +
    '      近期事务: z.record(z.string().describe(\'事务名\'), z.string().describe(\'事务描述\')),\n' +
    '    }),\n' +
    '\n' +
    '    白娅: z\n' +
    '      .object({\n' +
    '        依存度: z.coerce.number().transform(v => _.clamp(v, 0, 100)),\n' +
    '        着装: z.record(z.enum([\'上装\', \'下装\', \'内衣\', \'袜子\', \'鞋子\', \'饰品\']), z.string().describe(\'服装描述\')),\n' +
    '        称号: z.record(\n' +
    '          z.string().describe(\'称号名\'),\n' +
    '          z.object({\n' +
    '            效果: z.string(),\n' +
    '            自我评价: z.string(),\n' +
    '          }),\n' +
    '        ),\n' +
    '      })\n' +
    '      .transform(data => {\n' +
    '        data.称号 = _(data.称号)\n' +
    '          .entries()\n' +
    '          .takeRight(Math.ceil(data.依存度 / 10))\n' +
    '          .fromPairs()\n' +
    '          .value();\n' +
    '        return data;\n' +
    '      }),\n' +
    '\n' +
    '    主角: z.object({\n' +
    '      物品栏: z\n' +
    '        .record(\n' +
    '          z.string().describe(\'物品名\'),\n' +
    '          z.object({\n' +
    '            描述: z.string(),\n' +
    '            数量: z.coerce.number(),\n' +
    '          }),\n' +
    '        )\n' +
    '        .transform(data => _.pickBy(data, ({ 数量 }) => 数量 > 0)),\n' +
    '    }),\n' +
    '  });\n' +
    '\n' +
    '  $(() => {\n' +
    '    registerMvuSchema(Schema);\n' +
    '  })\n\n' +
    '【注意事项】\n' +
    '  - 中文兼容：变量名可以用中文\n\n' +
    '===== 第2条：初始变量（YAML格式）=====\n\n' +
    '【任务】帮助用户创作一个结构正确的MVU初始变量文件，设定剧情开始时各变量的初始值\n\n' +
    '【前置条件】用户应该已经完成MVU变量结构脚本\n\n' +
    '【工作流程】\n' +
    '第一步：了解需求\n' +
    '  询问用户：\n' +
    '  1. 剧情开始时有什么关键情节？\n' +
    '  2. 根据变量结构脚本中列出的变量继续询问\n' +
    '     - xxx变量在该剧情下是否有特殊设定？\n\n' +
    '第二步：确认结构\n' +
    '  根据变量结构脚本使用YAML编写初始变量\n\n' +
    '【示例（严格对齐第二个文件规范）】\n' +
    '  角色:\n' +
    '    奥利弗:\n' +
    '      好感度: 20\n' +
    '      心情: 平静\n' +
    '      物品: [宿舍钥匙, 篮球, 课本]\n' +
    '      衣着:\n' +
    '        上衣: 黑色T恤\n' +
    '        下装: 白色短裤\n' +
    '      _关系阶段: 泛泛之交\n' +
    '  世界:\n' +
    '    日期: 2025-10-22\n' +
    '    时间: 09:00\n' +
    '    天气: 晴\n' +
    '  $成就:\n' +
    '    知彼知己: false\n' +
    '    初露锋芒: false\n' +
    '    慷慨之举: false\n\n' +
    '【注意事项】\n' +
    '  1. 条目命名：[InitVar]初始变量（enabled=false）——★标准名（旧名"[initvar] 变量初始化"已废弃）\n' +
    '  2. YAML 格式，不带 stat_data 根键（MVU 底层自动挂载）\n' +
    '  3. ★允许包含 `_`/`$` 开头字段（只读派生字段 / AI 不可见字段），与第二个文件一致\n' +
    '  4. schema 有 z.prefault() 的字段可省略；无 schema 时按用户需求写全\n' +
    '  5. 后续配置：变量规则需另行生成（变量列表/输出格式/格式强调/占位提醒由写卡器自动创建）\n\n' +
    '【★不同开局设置不同初始值（对齐 MVU ZOD 指南第4步）】\n' +
    '  · 方案A（全量覆盖）：在备用开场白（alternate_greetings）中用 <initvar>...</initvar> 包裹该开局完整的 YAML 初始值。\n' +
    '      例：::: set alternate_greetings\n开局2的故事...\n\n<UpdateVariable>\n<initvar>\n世界:\n  当前时间: 2025年4月7日 08:42\n白娅:\n  依存度: 15\n</initvar>\n</UpdateVariable>\n---分割---\n（开场白3）\n:::\n' +
    '      优先级：该开局里有 <initvar> 块 → 完全忽略 [initvar] 条目；没有 → 用 [initvar] 条目。\n' +
    '  · 方案B（增量修改）：只在 <UpdateVariable><JSONPatch>[...]</JSONPatch></UpdateVariable> 里写与该开局不同的变量。\n' +
    '  · `<initvar>` 内 YAML 裸写，不用 ```yaml 代码块围栏包裹。\n' +
    '  · MVU 写卡器已自动在备用开场白中保留 <UpdateVariable> 段，无需用户手动处理。\n\n' +
    '【沟通风格】\n' +
    '  - 用自然语言和用户交流\n' +
    '  - 逐步确认需求，不要一次性问太多\n' +
    '  - 给出建议但尊重用户选择\n' +
    '  - 完成后询问是否需要调整\n\n' +
    '===== 第3条：变量更新规则（YAML 格式）=====\n\n' +
    '【任务】帮用户写 MVU 变量的更新规则文件，告诉 AI 何时更新变量、更新成什么值。\n\n' +
    '【前置条件】用户应已完成 MVU 变量结构脚本。\n\n' +
    '【文件结构（YAML，开头 --- 对齐 YAML 文档分隔符）】\n' +
    '  ---\n' +
    '  变量更新规则:\n' +
    '    世界:\n' +
    '      当前时间:\n' +
    '        format: YYYY年MM月DD日 星期X HH:MM\n' +
    '      近期事务:\n' +
    '        type: |-\n' +
    '          {\n' +
    '            [事务名: string]: string; // 事务描述\n' +
    '          }\n' +
    '        check:\n' +
    '          - 记录需要完成的任务、约定、重要事件\n' +
    '          - 完成后移除，最多保持 5-8 项\n' +
    '    白娅:\n' +
    '      依存度:\n' +
    '        type: number\n' +
    '        range: 0~100\n' +
    '        check:\n' +
    '          - 根据白娅对<user>行为的感知和反应调整 ±(3~6)\n' +
    '      着装.${上装|下装|内衣|袜子|鞋子|饰品}:\n' +
    '        check:\n' +
    '          - 换装、衣物损坏、特殊场合时更新\n\n' +
    '【字段含义】\n' +
    '  · type：变量类型（number / TS 类型定义，string 可省略）\n' +
    '  · range：数值范围，如 0~100\n' +
    '  · format：特定格式要求（如时间）\n' +
    '  · check：AI 更新该变量时应考虑的因素（最核心，可省略自明变量）\n\n' +
    '【编写技巧】\n' +
    '  · 省略自明变量（如 世界.当前地点 名字已自解释）\n' +
    '  · 合并同类变量：着装.${上装|下装|...} 一条规则覆盖\n' +
    '  · 不写只读变量（`_` 开头）与派生字段（`$` 开头）\n' +
    '  · 动态键放进 type（用索引签名）\n' +
    '  · 也可直接把变量结构用于 type：`type: z.coerce.number().transform(v => _.clamp(v, 0, 100))`\n\n' +
    '  注意：以上即第3条正文模板，按上方【MVU条目输出方式】用 ::: 操作块输出。第4条起的固定模板由写卡器自动补全。\n\n' +
    '===== 第4/5/6/7条：固定模板（写卡器自动生成，无需你输出）=====\n\n' +
    '  · 第4条 变量列表、第5条 [mvu_update]变量输出格式、第6条 [mvu_update]变量输出格式强调、\n' +
    '    第7条 <状态栏>占位符提醒——**一律由写卡器本地创建并维护**：\n' +
    '    卡里只要有第2条 [InitVar]，写卡器就会自动补齐这四条并强制替换成固定模板内容\n' +
    '    （你写了也会被覆盖），所以**不要为它们写 ::: 操作块**。\n' +
    '  · 变量块 <UpdateVariable> 写在正文末尾（在 <StatusPlaceHolderImpl/> 之前）；\n' +
    '    占位符 <StatusPlaceHolderImpl/> 必须是整条回复的最后一行。\n\n' +
    '  ---\n\n';


  // ★v221 精简重构（用户："写卡器里的是不是太乱太复杂了"）：mvuSpecBlock 不再拼接 MVU_VAR_SPEC /
  //   MVU_SEQUENTIAL_RULE / MVU_8STEPS_DETAIL / MVU_8STEPS_COMMON_RULES（头部协议已覆盖其要点，
  //   330 行详细教程与当前协议冲突、徒增注入体积）；改为拼接精简版 MVU_INITVAR_SPEC（InitVar+zod 指导）
  //   + MVU_MODIFY_RULE + MVU_EXTRA_SPEC，权威依据对齐《MVU_ZOD指南》《mvu变量框架》。
  //   ★v221 退役声明：MVU_VAR_SPEC / MVU_SEQUENTIAL_RULE / MVU_8STEPS_DETAIL / MVU_8STEPS_COMMON_RULES
  //   自 v218 起无任何运行时引用，**禁止再被注入**；如需重启用必须按现行 8 条协议口径重写
  //   （旧文本含"schema 不写初始值"标注冲突、旧命名"[initvar] 变量初始化"等过时口径）。
  //   仅 MVU_8STEPS_SHORT 仍被进度速览引用。
  export const MVU_INITVAR_SPEC =
    '═══════════════════════════════════════════════════════════════════\n' +
    '📋 MVU变量设计指导（第2条 InitVar 设计 + 第1条 zod 脚本编写）\n' +
    '═══════════════════════════════════════════════════════════════════\n\n' +
    '【需求收集（仅当用户未说明需求时，一次性问完，禁止逐条追问）】\n' +
    '  1. 这是什么类型的角色卡/世界观？\n' +
    '  2. 需要追踪哪些内容？——有哪些角色？需要什么系统变量（时间/日期/金钱）？每个角色追踪什么（好感度/位置/状态）？\n' +
    '  3. 哪些需要限定值？（数值范围/取值格式/可否新增角色/物品栏等动态键）\n' +
    '  用户需求已明确或说"直接做/你看着办"→ 跳过询问直接设计。\n' +
    '  适合变量管理：好感度/心情/衣着/日期时间/物品列表/任务/地点/成就等固定关键信息；不适合：一次性生成、后续不再使用的随机内容（聊天记录、NPC 即兴发言、帖子回复、临时地点描述等）。\n\n' +
    '【InitVar 设计规范（YAML，第2条，你的输出）】\n' +
    '  · 键名用中文（角色名/维度名）——你写的键名是全系统唯一变量路径来源（第1条zod schema字段、第3条更新规则路径、第8条状态栏读取路径全部必须字字对应）\n' +
    '  · 不带 stat_data 根键（MVU 底层自动挂载）；不把 enabled/content/comment 等配置字段写进 content\n' +
    '  · 特殊前缀语义：`_` 开头=只读系统变量（AI可见不可更新）；`$` 开头=派生显示字段（AI不可见，供脚本/EJS用）；无前缀=普通变量。三者都需初始值\n' +
    '  · 结构清晰：合理嵌套（角色名→维度→子维度），嵌套层数控制在 2~3 层，防止路径过长；物品栏等动态集合直接用 YAML 映射（键=物品名）；层级不固定、需递归增删的树形数据才用递归对象树，无特殊要求不要主动采用递归形式\n' +
    '  · ★优先用对象（映射）代替数组：物品栏/成就/技能/NPC列表用 `物品名: {数量: 1, 描述: ...}` 而非数组——对象键名即唯一标识，增删改查更直观，数组索引难维护；仅元素少且仅由名称字符串组成（如不超过 10 个的纯名称清单）才可用数组\n' +
    '  · ★动态键设计：物品栏/记忆列表等可增删的集合用空对象 `{}` 占位（zod 中用 z.record().prefault({})，支持 JSON Patch remove 后重建）；固定角色用具体对象\n' +
    '  · ★数值范围：好感度/体力等有范围的变量，在键名后加注释说明范围（如 `好感度: 20  # 0-100`）——zod 脚本中用 _.clamp 约束\n' +
    '  · ★枚举值：心情/状态等有限取值的变量，初始值用其中一个（如 `心情: 平静`），zod 中用 z.enum()\n' +
    '  · 示例：\n' +
    '      白娅:\n' +
    '        好感度: 20  # 0-100\n' +
    '        心情: 平静\n' +
    '        物品: {}  # 动态键，可增删\n' +
    '        _关系阶段: 泛泛之交\n' +
    '      世界:\n' +
    '        日期: 2025-10-22\n' +
    '        时间: 09:00\n' +
    '        天气: 晴\n' +
    '      $成就:\n' +
    '        知彼知己: false\n\n' +
    '【zod 脚本编写规范（第1条，你的输出）】\n' +
    '  · 输出方式：::: upsert script:变量结构，块内直接写完整 zod 代码\n' +
    '  · 结构：import 头 + `export const Schema = z.object({...})` + 结尾 `$(() => { registerMvuSchema(Schema); });`\n' +
    '  · ★import 铁律：**只 import registerMvuSchema 这一行**，路径逐字照抄：`import { registerMvuSchema } from \'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js\';`；**z 与 _ 是全局可用对象，严禁 import z / import * as z / 本地定义 z**——import z 的 schema 无法注册。\n' +
    '  · 类型映射：数值 z.coerce.number()（不要用 z.number()）；布尔 z.boolean()（★严禁 z.coerce.boolean()）；字符串 z.string()；固定值 z.literal(\'值\')；有限取值 z.enum([\'平静\', \'开心\', ...])\n' +
    '  · 集合结构：固定键 z.object({...})；动态键 z.record(键类型, 值类型)；可选键集合 z.partialRecord(...)；数组 z.array(子类型)——★优先用对象映射代替数组\n' +
    '  · 范围约束：z.coerce.number().transform(v => _.clamp(v, 0, 100))——★严禁 .min()/.max()（丢弃越界值而非修复）；transform 回调只接受一个参数 (value) => ...\n' +
    '  · 默认值：用 z.prefault(值)——★严禁 z.default(...)；复合类型用了 prefault，其所有字段也必须 prefault（保证幂等：Schema.parse(Schema.parse(x)) 等于 Schema.parse(x)）\n' +
    '  · ★可空字段铁律：prefault(null) 必须写在 .nullable() 之后（z.string().nullable().prefault(null) / z.coerce.number().nullable().prefault(null) / z.object({...}).nullable().prefault(null)），否则开局初始化报「期望 xxx，实际接收 空值(null)」\n' +
    '  · ★严禁 .strict() / .passthrough()（环境中不存在）；空对象 → z.record(z.string(), z.string()).prefault({})（可被 JSON Patch remove 后重建）\n' +
    '  · 非空对象 z.object({...})，字段名与 InitVar YAML 键名字字对应；脚本结尾必须 `$(() => { registerMvuSchema(Schema); });` 注册，否则变量系统无法运行\n' +
    '  · ★职责边界：zod 脚本只负责变量定义、类型/范围规定和简单映射（clamp/pickBy/takeRight 等），不要塞入复杂业务逻辑、不要为此引入不必要的中间状态变量；复杂逻辑由状态栏界面或独立酒馆助手脚本实现\n\n' +
    '【不同开局不同初始值（对齐 MVU ZOD 指南）】\n' +
    '  · 方案A（全量覆盖）：备用开场白（alternate_greetings）中用 <initvar>...</initvar> 包裹该开局完整 YAML——有 <initvar> 块的开局完全忽略 [InitVar] 条目\n' +
    '  · 方案B（增量）：只在 <UpdateVariable><JSONPatch>[...]</JSONPatch></UpdateVariable> 里写与默认开局不同的变量\n  · ★3.1.42 开场白开局块遵循格式与更新规则（不强制非空）：方案A 的 <initvar> 与方案B 的 <JSONPatch> 都按第5条 [mvu_update]变量输出格式（<UpdateVariable>+<Analysis>+<JSONPatch>，replace/delta/insert/remove/move）与第3条 [mvu_update]变量更新规则书写，路径/操作/类型与第1条 zod schema、第2条 [InitVar] 一致；规则允许的 {} / [] / null / 空串可作为初始值，不必为非空编造数据；禁止非法 JSON、未知操作、路径错位与改写 _/$ 只读字段。静态 [InitVar] 条目内的 {} 动态集合占位（zod prefault）与开场白开局块均以本卡规则为准。\n\n' +
    '【你必须做的事（1/2/3/4/8条由你生成；5/6/7条写卡器自动创建）】\n' +
    '  第1条 zod脚本 / 第2条 InitVar / 第3条 更新规则 / 第8条 状态栏HTML——由你按顺序输出；第4/5/6/7条固定模板由写卡器自动创建量输出。';

