import { logWarn, showToast } from '../core/toast.js';
import { _tavern } from '../st/tavern-core.js';
import { _sendDoc } from '../ui/send-panel.js';


  // ============================================================================
  // 档位判定信号词（顶层唯一事实源）：client 提示注入 + option 剥离共用
  // 档 3 · 重大调整 = 用户消息含删除/清空/方向冲突信号
  // ⚠️只放"明显信号"，避免误伤档 1/2；宁可漏判走档 2，不可错判剥夺 AI 判档权
  // ============================================================================
  export const MAJOR_CHANGE_SIGNALS_RE = /(全部删|清空全部|推翻|另起炉灶|整张卡重做|从头重做|全部重写)/;

   // ★P2-11：删"删除/清空/重来"单薄词——"重来一下"不再是档3信号

  // ============================================================================
  // SECTION 4  写卡预设 + 系统提示词（注入到每一次 AI 请求的 system prompt）
  // ============================================================================
  // ===== 【写卡预设】生成参数默认值（对齐写卡.json 数值） =====
  // ★v310：max_tokens 不再是这里的一条死参数——见下方 _cwBuildGenParams。
  export const TAVERN_GENERATION_PARAMS = {
    temperature: 1,
    top_p: 0.9,
    top_k: 500,
    top_a: 0,
    min_p: 0,
    repetition_penalty: 1,
    frequency_penalty: 0,
    presence_penalty: 0
  };



  // ============================================================================
  // ★v310 单次输出上限（修「大卡输出被 4096 锁死」的真根因）
  // ----------------------------------------------------------------------------
  // 真根因（实测 + 源码取证，别改错地方）：
  //   旧代码把 temperature/top_p/max_tokens…平铺进 generate()/generateRaw() 的参数对象，
  //   但酒馆助手（JS-Slash-Runner）的 GenerateConfig **根本不接受这些顶层字段**，
  //   它在 normalize 阶段只认 custom_api / overrides / tools / json_schema 等白名单字段，
  //   其余一律丢弃。所以 max_tokens:64000 从未生效，实际用的是酒馆当前预设的
  //   chatCompletionSettings.openai_max_tokens（很多人是 4096 甚至 300）。
  //   → 大段脚本/正则/HTML 一次写不完 → 被截断 → 自动续写多轮（每轮都按 4096 再切一段）
  //     → 调用次数暴增（浪费额度）、续写处语义漂移（幻觉、内容对不上）。
  // 修法：把上限塞进 custom_api（酒馆助手 wG() 唯一会读 max_tokens 的地方，
  //   且不写 apiurl/key 时「用当前 ST 源 + 只覆盖参数」，不影响用户 API 配置）。
  // ============================================================================
  export const CW_OUTPUT_TOKENS_KEY = 'szxq_output_tokens';

   // 'follow'(默认，与 329.59 一致：完全不设) | 'parity' | 'inf' | 'auto' | '8192' | 数字
  export const CW_PLUGIN_BRIDGE_KEY = 'szxq_plugin_bridge';

   // '1'(默认开) | '0'
  export const CW_GEN_ROUTE_KEY = 'szxq_gen_route';

           // 'direct'(默认，写卡器自拼提示词) | 'native'(走 ST Generate 管线)
  export const CW_OUTPUT_AUTO_FLOOR = 8192;

                   // 仅作 UI「预设偏低」提示阈值（v312 起不再用于抬升上限）
  // ★v311 学到的「这个模型真正吃得住多少次输出」：报上限错误时按阶梯试出来，成功后记住。
  //   v312 起它只在【手动档位】下参与重试与提示，auto/跟随预设不再靠它改上限（默认就是预设值）。
  export const CW_MODEL_CAP_KEY = 'szxq_model_out_cap';

export const CW_PREFER_RAW_KEY = 'szxq_prefer_raw';

         // '1' = 已确认「真上限被压」，改走 raw 通道（raw 不过预设、参数不被覆盖）
  export const CW_CAP_LADDER_MIN = 2048;

                      // 阶梯最低台阶，再低就直接跟随酒馆预设
  // ★v318「一次完成」：默认开。开启后回到 329.59 脚本版的行为——不产出 agent_plan、不逐步循环、
  //   不做失败自动修正轮，一条任务只发一次请求（截断时续写属于同一次生成），把全部操作块一次写完。
  //   关掉则恢复 Agent 逐步执行（每步一次 AI 调用，token 更好控但调用次数成倍增长）。
  // 各家后端在 max_tokens 超模型能力时的报错特征（命中就走上限阶梯，而不是换通道重发整套提示词）
  export const CW_TOKEN_LIMIT_ERR_RE = /max_tokens|max_tokens.*(exceed|limit|invalid)|maximum\s*(context|output|completion)|max.?output.?tokens|too\s+many\s+tokens|context\s+length\s+exceed|输出上限|单次输出/i;

