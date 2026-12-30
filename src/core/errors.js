import { _cwCheckMvuOpeningTags } from '../ai/truncation.js';
import { CwErrors, logWarn } from './toast.js';
import { _validateMvuPathConsistency } from './validate.js';
import { isMVUEntry } from '../worldbook/keys.js';
import { _isInitVarComment, _stripOuterBrackets } from '../worldbook/names.js';

  // 过渡别名：旧调用点无需改动，后续逐步替换为 CwErrors.xxx
  export const classifyError = CwErrors.classify;

export const reportError = CwErrors.report;

export const getErrorLog = CwErrors.log;

export function safeStr(v) {
    return v == null ? '' : String(v);
  }

export const _CW_INLINE_IMAGE_RE = /__CW_IMG__data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+/g;

export function _stripInlineImagePayload(text, replacement) {
    return String(text == null ? '' : text).replace(_CW_INLINE_IMAGE_RE, replacement == null ? '[图片]' : String(replacement));
  }

export function _extractInlineImagePayload(text) {
    const m = String(text == null ? '' : text).match(_CW_INLINE_IMAGE_RE);
    // ★v327.10：消息内存储格式是 __CW_IMG__data:image/...；发送给模型时只能保留 data URL。
    // 旧实现把内部标记一起返回，导致 image 参数以 "__CW_IMG__data:" 开头、校验失败。
    return m && m[0] ? m[0].replace(/^__CW_IMG__/, '') : '';
  }

export function safeArr(v) {
    return Array.isArray(v) ? v : [];
  }

