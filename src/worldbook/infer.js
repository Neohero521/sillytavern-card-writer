import { ENTRY_TEMPLATES } from '../templates/entries.js';
export function getEntryTemplate(comment) {
    if (!comment) return null;
    // 1. 支持 [InitVar]xxx 前缀格式（MVU变量系统，兼容大小写）
    const commentLower = comment.toLowerCase();
    if (commentLower.indexOf('[initvar]') === 0) {
      return ENTRY_TEMPLATES['[InitVar]初始变量'];
    }
    // ★修复：第7条 <状态栏>占位符提醒 必须先于 <xxx> 前缀匹配判定——
    // 否则 "<状态栏>" 前缀会命中通用「状态栏」模板（constant=false 触发式），
    // 导致第7条丢失蓝灯(常驻)、被当成触发条目带上错误关键字、权重错乱。
    if (comment.indexOf('状态栏') >= 0 && (comment.indexOf('占位') >= 0 || comment.indexOf('提醒') >= 0)) {
      return ENTRY_TEMPLATES['<状态栏>占位符提醒'] || ENTRY_TEMPLATES['变量列表'];
    }
    // 2. 支持 <xxx> 前缀格式（标准条目）
    const m = comment.match(/^<([^>]+)>/);
    if (m) {
      const key = m[1];
      if (ENTRY_TEMPLATES[key]) return ENTRY_TEMPLATES[key];
      const fuzzyMatch = Object.keys(ENTRY_TEMPLATES).find(function(k) {
        return key.indexOf(k) >= 0 || k.indexOf(key) >= 0;
      });
      if (fuzzyMatch) return ENTRY_TEMPLATES[fuzzyMatch];
    }
    // 3. 支持 MVU 变量系统条目（无需前缀，直接匹配关键字）
    if (commentLower.indexOf('[mvu_update]') >= 0) {
      if (comment.indexOf('变量更新规则') >= 0) return ENTRY_TEMPLATES['变量更新规则'];
      if (comment.indexOf('变量输出格式强调') >= 0) return ENTRY_TEMPLATES['变量输出格式强调'];
      if (comment.indexOf('变量输出格式') >= 0) return ENTRY_TEMPLATES['变量输出格式'];
    }
    if (comment.indexOf('变量当前状态') >= 0 || comment.indexOf('变量列表') >= 0) return ENTRY_TEMPLATES['变量列表'];
    if (comment.indexOf('状态变量输出') >= 0) return ENTRY_TEMPLATES['状态变量输出'];
    // （第7条 <状态栏>占位符提醒 已在函数前部优先判定返回专用模板；此处无需重复）
    // 4. 通用匹配：遍历模板键找最长匹配
    const keys = Object.keys(ENTRY_TEMPLATES);
    let bestKey = null;
    let bestLen = 0;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (comment.indexOf(k) >= 0 && k.length > bestLen) {
        bestKey = k;
        bestLen = k.length;
      }
    }
    if (bestKey) return ENTRY_TEMPLATES[bestKey];
    return null;
  }



  // ===== 内容特征推断：AI 不显式写字段时，按 comment/content 语义智能补默认 =====
  // 优先级：AI 显式元信息 > 此推断 > 模板 > 通用兜底
  // ★松绑2.6：只做最基础的"位置建议"，不再强制 constant（comment 出现"角色"不必然常驻——用户可能想要"提到才展开"）
  // ===== 3.1.64：@D 注入深度推断（只有 position=4/at_depth 才有意义）=====
  // 酒馆 1.19.1 实测机制（world-info.js:5204 / script.js:4671 / script.js:5624-5675）：
  //   · 只有 position===atDepth(4) 的条目才读 depth；其余位置写了也不生效。
  //   · depth=0 → 插在聊天最后一条消息【之后】（离生成点最近、影响最强）
  //     depth=1 → 插在最后一条消息【之前】；depth=2 → 插在倒数第 2 条之前……越大越靠前越弱。
  //   · 同 depth + 同 role 的多条会合并成一条消息，order 决定合并顺序（小在前）。
  // 用户实况：以前新建条目 depth 一律兜底 4（=塞到 4 条消息之前），"当前状态"类条目离生成点太远。
  export function _inferAtDepth(comment, content) {
    const cmt = String(comment || '');
    const c = cmt + '\n' + String(content || '').slice(0, 600);
    // MVU 系统条目深度由模板强约束（变量列表 1 / 更新规则 0），推断不介入，交给模板
    if (/InitVar|初始变量|变量列表|变量当前状态|更新规则|输出格式|占位符提醒|状态栏|变量更新/.test(cmt)) return null;
    // 远期信息：靠前放置，不抢当前回合注意力
    if (/伏笔|回忆|往事|旧事|童年|多年前|预言|秘辛|传说|远期/.test(c)) return 5;
    // 强时效：贴到生成点
    if (/紧急|正在|刚刚|本轮|此刻|马上|立即|实时/.test(c)) return 1;
    // 当前状态/剧情进度/任务/场景：近期层
    if (/当前|现状|进度|任务|场景|在场|剧情/.test(c)) return 2;
    return 4;
  }