export function _cwLsRead(key, dft) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? dft : v;
    } catch (_lsErr) { return dft; }
  }

export function _cwLsWrite(key, val) {
    try { localStorage.setItem(key, String(val)); } catch (_lsErr) {}
  }


  // ★3.1.35 正则自动化开关：AI 输出/保存时自动剥 markdown 外壳（默认开）；顶栏写入酒馆时自动同步正则（默认开）
  export function _cwRxAutoStripOn() { try { return _cwLsRead('cw_rx_auto_strip', '1') !== '0'; } catch (_) { return true; } }

export function _cwRxAutoSyncOn() { try { return _cwLsRead('cw_rx_auto_sync_on_save', '1') !== '0'; } catch (_) { return true; } }


  // 读酒馆当前上下文的生成设置（chatCompletionSettings 在主页面 ctx 上，iframe 里经桥接可写可读）
  export function _cwGenCtx() {
    try {
      const st = _tavern();
      if (st && typeof st.getContext === 'function') {
        const ctx = st.getContext();
        if (ctx) return ctx;
      }
      if (typeof window !== 'undefined' && window.parent && typeof window.parent.getContext === 'function') {
        return window.parent.getContext();
      }
    } catch (_gcErr) {}
    return null;
  }


  // 酒馆当前预设的单次输出上限（用户真正在用的那个值）
  export function _cwPresetMaxTokens() {
    try {
      const ctx = _cwGenCtx();
      const cs = ctx && ctx.chatCompletionSettings;
      const n = cs && Number(cs.openai_max_tokens);
      return (isFinite(n) && n > 0) ? n : 0;
    } catch (_pmErr) { return 0; }
  }



  // ============================================================================
  // ★3.1.34 左上角「当前酒馆模型」徽章
  //   写卡器生成经酒馆 generate 接口、_cwBuildGenParams 不写 model，模型实时跟随酒馆；
  //   本模块只做「可见 + 手动刷新同步 + 复制」，不做独立模型覆盖（避免多源参数兼容风险）。
  // ============================================================================
  export function _cwModelSourceLabel(src) {
    const s = String(src || '').toLowerCase();
    if (!s) return '酒馆默认';
    const map = {
      openai: 'OpenAI 兼容', openrouter: 'OpenRouter', claude: 'Claude', anthropic: 'Claude',
      gemini: 'Gemini', google: 'Gemini', deepseek: 'DeepSeek', groq: 'Groq', mistral: 'Mistral',
      xai: 'xAI', cohere: 'Cohere', azure_openai: 'Azure OpenAI', custom: '自定义兼容',
      textgen: '文本生成(本地)', kobold: 'KoboldAI', koboldhorde: 'Kobold Horde', novel: 'NovelAI',
      ooba: 'oobabooga', llama: 'Llama.cpp', ollama: 'Ollama', tabby: 'TabbyAPI', vllm: 'vLLM'
    };
    return map[s] || s;
  }

export function _cwReadCurrentModelInfo() {
    const info = { model: '', source: '', sourceLabel: '未知', api: '', ok: false };
    try {
      const ctx = _cwGenCtx();
      if (ctx) {
        const cs = ctx.chatCompletionSettings || ctx.oai_settings || {};
        let m = cs.model || ctx.model || '';
        if (!m && typeof ctx.getChatCompletionModel === 'function') {
          try { m = ctx.getChatCompletionModel() || ''; } catch (_gmErr) {}
        }
        info.model = String(m || '').trim();
        info.source = String(ctx.mainApi || ctx.main_api || cs.chat_completion_source || cs.main_api || '').trim();
        info.sourceLabel = _cwModelSourceLabel(info.source);
        try {
          const url = cs.custom_url || cs.api_url || cs.reverse_proxy || cs.proxy_url || '';
          if (url) info.api = String(url).replace(/^(https?:\/\/[^/]+).*$/i, '$1');
        } catch (_uErr) {}
        info.ok = !!(info.model || info.source);
      }
    } catch (_miErr) {}
    return info;
  }


  // ★3.1.35 模型徽章自动刷新开关（默认开；关闭后停止 4s 轮询与生成前刷新，仅手动同步/重开更新）
  export function _cwModelAutoRefreshOn() {
    try { return _cwLsRead('cw_model_auto_refresh', '1') !== '0'; } catch (_) { return true; }
  }

