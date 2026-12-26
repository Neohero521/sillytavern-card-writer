import { _cancelCurrentGeneration, callAI } from './generate.js';
import { callAIStream } from './stream.js';
import { classifyError } from '../core/errors.js';
import { CwErrors, logWarn } from '../core/toast.js';


  // ★★★ v235 CwAI：AI 调用的唯一入口（第四个命名空间）★★★
  //   以前"调 AI"有三条路（callAI / callAIStream / 直接 generate），失败语义各写各的。
  //   现在统一走 CwAI：计数、计时、失败归类（CwErrors）、取消，都在这一层完成；
  //   调用方只需要 await CwAI.call(...) / CwAI.stream(...)，不再关心回退链与错误格式。
  export const CwAI = (function () {
    let _calls = 0;
    let _failures = 0;
    let _lastLatency = 0;
    let _lastError = null;
    function _wrap(kind, fn) {
      _calls++;
      const t0 = Date.now();
      const _fail = function (e) {
        _failures++;
        try { _lastError = classifyError(e); } catch (_ce) { _lastError = null; }
        try { CwErrors.record(e, 'CwAI.' + kind); } catch (_re) {}
        throw e;
      };
      try {
        const r = fn();
        if (r && typeof r.then === 'function') {
          return r.then(function (v) {
            _lastLatency = Date.now() - t0;
            return v;
          }, _fail);
        }
        _lastLatency = Date.now() - t0;
        return r;
      } catch (e) {
        return _fail(e);
      }
    }
    function call(prompt, opts) { return _wrap('call', function () { return callAI(prompt, opts); }); }
    function stream(prompt, handlers) { return _wrap('stream', function () { return callAIStream(prompt, handlers); }); }
    function cancel() {
      try { return _cancelCurrentGeneration(); } catch (e) { logWarn('CwAI.cancel', e); }
    }
    function stats() {
      return { calls: _calls, failures: _failures, lastLatency: _lastLatency, lastError: _lastError };
    }
    return { call: call, stream: stream, cancel: cancel, stats: stats };
  })();

