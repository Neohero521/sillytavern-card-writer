
export const S = {};

/* 原脚本顶层的可变 let/var，按原声明顺序初始化 */

  // ★★★ deepseek-harness defensive-patterns（#13/#14）移植：代码卫生规范 ★★★
  // ① 单值单事实：一个变量只表达一个事实（流式开关 getStreamMode 是唯一真源；_HARNESS_STATE.observed
  //    是观察记录的唯一真源；goal 状态唯一真源在 localStorage _GOAL_KEY，内存不缓存副本）
  // ② 共享状态唯一所有者：_HARNESS_STATE 只能被 _h* 前缀函数读写（_hObserve* / _hTrackRepeat /
  //    _hGoal* / _hCreateGoal / _hUpdateGoal / _hLoadGoal / _hSaveGoal），其他代码不得直接改其字段
  // ③ 异步状态≠同步状态：流式回调/事件监听里的状态只作展示，不参与正确性判断——
  //    编辑/回滚/验证全走同步链路；监听回调异常在分发器隔离（.catch 兜底），不污染主链路
  // ④ 时序不承载正确性：行号漂移用账本补偿而非"按顺序猜"；同一目标的多个编辑块顺序随意，
  //    写卡器按原始行号对齐，正确性不依赖 AI 输出顺序
  // ⑤ 改动附性能证据（#15）：每个版本交付前 node --check + 单测 + 行为测试跑一遍，
  //    数字（测试项/通过项/耗时）写进交付说明
  // ★★★ 根治「保存失败/导出失败: Cannot access 'cardData' before initialization」★★★
  // 根因1：cardData 曾为 let 声明在 try 块内部（renderWelcome 之后），若 iframe 加载竞态/热重载期间
  //   提前触发事件，回调读到的 cardData 仍处于 TDZ（暂时性死区），抛 ReferenceError。
  // 根因2：buildExportCard 函数体内曾声明同名 const cardData，遮蔽全局 cardData——
  //   任何在函数体内（局部声明前）引用 cardData 的代码路径都会踩局部 TDZ。
  // 根治：①cardData 声明移到 IIFE 最前面（'use strict' 之后，任何回调触发时必已初始化）；
  //   ②buildExportCard 内部局部变量改名 builtCardData，彻底消除同名遮蔽。
  S.cardData = {
      name: '',
      // 世界书名显式覆盖：留空=跟随角色卡名；新版 UI 在「更多 → 世界书」中可改
      worldbook_name: '',
      description: '',
      personality: '',
      scenario: '',
      first_mes: '',
      mes_example: '',
      creator_notes: '',
      system_prompt: '',
      creator: '我的写卡器',
      character_version: '',
      // ★角色卡封面（dataURL base64，'none' = 无封面；导出JSON/写入酒馆时携带）
      avatar: 'none',
      alternate_greetings: [],
      group_only_greetings: [],
      // CCv3 新字段：昵称（替换{{char}}显示名）/ 多语言创作者注释 / 来源追溯      nickname: '',
      creator_notes_multilingual: {},
      source: [],
      extensions: {
        talkativeness: '0.5',
        fav: false,
        world: '',
        depth_prompt: {
          prompt: '',
          depth: 4,
          role: 'system'
        },
        regex_scripts: [],
        'xiaobaix-template': {
          enabled: false,
          template: '',
          customRegex: '',
          disableParsers: false,
          skipFirstMessage: false,
          recentMessageCount: 0,
          limitToRecentMessages: false
        },
        tavern_helper: {
          scripts: [],
          variables: {}
        }
      },
      character_book: {
        entries: []
      }
    };
S._cwManualCompactBusy = false;


  // ctx-bar 防抖刷新：高频成对的刷新请求（消息渲染/合并/预览）合并为一次
  S._ctxBarRenderTimer = null;


  // ★v3.1.23 两个显示偏好（模块级，供 renderMessageSections 等顶层渲染函数读取；
  //   openEditor 内的开关绑定负责写 localStorage 并同步这两个变量）
  S._cwDefaultExpandBody = false;
 // 默认展开 AI 正文分区（默认关=回答后折叠，保持旧行为）
  S._cwShowReasoning = true;

  // ★v3.1.36 写入酒馆成功后自动关闭写卡器并在酒馆打开该角色（默认关=opt-in，勾选才启用）
  S._cwImportOpenChar = false;

  // ★v3.1.37 写入酒馆前先删除同名旧角色（默认关=opt-in；当次确认后删角色 + 连带删绑定主世界书、保留聊天记录）
  S._cwDeleteSameNameBeforeSave = false;

  // ★v3.1.38 主面板展开时也显示悬浮球任务角标（默认关=opt-in；关闭时维持仅面板收起/后台运行显示）
  S._cwFloatBadgeWhenOpen = false;


  // ★v192 三区协议：A 区静态前缀 hash（会话级）——buildPrompt 每轮构建后对比，变化即报警（防易变内容混入破坏前缀缓存）
  S._zoneAHash = 0;
S._sendUIDoc = null;
S._sendUIConfirm = null;
S._sendTokCache = {};
S._sendTokTotal = 0;
S._sendTokMeasured = false;
S._sendTokBusy = false;
S._sendTokGen = 0;


  // ============================================================================
  // SECTION 11 脚本按钮注册 + 浮动按钮兜底 + 入口 / 卸载清理
  // ============================================================================
  // ⚠️保存事件注销句柄：pagehide 时用 eventOff 注销框架事件总线上的监听（tavern-helper 规范），
  // 防止脚本重载后旧 handler 残留导致重复触发/旧闭包复活
  S._btnEvtOff = null;
 // 卸载清理句柄（DOM移除 + 父页面监听器注销）
  S._floatIconActive = false;
S.retryCount = 0;
S._initRetryTimer = null;
