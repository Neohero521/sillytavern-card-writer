import { S } from '../core/state.js';
import { countTokens } from '../core/tokens.js';
import { buildPrompt } from '../prompts/build.js';
import { SEND_CARD_KEYS, SEND_TOGGLE_DEFAULTS, SEND_TOGGLE_DEFS, SEND_TOGGLE_KEYS, _sendToggles, _sgAutoEnableDomainToggles, _sgOn, _sgSet, _sgTouch } from './send-config.js';
import { _sendDoc } from './send-panel.js';
export function _sendInvalidateTokens() { S._sendTokCache = {}; S._sendTokTotal = 0; S._sendTokMeasured = false; S._sendTokGen++; }

export function _sendFmtTok(n) { if (!n) return '0'; return n >= 1000 ? ((n / 1000).toFixed(1) + 'k') : String(Math.round(n)); }

export function _sendRefreshTokenLabels() {
  try {
    const D = _sendDoc();
    const root = D.getElementById('sendContentPanel');
    if (!root) return;
    root.querySelectorAll('.cw-send-tok').forEach(function(el) {
      const k = el.getAttribute('data-tok');
      const v = S._sendTokCache[k];
      if (!_sgOn(k)) el.textContent = '关';
      else if (v == null) el.textContent = '—';
      else el.textContent = (v === 0 ? '无内容' : _sendFmtTok(v));
    });
  } catch (_e) {}
}

export function _sendMeasureTokens() {
  if (S._sendTokBusy) return;
  S._sendTokBusy = true;
  const _gen = S._sendTokGen;
  setTimeout(function() {
    try {
      const card = (typeof S.cardData !== 'undefined') ? S.cardData : null;
      const msgs = (typeof getCurrentMessages === 'function') ? getCurrentMessages() : [];
      const qa = window.__cwQuickAction;
      window.__cwQuickAction = null;
      window.__cwMeasuring = true;
      const base = buildPrompt(card, false, msgs, '');
      const baseTok = countTokens(base);
      const cache = {};
      SEND_TOGGLE_DEFS.forEach(function(d) {
        if (d.k === 'allCard') return;
        if (!_sgOn(d.k)) { cache[d.k] = 0; return; }
        const prev = _sendToggles[d.k];
        _sendToggles[d.k] = false;
        const off = buildPrompt(card, false, msgs, '');
        _sendToggles[d.k] = prev;
        cache[d.k] = Math.max(0, baseTok - countTokens(off));
      });
      if (!_sgOn('allCard')) {
        cache.allCard = 0;
      } else {
        const prevAll = SEND_CARD_KEYS.map(function(k) { return _sendToggles[k]; });
        SEND_CARD_KEYS.forEach(function(k) { _sendToggles[k] = false; });
        const offAll = buildPrompt(card, false, msgs, '');
        SEND_CARD_KEYS.forEach(function(k, i) { _sendToggles[k] = prevAll[i]; });
        cache.allCard = Math.max(0, baseTok - countTokens(offAll));
      }
      if (_gen === S._sendTokGen) {
        S._sendTokCache = cache;
        S._sendTokTotal = baseTok;
        S._sendTokMeasured = true;
        try { window.__cwLastPromptTokens = baseTok; } catch (_e) {}
      }
      window.__cwQuickAction = qa;
    } catch (_e) {}
    window.__cwMeasuring = false;
    S._sendTokBusy = false;
    _sendRefreshTokenLabels();
    _sendRefreshStats();
    if (_gen !== S._sendTokGen) setTimeout(_sendMeasureTokens, 60);
  }, 40);
}

export function _sendRefreshStats() {
  try {
    const D = _sendDoc();
    const on = SEND_TOGGLE_DEFS.filter(function(d) { return _sgOn(d.k); }).length;
    const cnt = D.getElementById('cwSendCount');
    if (cnt) cnt.textContent = '已开启 ' + on + '/' + SEND_TOGGLE_DEFS.length + ' 项';
    const tok = D.getElementById('cwSendTok');
    if (tok) {
      const v = S._sendTokMeasured ? S._sendTokTotal : Number(window.__cwLastPromptTokens || 0);
      tok.textContent = v > 0 ? ((S._sendTokMeasured ? '本轮约 ' : '上轮提示词约 ') + v.toLocaleString() + ' tokens') : '正在计算…';
    }
  } catch (_e) {}
}

export function _sendRefreshCards() {
  try {
    const D = _sendDoc();
    const root = D.getElementById('sendContentPanel');
    if (!root) return;
    SEND_TOGGLE_DEFS.forEach(function(d) {
      const card = root.querySelector('.cw-send-card[data-k="' + d.k + '"]');
      if (!card) return;
      const on = _sgOn(d.k);
      card.classList.toggle('on', on);
      card.classList.toggle('off', !on);
      const sw = card.querySelector('.cw-switch');
      if (sw) { sw.classList.toggle('on', on); sw.setAttribute('aria-checked', on ? 'true' : 'false'); }
    });
    _sendRefreshTokenLabels();
    _sendRefreshStats();
  } catch (_e) {}
}

export function _sendApplyPreset(name) {
  try {
    if (name === 'all') { SEND_TOGGLE_KEYS.forEach(function(k) { _sendToggles[k] = true; }); }
    else if (name === 'none') { SEND_TOGGLE_KEYS.forEach(function(k) { _sendToggles[k] = false; }); }
    else if (name === 'saver') {
      SEND_TOGGLE_KEYS.forEach(function(k) { _sendToggles[k] = false; });
      ['core', 'latest', 'lineEdit', 'worldName', 'worldDesc', 'personaFields', 'firstMes', 'entries'].forEach(function(k) { _sendToggles[k] = true; });
    } else {
      Object.assign(_sendToggles, SEND_TOGGLE_DEFAULTS);
      try { _sgAutoEnableDomainToggles(S.cardData); } catch (_e2) {}
    }
    SEND_TOGGLE_KEYS.forEach(function(k) { _sgTouch(k); });
    try { localStorage.setItem('szxq_send_toggles', JSON.stringify(_sendToggles)); } catch (_e3) {}
    _sendRefreshCards();
    _sendInvalidateTokens();
    setTimeout(_sendMeasureTokens, 60);
  } catch (_e) {}
}

export function _sendToggleKey(k) {
  const def = SEND_TOGGLE_DEFS.filter(function(d) { return d.k === k; })[0];
  if (!def) return;
  if (k === 'allCard') {
    const on = !_sgOn('allCard');
    SEND_CARD_KEYS.forEach(function(ck) { _sendToggles[ck] = on; _sgTouch(ck); });
    _sgSet('allCard', on);
    _sendRefreshCards();
    return;
  }
  const next = !_sgOn(k);
  if (!next && def.danger) {
    const ask = S._sendUIConfirm || (typeof uiConfirm === 'function' ? uiConfirm : null);
    if (ask) {
      ask('关掉「' + def.title + '」后，AI 可能不按格式输出，修改可能存不进卡片。确定关闭吗？', { title: '关闭关键内容', danger: true, okText: '仍然关闭' }).then(function(ok) {
        if (!ok) return;
        _sgSet(k, false);
        _sendRefreshCards();
      });
      return;
    }
  }
  _sgSet(k, next);
  if (SEND_CARD_KEYS.indexOf(k) >= 0) {
    try { _sgSet('allCard', _sgOn('allCard')); } catch (_e) {}
  }
  _sendRefreshCards();
  _sendInvalidateTokens();
  setTimeout(_sendMeasureTokens, 60);
}