export function _cwRenderModelBadge() {
    try {
      const D = _sendDoc();
      if (!D || !D.getElementById) return;
      const badge = D.getElementById('cwModelBadge');
      if (!badge) return;
      const info = _cwReadCurrentModelInfo();
      const nameEl = D.getElementById('cwMbName');
      const srcEl = D.getElementById('cwMbSrc');
      const dotEl = D.getElementById('cwMbDot');
      const popDot = D.getElementById('cwMbPopDot');
      const popModel = D.getElementById('cwMbPopModel');
      const popSrc = D.getElementById('cwMbPopSrc');
      const popApi = D.getElementById('cwMbPopApi');
      const popTitle = D.getElementById('cwMbPopTitle');
      const label = info.model || (info.source ? info.sourceLabel : '未读取到模型');
      if (nameEl) { nameEl.textContent = label; nameEl.title = info.model || info.sourceLabel || '当前酒馆模型'; }
      if (srcEl) {
        srcEl.textContent = (info.sourceLabel && info.sourceLabel !== '未知') ? info.sourceLabel : '';
        srcEl.style.display = srcEl.textContent ? '' : 'none';
      }
      if (dotEl) { dotEl.classList.toggle('is-off', !info.ok); dotEl.classList.toggle('is-paused', !_cwModelAutoRefreshOn()); }
      if (popDot) { popDot.classList.toggle('is-off', !info.ok); popDot.classList.toggle('is-paused', !_cwModelAutoRefreshOn()); }
      const _autoBtn = D.getElementById('cwMbAuto');
      if (_autoBtn) { const _autoOn = _cwModelAutoRefreshOn(); _autoBtn.classList.toggle('on', _autoOn); _autoBtn.setAttribute('aria-checked', _autoOn ? 'true' : 'false'); }
      if (popTitle) popTitle.textContent = info.ok ? '当前酒馆模型' : '暂未读取到酒馆模型';
      if (popModel) popModel.textContent = info.model || '—（请先在酒馆选择模型并连接）';
      if (popSrc) popSrc.textContent = info.sourceLabel + (info.source ? '（' + info.source + '）' : '');
      if (popApi) popApi.textContent = info.api || '—';
      badge.title = info.model ? ('当前酒馆模型：' + info.model + '（点击查看详情 / 手动同步）') : '未读取到酒馆模型（点击重试）';
    } catch (_rErr) {}
  }

export async function _cwSyncModelBadge() {
    const D = _sendDoc();
    const btn = D && D.getElementById ? D.getElementById('cwMbRefresh') : null;
    const syncBtn = D && D.getElementById ? D.getElementById('cwMbSync') : null;
    try {
      if (btn) btn.classList.add('spinning');
      if (syncBtn) syncBtn.disabled = true;
      await new Promise(function (r) { setTimeout(r, 260); });
      _cwRenderModelBadge();
      const info = _cwReadCurrentModelInfo();
      // ★3.1.34 修复：不得声明同名形参遮蔽外层 showToast（5494 行应用内提示条）；
      //   旧写法调用处传入 true 时形参为非函数真值，if(showToast) 通过后调用即抛 TypeError。
      if (typeof showToast === 'function') {
        if (info.model) showToast('已同步当前模型：' + info.model, 'success', 2600);
        else showToast('未读取到酒馆模型，请确认酒馆已选择模型并连接', 'warning', 3200);
      }
    } catch (_sErr) {
      if (typeof showToast === 'function') showToast('模型同步失败：' + (_sErr && _sErr.message ? _sErr.message : '未知错误'), 'error');
    } finally {
      if (btn) btn.classList.remove('spinning');
      if (syncBtn) syncBtn.disabled = false;
    }
  }

