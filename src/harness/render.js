import { _hTodosProgress } from './compact.js';
import { _escapeHtml } from './parse.js';
import { _hSpillWrap, _hStatsView } from './report.js';
import { _HARNESS_STATE } from './state.js';

  // ========== ★v202 八件套渲染辅助函数 ==========
  // --- todo 渲染：更新聊天区顶部进度条 ---
  export function _renderTodoBar() {
    try {
      const bar = document.getElementById('todoBar');
      if (!bar) return;
      const todos = _HARNESS_STATE.todos;
      if (!todos || !todos.length) { bar.style.display = 'none'; return; }
      bar.style.display = '';
      const p = _hTodosProgress();
      const fill = document.getElementById('todoBarFill');
      const count = document.getElementById('todoBarCount');
      const body = document.getElementById('todoBarBody');
      if (fill) fill.style.width = p.percent + '%';
      if (count) count.textContent = p.done + '/' + p.total;
      if (body) {
        body.innerHTML = todos.map(function(t) {
          return '<div class="todo-item" data-status="' + t.status + '">' +
            '<span class="todo-dot"></span>' +
            '<span class="todo-text">' + _escapeHtml(t.content) + '</span>' +
            '</div>';
        }).join('');
      }
    } catch (_e) {}
  }


  // --- stats 渲染：更新顶栏统计胶囊 ---
  export function _updateStatsPills() {
    try {
      const s = _hStatsView();
      const tv = document.getElementById('statTokensVal');
      const tiv = document.getElementById('statTimeVal');
      const ov = document.getElementById('statOpsVal');
      if (tv) tv.textContent = s.tokens > 1000 ? (s.tokens / 1000).toFixed(1) + 'k' : String(s.tokens);
      if (tiv) tiv.textContent = (s.durationMs / 1000).toFixed(1) + 's';
      if (ov) ov.textContent = String(s.opCount);
    } catch (_e) {}
  }


  // --- turn-process 渲染：生成本轮流程可视化 HTML ---
  export function _renderTurnProcess(turnData) {
    if (!turnData || !turnData.steps || !turnData.steps.length) return '';
    const steps = turnData.steps;
    const stats = turnData.stats || {};
    let html = '<div class="turn-process" data-open="false" role="button" tabindex="0" aria-expanded="false" onclick="this.setAttribute(\'data-open\',this.getAttribute(\'data-open\')===\'true\'?\'false\':\'true\');this.setAttribute(\'aria-expanded\',this.getAttribute(\'data-open\')===\'true\'?\'true\':\'false\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();this.click();}">' +
      '<div class="turn-process-head">' +
      '<span class="turn-process-ic">⚙</span>' +
      '<span class="turn-process-title">本轮流程</span>' +
      '<span class="turn-process-stats">' + steps.length + ' 步 · ' + ((stats.durationMs || 0) / 1000).toFixed(1) + 's</span>' +
      '<span class="turn-process-chevron">▾</span>' +
      '</div><div class="turn-process-body">';
    for (const st of steps) {
      html += '<div class="tp-step" data-status="' + (st.status || 'done') + '">' +
        '<span class="tp-step-dot"></span>' +
        '<span class="tp-step-label">' + _escapeHtml(st.label || '') + '</span>' +
        '<span class="tp-step-dur">' + (st.durationMs ? (st.durationMs / 1000).toFixed(1) + 's' : '') + '</span>' +
        '</div>';
    }
    html += '</div></div>';
    return html;
  }


  // --- spill 渲染：超长内容折叠 ---
  export function _renderSpill(content, label) {
    const r = _hSpillWrap(content, label);
    if (!r.spilled) return _escapeHtml(content);
    return '<div class="spill-block" role="button" tabindex="0" aria-expanded="false" onclick="this.setAttribute(\'data-open\',this.getAttribute(\'data-open\')===\'true\'?\'false\':\'true\');this.setAttribute(\'aria-expanded\',this.getAttribute(\'data-open\')===\'true\'?\'true\':\'false\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();this.click();}">' +
      '<div class="spill-preview">' + _escapeHtml(r.preview) + '</div>' +
      '<div class="spill-full">' + _escapeHtml(r.full) + '</div>' +
      '<div class="spill-toggle"><span>' + r.label + '</span> <span>▾</span></div>' +
      '</div>';
  }


  // --- feedback 按钮 HTML（消息底部）---
  export function _renderFeedbackButtons(msgIdx) {
    // ★v329.41：按用户要求去掉 👍/👎 两个大拇指按钮（消息操作改到气泡下操作条）
    return '';
  }


  // --- compaction 通知条 HTML ---
  export function _renderCompactNotice(info) {
    if (!info) return '';
    return '<div class="compact-notice">' +
      '<span>📦</span>' +
      '<span class="compact-notice-text">已压缩早期对话（' + (info.compactedCount || 0) + ' 轮 → 摘要），保留近期 ' + (info.retainRounds || 6) + ' 轮</span>' +
      '</div>';
  }



  // ============================================================
  // ★v203 八件套辅助函数（对标 deepseek-harness）
  // ============================================================

  // --- #1 AI 主动问用户（tool-ask-user）---
  // AI 输出 ::: upsert ask_user: 操作块时，解析问题并渲染成卡片
  export function _hParseAskUser(content) {
    try {
      const data = JSON.parse(content);
      if (data && Array.isArray(data.questions)) return data.questions;
    } catch (_) {}
    // 容错：非 JSON 时当成单个问题
    return [{ id: 'q1', question: String(content || '').slice(0, 500), header: '需要确认', options: [] }];
  }

