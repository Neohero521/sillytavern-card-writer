import { AGENT_LOOP_MAX_STEPS, _looksLikeEntityName, _splitStepIfCompound } from './steps.js';

  // --- HTML 转义（防注入）---
  export function _escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }


  // ========== 操作块计时/数量上限（harness timeout-policy：清晰错误而非挂死）==========
  export const _H_OP_TIME_LIMIT_MS = 8000;

  // 单个操作块执行超时阈值（防御性，同步操作极难触发）
  export const _H_OP_COUNT_LIMIT = 60;

      // 单次回复操作块数量上限（防止超大批量卡死会话）

  // ★v194 步骤断言解析（验证器语义化）：从步骤描述提取结构化预期——数量/名单/字段值/HTML内容片段
  //   供 _verifyStepOutcome 逐条校验："生成3个NPC（白娅/林月/苏晚）"→ count:3 + names:[白娅,林月,苏晚]
  // ★v301 同义/变体词表（names 断言宽松命中）：步骤描述里的主题短语（"大院布局"/"收养动机留白"）
  //   与 AI 正文措辞（"格局"/"缘由不明"）常不同，字面匹配永远判缺 → 死循环重复生成。子词命中失败时
  //   查本表，正文出现任一同义词即算覆盖。仅用于"小节主题"类期望词；真实实体名（林小满/白娅）不在表内，
  //   不受影响。
  export const _NAME_SYN = {
    '布局': ['格局', '结构', '分布', '构造', '平面'],
    '结构': ['格局', '布局', '组成', '构成'],
    '日常': ['起居', '作息', '生活', '日程', '平日'],
    '生活': ['起居', '日子', '日常', '作息'],
    '大院': ['院子', '后院', '院内', '栖梧院', '宅院', '府上'],
    '规则': ['规矩', '规定', '守则', '制度'],
    '规矩': ['规则', '规定', '守则'],
    '机制': ['规则', '流程', '系统', '玩法', '运作'],
    '留白': ['缘由', '动机', '不明', '不写', '留待', '不说', '未知', '悬念'],
    '动机': ['缘由', '原因', '为什么', '目的', '留白'],
    '分岔': ['去向', '留下', '走', '选择', '出路', '岔口', '转折'],
    '去向': ['分岔', '出路', '未来', '结果'],
    '身份': ['姓名', '身世', '来历', '出身'],
    '生意': ['商号', '买卖', '账', '铺面', '经营'],
    '收养': ['养', '收留', '领养', '孤儿'],
    '成长': ['长大', '年龄', '年岁'],
    '关系': ['交情', '来往', '相处'],
    '性格': ['性情', '脾气', '性子'],
    '外貌': ['长相', '容貌', '模样', '衣着'],
    '背景': ['身世', '来历', '出身', '家世'],
    '地点': ['位置', '场所', '去处'],
    '秘密': ['隐秘', '忌讳', '不可告人', '隐藏'],
    '目标': ['志向', '愿望', '追求', '目的'],
    '冲突': ['矛盾', '争执', '恩怨'],
    '能力': ['本事', '技能', '技艺', '擅长'],
    '弱点': ['软肋', '短处', '短板'],
    '门派': ['宗门', '帮派', '势力', '组织'],
    '称呼': ['称谓', '叫法', '别称']
  };