export function _cwInitModelBadge() {
    try {
      const D = _sendDoc();
      if (!D || !D.getElementById) return;
      const badge = D.getElementById('cwModelBadge');
      if (!badge || badge.__cwMbBound) return;
      badge.__cwMbBound = true;
      const pop = badge.querySelector('.cw-mb-pop') || D.getElementById('cwMbPop');
      // ★3.1.59 移动竖屏：弹层 fixed 定位并 clamp 进视口（徽章在顶部栏左侧，旧 right:0 + 固定宽会把弹层推出左屏）；PC 保持 absolute 相对徽章
      const positionPop = function () {
        if (!pop || !badge.classList.contains('is-open')) return;
        const win = D.defaultView || window;
        const vw = (win && win.innerWidth) || (D.documentElement && D.documentElement.clientWidth) || 360;
        const vh = (win && win.innerHeight) || (D.documentElement && D.documentElement.clientHeight) || 640;
        // 移动窄屏（≤480，与 CSS 断点一致）走 fixed clamp；PC/宽屏保持基础 absolute 相对徽章。
        // 注意：本函数在外层作用域，不能引用内层作用域的 _cwIsMobileComposer，故直接用本文档视口宽度判断。
        const mobile = vw <= 480;
        if (!mobile) {
          pop.style.position = ''; pop.style.top = ''; pop.style.left = ''; pop.style.right = ''; pop.style.width = ''; pop.style.maxWidth = '';
          return;
        }
        const br = badge.getBoundingClientRect();
        const pw = Math.min(340, vw - 24);
        pop.style.position = 'fixed';
        pop.style.width = pw + 'px';
        pop.style.maxWidth = (vw - 24) + 'px';
        const ph = pop.offsetHeight || 220;
        const left = Math.max(12, Math.min(br.left, vw - pw - 12));
        let top = br.bottom + 8;
        if (top + ph > vh - 12) top = Math.max(12, vh - ph - 12);
        pop.style.left = left + 'px';
        pop.style.top = top + 'px';
        pop.style.right = 'auto';
      };
      const setOpen = function (open) {
        badge.classList.toggle('is-open', !!open);
        badge.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
          // display:block 后再测高/定位；rAF 兜底字体/动画首帧布局
          try { positionPop(); } catch (_) {}
          try { if (D.defaultView && D.defaultView.requestAnimationFrame) D.defaultView.requestAnimationFrame(positionPop); } catch (_) {}
        } else {
          try { if (pop) { pop.style.top = ''; pop.style.left = ''; pop.style.right = ''; pop.style.width = ''; pop.style.position = ''; pop.style.maxWidth = ''; } } catch (_) {}
        }
      };
      if (!badge.__cwMbPosBound) {
        badge.__cwMbPosBound = true;
        try {
          const win = D.defaultView || window;
          win.addEventListener('resize', positionPop, true);
          win.addEventListener('scroll', positionPop, true);
        } catch (_) {}
      }
      badge.addEventListener('click', function (e) {
        if (e.target.closest('#cwMbRefresh') || e.target.closest('.cw-mb-pop')) return;
        setOpen(!badge.classList.contains('is-open'));
      });
      badge.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(!badge.classList.contains('is-open')); }
        else if (e.key === 'Escape') { setOpen(false); }
      });
      const refreshBtn = D.getElementById('cwMbRefresh');
      if (refreshBtn) refreshBtn.addEventListener('click', function (e) { e.stopPropagation(); _cwSyncModelBadge(); });
      const syncBtn = D.getElementById('cwMbSync');
      if (syncBtn) syncBtn.addEventListener('click', function (e) { e.stopPropagation(); _cwSyncModelBadge(); });
      const copyBtn = D.getElementById('cwMbCopy');
      if (copyBtn) copyBtn.addEventListener('click', async function (e) {
        e.stopPropagation();
        const info = _cwReadCurrentModelInfo();
        const text = info.model || '';
        if (!text) { showToast('当前没有可复制的模型名', 'warning'); return; }
        let ok = false;
        try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; } } catch (_cErr) {}
        if (!ok) {
          try {
            const ta = D.createElement('textarea');
            ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
            D.body.appendChild(ta); ta.select(); D.execCommand('copy'); ta.remove(); ok = true;
          } catch (_c2Err) {}
        }
        showToast(ok ? ('已复制模型名：' + text) : '复制失败，请手动选择复制', ok ? 'success' : 'error', 2400);
      });
      const autoBtn = D.getElementById('cwMbAuto');
      if (autoBtn) autoBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        const next = !_cwModelAutoRefreshOn();
        _cwLsWrite('cw_model_auto_refresh', next ? '1' : '0');
        autoBtn.classList.toggle('on', next);
        autoBtn.setAttribute('aria-checked', next ? 'true' : 'false');
        // ★3.1.35 无论开关都立即 render：关闭时让徽章主状态点与 popover 标题点立刻变灰（is-paused），并统一同步 switch 态；render 只更新文本/点/开关，不改变 popover 开合
        try { _cwRenderModelBadge(); } catch (_) {}
        if (next) { showToast('已开启模型自动刷新', 'success', 2000); }
        else { showToast('已关闭模型自动刷新，状态点已变灰；仅手动同步或重开写卡器时更新', 'info', 2800); }
      });
      D.addEventListener('click', function (e) {
        if (badge.classList.contains('is-open') && !e.target.closest('#cwModelBadge')) setOpen(false);
      }, true);
      _cwRenderModelBadge();
      if (!window.__cwModelBadgeTimer) {
        window.__cwModelBadgeTimer = setInterval(function () {
          try {
            if (!_cwModelAutoRefreshOn()) return; // ★3.1.35 关闭自动刷新后停止轮询渲染
            const dd = _sendDoc();
            const b = dd && dd.getElementById ? dd.getElementById('cwModelBadge') : null;
            if (b && !dd.hidden) _cwRenderModelBadge();
          } catch (_tErr) {}
        }, 4000);
      }
    } catch (_initErr) { try { logWarn('_cwInitModelBadge', _initErr); } catch (_) {} }
  }

