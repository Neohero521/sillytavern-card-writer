import { _cwExtVersion } from '../core/meta.js';
import { _sendPanelHtml } from '../ui/regex-manager.js';


  // ★v239 界面外壳：纯函数——给定 svgIcon / 版本号，返回整个聊天界面的 HTML
  //   不含任何 DOM 操作，因此可以脱离浏览器直接断言结构（id 齐全、标签闭合、无重复 id）。
  export function buildShell(svgIcon, CARDER_VERSION) {
    return (
    '<div class="app">' +
    '<div class="topbar topbar--main">' +
    '<div class="topbar-left">' +
    '<h1>' + svgIcon('bolt', 18, 'topbar-ic') + ' 我的写卡器<span style="font-weight:700;font-size:.75em;color:var(--accent,#2a6fd1);margin-left:8px">' + CARDER_VERSION + '</span><span style="font-weight:400;font-size:.8em;color:var(--ink-soft)"> · Agent</span><span class="cw-ext-ver" title="写卡器扩展版本（更新后若不变，请强制刷新酒馆页面或清除扩展缓存）" style="font-weight:600;font-size:.72em;color:var(--muted);margin-left:6px;padding:1px 7px;border:1px solid var(--line);border-radius:999px;background:var(--surface-soft)">扩展 ' + _cwExtVersion() + '</span></h1>' +
    // ★3.1.34 左上角当前酒馆模型徽章（点击展开详情 / 手动同步；模型实际由酒馆生成接口决定，写卡器不单独切换）
    '<div class="cw-model-badge" id="cwModelBadge" role="button" tabindex="0" aria-haspopup="true" aria-expanded="false" title="当前酒馆模型（点击查看详情或手动同步）">' +
      svgIcon('sparkle', 14, 'cw-mb-ic') +
      '<span class="cw-mb-dot" id="cwMbDot"></span>' +
      '<span class="cw-mb-name" id="cwMbName">读取中…</span>' +
      '<span class="cw-mb-src" id="cwMbSrc"></span>' +
      '<button type="button" class="cw-mb-refresh" id="cwMbRefresh" title="重新读取酒馆当前模型" aria-label="刷新模型">' + svgIcon('refresh', 12) + '</button>' +
      svgIcon('chevronDown', 10, 'cw-mb-caret') +
      '<div class="cw-mb-pop" id="cwMbPop" role="dialog" aria-label="当前模型详情">' +
        '<div class="cw-mb-pop-title"><span class="cw-mb-dot" id="cwMbPopDot"></span><span id="cwMbPopTitle">当前酒馆模型</span></div>' +
        '<div class="cw-mb-row"><span class="cw-mb-k">模型</span><span class="cw-mb-v" id="cwMbPopModel">—</span></div>' +
        '<div class="cw-mb-row"><span class="cw-mb-k">来源</span><span class="cw-mb-v" id="cwMbPopSrc">—</span></div>' +
        '<div class="cw-mb-row"><span class="cw-mb-k">接口</span><span class="cw-mb-v" id="cwMbPopApi">—</span></div>' +
        '<div class="cw-mb-pop-actions">' +
          '<button type="button" class="cw-mb-pop-btn primary" id="cwMbSync">' + svgIcon('refresh', 12) + ' 立即同步</button>' +
          '<button type="button" class="cw-mb-pop-btn" id="cwMbCopy">' + svgIcon('clipboard', 12) + ' 复制模型名</button>' +
        '</div>' +
        '<div class="cw-mb-switch-row">' +
          '<span class="cw-mb-switch-label" id="cwMbAutoLabel">自动刷新当前模型</span>' +
          '<button type="button" class="cw-mb-switch" id="cwMbAuto" role="switch" aria-checked="true" aria-label="自动刷新当前模型"><span class="cw-mb-knob"></span></button>' +
        '</div>' +
        '<div class="cw-mb-pop-note">写卡器通过酒馆生成接口调用模型，本身不单独切换模型；在酒馆切换模型后点「立即同步」，或重新打开写卡器即可刷新显示。关闭「自动刷新」后仅在手动同步或重开写卡器时更新。</div>' +
      '</div>' +
    '</div>' +
    // ★v318.8 把「已保存」与「上下文占用」挪到顶部闪电标题旁
    '<div class="topbar-status">' +
    '<span class="save-state" id="saveState" aria-live="polite"></span>' +
    '</div>' +
    '</div>' +
    // ★v226：顶栏只保留「阶段 + 更多 + 关闭」——其余全部收进「更多」浮层
    //   （所有控件保留原 id，bindEvents 的绑定关系与行为完全不变）
    '<div class="topbar-right">' +
    '<span class="phase" id="phaseLabel">0%</span>' +
    // ★v3.1.12：写入酒馆从「更多」提到顶栏，作为右上角主操作；「更多」紧随其后
    '<button class="icon-btn cw-send-expand-btn" id="sendExpandBtn" aria-label="打开发送内容" title="打开发送内容栏（决定这一轮发给 AI 的内容）">' + svgIcon('sliders', 15) + '<span class="topbar-save-label">发送内容</span></button>' +
    '<button class="icon-btn topbar-save" id="saveBtn" aria-label="写入酒馆" title="把当前卡片装配并写入酒馆角色卡（Ctrl/Cmd+S）">' + svgIcon('save', 15, 'cw-topbar-ic') + '<span class="topbar-save-label">写入酒馆</span></button>' +
    // ★3.1.29（开发者复核）：恢复顶栏「导入角色卡」按钮，与「写入酒馆」组成双主钮；
    //   3.1.28 曾按反馈移除，现按开发者要求保留并做克制化重设计（去闪烁/重光晕，保留渐变与质感）
    '<button class="icon-btn topbar-import" id="importCardTopBtn" aria-label="导入角色卡" title="从 PNG / JSON 导入角色卡（与「工作区 → 导入角色卡」相同）">' + svgIcon('download', 15, 'cw-topbar-ic') + '<span class="topbar-save-label">导入角色卡</span></button>' +
    '<div class="more-wrap" id="moreWrap">' +
    '<button class="icon-btn" id="moreBtn" aria-label="更多设置" aria-expanded="false" title="更多：工作区 / 权限 / 风格 / 流式 / 压缩 / 回溯 / 主题">' + svgIcon('menu', 15) + ' 更多</button>' +
    '<div class="more-menu" id="moreMenu" role="menu">' +
    // —— 本轮统计（原 statsPills，保留 id）——
    '<div class="mm-label">本轮</div>' +
    '<div class="stats-pills" id="statsPills" title="本轮统计：token / 耗时 / 操作数">' +
    '<span class="stat-pill" data-kind="tokens" id="statTokens">' + svgIcon('chart', 12) + ' <span id="statTokensVal">0</span></span>' +
    '<span class="stat-pill" data-kind="time" id="statTime">' + svgIcon('gauge', 12) + ' <span id="statTimeVal">0s</span></span>' +
    '<span class="stat-pill" data-kind="ops" id="statOps">' + svgIcon('layers', 12) + ' <span id="statOpsVal">0</span></span>' +
    '</div>' +
    '<div class="mm-sep"></div>' +
    // —— 工作区（字体 / 工具 / 导入导出）——
    '<div class="ws-dropdown-wrap" id="wsMenuWrap">' +
    '<button class="mm-item" id="wsMenuBtn" aria-label="工作区" title="工作区：字体大小 / 进度总览 / 导入导出">' + svgIcon('folderOpen', 16) + ' 工作区 <span class="mm-item-hint">字体 · 导入导出</span></button>' +
    '<div class="ws-dropdown" id="wsDropdown"></div>' +
    '</div>' +
    '<div class="mm-label">世界书</div>' +
    '<div class="mm-field" title="留空则跟随角色卡名；手填则写入酒馆时用这个名字">' +
    '<span class="mm-field-label">书名</span>' +
    '<input id="wbNameInput" type="text" placeholder="跟随角色卡名" autocomplete="off" spellcheck="false">' +
    '</div>' +
    '<div class="mm-sep"></div>' +
    // —— 偏好 ——
    '<div class="mm-label">偏好</div>' +
    '<div class="perm-select" id="permSelect" data-mode="auto" title="权限模式：自动批准 / 智能询问（仅高风险确认）/ 拒绝">' +
    '<span style="display:inline-flex;align-items:center;gap:8px"><span class="perm-dot"></span>权限模式</span><span id="permLabel">自动</span>' +
    '</div>' +
    '<div class="persona-select" id="personaSelect" data-persona="default" title="写卡风格：默认 / 严谨 / 创意 / 简洁 / 详尽">' +
    '<span>写卡风格</span><span id="personaLabel">默认</span>' +
    '</div>' +
    '<button class="mm-item" id="streamToggleBtn" aria-label="流式传输" title="流式传输：开=打字机流式输出，关=一次性输出">' + svgIcon('bolt', 16) + ' 流式传输</button>' +
    '<button class="mm-item" id="defaultExpandBodyBtn" aria-label="默认展开正文" aria-pressed="false" title="开启后 AI 回复的正文直接平铺显示、不显示折叠条；关闭则回答结束后正文折叠，点击「展开」查看">' + svgIcon('eye', 16) + ' 默认展开正文</button>' +
    '<button class="mm-item" id="showReasoningBtn" aria-label="显示思考内容" aria-pressed="true" title="开启后显示 AI 的思考过程行（模型返回了思考内容时）；关闭则完全隐藏思考行">' + svgIcon('sparkle', 16) + ' 显示思考内容</button>' +
    '<button class="mm-item" id="floatBadgeWhenOpenBtn" aria-label="展开时显示任务角标" aria-pressed="false" title="开启后，写卡器主面板展开、AI 生成或写入酒馆时，左下角悬浮球也显示橙红运行角标，方便边看面板边切窗时保持任务状态可见；关闭则仅在面板收起或后台运行时显示。默认关闭，勾选才启用">' + svgIcon('gauge', 16) + ' 展开时显示任务角标</button>' +
    '<button class="mm-item" id="importOpenCharBtn" aria-label="写入后打开角色" aria-pressed="false" title="开启后，点「写入酒馆」成功会自动关闭写卡器界面，并在酒馆中打开该角色聊天；默认关闭，勾选才启用">' + svgIcon('users', 16) + ' 写入后打开角色</button>' +
    '<button class="mm-item" id="deleteSameNameBtn" aria-label="写入前删除同名角色" aria-pressed="false" title="开启后，点「写入酒馆」时若已存在同名角色，会先删除旧角色卡（经当次确认后连带删除其绑定的旧主世界书、保留聊天记录），再全新写入；默认关闭，勾选才启用">' + svgIcon('trash', 16) + ' 写入前删除同名角色</button>' +
    '<button class="mm-item" id="sendContentsBtn" aria-label="发送内容设置" title="调整这一轮发送给 AI 的内容（移动端聊天区右滑打开）">' + svgIcon('sliders', 16) + ' 发送内容设置</button>' +
    '<button class="mm-item" id="themeToggleBtn" aria-label="切换明暗主题" title="切换明暗主题">' + svgIcon('moon', 16) + ' 切换主题</button>' +
    '<div class="mm-sep"></div>' +
    // —— 会话 ——
    '<div class="mm-label">会话</div>' +
    '<button class="mm-item" id="compactBtn" aria-label="压缩对话" title="压缩对话历史：把较早的轮次折叠成摘要，腾出上下文">' + svgIcon('scroll', 16) + ' 压缩对话历史</button>' +
    '<button class="mm-item" id="restoreCompactBtn" aria-label="撤销最近压缩" title="恢复最近一次对话压缩前的完整聊天记录">' + svgIcon('undo', 16) + ' 撤销最近压缩</button>' +
    '<button class="mm-item" id="traceBtn" onclick="window.__cwSessionReport()" title="导出本轮复盘报告（逐轮 token / 耗时 / 摩擦明细）">' + svgIcon('scroll', 16) + ' 导出会话复盘</button>' +
    '<button class="mm-item preview-switch-btn" id="previewSwitchBtn" aria-label="预览" title="切换预览面板">' + svgIcon('eye', 16) + ' 切换预览</button>' +
    '<div class="mm-sep"></div>' +
    '<button class="mm-item" id="mmHelpBtn" title="查看键盘快捷键">' + svgIcon('key', 16) + ' 键盘快捷键 <span class="mm-item-hint">?</span></button>' +
    '<button class="mm-item" id="mmChangelogBtn" title="查看本扩展版本更新内容（可滚动）">' + svgIcon('book', 16) + ' 更新日志 <span class="mm-item-hint">v' + _cwExtVersion() + '</span></button>' +
    '<button class="mm-item" id="mmDiagBtn" title="导出诊断报告（版本 / 环境 / 最近错误），遇到问题发给开发者">' + svgIcon('info', 16) + ' 导出诊断信息</button>' +
    '<button class="mm-item" id="exportCorruptBtn" title="导出最近一次损坏存档的原始内容（仅用于排查或外部恢复）">' + svgIcon('fileExport', 16) + ' 导出损坏存档</button>' +
    '</div>' +
    '</div>' +
    '<button class="icon-btn" id="closeBtn" aria-label="关闭" title="关闭">' + svgIcon('close', 16) + ' 关闭</button>' +
    '</div>' +
    '</div>' +
    '<div class="main">' +
    '<!-- ★优化：左右滑动切换进度指示条（竖屏手势跟手反馈） -->' +
    '<div class="swipe-indicator" id="swipeIndicator"></div>' +
    '<aside class="send-content-panel" id="sendContentPanel" aria-label="发送内容">' + _sendPanelHtml() + '</aside>' +
    '<div class="chat-panel" style="position:relative">' +
    // ========== ★v318.8 快捷指令条（替代原「Agent创作中 · 条目/常驻/触发 · MVU」信息行）==========
    '<div class="ctx-bar" id="ctxBar">' +
    '<div class="ctx-actions" id="ctxActions"></div>' +
    '</div>' +
    '<div class="chat-scroll-wrap">' +
    '<div class="chat-messages" id="chatMessages"></div>' +
    '<button class="jump-latest" id="jumpLatestBtn" type="button">' + svgIcon('arrowDown', 13) + ' 新消息</button>' +
    '<div class="scroll-btns" id="scrollBtns"><button id="scrollTopBtn" title="滚动到顶部" aria-label="滚动到顶部" style="display:none">' + svgIcon('arrowToTop', 14) + '</button><button id="prevMsgBtn" title="上一条消息" aria-label="上一条消息">' + svgIcon('chevronUp', 14) + '</button><button id="msgNavBtn" title="消息导航：跳转我的消息" aria-label="消息导航（我的消息）">' + svgIcon('msgNav', 14) + '</button><button id="nextMsgBtn" title="下一条消息" aria-label="下一条消息">' + svgIcon('chevronDown', 14) + '</button><button id="scrollBottomBtn" title="滚动到底部" aria-label="滚动到底部">' + svgIcon('arrowToBottom', 14) + '</button></div>' +
    '<div class="msg-nav-pop" id="msgNavPopover" hidden></div>' +
    '</div>' +
    // ★v203 #4 turn-navigator：轮次导航侧边栏
    '<div class="turn-navigator-wrap" id="turnNavigator"></div>' +
    // ★v203 #8 RunningStatus：细粒度运行状态
    '<div id="cwRunningStatus" class="running-status"></div>' +
    // ★v202 todo 待办进度条（AI 通过 ::: upsert todo: 更新，常驻聊天区顶部）
    '<div class="todo-bar" id="todoBar" style="display:none" data-open="false">' +
    '<div class="todo-bar-head" id="todoBarHead">' +
    '<span class="todo-bar-ic">' + svgIcon('checkCircle', 14) + '</span>' +
    '<span class="todo-bar-title">制卡进度</span>' +
    '<span class="todo-bar-progress"><span class="todo-bar-fill" id="todoBarFill" style="width:0%"></span></span>' +
    '<span class="todo-bar-count" id="todoBarCount">0/0</span>' +
    '<span class="todo-bar-chevron">▾</span>' +
    '</div>' +
    '<div class="todo-bar-body" id="todoBarBody"></div>' +
    '</div>' +
    '<div class="agent-options-bar" id="agentOptionsBar" style="display:none"></div>' +
    // ★v318.8 快捷指令已并入顶部 ctx-bar，原隐藏面板移除
    // ★v226：输入区合并为一个 composer 容器（输入 + 底部工具条 + 计数都在同一个圆角框内）
    '<div class="chat-input-area">' +
    '<div class="composer" id="composer">' +
    // ★v318.5 附件预览（图片 + 任意文件）放在输入框上方，芯片式
    '<div class="chat-img-preview" id="chatImgPreview" style="display:none">' +
    '<img id="chatImgThumb" alt="待发送图片">' +
    '<span class="cip-name" id="chatImgName"></span>' +
    '<button class="cip-remove" id="chatImgRemove" title="移除图片" aria-label="移除图片">' + svgIcon('close', 13) + '</button>' +
    '</div>' +
    '<div class="chat-files" id="chatFilesPreview" style="display:none"></div>' +
    '<textarea class="chat-input" id="chatInput" placeholder="发消息，或拖入文件…" title="Ctrl+Enter 发送 · Enter 换行" rows="1"></textarea>' +
    '<div class="composer-bar">' +
    '<div class="composer-left">' +
    '<button class="pill-btn is-on" id="thinkToggleBtn" type="button" aria-pressed="true" title="深度思考：思考进行中自动展开实时流；关闭后只保留折叠摘要">' + svgIcon('sparkle', 13) + '深度思考</button>' +
    '<button class="pill-btn" id="refToggleBtn" type="button" aria-pressed="false" title="资料优先：要求 AI 先引用已上传附件与角色卡世界书条目再回答（酒馆无联网搜索，不会假装联网）">' + svgIcon('globe', 13) + '资料优先</button>' +
    // ★v329.0 上下文圆形仪表：点击展开 token 明细和压缩操作，不使用弹窗
    '<span class="context-meter" id="contextMeter" title="上下文 token 使用量">' +
    '<button class="context-meter-trigger" id="contextMeterTrigger" type="button" aria-label="查看上下文 token 用量" aria-expanded="false">' +
    '<span class="cm-ring-wrap">' +
    '<svg class="context-meter-ring" id="cmRing" viewBox="0 0 20 20" aria-hidden="true"><circle class="cm-bg" cx="10" cy="10" r="7"></circle><circle class="cm-fill" id="cmFill" cx="10" cy="10" r="7" stroke-dasharray="43.98" stroke-dashoffset="43.98" transform="rotate(-90 10 10)"></circle></svg>' +
    '<span class="context-meter-label" id="cmLabel">0%</span>' +
    '</span>' +
    '</button>' +
    '<span class="context-meter-panel" id="cmPanel" role="dialog" aria-label="上下文 token 与压缩">' +
    '<div class="cmp-head"><span class="cmp-title">上下文用量</span><span class="cmp-live">实时估算</span></div>' +
    '<div class="cmp-token-main"><span id="cmTokenNow">0</span><span class="cmp-token-unit"> / <span id="cmTokenMax">128K</span> tokens</span></div>' +
    '<div class="cmp-status" id="cmStatus">上下文余量充足</div>' +
    '<div class="cmp-row"><span><span class="cmp-swatch" style="background:var(--accent)"></span>系统提示与卡片</span><span class="cmp-val" id="cmSystem">0T</span></div>' +
    '<div class="cmp-row"><span><span class="cmp-swatch" style="background:var(--sage-text)"></span>历史消息</span><span class="cmp-val" id="cmHistory">0T</span></div>' +
    '<div class="cmp-row"><span><span class="cmp-swatch" style="background:var(--amber)"></span>当前输入</span><span class="cmp-val" id="cmInput">0T</span></div>' +
    '<div class="cmp-row cmp-total"><span>总计 / 上限</span><span class="cmp-val" id="cmTotal">0T / 128K</span></div>' +
    '<button class="cmp-compact-btn" id="cmCompactBtn" type="button">' + svgIcon('scroll', 13) + ' <span>压缩对话</span></button>' +
    '<div class="cmp-compact-hint" id="cmCompactHint">压缩会保留完整聊天记录，只把较早内容整理成检查点。</div>' +
    '</span>' +
    '</span>' +
    '</div>' +
    '<div class="composer-right">' +
    // 旧的两个入口保留为隐藏按钮（绑定与解析逻辑不变），由 + 菜单代理点击
    '<button class="chat-img-btn" id="chatImgBtn" style="display:none" aria-hidden="true" tabindex="-1">' + svgIcon('image', 16) + '</button>' +
    '<button class="chat-img-btn chat-file-btn" id="chatFileBtn" style="display:none" aria-hidden="true" tabindex="-1">' + svgIcon('paperclip', 16) + '</button>' +
    '<button class="circle-btn" id="chatAttachBtn" type="button" title="添加附件（任意格式文件 / 图片）" aria-label="添加附件" aria-haspopup="menu" aria-expanded="false">' + svgIcon('plus', 18) + '</button>' +
    '<button class="chat-clear-input" id="clearInputBtn" type="button" title="清空输入" aria-label="清空输入">' + svgIcon('close', 13) + '</button>' +
    '<button class="btn-send" id="sendBtn" type="button" title="发送（Ctrl+Enter）" aria-label="发送">' +
    svgIcon('arrowUp', 18, 'send-icon') +
    svgIcon('spinner', 18, 'send-spinner ic-spin') +
    '</button>' +
    '</div>' +
    '<div class="attach-menu" id="attachMenu" role="menu" style="display:none">' +
    '<button class="attach-item" id="attachFileItem" type="button" role="menuitem">' + svgIcon('paperclip', 15) + '<span>上传文件</span><span class="ai-hint">任意格式</span></button>' +
    '<button class="attach-item" id="attachImgItem" type="button" role="menuitem">' + svgIcon('image', 15) + '<span>上传图片</span><span class="ai-hint">AI 视觉输入</span></button>' +
    '</div>' +
    '</div>' +
    '<div class="composer-drop" aria-hidden="true">' + svgIcon('paperclip', 16) + '<span>松开以添加文件</span></div>' +
    '</div>' +
    '</div>' +
    '</div>' +
    // ★3.1.47 加号底部面板骨架：真实控件由 _cwMigrateToPlusSheet 迁入（保留 id/事件）
    '<div class="cw-plus-sheet" id="cwPlusSheet" aria-hidden="true">' +
      '<div class="cw-sheet-mask" id="cwSheetMask"></div>' +
      '<div class="cw-sheet-panel" role="dialog" aria-label="更多操作">' +
        '<div class="cw-sheet-grab"></div>' +
        '<div class="cw-sheet-head"><span class="cw-sheet-title">更多操作</span>' +
          '<button type="button" class="cw-sheet-x" id="cwSheetClose" aria-label="关闭面板">' + svgIcon('close', 18) + '</button></div>' +
        '<div class="cw-sheet-body">' +
          '<div class="cw-sheet-status" id="cwSheetStatus"></div>' +
          '<div class="cw-sheet-group"><div class="cw-sheet-group-title">输入与附件</div>' +
            '<div class="cw-sheet-grid" id="cwSheetGridCore"></div></div>' +
          '<div class="cw-sheet-group"><div class="cw-sheet-group-title">Agent 与生成动作</div>' +
            '<div class="cw-sheet-grid cw-sheet-grid-actions" id="cwSheetGridAgent"></div></div>' +
          '<div class="cw-sheet-group"><div class="cw-sheet-group-title">卡片与发送</div>' +
            '<div class="cw-sheet-grid" id="cwSheetGridTop"></div></div>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="preview-panel">' +
    '<div class="preview-header">' +
    '<span class="pv-title">' + svgIcon('clipboard', 15) + ' 预览</span>' +
    // ★v3.1.26 导入/导出集中到预览头部：横箭头出入图标（左进右出），语义对齐酒馆
    '<div class="pv-header-actions">' +
    '<button class="pv-export" id="importCardJsonBtn" title="导入角色卡 JSON" aria-label="导入角色卡JSON">' + svgIcon('importArrow', 15) + '</button>' +
    '<button class="pv-export" id="exportCardJsonBtn" title="导出角色卡 JSON" aria-label="导出角色卡JSON">' + svgIcon('exportArrow', 15) + '</button>' +
    '<div class="pv-more-wrap">' +
    '<button class="pv-export" id="pvMoreBtn" aria-haspopup="true" aria-expanded="false" title="更多预览操作" aria-label="更多预览操作">' + svgIcon('list', 15) + '</button>' +
    '<div class="pv-more" id="pvMoreMenu" role="menu">' +
    '<button class="pv-more-item" id="toggleAllPreviewBtn" type="button">' + svgIcon('list', 14) + ' 全部展开 / 收起</button>' +
    '<button class="pv-more-item" id="refreshPreviewBtn" type="button">' + svgIcon('refresh', 14) + ' 刷新预览</button>' +
    '<button class="pv-more-item" id="importLogBtn" type="button">' + svgIcon('importArrow', 14) + ' 导入聊天记录</button>' +
    '<button class="pv-more-item" id="exportLogBtn" type="button">' + svgIcon('exportArrow', 14) + ' 导出聊天记录</button>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '<div class="preview-body" id="previewBody"></div>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '<div class="work-toast-layer" id="workToastLayer"></div>'
    );
  }



  // ★v240 欢迎页外壳：纯函数——给定依赖返回欢迎页 HTML（是否有存档由参数决定）
  export function buildWelcome(svgIcon, CARDER_VERSION, hasSavedData) {
    return (
    '<div class="app">' +
    '<div class="topbar">' +
    '<div class="topbar-left">' +
    '<h1>' + svgIcon('bolt', 18, 'topbar-ic') + ' 我的写卡器<span style="font-weight:700;color:var(--accent,#2a6fd1)">' + CARDER_VERSION + '</span><span style="font-weight:600;font-size:.72em;color:var(--muted);margin-left:8px;padding:1px 7px;border:1px solid var(--line);border-radius:999px;background:var(--surface-soft)">扩展 ' + _cwExtVersion() + '</span></h1>' +
    '</div>' +
    '<div class="topbar-right">' +
    '<button class="icon-btn" id="themeToggleBtn" aria-label="切换明暗主题" title="切换明暗主题">' + svgIcon('moon', 16) + ' 主题</button>' +
    '<button class="icon-btn" id="closeBtn" aria-label="关闭" title="关闭">' + svgIcon('close', 16) + ' 关闭</button>' +
    '</div>' +
    '</div>' +
    '<div class="welcome">' +
    '<h2>' + svgIcon('sparkle', 22, 'welcome-ic') + ' 开始一张新的角色卡</h2>' +
    '<p>说出你想要的世界、角色，或者一个界面。我会把它写成一张可以直接用的酒馆角色卡——世界观、世界书条目，开场白按需生成，需要时再加上 MVU 变量系统和前端界面。</p>' +
    // ★ 检测到存档时给出明确提示，避免用户误以为"点击图标 = 自动继续上次"
    (hasSavedData() ?
      '<div class="welcome-saved-note">' +
      '<b>有一段未完成的创作进度</b><br>' +
      '「开始创作」会清空旧进度重新开始；「恢复上次进度」会接着上次继续。' +
      '</div>' : '') +
    '<div class="welcome-features">' +
    '<div class="wf-item"><div class="wf-icon">' + svgIcon('chat', 18) + '</div><div class="wf-copy"><div class="wf-title">对话式创作</div><div class="wf-desc">用自然语言描述需求，自动拆解成步骤，一步步写完</div></div></div>' +
    '<div class="wf-item"><div class="wf-icon">' + svgIcon('sliders', 18) + '</div><div class="wf-copy"><div class="wf-title">MVU 变量系统</div><div class="wf-desc">变量结构、初始值、更新规则与状态栏，一次配齐</div></div></div>' +
    '<div class="wf-item"><div class="wf-icon">' + svgIcon('layers', 18) + '</div><div class="wf-copy"><div class="wf-title">前端界面</div><div class="wf-desc">正文美化、结构化数据面板，生成后即刻可预览</div></div></div>' +
    '<div class="wf-item"><div class="wf-icon">' + svgIcon('save', 18) + '</div><div class="wf-copy"><div class="wf-title">一键写入酒馆</div><div class="wf-desc">世界书、变量、正则、脚本自动装配进当前角色卡</div></div></div>' +
    '</div>' +
    '<button class="start-btn" id="startBtn" title="开始新卡（若有正在进行的内容会先二次确认）">' + svgIcon('play', 18) + ' 开始创作</button>' +
    '<div class="welcome-templates">' +
    '<span class="wt-label">或者从模板开始</span>' +
    '<button class="wt-chip" type="button" data-tpl="帮我写一个都市异能角色卡：主角在普通写字楼上班，夜里会觉醒一种代价高昂的能力，每次使用都会失去一段记忆。">都市异能</button>' +
    '<button class="wt-chip" type="button" data-tpl="帮我写一个雾港守夜人的角色卡：一座被雾包围的港城，守夜人负责在夜里点灯，让城市记得自己。">雾港守夜人</button>' +
    '<button class="wt-chip" type="button" data-tpl="帮我写一个校园日常角色卡：毕业前最后一个学期，四个朋友决定把没做过的事列成清单，一件件完成。">校园日常</button>' +
    '</div>' +
    '<div class="welcome-actions">' +
    '<button class="btn btn-ghost" id="importBtn">' + svgIcon('download', 15) + ' 导入现有卡</button>' +
    '<button class="btn btn-ghost" id="continueBtn" style="display:none">' + svgIcon('folderOpen', 15) + ' 恢复上次进度</button>' +
    '</div>' +
    '<p class="welcome-foot">内容保存在本地，随时可以在「工作区 → 导出角色卡 JSON」备份。</p>' +
    '</div>' +
    '</div>'
    );
  }