export function safeObj(v) {
    return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
  }


  // v326.1：AI 输出 / 外部角色卡 JSON 进入卡片对象前统一移除危险原型键。
  // JSON.parse 会保留自有 __proto__ 属性，后续 Object.assign 可借此改变目标对象原型。
  export function _sanitizeUntrustedObject(value, _seen, _depth) {
    if (value == null || typeof value !== 'object') return value;
    const depth = _depth || 0;
    if (depth > 40) return null;
    if (Array.isArray(value)) {
      return value.map(function(v) { return _sanitizeUntrustedObject(v, _seen, depth + 1); });
    }
    const seen = _seen || new WeakSet();
    try {
      if (seen.has(value)) return null;
      seen.add(value);
    } catch (_) {}
    const out = {};
    Object.keys(value).forEach(function(k) {
      if (k === '__proto__' || k === 'prototype' || k === 'constructor') return;
      out[k] = _sanitizeUntrustedObject(value[k], seen, depth + 1);
    });
    return out;
  }



  // ============================================================================
  // SECTION 2.5  卡片数据验证层（独立于 AI 输出的真实性校验）
  // 与 mergePartial/applyOps 职责严格区分：写入层负责"落盘"，验证层负责"落盘后是否符合规范"
  // 返回：{ valid, errorCount, warnCount, issues: [{level, code, msg, path?, comment?}] }
  // ============================================================================
  export function validateCardData(cd) {
    const issues = [];
    if (!cd || typeof cd !== 'object') {
      return { valid: false, errorCount: 1, warnCount: 0,
               issues: [{ level: 'fatal', code: 'NO_DATA', msg: '卡片数据为空' }] };
    }
    const entries = (cd.character_book && cd.character_book.entries) || [];
    const regexScripts = (cd.extensions && cd.extensions.regex_scripts) || [];

    // ---- 主体字段 ----
    if (!cd.name || !String(cd.name).trim()) {
      issues.push({ level: 'error', code: 'NAME_EMPTY', msg: '名称为空', path: 'name' });
    }
    const descLen = String(cd.description || '').length;
    if (descLen === 0) {
      issues.push({ level: 'error', code: 'DESC_EMPTY', msg: '世界观描述为空', path: 'description' });
    } else if (descLen < 100) {
      issues.push({ level: 'warn', code: 'DESC_SHORT', msg: '世界观描述过短（' + descLen + '字，建议≥200）', path: 'description' });
    }
    // ★3.1.40：开场白改为按需生成（仅用户明确要求时才写），空 first_mes 不再作为校验告警
    // （MVU 卡的状态栏占位符由保存/导出装配兜底，不依赖 first_mes 非空）
    // ★3.1.40：MVU 卡开场白必须含 <UpdateVariable> 与 <StatusPlaceHolderImpl/>（仅 warn，不阻断保存）
    try {
      const _hasMvuForOpening = entries.some(function(e) {
        return isMVUEntry((e && e.comment) || '', (e && e.content) || '');
      });
      const _mvuOpenMissing = _cwCheckMvuOpeningTags(cd.first_mes, cd.alternate_greetings, _hasMvuForOpening);
      _mvuOpenMissing.forEach(function(msg) {
        issues.push({ level: 'warn', code: 'MVU_OPENING_MISSING_TAGS', msg: 'MVU 开场白不合规：' + msg, path: 'first_mes' });
      });
      // ★3.1.42：不再对开场白 UpdateVariable 做空值告警——空集合 / null / 空串是否合法由本卡第3条更新规则与第1条 schema 决定；
      // 仅保留 3.1.40 的标签存在性校验（<UpdateVariable>/<StatusPlaceHolderImpl/>），格式与规则合规由提示词引导 AI 遵循。
    } catch (_mvuOpenErr) {}

    // ---- 条目结构与触发词 ----
    const seenComments = {};
    entries.forEach(function(e, i) {
      if (!e || typeof e !== 'object') {
        issues.push({ level: 'error', code: 'ENTRY_INVALID', msg: '条目 #' + i + ' 结构无效', path: 'character_book.entries[' + i + ']' });
        return;
      }
      const cmt = String(e.comment || '');
      if (!cmt) {
        issues.push({ level: 'error', code: 'ENTRY_NO_COMMENT', msg: '条目 #' + i + ' 缺少 comment', path: 'character_book.entries[' + i + ']' });
      } else {
        const norm = _stripOuterBrackets(cmt).trim().toLowerCase();
        if (norm && seenComments[norm]) {
          // ★3.2.8：同名重复只报告、不改结构——并点名「疑似重复」的全部具体条目，
          //   由人指定唯一保留者后再删（旧行为下 AI 会把同名两条一起删掉，一条不留）。
          const _prevRec = seenComments[norm];
          const _sameBody = _prevRec && String(_prevRec.content || '').trim() === String(e.content || '').trim();
          issues.push({
            level: 'warn',
            code: _sameBody ? 'ENTRY_DUPLICATE_SUSPECT' : 'ENTRY_DUPLICATE',
            msg: '条目「' + cmt + '」（#' + i + (typeof e.uid === 'number' ? ' uid=' + e.uid : '') + '）与 #' + (_prevRec ? _prevRec.idx : '?') +
              (typeof _prevRec.content === 'string' && _prevRec.content.trim() === String(e.content || '').trim() ? ' 内容完全相同' : ' 同名但内容不同') +
              '——疑似重复，未自动删除；请在预览里确认唯一保留者',
            comment: cmt
          });
        }
        seenComments[norm] = { idx: i, content: String(e.content || '') };
      }
      const isConst = !!e.constant;
      const isMvuSys = isMVUEntry(cmt);
      const keys = Array.isArray(e.keys) ? e.keys : [];
      // ★修复 P0-2：EJS 阶段条目（禁用 + _阶段NN_ 命名）无触发词是设计使然（由控制器 getwi 加载），不报错
      const _isEjsStage = e.enabled === false && /_阶段\d+_/.test(cmt);
      if (!isConst && !isMvuSys && !_isEjsStage && keys.length === 0) {
        issues.push({ level: 'error', code: 'ENTRY_NO_KEYS',
          msg: '条目「' + (cmt || '#' + i) + '」非常驻且无触发词，永远无法激活',
          path: 'character_book.entries[' + i + ']', comment: cmt });
      }
      const ext = e.extensions || {};
      if (ext.match_whole_words === true && /[\u4e00-\u9fa5]/.test(keys.join(''))) {
        issues.push({ level: 'error', code: 'MATCH_WHOLE_WORDS_CN',
          msg: '条目「' + cmt + '」含中文触发词但 match_whole_words=true，触发会失效', comment: cmt });
      }
      // ★v193 占位符拦截 + 偏短提醒（P2 质量门禁的卡级入口；硬占位=error 会进失败回执与写入确认）
      const _ccontent = String(e.content || '');
      if (_ccontent.trim()) {
        if (/(TODO|待补充|待完善|待填充|\[占位\]|【占位】)/i.test(_ccontent)) {
          issues.push({ level: 'error', code: 'PLACEHOLDER_CONTENT',
            msg: '条目「' + cmt + '」正文含占位符——必须替换为实际内容', comment: cmt });
        } else if (/(暂缺|待定)/.test(_ccontent)) {
          issues.push({ level: 'warn', code: 'ENTRY_MAYBE_PLACEHOLDER',
            msg: '条目「' + cmt + '」正文疑似占位（暂缺/待定）', comment: cmt });
        }
        if (!isMvuSys && !_isEjsStage && _ccontent.length < 50) {
          issues.push({ level: 'warn', code: 'ENTRY_CONTENT_SHORT',
            msg: '条目「' + cmt + '」正文偏短（' + _ccontent.length + '字，建议≥100）', comment: cmt });
        }
      }
      if (_isInitVarComment(cmt, e.content) && e.enabled !== false) {
        issues.push({ level: 'error', code: 'INITVAR_ENABLED',
          msg: '[InitVar]条目「' + cmt + '」必须 enabled=false，否则会被注入上下文污染', comment: cmt });
      }
      ['sticky', 'cooldown', 'delay'].forEach(function(k) {
        if (ext[k] === 0) {
          issues.push({ level: 'warn', code: 'EFFECT_ZERO_' + k.toUpperCase(),
            msg: '条目「' + cmt + '」的 ' + k + '=0（应为 null 或正整数），可能导致意外行为', comment: cmt });
        }
      });
    });

    // ---- MVU 路径一致性 ----
    try {
      const mvuIssues = _validateMvuPathConsistency(cd);
      if (mvuIssues && mvuIssues.length) issues.push.apply(issues, mvuIssues);
    } catch (_e) { logWarn('validate.mvu', _e); }

    // ---- 正则脚本基本结构 ----
    regexScripts.forEach(function(r, i) {
      if (!r || typeof r !== 'object') {
        issues.push({ level: 'error', code: 'RX_INVALID', msg: '正则 #' + i + ' 结构无效' });
        return;
      }
      if (!r.findRegex) {
        issues.push({ level: 'error', code: 'RX_NO_FIND', msg: '正则「' + (r.scriptName || '#' + i) + '」缺少 findRegex' });
      }
      if (r.replaceString === undefined) {
        issues.push({ level: 'error', code: 'RX_NO_REPLACE', msg: '正则「' + (r.scriptName || '#' + i) + '」缺少 replaceString' });
      }
    });

    const errors = issues.filter(function(x) { return x.level === 'error' || x.level === 'fatal'; });
    return {
      valid: errors.length === 0,
      errorCount: errors.length,
      warnCount: issues.length - errors.length,
      issues: issues
    };
  }