export function _cwOutputTokenPref() {
    const v = _cwLsRead(CW_OUTPUT_TOKENS_KEY, 'follow');
    // ★v320 'follow' = 与 329.59 完全一致（默认）：插件一个字都不改请求，max_tokens 就是酒馆预设。
    //   依据：329.59 把 max_tokens:64000 平铺在 generate() 顶层，而酒馆助手 oK() 白名单会丢弃顶层字段，
    //   实测（传 64000）真实请求仍是预设值 → 脚本版的真实行为就是"不设上限、跟随预设"。
    // ★v319 'parity' = 抓包层抬到 32768/65536（可手动选，比预设更激进）。
    // ★v317 'inf' = 把字段从请求体删掉，交给服务端默认。
    if (v === 'parity' || v === 'inf' || v === 'auto' || v === 'follow') {
      try { window.__cwTokMode = v; } catch (_imErr) {}
      try { window.__cwStripMaxTokens = (v === 'inf'); } catch (_im2Err0) {}
      return v;
    }
    try { window.__cwStripMaxTokens = false; window.__cwTokMode = v; } catch (_im2Err) {}
    const n = Number(v);
    return (isFinite(n) && n > 0) ? String(n) : 'inf';
  }


  // 写卡器本次要请求的输出上限；0 = 不覆盖（跟随酒馆预设）
  export function _cwOutputTokenLimit() {
    const pref = _cwOutputTokenPref();
    // ★v312（默认行为对齐 329.59 脚本版）：auto 与 follow 等价——都不写 custom_api，
    //   上限完全等于酒馆当前预设的 openai_max_tokens。
    //   329.59 把 max_tokens 平铺在 generate() 顶层，被酒馆助手 oK() 白名单丢弃，
    //   于是"上限=预设"，从不报超限；插件版 3.1.0 主动要求 8192 反而第一枪就撞墙。
    //   现在默认回到"跟随"：要更大必须由用户显式选档（手动档位不受 learned 限制，显式优先）。
    if (pref === 'follow') return 0;                    // ★v320 与 329.59 一致：不覆盖、不改请求
    if (pref === 'parity' || pref === 'inf') return 0;  // 抓包层负责（抬保底 / 删字段），不写 custom_api
    if (pref === 'follow') return 0;   // 旧值=纯跟随（不覆盖），保留兼容解析
    if (pref !== 'auto') return Number(pref) || 0;
    // ★v313 auto 不再是"傻跟随预设"：
    //   用户实况——酒馆预设响应长度本来就写成 4092/4096，auto 照抄等于把输出钉死在 4092，
    //   界面上看着"改了还是只能输出 4092"。规则改成三步：
    //     1) 预设偏小（< 地板 8192）→ 主动抬到地板；
    //     2) 已知实测上限（learned，只有在"撞过一档后降档成功"时才记）→ 按实测收敛；
    //     3) 两者都没有且预设本身够大 → 返回 0，真跟随预设（不写 custom_api，最稳）。
    const _p = _cwPresetMaxTokens();
    const _l = _cwLearnedCap();
    let _want = (_p > 0 && _p < CW_OUTPUT_AUTO_FLOOR) ? CW_OUTPUT_AUTO_FLOOR : _p;
    if (_l > 0 && _want > _l) _want = _l;     // 实测上限更低 → 别白撞
    if (_want > 0 && _p > 0 && _want === _p && _p >= CW_OUTPUT_AUTO_FLOOR) return 0;  // 与预设同值 → 不覆盖
    return _want > 0 ? _want : 0;
  }


  // 实际生效上限（用于 UI 提示 / 截断诊断）
  export function _cwEffectiveMaxTokens() {
    // ★v320 跟随预设档位：实际生效的就是预设值，不看实测上限
    try { if (_cwOutputTokenPref() === 'follow') return _cwPresetMaxTokens() || 0; } catch (_efErr) {}
    const lim = _cwOutputTokenLimit();
    if (lim > 0) return lim;
    // ★v312.2 预设已被实测证明过大时，实际生效的是 learned（首枪与阶梯都按它来），
    //   否则续写提示/面板会写着预设值而实际只发 learned，诊断自相矛盾。
    const _p = _cwPresetMaxTokens();
    const _lc = _cwLearnedCap();
    if (_lc > 0 && _p > _lc) return _lc;
    return _p || 0;
  }


  // 生成参数唯一构造点：所有通道（callAI / callAIStream / 续写）共用，禁止再各自平铺一份
  export function _cwBuildGenParams(opts) {
    opts = opts || {};
    if (typeof _cwModelAutoRefreshOn === 'function' && _cwModelAutoRefreshOn()) { try { _cwRenderModelBadge(); } catch (_mbgErr) {} }   // ★3.1.35 仅自动刷新开启时于生成前刷新（typeof 守卫兼容测试抽函数 eval）
    const p = TAVERN_GENERATION_PARAMS || {};
    const gp = {
      temperature: typeof p.temperature === 'number' ? p.temperature : 1,
      top_p: typeof p.top_p === 'number' ? p.top_p : 0.9,
      top_k: typeof p.top_k === 'number' ? p.top_k : 500,
      top_a: typeof p.top_a === 'number' ? p.top_a : 0,
      min_p: typeof p.min_p === 'number' ? p.min_p : 0,
      repetition_penalty: typeof p.repetition_penalty === 'number' ? p.repetition_penalty : 1,
      frequency_penalty: typeof p.frequency_penalty === 'number' ? p.frequency_penalty : 0,
      presence_penalty: typeof p.presence_penalty === 'number' ? p.presence_penalty : 0
    };
    if (!opts.noCap) {
      const lim = (typeof opts.limit === 'number') ? opts.limit : _cwOutputTokenLimit();
      if (lim > 0) gp.custom_api = { max_tokens: lim };
    }
    return gp;
  }


  // ★v311 上限阶梯：lim → 折半 → … → 0（0 = 不覆盖，跟随酒馆预设）
  export function _cwCapLadder(lim) {
    const seq = [];
    let cur = (typeof lim === 'number' && lim > 0) ? Math.floor(lim) : 0;
    if (cur > 0) {
      seq.push(cur);
      while (cur > CW_CAP_LADDER_MIN) {
        const next = Math.max(CW_CAP_LADDER_MIN, Math.floor(cur / 2));
        if (next >= cur) break;
        seq.push(next);
        cur = next;
        if (next === CW_CAP_LADDER_MIN) break;
      }
    }
    seq.push(0);
    return seq;
  }


  // ★v312.1 阶梯构造（唯一入口）：手动档 → 从该值折半；auto/跟随预设 → 0 档优先，
  //   但若预设已被实测证明超过模型能力（learned）→ 直接从实测值起，避免每次都从预设顶格重撞整条阶梯。
  export function _cwBuildLadder(seed) {
    const _seed = (typeof seed === 'number' && seed > 0) ? Math.floor(seed) : 0;
    // ★v317 不设上限模式（无显式档位时）：绝不降档（降档=自己又给上限），只发一枪。
    try {
      const _pm = _cwOutputTokenPref();
      if (_seed <= 0 && (_pm === 'parity' || _pm === 'inf' || _pm === 'follow')) return [0];
    } catch (_inLErr) {}
    if (_seed > 0) return _cwDedupeLadder(_cwCapLadder(_seed));
    const _preset0 = _cwPresetMaxTokens();
    const _lc0 = _cwLearnedCap();
    if (_lc0 > 0 && _preset0 > _lc0) return _cwDedupeLadder(_cwCapLadder(_lc0));
    // ★v312.2 0 档（不写 custom_api）物理上就等于"显式写预设值"，所以阶梯里不再重复一次预设档，
    //   否则撞 0 档之后还会用同一个值再打一枪（等价请求，白烧额度）。
    if (_preset0 > CW_CAP_LADDER_MIN) return _cwDedupeLadder([0].concat(_cwCapLadder(_preset0).filter(function(n) { return n > 0 && n < _preset0; })));
    return _cwDedupeLadder(_cwCapLadder(0));
  }


  // ★v313 按"物理值"去重（0 档物理值 = 预设值）：折半阶梯里可能与预设值撞车（预设 4092 → 4096 档 vs 0 档），
  //   撞车的档位一律只保留一次，避免对同一个上限连开两枪。
  export function _cwDedupeLadder(seq) {
    const _physOf = function(v) { const n = Number(v) || 0; return n > 0 ? n : (_cwPresetMaxTokens() || 0); };
    const out = [];
    const seen = [];
    (seq || []).forEach(function(v) {
      const ph = _physOf(v);
      if (ph > 0 && seen.indexOf(ph) >= 0) return;      // 同物理值已出现过：跳过
      if (ph > 0) seen.push(ph);
      out.push(v);
    });
    return out;
  }


  // ★v312.1 流式首枪上限。
  // ★v313：auto 的全部收敛逻辑已下沉到 _cwOutputTokenLimit()（learned 优先 / 预设偏小抬地板），
  //   这里只要跟着它走，避免出现"面板一套、首枪另一套"的分叉。
  export function _cwStreamFirstLimit() {
    try { return _cwOutputTokenLimit(); } catch (_sfErr) { return 0; }
  }


  // ★v314「实测上限」必须带证据，且旧格式一律作废：
  //   旧版把 _cwLearnCap() 在"任何成功"时都写一次，连"预设值"也会被写进去（预设 4092 那会儿 →
  //   实测上限=4092）。这个假值优先级又高于预设，于是用户把预设调到 30000 之后，
  //   每次请求仍被钉在 4092——代码怎么改都不生效，因为病根是 localStorage 里那格数据。
  //   现在只认 {cap, rejected, at} 结构：必须有"某个更大的值被拒"的证据，且 90 天内有效。
  export const CW_CAP_TRUST_MS = 90 * 24 * 3600 * 1000;

