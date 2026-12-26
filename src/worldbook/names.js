


  // ===== EJS 阶段条目判定：禁用、纯文本（无 EJS 分隔符）、命名含 _阶段NN_ =====
  // ★P1-2：mergePartial/applyOps 两处 keys 派生共用（阶段条目由控制器 getwi 加载，不应派生触发词）
  export function _isEjsStageEntry(comment, content) {
    return /_阶段[0-9一二三四五六七八九十百]+_/.test(String(comment || '')) && String(content || '').indexOf('<%') < 0;
  }



  // ===== 剥去字符串最外层装饰括号（⟦⟧【】「」等，最多2层）=====
  // 顶层共享工具：_deriveEntryKeys 与 mergePartial 内的 normKey 共用（原先只在 mergePartial 内有局部定义，
  // 导致 _deriveEntryKeys 引用未定义函数而静默抛错，触发词自动派生全链路失效）
  export function _stripOuterBrackets(s) {
    if (!s) return '';
    let r = String(s).trim();
    for (let iter = 0; iter < 2; iter++) {
      const pairs = [
        ['⟦', '⟧'],
        ['【', '】'],
        ['「', '」'],
        ['『', '』'],
        ['［', '］'],
        ['《', '》'],
        ['〈', '〉'],
        ['(', ')'],
        ['[', ']'],
        ['{', '}']
      ];
      let matched = false;
      for (let pi = 0; pi < pairs.length; pi++) {
        const L = pairs[pi][0],
          R = pairs[pi][1];
        if (r.length >= 4 && r.charAt(0) === L && r.charAt(r.length - 1) === R) {
          r = r.slice(1, -1).trim();
          matched = true;
          break;
        }
      }
      if (!matched) break;
    }
    return r;
  }



  // ===== 条目 comment 核心名提取：剥装饰括号 + 剥 [xxx]/<xxx> 前缀（可多层）=====
  // 用于判定 comment 是否为某个 MVU 系统条目"本体"，避免宽泛子串误伤普通条目
  // （如 <自定义条目>变量当前状态使用说明 的核心名是"变量当前状态使用说明"，不等于"变量当前状态"，不应被规范化）
  export function _entryCommentCore(comment) {
    if (!comment) return '';
    let c = _stripOuterBrackets(String(comment)).trim();
    let prev = null;
    while (prev !== c) {
      prev = c;
      c = c.replace(/^\[[^\]]*\]\s*/, '').replace(/^<[^>]*>\s*/, '').trim();
    }
    return c;
  }



  // ===== 判定是否为 [InitVar] 初始变量条目（大小写不敏感）=====
  // ★v222 Fix-9：MVU 系统条目 comment 归一化——AI 高频自创前缀（⟦MVU·更新规则⟧ / 【MVU·输出格式】 /
  //   [MVU]变量列表 / MVU·占位提醒 等），导致 getEntryTemplate / _isNewMvuSys / 内容规范化 / 进度检查
  //   全部认不出、模板 meta 兜底失效、条目 meta 错乱落盘。这里把命中已知类型词的 comment 重写为标准名；
  //   普通条目（含"输出格式使用说明"等自定义名）不受影响（须命中完整类型词才重写）。
  export function normalizeMvuEntryComment(comment) {
    if (!comment) return comment;
    const raw = String(comment);
    let c = _stripOuterBrackets(raw).trim();
    if (!c) return comment;
    // 已是标准名（精确匹配）→ 直接返回
    if (c === '[InitVar]初始变量' || c === '初始变量' || c === '[mvu_update]变量更新规则' || c === '变量更新规则' ||
      c === '变量列表' || c === '变量当前状态' || c === '[mvu_update]变量输出格式' || c === '变量输出格式' ||
      c === '[mvu_update]变量输出格式强调' || c === '变量输出格式强调' || c === '<状态栏>占位符提醒' ||
      c === '<状态栏>占位提醒' || c === '状态栏占位符提醒' || c === '状态栏占位提醒') {
      return _mapMvuStandardName(c);
    }
    const low = c.toLowerCase();
    // 剥常见自创前缀再判断（⟦⟧ 已由 _stripOuterBrackets 处理；这里处理 [MVU]/MVU·/MVU_ 等）
    let core = c;
    core = core.replace(/^\[mvu\]/i, '').replace(/^mvu[·_:-]\s*/i, '').replace(/^mvU[·_:-]\s*/i, '').trim();
    if (core !== c && core) c = core;
    const low2 = c.toLowerCase();
    // 按完整类型词命中（避免"输出格式使用说明"被误伤——需核心名整体含类型词且没有更长的类型词冲突）
    if (low2.indexOf('[initvar]') >= 0 || low2.indexOf('initvar') >= 0 || c.indexOf('初始变量') >= 0) return '[InitVar]初始变量';
    if (low2.indexOf('变量输出格式强调') >= 0 || c.indexOf('格式强调') >= 0) return '[mvu_update]变量输出格式强调';
    if (low2.indexOf('变量输出格式') >= 0 || c.indexOf('输出格式') >= 0) return '[mvu_update]变量输出格式';
    if (low2.indexOf('变量更新规则') >= 0 || (c.indexOf('更新规则') >= 0 && low2.indexOf('输出') < 0 && low2.indexOf('强调') < 0)) return '[mvu_update]变量更新规则';
    if (low2.indexOf('变量当前状态') >= 0 || low2.indexOf('变量列表') >= 0) return '变量列表';
    if ((c.indexOf('占位') >= 0) || (low2.indexOf('状态栏') >= 0 && c.indexOf('提醒') >= 0)) return '<状态栏>占位符提醒';
    return comment;
  }