export function _parseStepAssertions(desc) {
    const asserts = [];
    const d = String(desc || '');
    // 1) 数量断言："生成3个"/"加两条"/"补2-3条"（阿拉伯数字 + 中文数字一二三…十）
    const CN_NUM = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
    const cntM = d.match(/(?:生成|新增|添加|加|补|创建|写)\s*(\d+)(?:\s*[-~至]\s*(\d+))?\s*(?:个|条|张|份|名|位|条|步)/);
    if (cntM) {
      asserts.push({ type: 'count', min: +cntM[1], max: cntM[2] ? +cntM[2] : +cntM[1] });
    } else {
      const cntCn = d.match(new RegExp('(?:生成|新增|添加|加|补|创建|写)\\s*([' + Object.keys(CN_NUM).join('') + '])(?:\\s*[-~至]\\s*[' + Object.keys(CN_NUM).join('') + '])?\\s*(?:个|条|张|份|名|位|步)'));
      if (cntCn && CN_NUM[cntCn[1]]) asserts.push({ type: 'count', min: CN_NUM[cntCn[1]], max: CN_NUM[cntCn[1]] });
    }
    // 2) 名单断言（★v194.3 收紧——实测垃圾名断言风暴修复）：
    //    · 括号名单必须是纯顿号/斜杠名单（含逗号=描述从句不是名单："（常驻，写清两室一厅布局…）"）
    //    · 引号/书名号名单支持【】（AI 计划惯用"新增条目【公寓格局】"）
    //    · 所有名字过实体名卫生检查（_looksLikeEntityName），垃圾名直接剔除
    let names = null;
    const pn = d.match(/[（(]([^（）()]{2,60})[)）]/);
    if (pn && pn[1].indexOf('，') < 0 && pn[1].indexOf(',') < 0 && /[、\/]/.test(pn[1])) names = pn[1].split(/\s*[、\/]\s*/);
    if (!names) {
      // ★修复：引号名单不要求含分隔符——「白娅」单名也是断言（拆分后步骤形如 生成「白娅」）
      const qn = d.match(/[「『"【]([^」』"】]{2,40})[」』"】]/);
      if (qn) names = qn[1].split(/\s*[、\/]\s*/);
    }
    if (!names) {
      // ★懒惰量词 + ★v194.3 卫生过滤 + ★边界前瞻：防"苏晚的背景设定"被整段当人名 / 动词短语混进名单 /
      //   末位名字被懒惰量词截断成2字（"门帘窗位置"→"门帘"）——前瞻强制名单终止于边界（空白/标点/的/句尾）
      const ln = d.match(/(?:生成|新增|添加|创建|写)\s*([\u4e00-\u9fa5A-Za-z0-9_]{2,8}?(?:\s*[、\/，,]\s*[\u4e00-\u9fa5A-Za-z0-9_]{2,8}?){1,})(?=[\s，,。；;）)的]|$)/);
      if (ln) names = ln[1].split(/\s*[、\/，,]\s*/);
    }
    if (names) {
      const list = names.map(function(x) { return x.trim(); }).filter(_looksLikeEntityName);
      if (list.length >= 1) asserts.push({ type: 'names', list: list });   // 单名也断言（"生成「白娅」"/"回改【室友档案】"）
    }
    // 3) 字段断言："把 name 改成「X」" / "名字改为Y"（★只认 cardData 真实顶层字段——comment 是条目级、
    //    title 不是卡字段，写进白名单会拿 undefined 比对 → 假失败）
    const fieldM = d.match(/(?:把|将|改)?\s*['"]?(name|description|first_mes|personality|scenario)['"]?\s*(?:改成|改为|设为|变成|设成)\s*[「『"']?([^「』"'，。;\n]+)/i);
    if (fieldM) asserts.push({ type: 'field', field: fieldM[1].toLowerCase(), expect: fieldM[2].trim().replace(/[」』"']+\s*$/, '') });
    // 4) HTML内容断言："标题改成X" / "按钮改为Y" / "加上Z"（校验变更正则的 replaceString 含该片段）
    const htmlM = d.match(/(?:标题|按钮|标签|文字|文案|占位符|图标)\s*(?:改成|改为|设为|换成|加上|补上|添加)\s*[「『"']?([^」』"'，。;\n]{1,40})/);
    if (htmlM) asserts.push({ type: 'htmlContent', expect: htmlM[1].trim().replace(/[」』"']+\s*$/, '') });
    return asserts;
  }



  // ===== 解析AI输出的计划块 <agent_plan>...</agent_plan>（Agent Loop 入口协议）=====
  // minSteps（可选，默认2）：最小步骤数门槛——初始计划≥2步才触发循环；动态重规划传1（剩余工作可能只有一件）
  // 返回 { goal, steps:[{desc,done}], createdAt, stepRuns } 或 null
  export function parseAgentPlan(text, minSteps) {
    if (!text) return null;
    const m = String(text).match(/<agent_plan>([\s\S]*?)<\/agent_plan>/i);
    if (!m) return null;
    const body = m[1] || '';
    const goalMatch = body.match(/目标[：:]\s*([^\n]+)/);
    const goal = goalMatch ? goalMatch[1].trim() : 'Agent创作计划';
    const steps = [];
    body.split(/\r?\n/).forEach(function(line) {
      const l = line.trim();
      if (!l) return;
      // 步骤行：1. / 1、/ 1) / 1）等开头，或 - / • / • 列表符（兼容全角标点）
      const sm =
        l.match(/^\*{0,2}\s*(\d+)\s*[\.、．)）:：]\s*(.+?)\s*\*{0,2}$/) ||
        l.match(/^\*{0,2}\s*[（(]\s*(\d+)\s*[)）]\s*(.+?)\s*\*{0,2}$/) ||
        l.match(/^[-•▪◦·]\s*(.+)$/) ||
        l.match(/^(?:第\s*)?(\d+)\s*步[：:]\s*(.+)$/) ||
        l.match(/^Step\s*(\d+)\s*[：:]\s*(.+)$/i) ||
        l.match(/^[①②③④⑤⑥⑦⑧⑨⑩]\s*(.+)$/);
      if (sm) {
        const desc = (sm[2] || sm[1] || '').trim().replace(/[*`]+/g, '');  // ★v218修复：只剥 * 和 `，保留下划线（mes_example/first_mes 等字段名下划线有意义，剥掉会导致 isMesExampleStep 匹配失败→names断言豁免失效→3连败误跳过）
        if (desc && desc.length > 1) steps.push({ desc: desc, done: false, dependsOn: [] });
      }
    });
    // 解析依赖：支持 "（依赖 1,3）" / "(需要:1,3)" / "[depends:1,3]" 写法
    steps.forEach(function(s) {
      const depMatch = s.desc.match(/[（(\[]\s*(?:依赖|需要|depends?)\s*[:：]?\s*([0-9,，、\s]+)\s*[)）\]]/i);
      if (depMatch) {
        s.dependsOn = depMatch[1].split(/[,，、\s]+/)
          .map(function(x) { return parseInt(x, 10) - 1; })
          .filter(function(n) { return n >= 0 && n < steps.length && n !== steps.indexOf(s); });
        s.desc = s.desc.replace(depMatch[0], '').trim();
      }
    });
    // ★v194 复合步骤拆分（依赖解析后、门槛判断前）："生成白娅、林月、苏晚"→3步；拆分后步骤数变多，minSteps 按原数判定
    const _preSplitCount = steps.length;
    const _splitSteps = _splitStepIfCompound(steps);
    if (_splitSteps !== steps && _splitSteps.length !== steps.length) {
      steps.length = 0;
      _splitSteps.forEach(function(x) { steps.push(x); });
    }
    const _minNeed = (typeof minSteps === 'number') ? minSteps : 2;
    if (_preSplitCount < _minNeed) return null; // 初始计划少于2步不触发循环；重规划由调用方放宽门槛（按拆分前数量判定，防拆分把1步变2步意外触发）
    if (steps.length > AGENT_LOOP_MAX_STEPS) steps.length = AGENT_LOOP_MAX_STEPS; // 超长计划截断
    // ⚠️步骤粒度启发式校验：拒绝明显过大的步骤描述，避免"生成完整角色卡"这类单步吃掉整个卡
    // ★修复#5：只保留最极端的整体生成信号——移除"整个世界/整体世界观/整体设定/全部设定"等会误伤正常"生成世界观"一步的词
    const _VAGUE_STEP_RE = /(一次性生成|全量生成|全面生成|一次搞定|一并生成完整|全部内容一起做|一次生成全部|全部生成|完整卡)/;   // ★P2-16：删"完整角色卡/整张卡"——用户可能就是想要完整的
    const _vagueSteps = steps.filter(function(s) { return _VAGUE_STEP_RE.test(s.desc); });
    const _base = { goal: goal, steps: steps, createdAt: Date.now(), stepRuns: 0 };
    if (_vagueSteps.length > 0) {
      _base._vague = true;
      _base._vagueSteps = _vagueSteps.map(function(s) { return s.desc; });
    }
    return _base;
  }



  // ===== 从 AI 报告文本兜底构造 Agent 计划（AI 忘输出 <agent_plan> 时保底）=====
  // 触发场景：AI 输出了"生成计划报告"但没输出 <agent_plan> 标签
  // 返回 { goal, steps:[{desc,done}], createdAt, stepRuns } 或 null
  export function buildPlanFromReportText(text) {
    if (!text) return null;
    const t = String(text);
    // 放宽触发：任何"报告特征"词命中即可
    if (!/(我理解你想要|新增条目|拟新增|会新增|打算加|准备加|条目清单|生成计划|execution plan)/.test(t)) return null;   // ★P2-2：去掉"计划/清单/优先/要做/必做"等日常高频词，只在 AI 明确输出条目清单/生成计划类措辞时触发
    // ★松绑2.8：段头词扩到 12 个，且不强制标记 emoji（原版要求 ## 或 emoji 开头才结束，AI 用 "**修改内容**" 就走不到）
    const sectionRe = /(?:新增条目|打算[加做]|准备[加做]|拟新增|会新增|条目清单|要做|计划|清单)[^\n]*\n([\s\S]*?)(?=\n\s*(?:##|---|✏️|🔧|🎯|🌍|📌|📋|🎬|以上|修改内容|优先级)|$)/i;
    const sm = t.match(sectionRe);
    if (!sm || !sm[1]) return null;
    const lines = sm[1].split(/\n/);
    const steps = [];
    lines.forEach(function(line) {
      const l = line.replace(/^\s*(?:\d+\s*[\.、．)）]|[-*•▪◦·◆■])\s*/, '').replace(/[*_`【】]/g, '').trim();
      if (l.length < 3 || l.length > 200) return;
      if (/^(以上|如下|清单|以下|说明|注意|总计|合计)/.test(l)) return;
      steps.push({ desc: l.slice(0, 80), done: false, dependsOn: [] });
    });
    if (steps.length < 1) return null;
    if (steps.length > 12) steps.length = 12;
    // ★v194 复查补充：报告兜底计划同样过复合拆分（与 <agent_plan> 路径一致——
    //   否则 AI 报告里"生成白娅、林月"绕过原子化，门禁语义断言失去拆分前提）
    const _rpSplit = _splitStepIfCompound(steps);
    if (_rpSplit.length > steps.length) {
      steps.length = 0;
      _rpSplit.forEach(function(x) { steps.push(x); });
    }
    return {
      goal: '按报告执行',
      steps: steps,
      createdAt: Date.now(),
      stepRuns: 0,
      _fromReport: true
    };
  }



  // ============================================================================
  // 全局调参常量（唯一事实源）：阈值/超时/防抖统一在此，禁止再散落魔法数字
  // ============================================================================
  export const CONFIG = Object.freeze({
    // —— 定时器 / 防抖（毫秒）——
    IFRAME_LOAD_TIMEOUT_MS: 4000,   // iframe 加载超时
    PREVIEW_DEBOUNCE_MS: 250,       // 预览面板刷新防抖（全量重建DOM，批量操作时合并渲染，降低卡顿）
    INPUT_TOKEN_DEBOUNCE_MS: 150,   // 输入框 token 估算防抖（字数显示仍即时）
    CTX_BAR_DEBOUNCE_MS: 0,         // 上下文操作条合并刷新（0=下一个事件循环即执行，保持即时）
    RESIZE_THROTTLE_MS: 100,        // 视口 resize 节流
    // —— 条目匹配引擎（findEntryMatch）——
    MATCH_SUFFIX_SIM: 0.72,         // 同前缀唯一条目：后缀名「编辑距离+前缀+字符集」混合相似度阈值（★#7：0.60→0.72，避免"林月/林月如"被合并）
    MATCH_CONTENT_SIM: 0.55,        // 同前缀多条目：正文 bigram Dice 相似度阈值（★#7：0.45→0.55）
    MATCH_CONTENT_MIN_LEN: 20,      // 正文参与相似度匹配的最小长度
    MATCH_CONTENT_HEAD: 300,        // 正文比较仅取前 N 字符（控 CPU；中文按字符计）
    // —— 文本 / UI ——
    AI_ERROR_PREVIEW_CHARS: 300,    // AI 解析失败时回显的原文片段长度
    DERIVE_KEYWORD_HEAD_CHARS: 100, // 触发词派生：仅扫描正文前 N 字（★P2-16：300→100，减少正文描述词污染）
    DERIVE_KEYWORD_MAX: 8           // 触发词派生：候选词数量上限（★松绑2.3：5→8，既不过度也不吝啬）
  });