export function _cwLearnedInfo() {
    const raw = String(_cwLsRead(CW_MODEL_CAP_KEY, '') || '');
    if (!raw) return null;
    let o = null;
    try { o = JSON.parse(raw); } catch (_plErr) {}
    if (!o || typeof o !== 'object') {
      try { _cwLsWrite(CW_MODEL_CAP_KEY, ''); } catch (_migErr) {}   // 旧裸数字：无证据、可能被预设污染 → 清掉
      return null;
    }
    const cap = Number(o.cap);
    if (!(isFinite(cap) && cap > 0)) return null;
    if (!(Number(o.rejected) > 0)) return null;                        // 没有"被拒"证据 → 不信
    const at = Number(o.at) || 0;
    if (at && (Date.now() - at) > CW_CAP_TRUST_MS) return null;        // 过期 → 不信（换模型/换中转后会变）
    return { cap: Math.floor(cap), rejected: Math.floor(Number(o.rejected) || 0), preset: Number(o.preset) || 0, at: at };
  }

export function _cwLearnedCap() {
    const i = _cwLearnedInfo();
    return i ? i.cap : 0;
  }

export function _cwLearnCap(n, rejected) {
    try {
      if (!(n > 0) || !(rejected > 0)) { _cwLsWrite(CW_MODEL_CAP_KEY, ''); return; }
      // ★3.1.15：跟随预设档（follow）下不写 learned——否则一次撞墙后，后续所有请求都被
      //   这个"更小的实测值"收敛，用户会觉得"莫名其妙越来越容易截断"。
      try { if (_cwOutputTokenPref() === 'follow') return; } catch (_lgErr) {}
      _cwLsWrite(CW_MODEL_CAP_KEY, JSON.stringify({
        cap: Math.floor(n), rejected: Math.floor(rejected), preset: _cwPresetMaxTokens() || 0, at: Date.now()
      }));
    } catch (_lcErr) {}
  }