export function _mapMvuStandardName(c) {
    if (c === '[InitVar]初始变量' || c === '初始变量') return '[InitVar]初始变量';
    if (c === '[mvu_update]变量更新规则' || c === '变量更新规则') return '[mvu_update]变量更新规则';
    if (c === '变量列表' || c === '变量当前状态') return '变量列表';
    if (c === '[mvu_update]变量输出格式' || c === '变量输出格式') return '[mvu_update]变量输出格式';
    if (c === '[mvu_update]变量输出格式强调' || c === '变量输出格式强调') return '[mvu_update]变量输出格式强调';
    return '<状态栏>占位符提醒';
  }



  // ===== 判定是否为 [InitVar] 初始变量条目（大小写不敏感）=====
  export function _isInitVarComment(comment, content) {
    const c = String(comment || '');
    if (/^\s*\[initvar\]/i.test(c)) return true;
    const core = _entryCommentCore(c);
    if (core === '初始变量') return true;
    return core.indexOf('初始变量') === 0 && typeof content === 'string' && content.indexOf('stat_data') >= 0;
  }



  // ===== 判定是否为"变量当前状态"MVU条目 =====
  // ⚠️ 原先多处写成 comment 同时含"变量当前状态"和"format_message_variable"才识别——
  // 但 comment 本身就是"变量当前状态"，永远不含 format_message_variable，导致该条目在
  // 角色卡Tab过滤/MVU Tab收集/解析拦截三处全部漏网（隔离失效+重复建条）
  export function _isVarListEntry(comment, content) {
    const c = String(comment || '');
    if ((_entryCommentCore(c) === '变量当前状态' || _entryCommentCore(c) === '变量列表')) return true;
    if (c.indexOf('变量当前状态') >= 0 || c.indexOf('变量列表') >= 0) {
      const ct = String(content || '');
      // ★修复 P0-1：支持选择性展示写法，路径后可以是 "."（stat_data.白娅.依存度）或 "}"（stat_data）
      // 原正则 /\{\{format_message_variable::stat_data\}\}/ 强制宏后紧跟 }}，
      // 导致拆分条目（{{format_message_variable::stat_data.白娅.依存度}}）被漏判；
      // 改为前缀匹配：只要含 "{{format_message_variable::stat_data" 即视为变量列表
      if (ct.indexOf('{{format_message_variable::stat_data') >= 0) return true;
    }
    return false;
  }



  // ===== 🔑 自动派生触发词（写卡器兜底防线 · 对齐 StageDog 绿灯/向量化/蓝灯策略）=====
  // 仅当 keys 为空时才派生；蓝灯(constant=true)与向量化(vectorized=true)保持空不变
  // ⚠️性能：触发词停用词表提为模块级常量（_deriveEntryKeys 对每条条目调用，避免反复创建对象）
  export const _DERIVE_STOP_WORDS = {
    '的': 1,
    '是': 1,
    '有': 1,
    '我': 1,
    '你': 1,
    '他': 1,
    '她': 1,
    '它': 1,
    '在': 1,
    '和': 1,
    '了': 1,
    '与': 1,
    '及': 1,
    '个': 1,
    '相关': 1,
    '条目': 1,
    '内容': 1,
    '设定': 1
    // ★松绑2.2：只保留纯虚词 + comment 无信息量词。删除全部降权词（背景/机制/规则/系统/状态/类型/模式/玩法/流程）
    //   ——这些是实义词，用户可能真的想用"规则/系统"做触发词；_degraded 兜底逻辑已同步删除。
  };

