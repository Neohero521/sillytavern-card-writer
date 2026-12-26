import { logWarn } from '../core/toast.js';
import { CONFIG } from '../harness/parse.js';
import { getEntryTemplate } from './infer.js';
import { _DERIVE_STOP_WORDS, _entryCommentCore, _stripOuterBrackets } from './names.js';
export function _deriveEntryKeys(comment, tmpl, content) {
    if (!comment) return [];
    const template = tmpl || getEntryTemplate(comment);
    const isConst = template && template.constant === true;
    if (isConst) return []; // 蓝灯：constant常驻，保持空
    const stripped = _stripOuterBrackets(comment); // 先剥最外层装饰（⟦⟧【】等）
    const m = stripped.match(/^<([^>]+)>\s*([\s\S]*)$/); // <标签>名字后缀 → 取名字部分
    const prefix = m ? m[1] : '';
    const namePart = (m ? m[2] : stripped).trim();
    // 中文字符片段（2字以上，过滤<标签>、通用停用词）作为触发词种子
    const stopSet = _DERIVE_STOP_WORDS;
    const candidates = [];
    // 1) 先提取 名字后缀中"·中文点号"切分出的多段，作为多维度命名（如 白娅·人际关系 → 白娅/人际关系）
    if (namePart) {
      namePart.split(/[·\/,，、\-\\]+/).forEach(function(seg) {
        const s = seg.trim();
        if (!s) return;
        if (/[\u4e00-\u9fa5A-Za-z0-9]{2,}/.test(s)) {
          if (!stopSet[s]) candidates.push(s);
        }
      });
    }
    // 2) 再从 content 前 N 字中抽取中文词组（2-6字）+ 典型实体特征词，去重追加
    const headContent = (content || '').slice(0, CONFIG.DERIVE_KEYWORD_HEAD_CHARS);
    try {
      const re = /[\u4e00-\u9fa5]{2,6}|[A-Za-z][A-Za-z0-9_]{1,15}/g;
      let mm;
      while ((mm = re.exec(headContent)) !== null) {
        const w = mm[0];
        if (stopSet[w]) continue;
        if (/^(姓名|身份|外貌|性格|背景|关系|人际关系|物品|地点|时间|年龄|特征|爱好|特长|家庭|称呼|位置|心情|智慧|魅力|体质|状态|好感度|好感|当前|内容|说明|描述|定义|介绍|概要|摘要|标签|以上|例如|比如|如果|因为|所以|但是|并且|或者|不是|还是|这是|一个|一种|一类|一下|一些|一起)$/.test(w)) continue;
        if (candidates.indexOf(w) < 0) candidates.push(w);
        if (candidates.length >= CONFIG.DERIVE_KEYWORD_MAX) break;
      }
    } catch (e) { logWarn("_deriveEntryKeys", e); }
    if (candidates.length < 1 && namePart) candidates.push(namePart);
    // 去重 + 限制数量（★松绑2.3：上限=CONFIG.DERIVE_KEYWORD_MAX=8）
    const uniq = [];
    for (let ci = 0; ci < candidates.length; ci++) {
      const c = String(candidates[ci]).trim();
      if (!c || c.length < 1 || c.length > 24) continue;
      if (uniq.indexOf(c) < 0) uniq.push(c);
      if (uniq.length >= CONFIG.DERIVE_KEYWORD_MAX) break;
    }
    return uniq;
  }



  // ===== 🧹 清洗 MVU 条目 content 中混入的条目配置字段（缩进感知版极简 YAML 解析）=====
  // AI 生成 [InitVar] 等 MVU 条目时，有时把整个条目当 YAML 对象输出，
  // 导致 content 正文里出现 enabled: false / content: | / comment: xxx 等配置字段。
  // 本函数只解析「缩进层级 + 根键值对 + 块字符串」三类语法，不依赖固定行号：
  //   · 识别根级（缩进0）content: | / > 块字符串，按块缩进反缩进提取正文，遇同级键即结束
  //   · content: 行内值直接采用
  //   · 其余根级配置字段（含其子缩进块/列表）整体剔除
  // 仅对 MVU 变量条目生效，其他条目原样返回；清洗结果为空时保留原文防数据丢失。
  export function _stripEntryConfigFromContent(comment, content) {
    if (!content || typeof content !== 'string') return content;
    const c = (comment || '').toLowerCase();
    const isMvu = c.indexOf('[initvar]') >= 0 || c.indexOf('[mvu]') >= 0 || c.indexOf('变量当前状态') >= 0 || c.indexOf('变量列表') >= 0 ||
      c.indexOf('变量更新规则') >= 0 || c.indexOf('变量输出格式') >= 0 ||
      c.indexOf('mvu_update') >= 0 || c.indexOf('状态变量输出') >= 0;
    if (!isMvu) return content;

    const lines = content.split(/\r?\n/);
    // 条目配置字段名（ST 世界书条目原生参数，不会作为 MVU 正文的业务键）
    const CONFIG_KEYS = {
      enabled: 1, content: 1, comment: 1, constant: 1, keys: 1, secondary_keys: 1,
      selective: 1, selectivelogic: 1, position: 1, depth: 1, order: 1, insertion_order: 1,
      use_regex: 1, probability: 1, sticky: 1, cooldown: 1, delay: 1, vectorized: 1,
      prevent_recursion: 1, exclude_recursion: 1, displayindex: 1, display_index: 1,
      uid: 1, name: 1, group: 1, group_weight: 1, useprobability: 1, scan_depth: 1,
      match_whole_words: 1, delay_until_recursion: 1, role: 1
    };
    // 行 -> {indent, key, value(冒号后原文), isKey}
    function parseLine(line) {
      const m = line.match(/^(\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:\s?(.*)$/);
      if (!m) return null;
      return { indent: m[1].replace(/\t/g, '  ').length, key: m[2].toLowerCase(), value: m[3] };
    }

    // 前置扫描：根级配置字段（仅看前 12 行且缩进为 0；正文业务 YAML 即使同名键也在更深缩进）
    let hasContentKey = false;
    const rootConfigSeen = {};
    for (let i = 0; i < Math.min(lines.length, 12); i++) {
      const t = lines[i].trim();
      if (t === '' || t.charAt(0) === '#') continue;
      const p = parseLine(lines[i]);
      if (p && p.indent === 0 && CONFIG_KEYS[p.key]) {
        if (p.key === 'content') hasContentKey = true;
        rootConfigSeen[p.key] = 1;
      }
    }
    const rootConfigCount = Object.keys(rootConfigSeen).length;
    // 触发条件：出现 content 根键（条目被对象化的铁证），或 ≥1 个根级配置字段
    // （阈值从 <2 放宽到 <1：AI 只多写一行 enabled:false 也会漏网）
    // ★修复#6：触发条件收紧——必须 有 content 根键（对象化铁证）或 ≥3 个根级配置字段才清洗，
    //   避免普通自定义条目（如游戏变量本身叫"开启"）因 1 个配置字段被误判整块清洗
    if (!hasContentKey && rootConfigCount < 3) return content;

    // 找根级 content 键
    let contentIdx = -1;
    let contentMeta = null;
    if (hasContentKey) {
      for (let i2 = 0; i2 < Math.min(lines.length, 12); i2++) {
        const p2 = parseLine(lines[i2]);
        if (p2 && p2.indent === 0 && p2.key === 'content') {
          contentIdx = i2;
          contentMeta = p2;
          break;
        }
      }
    }

    // 情况 A：content 块字符串（| / >，含可选 chomping 指示符 -/+）
    if (contentMeta && /^[|>][+-]?\s*$/.test(contentMeta.value.trim())) {
      let blockIndent = -1;
      for (let j = contentIdx + 1; j < lines.length; j++) {
        if (lines[j].trim() === '') continue;
        const pm = lines[j].match(/^(\s*)\S/);
        blockIndent = pm ? pm[1].replace(/\t/g, '  ').length : 0;
        break;
      }
      if (blockIndent > 0) {
        const out = [];
        for (let j2 = contentIdx + 1; j2 < lines.length; j2++) {
          if (lines[j2].trim() === '') { out.push(''); continue; }
          const ind = (lines[j2].match(/^(\s*)/) || ['', ''])[1].replace(/\t/g, '  ').length;
          if (ind < blockIndent) break; // 同级或更浅的根键出现 → 块结束
          const expanded = lines[j2].replace(/\t/g, '  ');
          out.push(expanded.slice(blockIndent));
        }
        const result = out.join('\n').replace(/\s+$/g, '').trim();
        return result || content;
      }
    }

    // 情况 B：content 行内值（排除 | / > 块指示符——块内容缺失时交情况 C 处理）
    if (contentMeta && contentMeta.value.trim() !== '' && !/^[|>]/.test(contentMeta.value.trim())) {
      return contentMeta.value.trim();
    }

    // 情况 C：无 content 键（或块异常）——剔除根级配置字段行及其缩进子块，其余保留
    const kept = [];
    let skipUntilIndent = -1; // >0 时正在跳过某根级配置字段的嵌套内容
    for (let i3 = 0; i3 < lines.length; i3++) {
      const raw = lines[i3];
      const trimmed = raw.trim();
      const p3 = parseLine(raw);
      const ind = p3 ? p3.indent : ((raw.match(/^(\s*)/) || ['', ''])[1].replace(/\t/g, '  ').length);
      if (skipUntilIndent >= 0) {
        if (trimmed === '' || ind > skipUntilIndent || trimmed.charAt(0) === '-' ||
          trimmed.charAt(0) === '#') {
          continue;
        }
        skipUntilIndent = -1; // 回到根级，落到后续判定
      }
      if (p3 && p3.indent === 0 && CONFIG_KEYS[p3.key]) {
        skipUntilIndent = 0; // 跳过本行 + 后续更深缩进的子块/列表
        continue;
      }
      if (ind === 0 && (trimmed === '---' || trimmed === '...')) continue; // YAML 文档标记
      kept.push(raw);
    }
    const result2 = kept.join('\n').replace(/^\s+/, '').trim();
    if (result2) return result2;
    // 🐛修复：无正文残留时——若存在 content 根键（对象化条目），说明 AI 意图清空正文，返回空字符串而非原文；
    // 非对象化条目（无 content 键）保留原文（此时整段都是配置行，保守不清洗）
    return hasContentKey ? '' : content;
  }



  // 判断条目是否属于MVU变量系统
  // 兼容大小写前缀：[InitVar]/[initvar]、[mvu_update] 等
  // 扩展：包含8条工作流条目 + 附加条目（阶段判定/人设切换/派生字段/状态机/联动规则等）也视为MVU体系条目
  // ⚠️变量分段/EJS 已按六大标准模板规范移除，不再视为 MVU 体系条目
  export function isMVUEntry(comment, content) {
    const c = (comment || '').toLowerCase();
    const core = _entryCommentCore(comment || '');
    // ★松绑2.5：只留 MVU 原生标识（删"阶段判定/人设切换/系统模式/状态机/联动规则"等普通名词——用户自定义条目不再被误判为 MVU 资产）
    // ★松绑P1-3：'状态栏' 收窄为仅 <状态栏> 前缀条目（MVU 第8条标准资产名 <状态栏>占位符提醒），
    //   避免"<自定义条目>状态栏使用说明 / 状态栏配色方案"等普通条目被误判为 MVU
    // ★ 对齐指南：EJS 条目按**内容特征**排除（含 <%_ / <%# / <%= 或 getvar('stat_data. 才算 EJS）——
    //   名字带 ejs/多阶段人设 但内容为真实 MVU 资产的条目不再被误踢
    if (/<%_|<%#|<%=|getvar\s*\(\s*['"]stat_data\./.test(String(content || ''))) return false;
    // 兜底：未提供 content 时保留旧名字判断（兼容旧调用点）
    if (content === undefined && (c.indexOf('ejs') >= 0 || c.indexOf('多阶段人设') >= 0)) return false;
    return c.indexOf('[initvar]') >= 0 ||
      c.indexOf('[mvu]') >= 0 ||
      core === '变量列表' || core === '变量当前状态' ||
      c.indexOf('变量更新规则') >= 0 || c.indexOf('变量输出格式') >= 0 ||
      c.indexOf('状态变量输出') >= 0 || c.indexOf('updatevariable') >= 0 ||
      c.indexOf('statusplaceholder') >= 0 || c.indexOf('mvu_update') >= 0 ||
      /^\s*<状态栏>/.test(c);
  }

