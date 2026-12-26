
export function showToast(msg, type, duration, opts) {
    type = type || 'info';
    if (type === 'warn') type = 'warning';
    // ★v227：编辑器打开时优先用 iframe 内的提示条——父页面 toastr 会被全屏 iframe 盖住（实际看不见）
    try {
      if (typeof window !== 'undefined' && typeof window.__cwToast === 'function') {
        if (window.__cwToast(msg, type, duration, opts)) return;
      }
    } catch (_cwToastErr) {}
    try {
      if (window.parent && window.parent.toastr && window.parent.toastr[type]) window.parent.toastr[type](msg);
      else if (typeof toastr !== 'undefined' && toastr && toastr[type]) toastr[type](msg);
      else if (window.parent && window.parent.toastr) window.parent.toastr.info(msg);
      else alert(msg);
    } catch (e) {
      try {
        alert(msg);
      } catch (_) {
        console.log(msg);
      }
    }
  }



  // ============================================================================
  // 分级日志与空值守卫（SECTION 2 基础工具）
  //  - logWarn：可降级错误（图标缺失、解析回退等），仅 console 留痕，不打断用户
  //  - logError：严重错误（AI 响应解析/合并失败等），console 带 scope 输出 + 可选 toast
  // 空值兜底统一语义：safeStr→''，safeArr→[]，safeObj→{}
  // ============================================================================
  export function logWarn(scope, err) {
    try {
      console.warn('[我的写卡器·' + scope + ']', err === undefined ? '' : err);
    } catch (_) {}
  }

