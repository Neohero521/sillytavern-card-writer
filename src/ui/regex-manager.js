import { _cwLsWrite, _cwRxAutoStripOn, _cwRxAutoSyncOn } from '../ai/model.js';
import { S } from '../core/state.js';
import { logWarn, showToast } from '../core/toast.js';
import { _tavernFn } from '../st/tavern-core.js';
import { _tavernWriteCustomRegexes } from '../st/tavern-regex.js';
import { svgIcon } from './icons.js';
import { SEND_TOGGLE_DEFS, _sgOn } from './send-config.js';
import { _SEND_COLS, _sendDoc, _sendEsc, _sendGenBoxHtml } from './send-panel.js';
import { normalizeRegexScripts } from '../worldbook/regex.js';
export function _sendCardHtml(def) {
  const on = _sgOn(def.k);
  return '<div class="cw-send-card ' + (on ? 'on' : '') + (def.danger ? ' danger' : '') + (on ? '' : ' off') + '" data-k="' + def.k + '">' +
    '<div class="cw-send-card-main">' +
      '<div class="cw-send-title">' + _sendEsc(def.title) + '</div>' +
      '<div class="cw-send-desc">' + _sendEsc(def.desc) + '</div>' +
      (def.danger ? '<div class="cw-send-warn">关掉后 AI 可能不按格式输出，修改可能存不进卡片</div>' : '') +
    '</div>' +
    '<span class="cw-send-tok" data-tok="' + def.k + '">—</span>' +
    '<button class="cw-switch ' + (on ? 'on' : '') + '" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + _sendEsc(def.title) + '"><span class="cw-knob"></span></button>' +
  '</div>';
}


// ★3.1.32 正则脚本可视化管理（Andy 反馈：AI 常给正则外层包 markdown 代码块导致失效，需能在写卡器内手动改）
export function _cwRegexCount() {
  try { return (S.cardData && S.cardData.extensions && Array.isArray(S.cardData.extensions.regex_scripts)) ? S.cardData.extensions.regex_scripts.length : 0; } catch (_e) { return 0; }
}

export function _cwRegexMgrEntryHtml() {
  return '<button type="button" class="cw-rx-mgr-btn" id="cwRegexMgrBtn" title="在写卡器内查看/编辑本卡正则脚本，可去除 AI 误加的 markdown 外壳">' + svgIcon('code', 13) + ' 正则脚本管理（' + _cwRegexCount() + '）</button>';
}

export function _cwStripRegexMarkdown(s) {
  let t = String(s == null ? '' : s);
  // 去掉首尾 ```regex / ```js / ``` 代码围栏（允许语言标识与首尾空白）
  t = t.replace(/^\s*```[a-zA-Z0-9_-]*[ \t]*\r?\n?/, '').replace(/\r?\n?[ \t]*```\s*$/, '');
  return t.trim();
}