export function _cwIsTokenLimitError(e) {
    const msg = String((e && (e.message || e.error || e)) || '').slice(0, 400);
    return CW_TOKEN_LIMIT_ERR_RE.test(msg);
  }

export function _cwGenCapDiag() {
    const _req = _cwOutputTokenLimit();
    const _sf = _cwStreamFirstLimit();   // ★v312.1 auto 下若 learned 生效，实际首枪发的是这个值
    return {
      pref: _cwOutputTokenPref(),
      // v312：auto/follow 下 requested 就是预设值（不覆盖）；v312.1：learned 接管时如实显示首枪值
      requested: _req > 0 ? _req : (_sf > 0 ? _sf : _cwPresetMaxTokens()),
      override: _req > 0 || _sf > 0,                     // 是否真的把 custom_api.max_tokens 写出去
      streamFirst: _sf,                                  // 本次流式首枪的 custom_api 上限（0 = 不覆盖）
      preset: _cwPresetMaxTokens(),
      effective: _cwEffectiveMaxTokens(),   // v312.2 已在内部按 learned 收敛，此处不再重复判断
      learned: _cwLearnedCap(),
      learnedRejected: (function() { const _i = _cwLearnedInfo(); return _i ? _i.rejected : 0; })(),
      learnedAt: (function() { const _i = _cwLearnedInfo(); return _i ? _i.at : 0; })(),
      preferRaw: (function() { try { return _cwLsRead(CW_PREFER_RAW_KEY, '0') === '1'; } catch (_pgdErr) { return false; } })(),
      lowPreset: (function() { const pr = _cwPresetMaxTokens(); return !!(pr && pr < CW_OUTPUT_AUTO_FLOOR); })()
    };
  }



  // ============================================================================
  // ★v310 插件注入桥（修「写卡器里用不了其他插件/工具」的真根因）
  // ----------------------------------------------------------------------------
  // 真根因：写卡器走的是「直连生成」——自己拼 prompt → generate()/generateRaw() →
  //   /api/backends/chat-completions/generate。这条链路绕开了 ST 的 Generate 管线，
  //   于是插件通过 setExtensionPrompt() 注入的内容（酒馆里叫 extensionPrompts）永远不会
  //   进入写卡器的提示词。典型受害者：「卢克之光」这类把防路由/OOC 指令、防截断纪律
  //   用 setExtensionPrompt(key, text, 1, depth) 注入的插件；它们的按钮、角色、世界书
  //   在写卡器内完全"隐身"，模型自然当它们不存在（用户实况："卢克之光在写卡器里用不了"）。
  // 修法：直连前把 ctx.extensionPrompts 里所有非写卡器自身的注入收进来，
  //   显式拼到本轮 user 消息末尾（等价于 IN_CHAT(depth) 语义），并在 UI 里列出注入来源，
  //   让用户能亲眼确认插件到底有没有接上。原生管线模式（见 callAI 回退链）不需要，
  //   因为 ST 自己会合并 extensionPrompts，重复拼会加两遍。
  // ============================================================================
  export const CW_PLUGIN_INJECT_MAX_CHARS = 24000;

   // 插件注入总长上限（防其他插件塞超长文本挤爆上下文）
  // 酒馆自身的内置注入键（聊天记忆/作者注释/向量检索），属于"当前聊天"的内容，
  // 不是插件指令——写卡器不该把它们带进来（否则当前角色的作者注释会污染写卡提示词）
  export const CW_ST_BUILTIN_PROMPT_KEYS = ['1_memory', '2_floating_prompt', '3_vectors', '4_vectors_data_bank', 'PERSONA_DESCRIPTION', 'TEMP_USER_MESSAGE', 'QUIET_SYSTEM_PROMPT'];

