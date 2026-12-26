import { logWarn } from '../core/toast.js';


  // ===== 酒馆直接写入 API 适配层（借鉴 javascript-format (7).js）=====
  // 在 iframe 内通过 window.parent 访问酒馆原生 API，实现角色卡直接写入

  // 获取酒馆 API 函数（兼容 iframe 上下文）
  // 查找顺序（遵循 tavern_helper_template @types/function/index.d.ts）：
  //   1. window[name]                     —— 全局导出（最老版 ST 助手）
  //   2. window.parent[name]              —— iframe 内访问父窗口的全局
  //   3. window.TavernHelper[name]        —— 新版：所有函数统一挂在 TavernHelper 命名空间下
  //   4. window.parent.TavernHelper[name] —— iframe 内访问父窗口的 TavernHelper
  //   5. SillyTavern.getContext()[name]   —— 新版 ST 稳定接口（@types/iframe/exported.sillytavern.d.ts）
  //   6. 全局 getContext()[name] / window.parent.getContext()[name]
  export function _tavernFn(name) {
    try {
      if (typeof window[name] === 'function') return window[name];
      if (window.parent && typeof window.parent[name] === 'function') return window.parent[name];
      if (typeof window.TavernHelper !== 'undefined' && window.TavernHelper && typeof window.TavernHelper[name] === 'function') return window.TavernHelper[name];
      if (window.parent && typeof window.parent.TavernHelper !== 'undefined' && window.parent.TavernHelper && typeof window.parent.TavernHelper[name] === 'function') return window.parent.TavernHelper[name];
    } catch (e) { logWarn("_tavernFn", e); }
    // 兼容新版 SillyTavern（1.12+）：部分函数从 window 全局移到 SillyTavern.getContext() 上下文对象
    try {
      const _st = _tavern();
      if (_st && typeof _st.getContext === 'function') {
        const _ctx = _st.getContext();
        if (_ctx && typeof _ctx[name] === 'function') return _ctx[name];
      }
      if (typeof getContext === 'function') {
        const _ctx2 = getContext();
        if (_ctx2 && typeof _ctx2[name] === 'function') return _ctx2[name];
      }
      if (window.parent && typeof window.parent.getContext === 'function') {
        const _ctx3 = window.parent.getContext();
        if (_ctx3 && typeof _ctx3[name] === 'function') return _ctx3[name];
      }
    } catch (e2) { logWarn("_tavernFn", e2); }
    return null;
  }



  // 获取 SillyTavern 对象
  // ★插件修复：ST 1.19 的 SillyTavern 全局只剩 libs/getContext，characters/getCharacters/
  //   unshallowCharacter 等已迁到 getContext() 返回的上下文；原版直接读 SillyTavern.characters
  //   会得到 undefined（实测写入酒馆报“无法访问酒馆角色列表”）。这里做一层兼容代理，
  //   先查 SillyTavern 自身，再自动落到 getContext()，不改变原版 saveCharacter 的任何业务逻辑。
  export function _tavern() {
    try {
      let st = null;
      if (typeof SillyTavern !== 'undefined' && SillyTavern) st = SillyTavern;
      else if (window.parent && window.parent.SillyTavern) st = window.parent.SillyTavern;
      if (!st) return null;
      let ctx = null;
      try { if (typeof st.getContext === 'function') ctx = st.getContext(); } catch (_ctxErr) {}
      if (!ctx || st.characters) return st;
      return new Proxy(st, {
        get: function(target, prop) {
          if (prop in target) {
            const v = target[prop];
            return (typeof v === 'function') ? v.bind(target) : v;
          }
          if (ctx && prop in ctx) {
            const v = ctx[prop];
            return (typeof v === 'function') ? v.bind(ctx) : v;
          }
          return undefined;
        },
        has: function(target, prop) {
          return (prop in target) || !!(ctx && prop in ctx);
        }
      });
    } catch (e) { logWarn("_tavern", e); }
    return null;
  }



  // 生成唯一 ID
  export function _genId(prefix) {
    return prefix + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  }



  // 判断是否为中止错误
  export function _isAbortError(err) {
    if (err instanceof DOMException && err.name === 'AbortError') return true;
    if (err instanceof Error && err.name === 'AbortError') return true;
    const msg = err instanceof Error ? err.message : String(err);
    return /(?:operation was aborted|request was aborted|\baborted\b)/iu.test(msg);
  }



  // 带重试的异步操作（应对酒馆中止）
  export async function _tavernRetry(label, fn) {
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return await fn();
      } catch (e) {
        if (!_isAbortError(e)) throw e;
        lastErr = e;
        console.warn('[我的写卡器] ' + label + '被中止，准备重试（' + attempt + '/3）', e);
        if (attempt < 3) await new Promise(function(r) {
          setTimeout(r, 350 * attempt);
        });
      }
    }
    const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    throw new Error(label + '连续被中止，请确认页面没有刷新或断开后重试（原始错误：' + msg + '）');
  }



  // 刷新角色列表
  export async function _refreshCharacterList() {
    const st = _tavern();
    if (st && typeof st.getCharacters === 'function') {
      await _tavernRetry('刷新角色列表', function() {
        return st.getCharacters();
      });
    }
  }