export function logError(scope, err, userMsg) {
    try {
      console.error('[我的写卡器·' + scope + ']', err && err.stack ? err.stack : err);
    } catch (_) {}
    // ★v229：所有 logError 都进诊断日志（★v231 改走 CwErrors.record）
    try { CwErrors.record(err, scope); } catch (_) {}
    if (userMsg) {
      try {
        showToast(userMsg, 'error', 6000);
      } catch (_) {}
    }
  }



  // ★★★ v229 错误模型 → ★v231 命名空间化（CwErrors）★★★
  //   目标：错误不再是一条拼接的技术字符串，而是「一句话原因 + 一句可操作建议 + 可展开的技术详情」。
  //   v231：收进显式命名空间，内部实现不再污染模块作用域；外部保留同名别名（过渡期零改动）。
  export const CwErrors = (function () {
  const _cwErrorLog = [];
  const _cwErrorThrottle = {};
  const CW_ERR_MAX = 50;
  function _cwErrDetail(err) {
    if (!err) return '';
    if (typeof err === 'string') return err;
    const parts = [];
    if (err.message) parts.push(String(err.message));
    if (err.stack) parts.push(String(err.stack).split('\n').slice(0, 6).join('\n'));
    return parts.join('\n') || String(err);
  }
  function classifyError(err) {
    const raw = (err && err.message) ? String(err.message) : String(err || '');
    const detail = _cwErrDetail(err);
    const low = raw.toLowerCase();
    // 用户主动中止：不是错误，不打扰
    if (raw.indexOf('__USER_ABORT__') >= 0 || low.indexOf('abort') >= 0) {
      return { code: 'aborted', title: '已停止', message: '本次生成已停止。', hint: '', detail: detail, retryable: false, silent: true };
    }
    // ★v327.6：图片错误单独归类；图片与文字共用生成函数，不再提示“图片接口不存在”。
    if ((err && (err.cwCode === 'vision-unavailable' || err.cwCode === 'vision-unsupported' || err.cwCode === 'vision-request-failed')) ||
        /图片视觉通道|当前模型.*(?:图片|视觉)|不支持.*(?:图片|视觉)|image input.*not supported|vision.*not supported/i.test(raw)) {
      const _visionCode = err && err.cwCode;
      const _noApi = _visionCode === 'vision-unavailable';
      const _requestFailed = _visionCode === 'vision-request-failed';
      return {
        code: _requestFailed ? 'vision-request-failed' : (_noApi ? 'vision-unavailable' : 'vision-unsupported'),
        title: _requestFailed ? '图片发送失败' : (_noApi ? '图片没有发送成功' : '当前模型无法读取图片'),
        message: _requestFailed
          ? '视觉请求已经发出，但没有拿到有效回复；图片没有被降级成普通文字。'
          : (_noApi
          ? '写卡器找不到与文字共用的模型生成函数，图片没有被发送。'
          : '模型后端拒绝了这次图片请求，或当前模型不支持视觉输入。'),
        hint: (err && err.cwHint) || (_requestFailed
          ? '请检查模型连接与视觉权限后重试；也可先在酒馆普通聊天里测试同一张图。'
          : (_noApi
          ? '请确认酒馆模型已连接并刷新脚本；若文字也无法生成，请重启酒馆。'
          : '请在酒馆中切换到支持图片输入的多模态模型（例如 GPT-4o、Claude 3.5+、Gemini 1.5+ 或对应中转站的视觉模型），再重新发送。')),
        detail: detail, retryable: true
      };
    }
    if (low.indexOf('timeout') >= 0 || low.indexOf('timed out') >= 0 || raw.indexOf('超时') >= 0) {
      return {
        code: 'timeout', title: 'AI 响应超时',
        message: 'AI 模型太久没有返回结果。',
        hint: '可以点「继续」重试，或先在酒馆里确认模型可用、网络正常。',
        detail: detail, retryable: true
      };
    }
    if (low.indexOf('ai调用失败') >= 0 || raw.indexOf('AI调用失败') >= 0 ||
        low.indexOf('no generation') >= 0 || low.indexOf('not available') >= 0 ||
        low.indexOf('is not defined') >= 0 && low.indexOf('generate') >= 0) {
      return {
        code: 'ai-unavailable', title: '连接不上 AI 模型',
        message: '写卡器试了所有可用的调用方式，都没能拿到 AI 回复。',
        hint: '请检查：① 酒馆里已选择模型且能正常对话；② 「JS-Slash-Runner」插件已启用；③ 网络正常。',
        detail: detail, retryable: true
      };
    }
    if (low.indexOf('json') >= 0 || raw.indexOf('Unexpected token') >= 0 || low.indexOf('parse') >= 0) {
      return {
        code: 'parse', title: 'AI 返回的内容格式不对',
        message: 'AI 这次没有按约定格式输出，写卡器没能解析。',
        hint: '可以点「重新生成」再试一次；连续出现时，在消息里要求 AI「只输出操作块」。',
        detail: detail, retryable: true
      };
    }
    // ★v295：浏览器本地存储容量问题——先于 AI quota 判定（QuotaExceededError 等浏览器错误
    //   消息也含 quota 字样，必须先排除；"空间不足"是写卡器自身存储失败文案的强特征）
    if (raw.indexOf('QuotaExceededError') >= 0 || raw.indexOf('NS_ERROR_DOM_QUOTA') >= 0 ||
        low.indexOf('localstorage') >= 0 || low.indexOf('storage') >= 0 ||
        raw.indexOf('空间不足') >= 0 || raw.indexOf('本地存储') >= 0) {
      return {
        code: 'storage', title: '本地存储空间不足',
        message: '卡片数据太大，浏览器本地存储装不下了。',
        hint: '已尝试转入扩展存储；如仍失败，请先导出角色卡 JSON 备份，再精简内容。',
        detail: detail, retryable: false
      };
    }
    // ★v295 修复（用户实况："token 额度用完了就出现本地存储不足提示"）：
    //   AI 服务的额度/配额用尽（OpenAI "You exceeded your current quota"、豆包"配额不足/
    //   额度用尽"等）错误消息含 quota/配额/额度/余额 字样，旧逻辑被 low.indexOf('quota')
    //   一刀切归进上面的 storage 分支，误报"本地存储空间不足"、并提示精简卡片。
    //   现在单独归类：AI 额度用尽 ≠ 浏览器存储问题，提示可操作建议且明确数据不丢。
    if (low.indexOf('quota') >= 0 || raw.indexOf('配额') >= 0 || raw.indexOf('额度') >= 0 ||
        raw.indexOf('余额不足') >= 0 || raw.indexOf('token不足') >= 0 || raw.indexOf('tokens不足') >= 0) {
      return {
        code: 'ai-quota', title: 'AI 额度/配额用尽',
        message: 'AI 服务的请求额度（token/配额）用完了，暂时无法生成。',
        hint: '① 等待额度重置，或到 AI 服务后台充值/提升配额；② 已生成的卡片内容都保存在本地，不会丢失。',
        detail: detail, retryable: true
      };
    }
    // ★v296：上游 API 服务不可用（502/503/ECONNRESET/ECONNREFUSED/429 等中转站或模型服务故障）——
    //   与"本地网络断连"区分开：写卡器代码无问题，等上游恢复即可（用户实况：stapi.cc.cd 502
    //   ECONNRESET 连发，误以为写卡器坏了；实际是上游网关/模型服务暂时不可用）
    if (low.indexOf('502') >= 0 || low.indexOf('503') >= 0 || low.indexOf('econnreset') >= 0 ||
        low.indexOf('econnrefused') >= 0 || low.indexOf('socket hang up') >= 0 || low.indexOf('502 bad gateway') >= 0) {
      return {
        code: 'upstream-down', title: '上游 AI 服务暂不可用',
        message: 'AI 中转站/模型服务暂时连不上（HTTP 502/连接被重置）。',
        hint: '① 稍等 1-2 分钟重试（上游瞬时故障常见）；② 检查中转站状态/额度；③ 写卡器本身无问题，已保存的内容都在。',
        detail: detail, retryable: true
      };
    }
    if (low.indexOf('network') >= 0 || low.indexOf('fetch') >= 0 || low.indexOf('failed to fetch') >= 0) {
      return {
        code: 'network', title: '网络请求失败',
        message: '与酒馆/模型服务的连接中断了。',
        hint: '检查网络后重试；如果是本地模型，确认服务还在运行。',
        detail: detail, retryable: true
      };
    }
    return {
      code: 'unknown', title: '出错了',
      message: '操作没有完成。',
      hint: '可以重试一次；若反复出现，用「更多 → 导出诊断」把信息发给我。',
      detail: detail, retryable: true
    };
  }
  // opts: { silent:true 不弹提示, scope:'...', toastType:'error' }
  function reportError(err, scope, opts) {
    opts = opts || {};
    const cls = classifyError(err);
    // ★v296：同类错误 60 秒内只记一条日志——上游故障（如 stapi.cc.cd 502 ECONNRESET）会以多个
    //   scope（callAIChat / CwAI.stream）连发，日志/诊断报告被同一故障刷屏。
    //   签名 = code + 详情前 120 字符，跨 scope 也能合并成一条。toast 提示仍走下方 30 秒节流。
    const _logKey = 'log|' + cls.code + '|' + String(cls.detail || cls.message || '').slice(0, 120);
    const _nowLog = Date.now();
    if (!(_cwErrorThrottle[_logKey] && _nowLog - _cwErrorThrottle[_logKey] < 60000)) {
      _cwErrorThrottle[_logKey] = _nowLog;
      try {
        _cwErrorLog.push({
          at: _nowLog,
          scope: scope || '',
          code: cls.code,
          message: cls.message,
          detail: cls.detail
        });
        if (_cwErrorLog.length > CW_ERR_MAX) _cwErrorLog.shift();
      } catch (_) {}
    }
    try {
      console.error('[我的写卡器·' + (scope || 'error') + ']', cls.code, cls.detail);
    } catch (_) {}
    if (cls.silent || opts.silent) return cls;
    // 同类错误 30 秒内只提示一次，避免错误风暴刷屏（日志仍然全量记录）
    const key = cls.code + '|' + (scope || '');
    const now = Date.now();
    if (!_cwErrorThrottle[key] || now - _cwErrorThrottle[key] > 30000) {
      _cwErrorThrottle[key] = now;
      try {
        showToast(cls.message + (cls.hint ? ('\n' + cls.hint) : ''), opts.toastType || 'error', 7000, { detail: cls.detail });
      } catch (_) {}
    }
    return cls;
  }
  function recordError(err, scope) {
    try {
      const c = classifyError(err);
      _cwErrorLog.push({ at: Date.now(), scope: scope || '', code: c.code, message: c.message, detail: c.detail });
      if (_cwErrorLog.length > CW_ERR_MAX) _cwErrorLog.shift();
      return c;
    } catch (_) { return null; }
  }
  function getErrorLog() { return _cwErrorLog.slice(); }
  return { detail: _cwErrDetail, classify: classifyError, report: reportError, record: recordError, log: getErrorLog };
  })();