export function _renderAskUserCard(questions) {
    if (!questions || !questions.length) return '';
    let html = '<div class="ask-user-card">';
    html += '<div class="ask-user-head"><span class="ask-user-ic">❓</span><span class="ask-user-title">需要你确认</span></div>';
    html += '<div class="ask-user-body">';
    questions.forEach(function(q, qi) {
      const qid = _escapeHtml(q.id || ('q' + qi));
      html += '<div class="ask-user-q" data-qid="' + qid + '">';
      if (q.header) html += '<div class="ask-user-qheader">' + _escapeHtml(q.header) + '</div>';
      html += '<div class="ask-user-qtext">' + _escapeHtml(q.question || '') + '</div>';
      if (q.options && q.options.length) {
        html += '<div class="ask-user-options">';
        q.options.forEach(function(opt, oi) {
          const oid = qid + '_o' + oi;
          html += '<button class="ask-user-opt" data-qid="' + qid + '" data-oid="' + oid + '" data-label="' + _escapeHtml(opt.label || '') + '" onclick="window.__cwAnswerQuestion(this)">' +
            _escapeHtml(opt.label || '') + '</button>';
        });
        html += '</div>';
      } else {
        html += '<div class="ask-user-input-wrap"><input type="text" class="ask-user-input" data-qid="' + qid + '" placeholder="输入你的回答…" onkeydown="if(event.key===\'Enter\')window.__cwAnswerInput(this)"></div>';
      }
      html += '</div>';
    });
    html += '</div></div>';
    return html;
  }


  // ★v296：iframe 环境全局挂载兜底——豆包客户端把写卡器放进 iframe（about:blank）时，
  //   按钮内联 onclick 里的 window 与脚本挂载 __cwXxx 的 window 可能不是同一个对象
  //   （实况：window.__cwSessionReport is not a function）。统一用本函数挂载到
  //   当前 window + parent + top + document.defaultView，任一环境都能点到。
  export function _cwMountGlobal(name, fn) {
    try {
      const _wins = [];
      if (typeof window !== 'undefined') _wins.push(window);
      try { if (typeof window !== 'undefined' && window.parent && window.parent !== window) _wins.push(window.parent); } catch (_) {}
      try { if (typeof window !== 'undefined' && window.top && window.top !== window) _wins.push(window.top); } catch (_) {}
      try { if (typeof document !== 'undefined' && document.defaultView && document.defaultView !== window) _wins.push(document.defaultView); } catch (_) {}
      // ★v307：追加当前 document 下所有同源 iframe 的 contentWindow——写卡器 UI 由
      //   openEditor→createModalIframe 动态渲染进 iframe（about:blank），按钮 onclick 的
      //   window 就是 iframe window，旧 4-window 挂载不含它 → window.__cwXxx is not a function。
      //   模块级挂载时 iframe 尚未创建，openEditor 渲染完成后会再调 _cwRemountAll 补挂。
      try {
        if (typeof document !== 'undefined' && document.querySelectorAll) {
          const _ifr = document.querySelectorAll('iframe');
          for (let _fi = 0; _fi < _ifr.length; _fi++) {
            try { if (_ifr[_fi].contentWindow) _wins.push(_ifr[_fi].contentWindow); } catch (_) {}
          }
        }
      } catch (_) {}
      for (let _wi = 0; _wi < _wins.length; _wi++) {
        const _w = _wins[_wi];
        if (!_w) continue;
        try { _w[name] = fn; } catch (_) {}
      }
      // ★v307：统一登记，_cwRemountAll 在 UI 渲染完成后重挂所有 __cwXxx（覆盖动态 iframe）
      try {
        if (typeof window !== 'undefined') {
          window.__cwGlobalRegistry = window.__cwGlobalRegistry || {};
          window.__cwGlobalRegistry[name] = fn;
        }
      } catch (_) {}
    } catch (_) {}
  }