export function openRegexManager() {
  try {
    const D = _sendDoc();
    if (!D) return;
    if (typeof S.cardData === 'undefined' || !S.cardData) { showToast('当前没有可编辑的角色卡数据', 'warning'); return; }
    if (!S.cardData.extensions) S.cardData.extensions = {};
    if (!Array.isArray(S.cardData.extensions.regex_scripts)) S.cardData.extensions.regex_scripts = [];
    const draft = JSON.parse(JSON.stringify(S.cardData.extensions.regex_scripts || []));
    const esc = _sendEsc;
    const mask = D.createElement('div');
    mask.className = 'modal cw-rx-modal';
    mask.innerHTML =
      '<div class="modal-content">' +
        '<div class="cw-rx-head"><h3>' + svgIcon('code', 16) + ' 正则脚本管理</h3>' +
        '<button class="cw-rx-mini" id="cwRxCloseX" title="关闭">✕</button></div>' +
        '<p class="cw-rx-sub">直接查看/修改本卡正则的「查找 / 替换」。若 AI 在正则外层包了 ```markdown 代码块导致失效，可点单条或全部「剥外壳」。「保存到卡」后点顶栏「写入酒馆」生效；也可直接「保存并同步酒馆」。底部开关可设置 AI 输出后自动剥壳（只剥查找式，替换内容里的 ```html 包裹保留）、写入酒馆时自动同步。</p>' +
        '<div class="cw-rx-list" id="cwRxList"></div>' +
        '<div class="cw-rx-foot">' +
          '<button class="btn" id="cwRxAdd" style="background:var(--surface-soft);color:var(--ink-soft);border:1px solid var(--line)">＋新增正则</button>' +
          '<button class="btn" id="cwRxCleanAll" style="background:var(--surface-soft);color:var(--ink-soft);border:1px solid var(--line)">一键剥查找外壳</button>' +
          '<span class="cw-rx-switch-label" title="AI 输出正则并保存时，自动剥除误加在「查找」上的 markdown 代码外壳（替换内容不动）"><button type="button" class="cw-switch ' + (_cwRxAutoStripOn() ? 'on' : '') + '" id="cwRxAutoStrip" role="switch" aria-checked="' + (_cwRxAutoStripOn() ? 'true' : 'false') + '"><span class="cw-knob"></span></button>自动剥壳</span>' +
          '<span class="cw-rx-switch-label" title="点顶栏「写入酒馆」时自动把本卡正则同步到酒馆；手动「保存并同步酒馆」始终可用"><button type="button" class="cw-switch ' + (_cwRxAutoSyncOn() ? 'on' : '') + '" id="cwRxAutoSync" role="switch" aria-checked="' + (_cwRxAutoSyncOn() ? 'true' : 'false') + '"><span class="cw-knob"></span></button>写入时同步</span>' +
          '<span class="cw-rx-spacer"></span>' +
          '<button class="btn" id="cwRxCancel" style="background:var(--surface-soft);color:var(--ink-soft);border:1px solid var(--line)">取消</button>' +
          '<button class="btn" id="cwRxSave" style="background:var(--accent);color:#fff">保存到卡</button>' +
          '<button class="btn" id="cwRxSync" style="background:var(--accent);color:#fff">保存并同步酒馆</button>' +
        '</div>' +
      '</div>';
    D.body.appendChild(mask);
    try { D.body.classList.add('modal-open'); } catch (_) {}
    const listEl = mask.querySelector('#cwRxList');
    const close = function() {
      try { D.body.classList.remove('modal-open'); } catch (_) {}
      if (mask.parentNode) mask.parentNode.removeChild(mask);
    };
    const render = function() {
      if (!draft.length) {
        listEl.innerHTML = '<div class="cw-rx-empty">暂无正则脚本。点「＋新增正则」手动添加，或让 AI 生成后在此编辑。</div>';
        return;
      }
      listEl.innerHTML = draft.map(function(rx, i) {
        rx = rx || {};
        const name = rx.scriptName || rx.script_name || rx.name || ('正则 ' + (i + 1));
        const find = rx.findRegex || rx.find_regex || rx.find || '';
        const rep = rx.replaceString || rx.replace_string || rx.replace || '';
        const disabled = !!rx.disabled;
        return '<div class="cw-rx-item" data-idx="' + i + '">' +
          '<div class="cw-rx-item-head">' +
            '<input type="text" data-field="name" value="' + esc(name) + '" placeholder="正则名称">' +
            '<label><input type="checkbox" data-field="disabled" ' + (disabled ? 'checked' : '') + '> 停用</label>' +
            '<button class="cw-rx-del" data-act="del" title="删除该条">删除</button>' +
          '</div>' +
          '<div class="cw-rx-field"><label>查找正则 findRegex</label><textarea data-field="find" spellcheck="false">' + esc(find) + '</textarea></div>' +
          '<div class="cw-rx-field"><label>替换字符串 replaceString</label><textarea data-field="rep" spellcheck="false">' + esc(rep) + '</textarea></div>' +
          '<div class="cw-rx-item-tools"><button class="cw-rx-mini" data-act="clean">剥掉查找式外壳</button></div>' +
        '</div>';
      }).join('');
    };
    const onField = function(e) {
      const item = e.target.closest && e.target.closest('.cw-rx-item');
      if (!item) return;
      const i = +item.getAttribute('data-idx');
      const f = e.target.getAttribute('data-field');
      if (!draft[i]) draft[i] = {};
      if (f === 'name') draft[i].scriptName = e.target.value;
      else if (f === 'find') draft[i].findRegex = e.target.value;
      else if (f === 'rep') draft[i].replaceString = e.target.value;
      else if (f === 'disabled') draft[i].disabled = e.target.checked;
    };
    listEl.addEventListener('input', onField);
    listEl.addEventListener('change', onField);
    listEl.addEventListener('click', function(e) {
      const btn = e.target.closest && e.target.closest('[data-act]');
      if (!btn) return;
      const item = btn.closest('.cw-rx-item');
      const i = item ? +item.getAttribute('data-idx') : -1;
      const act = btn.getAttribute('data-act');
      if (act === 'del' && i >= 0) { draft.splice(i, 1); render(); }
      else if (act === 'clean' && i >= 0) {
        // ★3.1.66：只剥查找式外壳，替换内容里的 ```html 界面包裹原样保留
        draft[i].findRegex = _cwStripRegexMarkdown(draft[i].findRegex);
        render();
      }
    });
    mask.querySelector('#cwRxAdd').addEventListener('click', function() {
      draft.push({ id: 'regex_script_' + Date.now() + '_' + Math.floor(Math.random() * 1e6), scriptName: '新正则', findRegex: '', replaceString: '', placement: [2], disabled: false, markdownOnly: false, promptOnly: false });
      render();
      const items = listEl.querySelectorAll('.cw-rx-item');
      const last = items[items.length - 1];
      if (last) { const ta = last.querySelector('textarea'); if (ta) ta.focus(); }
    });
    mask.querySelector('#cwRxCleanAll').addEventListener('click', function() {
      let n = 0;
      draft.forEach(function(r) {
        if (!r) return;
        // ★3.1.66：只清洗查找式外壳；替换内容（含 ```html 围栏）一律不动
        const a = _cwStripRegexMarkdown(r.findRegex);
        if (a !== (r.findRegex || '')) n++;
        r.findRegex = a;
      });
      render();
      showToast(n ? ('已清洗 ' + n + ' 条正则的查找式外壳（替换内容未改动）') : '没有发现查找式外壳', n ? 'success' : 'info', 2600);
    });
    // ★3.1.35 两个自动化开关：自动剥壳 / 写入酒馆时自动同步（持久化，默认开）
    const _bindRxSwitch = function (id, key, label) {
      const el = mask.querySelector('#' + id);
      if (!el) return;
      el.addEventListener('click', function (e) {
        e.preventDefault();
        const next = !el.classList.contains('on');
        el.classList.toggle('on', next);
        el.setAttribute('aria-checked', next ? 'true' : 'false');
        _cwLsWrite(key, next ? '1' : '0');
        showToast((next ? '已开启' : '已关闭') + label, 'info', 2200);
      });
    };
    _bindRxSwitch('cwRxAutoStrip', 'cw_rx_auto_strip', 'AI 输出后自动剥壳');
    _bindRxSwitch('cwRxAutoSync', 'cw_rx_auto_sync_on_save', '写入酒馆时自动同步正则');
    const collect = function() { return normalizeRegexScripts(draft.map(function(r) { return r || {}; })); };
    const refreshEntry = function() {
      try {
        const b = D.getElementById('cwRegexMgrBtn');
        if (b) b.innerHTML = svgIcon('code', 13) + ' 正则脚本管理（' + S.cardData.extensions.regex_scripts.length + '）';
      } catch (_) {}
    };
    const saveToCard = function() {
      const normalized = collect();
      S.cardData.extensions.regex_scripts = normalized;
      refreshEntry();
      return normalized;
    };
    mask.querySelector('#cwRxSave').addEventListener('click', function() {
      saveToCard();
      try { showToast('✅ 已保存到当前角色卡（点顶栏「写入酒馆」后在酒馆生效）', 'success', 3200); } catch (_) {}
      close();
    });
    mask.querySelector('#cwRxSync').addEventListener('click', async function() {
      const normalized = saveToCard();
      let name = null;
      try { const g = _tavernFn('getCurrentCharacterName'); name = g ? g() : null; } catch (_) {}
      name = name || (S.cardData && S.cardData.name) || '';
      if (!name) {
        showToast('未取到当前角色名，已保存到卡；请点顶栏「写入酒馆」同步', 'warning', 4200);
        close();
        return;
      }
      try {
        await _tavernWriteCustomRegexes(name, normalized);
        showToast('✅ 已保存并提交同步到酒馆正则面板（若角色不一致会提示切换）', 'success', 3400);
      } catch (err) {
        logWarn('regexSync', err);
        showToast('已保存到卡；同步酒馆失败：' + (err && err.message ? err.message : '') + '，可点顶栏「写入酒馆」', 'warning', 5200);
      }
      close();
    });
    mask.querySelector('#cwRxCancel').addEventListener('click', close);
    mask.querySelector('#cwRxCloseX').addEventListener('click', close);
    mask.addEventListener('click', function(e) { if (e.target === mask) close(); });
    render();
  } catch (err) {
    logWarn('openRegexManager', err);
    try { showToast('打开正则管理器失败：' + (err && err.message ? err.message : err), 'error', 4200); } catch (_) {}
  }
}

