import { _HARNESS_STATE, _hHash } from './state.js';

  // 读操作登记观察（present + 版本戳）
  export function _hObservePresent(assetKey, content) {
    const t = String(content == null ? '' : content);
    _HARNESS_STATE.observed[assetKey] = { kind: 'present', version: { len: t.length, hash: _hHash(t) }, at: Date.now() };
  }


  // 写操作后刷新观察（编辑本身也是最新观察者）
  export function _hObserveAfterWrite(assetKey, content) {
    _hObservePresent(assetKey, content);
  }


  // 删除操作登记观察（absent）
  export function _hObserveAbsent(assetKey) {
    _HARNESS_STATE.observed[assetKey] = { kind: 'absent', at: Date.now() };
  }


  // 编辑前置检查（harness fs-observation-policy editIntent）：返回 null=放行，字符串=拒绝原因
  export function _hRequireObserved(assetKey, targetLabel) {
    const o = _HARNESS_STATE.observed[assetKey];
    if (!o) {
      return '⛔【先读才能改】本会话尚未 read 过「' + targetLabel + '」——请先发一个 `_action: read`（或 search）查看目标原文，再发起编辑（deepseek-harness fs-observation-policy 同款：edit requires reading first）';
    }
    if (o.kind === 'absent') {
      return '⛔【先读才能改】「' + targetLabel + '」已确认不存在（可能已被删除）——请先 read/search 核对目标名';
    }
    return null;
  }


  // 版本 CAS 校验（编辑块带 _version: len@hash 时校验）：返回 null=匹配，字符串=不匹配提示
  export function _hCheckVersion(assetKey, claimedVersion, targetLabel) {
    if (!claimedVersion) return null;
    const o = _HARNESS_STATE.observed[assetKey];
    if (!o || o.kind !== 'present') return null; // 无观察记录不校验（观察策略已另行把关）
    const c = String(claimedVersion);
    const expect = o.version.len + '@' + o.version.hash;
    if (c === expect || c === String(o.version.len) || c === String(o.version.hash)) return null;
    return '⛔【版本过期】「' + targetLabel + '」自你 read 后已变化（当前版本 ' + expect + '，你提交了 ' + c + '）——请重新 `_action: read` 拿最新原文与版本号，再基于新版本编辑（deepseek-harness replaceIfVersion CAS 同款）';
  }


  // 读取当前版本戳（供 read 回显给 AI）
  export function _hVersionStamp(assetKey) {
    const o = _HARNESS_STATE.observed[assetKey];
    if (!o || o.kind !== 'present') return null;
    return o.version.len + '@' + o.version.hash;
  }


  // 重复调用检测（harness repeat-tool-reminder）：同操作块连续 N 次 → 提醒
  export const _H_REPEAT_THRESHOLDS = [3, 5, 8];

export function _hTrackRepeat(opId) {
    const c = (_HARNESS_STATE.repeatCalls[opId] || 0) + 1;
    _HARNESS_STATE.repeatCalls[opId] = c;
    // 上限保护：防止无界增长（极端循环场景）
    if (Object.keys(_HARNESS_STATE.repeatCalls).length > 200) _HARNESS_STATE.repeatCalls = {};
    if (_H_REPEAT_THRESHOLDS.indexOf(c) >= 0) {
      return { count: c, remind: true, gentle: c === 3 };
    }
    return { count: c, remind: false };
  }

export function _hResetRepeat(opId) {
    delete _HARNESS_STATE.repeatCalls[opId];
  }

export function _hOpId(action, key, body) {
    return action + '|' + String(key || '') + '|' + _hHash(String(body || ''));
  }

