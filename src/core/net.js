

  // ★★★ v315「请求抓包」：不再猜，直接记录真实发出的请求体 ★★★
  //   用户实况：预设 30000、界面上限 auto，输出仍停在 4092。上一个猜测（本地缓存被污染）已被否掉。
  //   唯一可靠的办法是把 ST 真正 POST 出去的 chat-completions 请求体抓下来，看 max_tokens 到底发了多少、
  //   以及服务端返回的 finish_reason 是不是 "length"（= 被截断）。只旁听、不改请求。
  export function _cwWireRec(url, body) {
    try {
      if (!/\/api\/backends\/chat-completions\/generate/.test(String(url || ''))) return null;
      const rec = {
        at: Date.now(),
        model: body ? body.model : '',
        maxTokens: body && body.max_tokens !== undefined ? body.max_tokens : null,
        maxCompletion: body && body.max_completion_tokens !== undefined ? body.max_completion_tokens : null,
        stream: !!(body && body.stream),
        status: 0,
        finish: '',
        bytes: 0
      };
      try {
        window.__cwWire = window.__cwWire || [];
        window.__cwWire.unshift(rec);
        if (window.__cwWire.length > 8) window.__cwWire.pop();
        window.__cwWireLast = rec;
      } catch (_pwErr) {}
      return rec;
    } catch (_wrErr) { return null; }
  }

export function _cwWireInstall() {
    try {
      if (window.__cwWireTapInstalled) return;
      if (typeof window.fetch !== 'function') return;
      window.__cwWireTapInstalled = true;
      // 默认档位就是 parity（对齐 329.59），抓包层先按它工作；面板/生成时会再同步一次
      if (window.__cwTokMode === undefined || window.__cwTokMode === null) window.__cwTokMode = 'follow';
      const _of = window.fetch.bind(window);
      window.fetch = function(input, init) {
        let url = '';
        try { url = String(typeof input === 'string' ? input : ((input && input.url) || '')); } catch (_uErr) {}
        let body = null;
        if (/\/api\/backends\/chat-completions\/generate/.test(url)) {
          try { body = JSON.parse(String((init && init.body) || '')); } catch (_jErr) {}
        }
        // ★v319「对齐 329.59」模式：把 max_tokens 抬到保底（32768 / 4h·4c·4n 65536），
        //   只加不减；若该渠道已因 400 暴露过真实上限，则收敛到实测值（与 329.59 的 lkTokFloor/lkClampTok 一致）。
        let stripped = false;
        let floored = null;
        if (body && window.__cwTokMode === 'parity') {
          try {
            const _m = String(body.model || '').toLowerCase();
            let _floor = (/gemini-4-(hydrogen|carbon|neon)/.test(_m) || /(^|[^a-z])(4h|4c|4n)([^a-z]|$)/.test(_m)) ? 65536 : 32768;
            let _learned = 0;
            try {
              const _raw = String(localStorage.getItem('szxq_model_out_cap') || '');
              if (_raw && _raw.charAt(0) === '{') {
                const _o = JSON.parse(_raw);
                const _c = Number(_o && _o.cap);
                if (isFinite(_c) && _c > 0) _learned = _c;
              }
            } catch (_lcErr) {}
            if (_learned > 0 && _learned < _floor) _floor = _learned;
            ['max_tokens', 'max_completion_tokens'].forEach(function(k) {
              const _v = body[k];
              if (typeof _v === 'number' && isFinite(_v)) {
                if (_v < _floor) { body[k] = _floor; floored = _floor; }
                else if (_learned > 0 && _v > _learned) { body[k] = _learned; floored = _learned; }
              }
            });
            if (body.generationConfig && typeof body.generationConfig.maxOutputTokens === 'number' && body.generationConfig.maxOutputTokens < _floor) {
              body.generationConfig.maxOutputTokens = _floor;
              floored = _floor;
            }
            if (floored !== null && init && typeof init === 'object') init = Object.assign({}, init, { body: JSON.stringify(body) });
          } catch (_pErr) { floored = null; }
        }
        // ★v317「不设上限」模式：把 max_tokens / max_completion_tokens 从请求体里删掉，
        //   让服务端按自己的默认（通常=模型最大输出）来，客户端一个字都不设。
        if (body && window.__cwStripMaxTokens && (body.max_tokens !== undefined || body.max_completion_tokens !== undefined)) {
          try {
            delete body.max_tokens;
            delete body.max_completion_tokens;
            stripped = true;
            if (init && typeof init === 'object') init = Object.assign({}, init, { body: JSON.stringify(body) });
          } catch (_sErr) { stripped = false; }
        }
        const rec = body ? _cwWireRec(url, body) : null;
        if (rec && stripped) { try { rec.stripped = true; } catch (_rsErr) {} }
        if (rec && floored !== null) { try { rec.floored = floored; } catch (_rfErr) {} }
        const p = _of(input, init);
        if (rec && p && typeof p.then === 'function') {
          p.then(function(res) {
            try {
              rec.status = res.status;
              const cl = res.clone();
              cl.text().then(function(txt) {
                try {
                  rec.bytes = String(txt || '').length;
                  const m = String(txt || '').match(/"finish_reason"\s*:\s*"([A-Za-z_]+)"/g);
                  if (m && m.length) {
                    const last = m[m.length - 1];
                    const fm = last.match(/"finish_reason"\s*:\s*"([A-Za-z_]+)"/);
                    rec.finish = fm ? fm[1] : '';
                  }
                } catch (_tErr) {}
              }).catch(function() {});
            } catch (_cErr) {}
          }, function() {});
        }
        return p;
      };
      console.log('%c[写卡器] 请求抓包已开启：右上/面板「上次请求」会显示真实 max_tokens 与 finish_reason', 'color:#2a6fd1');
    } catch (_wiErr) {}
  }