export function _sendPanelHtml() {
  const cols = _SEND_COLS.map(function(c) {
    const defs = SEND_TOGGLE_DEFS.filter(function(d) { return d.col === c.k; });
    const mgr = c.k === 'domain' ? _cwRegexMgrEntryHtml() : '';
    return '<div class="cw-send-col" data-col="' + c.k + '">' +
      '<div class="cw-send-col-head">' + c.label + ' <em>' + c.hint + '</em></div>' +
      mgr +
      '<div class="cw-send-cards">' + defs.map(_sendCardHtml).join('') + '</div>' +
    '</div>';
  }).join('');
  const tabs = _SEND_COLS.map(function(c, i) {
    return '<button class="cw-send-tab' + (i === 0 ? ' on' : '') + '" data-col="' + c.k + '">' + c.label + '</button>';
  }).join('');
  return '<div class="cw-send-panel" role="region" aria-label="发送内容">' +
    '<div class="cw-send-head"><div><b>' + svgIcon('sliders', 15) + ' 发送内容</b><span>决定这一轮要发给 AI 的内容</span></div><button class="cw-send-x" aria-label="回到聊天" title="回到聊天">← 聊天</button></div>' +
    '<div class="cw-send-stats"><span id="cwSendCount"></span><span id="cwSendTok"></span></div>' +
    _sendGenBoxHtml() +
    '<div class="cw-send-tabs">' + tabs + '</div>' +
    '<div class="cw-send-cols">' + cols + '</div>' +
    '<div class="cw-send-foot">' +
      '<button class="cw-preset" data-preset="recommend">推荐</button>' +
      '<button class="cw-preset" data-preset="saver">省 Token</button>' +
      '<button class="cw-preset" data-preset="all">全开</button>' +
      '<button class="cw-preset" data-preset="none">全关</button>' +
      '<button class="cw-send-done">回到聊天</button>' +
    '</div>' +
  '</div>';
}

