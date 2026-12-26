import { safeArr } from '../core/errors.js';
import { checkMvu8Entries } from '../edit/exec.js';
import { isMVUEntry } from '../worldbook/keys.js';


  // ===== 结构化观察：卡片状态 + 校验结果 → AI 可读的语义快照 =====
  export function _buildStructuredObservation(cd, valResult) {
    const lines = ['【当前卡片状态】'];
    const entries = (cd.character_book && cd.character_book.entries) || [];
    const nonMvu = entries.filter(function(e) { return !isMVUEntry((e && e.comment) || '', (e && e.content) || ''); });
    const descLen = String(cd.description || '').length;
    lines.push('· 主体：名称' + (cd.name ? '✅' : '✗') +
               ' / 描述' + (descLen >= 200 ? '✅' : (descLen > 0 ? '偏短(' + descLen + '字)' : '✗')) +
               ' / 开场白' + (cd.first_mes ? '✅' : '—（按需生成）'));
    lines.push('· 世界书：普通条目 ' + nonMvu.length + ' 条（常驻 ' +
               nonMvu.filter(function(e) { return e.constant; }).length + ' / 触发 ' +
               nonMvu.filter(function(e) { return !e.constant; }).length + '）');
    try {
      const chk = checkMvu8Entries(cd);
      const mvuDone = chk.doneCount + (chk.has8 ? 1 : 0);
      lines.push('· MVU：' + mvuDone + '/8' +
                 (chk.missingCount > 0 ? '（缺：' + chk.missing.slice(0, 3).join('、') +
                   (chk.missingCount > 3 ? ' 等' + chk.missingCount + '项' : '') + '）' : ''));
    } catch (_e) {}
    const rx = (cd.extensions && cd.extensions.regex_scripts) || [];
    const fe = rx.filter(function(r) { return r && String(r.scriptName || '').indexOf('[界面]') === 0; });
    lines.push('· 界面：产物 ' + fe.length + ' 个' + (fe.length > 0 ? '（' + fe.slice(0, 3).map(function(r){ return r.scriptName; }).join('、') + '）' : ''));

    if (valResult && valResult.issues && valResult.issues.length > 0) {
      // 只注入 ERROR 级别（WARN 每步都塞会吃 token，且让 AI 反复想"先修小问题"）
      const _errs = valResult.issues.filter(function(x) { return x.level === 'error' || x.level === 'fatal'; });
      if (_errs.length > 0) {
        lines.push('');
        lines.push('【结构校验（' + _errs.length + ' 个错误，必须优先修复）】');
        _errs.slice(0, 6).forEach(function(x) {
          lines.push('  [ERROR] ' + x.msg);
        });
        if (_errs.length > 6) {
          lines.push('  …还有 ' + (_errs.length - 6) + ' 项');
        }
        lines.push('→ 请优先修复上述错误，再继续当前任务。');
      }
    }
    return lines.join('\n');
  }



  // 公共函数：生成"缺失条目提示文本"（供 isSBRequest / start_sb 共用）
  export function buildMissingMvuHint(missing) {
    missing = safeArr(missing);
    const hint = missing.map(function(item, i) {
      return '  ' + (i + 1) + '. ' + item;
    }).join('\n');
    // ★v204 单引擎回归：全部8条由 AI 生成，缺失清单直接提示 AI 逐条输出
    return '⚠️ MVU 8条资产未齐全（第8条=状态栏HTML，前7条完成后才生成）。\n' +
      '当前缺失 ' + missing.length + ' 条：\n' + hint + '\n\n' +
      '★请按 1→8 顺序把缺失的条目全部输出（用 ::: upsert 操作块，状态栏用 ```html 代码块），用户说"继续"时从缺失的下一条继续。';
  }

