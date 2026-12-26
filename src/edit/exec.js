import { S } from '../core/state.js';
import { _entryCommentCore } from '../worldbook/names.js';


  // ====================================================================
  // 公共函数：检查MVU 8条目工作流的前7条完成情况（第8条=状态栏本身，单独判断）
  // 返回：{ done: [bool×7], doneCount: int, all7Done: bool, missing: [string], missingCount: int }
  // 说明：消除 updateQuickActions / start_sb / isSBRequest 三处重复检查代码
  // ====================================================================
  export function checkMvu8Entries(_cardData) {
    // ⚠️ 本函数在 IIFE 顶层定义，cardData 在 openEditor() 内部定义，作用域不通
    //    必须通过参数传入 cardData，否则报 "cardData is not defined"
    let cd = _cardData;
    if (!cd) {
      if (typeof window !== 'undefined' && window.__cardData) cd = window.__cardData;
      else {
        try {
          if (typeof S.cardData !== 'undefined') cd = S.cardData;
        } catch (_e) {}
      }
    }
    if (!cd) return {
      done: [false, false, false, false, false, false, false],
      doneCount: 0,
      all7Done: false,
      missing: ['第1条 变量结构脚本(zod)', '第2条 [InitVar]初始变量', '第3条 [mvu_update]更新规则', '第4条 变量列表', '第5条 [mvu_update]输出格式', '第6条 [mvu_update]输出格式强调', '第7条 <状态栏>占位提醒'],
      missingCount: 7,
      has8: false
    };
    const entries = (cd.character_book || {}).entries || [];
    const thScripts = (cd.extensions && cd.extensions.tavern_helper && cd.extensions.tavern_helper.scripts) || [];
    const rxScripts = (cd.extensions && cd.extensions.regex_scripts) || [];
    // 前7条检测（按8条工作流顺序：第3条=更新规则，第4条=变量当前状态）
    // ⚠️脚本存为对象（含content/name/id字段），非string；兼容两种形态
    const has1 = thScripts.some(function(s) {
      if (!s) return false;
      const c = typeof s === 'string' ? s : (s.content || '');
      return c.indexOf('registerMvuSchema') >= 0 || c.indexOf('z.object') >= 0;
    });
    const has2 = entries.some(function(e) {
      const c = (e.comment || '').toLowerCase();
      return c.indexOf('[initvar]') >= 0 || c.indexOf('<initvar>') >= 0;
    });
    const has3 = entries.some(function(e) {
      const c = (e.comment || '').toLowerCase();
      return (c.indexOf('[mvu_update]') >= 0 || c.indexOf('<mvu_update>') >= 0) && c.indexOf('变量更新规则') >= 0;
    });
    const has4 = entries.some(function(e) {
      // 严格核心名匹配：避免"<自定义条目>变量当前状态使用说明"被误判为第4条已完成
      return (_entryCommentCore(e.comment || '') === '变量当前状态' || _entryCommentCore(e.comment || '') === '变量列表');
    });
    const has5 = entries.some(function(e) {
      return _entryCommentCore(e.comment || '') === '变量输出格式';
    });
    const has6 = entries.some(function(e) {
      return _entryCommentCore(e.comment || '') === '变量输出格式强调';
    });
    const has7 = entries.some(function(e) {
      const c = (e.comment || '');
      // ★修复：识别 [MVU] 占位提醒 等变体（占位+提醒 是第7条强特征），标准名 <状态栏>占位符提醒 同样匹配
      return (c.indexOf('状态栏') >= 0 && (c.indexOf('占位符') >= 0 || c.indexOf('提醒') >= 0)) ||
        (c.indexOf('占位') >= 0 && c.indexOf('提醒') >= 0);
    });
    // 第8条检测（状态栏HTML正则）
    const has8 = rxScripts.some(function(r) {
      return (r.findRegex || '').indexOf('StatusPlaceHolder') >= 0 && r.markdownOnly === true && r.promptOnly !== true;
    });
    const done = [has1, has2, has3, has4, has5, has6, has7];
    const doneCount = done.filter(Boolean).length;
    const all7Done = doneCount === 7;
    const names7 = ['第1条 变量结构脚本(zod)', '第2条 [InitVar]初始变量', '第3条 [mvu_update]更新规则', '第4条 变量列表', '第5条 [mvu_update]输出格式', '第6条 [mvu_update]输出格式强调', '第7条 <状态栏>占位提醒'];
    const missing = [];
    for (let i = 0; i < 7; i++) {
      if (!done[i]) missing.push(names7[i]);
    }
    return {
      done: done,
      doneCount: doneCount,
      all7Done: all7Done,
      missing: missing,
      missingCount: missing.length,
      has8: has8
    };
  }