export function inferEntryConfig(comment, content) {
    const cfg = {};
    const cmt = String(comment || '');
    const body = String(content || '');
    const c = cmt + '\n' + body.slice(0, 800);

    // 概率类（AI 很少自己写，保留）
    if (/极低概率|千分之一|百万分之一|几乎不可能/.test(c)) {
      cfg.probability = 5; cfg.useProbability = true;
    } else if (/低概率|小概率|稀有|偶尔|万里挑一|极少数|罕见/.test(c)) {
      cfg.probability = 20; cfg.useProbability = true;
    } else if (/中概率|有时|时常|偶尔会/.test(c)) {
      cfg.probability = 50; cfg.useProbability = true;
    }

    const stickyM = c.match(/持续\s*(\d+)\s*(?:楼|条|轮)/);
    if (stickyM) cfg.sticky = parseInt(stickyM[1], 10);
    const cdM = c.match(/冷却\s*(\d+)/);
    if (cdM) cfg.cooldown = parseInt(cdM[1], 10);
    const delayM = c.match(/延迟\s*(\d+)/);
    if (delayM) cfg.delay = parseInt(delayM[1], 10);

    // 位置建议（不强制 constant；position 只分 0/1/4 三档基础建议，其余交给模板兜底）
    if (/世界观|世界设定|总纲|meta规则/.test(cmt)) {
      cfg.position = 0;
      cfg.order = cfg.order || 80;
    } else if (/人物|角色|主角|NPC|势力|地点/.test(cmt)) {
      cfg.position = 1;
      cfg.order = cfg.order || 100;
    } else if (/当前|剧情|进度|任务|此刻|实时|本轮/.test(cmt)) {
      cfg.position = 4;
      cfg.order = cfg.order || 150;
    } else {
      cfg.position = 0;
      cfg.order = cfg.order || 100;
    }

    // 示例/作者注/出口（保留精确位置，防止落错大区）
    if (/示例|对话示例|示范|sample|开场范例/.test(cmt)) {
      cfg.position = 5;
      cfg.order = cfg.order || 100;
    }
    if (/作者注|旁白|meta|注记/.test(cmt)) {
      cfg.position = 2;
      cfg.order = cfg.order || 100;
    }
    if (/出口|outlet|注入点/.test(cmt)) {
      cfg.position = 7;
      cfg.order = cfg.order || 100;
    }

    // ★常驻智能推断（用户诉求"条目不要都不是常驻，要智能分配"）：
    //   重要系统条目/世界观底层规则/人设总纲即使 AI 漏写 constant 也推断为常驻；
    //   具体触发型条目（人物/NPC/地点/事件/示例）推断为随词触发
    if (/InitVar|初始变量|更新规则|输出格式|变量当前状态|变量列表|占位符提醒|状态栏|变量更新/.test(cmt)) {
      cfg.constant = true;
    } else if (/世界观|世界设定|总纲|底层规则|基础设定|核心设定|人设|角色设定|背景故事|重要规则|必须遵守|始终生效|不可违反/.test(c)) {
      cfg.constant = true;
    } else if (/随词触发|触发词|偶尔|随机|特定场景|NPC|对话|示例|道具|事件|地点|场景/.test(c)) {
      cfg.constant = false;
    }
    // 3.1.64：@D 深度推断——仅 position=4（at_depth）需要，按语义给 1/2/4/5，
    //   避免"所有条目一律 depth=4"（用户实况：写条目深度固定，改一次又被打回 4）
    if (cfg.position === 4 && cfg.depth == null) {
      const _d = _inferAtDepth(cmt, body);
      if (_d != null) cfg.depth = _d;
    }
    return cfg;
  }



  // ===== 条目 enabled 统一判定（预览/导出/写酒馆三端共用）=====
  // ★修复（用户实况）：[InitVar]初始变量等 MVU 规范条目要求 enabled=false，但外部导入/旧卡
  //   的条目常缺 enabled 字段——预览端(undefined→true)显示"启用"、导出 JSON 缺键、写入酒馆
  //   也会被写成启用，三端互相矛盾。统一规则：条目自身显式值优先；未显式时应用模板配置
  //   （ENTRY_TEMPLATES 对 InitVar/格式强调 等规范条目声明了 enabled=false）；
  //   其余普通条目保持默认启用，与原行为一致。
  export function _effectiveEntryEnabled(comment, entry) {
    if (entry && entry.enabled !== undefined && entry.enabled !== null) return entry.enabled;
    try {
      const _tmpl = getEntryTemplate(String(comment == null ? '' : comment));
      if (_tmpl && _tmpl.enabled !== undefined && _tmpl.enabled !== null) return _tmpl.enabled;
    } catch (_e) {}
    return true;
  }

