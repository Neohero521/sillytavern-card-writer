/**
 * 应用编排：状态、Agent 循环、存档槽位、卡导入导出
 */
import { getCtx, generate, generateStream, streamSupported, toast, charName, estimateTokens } from './st.js';
import { loadSettings, persistSettings, getSession, putSession, listSessions, removeSession, emptySession } from './store.js';
import { buildPrompt, defaultEnabled, sectionStats } from './prompt.js';
import { parseOps, splitOps } from './ops.js';
import { executeOps, buildObservation, isFinished, ChangeSet } from './agent.js';
import { snapshot, verifyStep, collectFixDirectives, compactHistory, sessionReport } from './kernel.js';
import {
  describeResources, resolveBookName, buildCardSpec, saveCharacterToTavern,
  downloadJson, importCardFile, exportPng, uploadAvatar,
  ensureMvuAssets, inspectRegexes, collectResourcePreview,
} from './resources.js';
import { createShell } from './ui/shell329.js';

function sessionHasBody(s) {
  if (!s) return false;
  if ((s.history || []).some((m) => m && m.role === 'user' && String(m.content || '').trim())) return true;
  const d = s.draft || {};
  const fields = ['name','description','personality','scenario','first_mes','mes_example','creator_notes','system_prompt','post_history_instructions'];
  if (fields.some((k) => String(d[k] || '').trim())) return true;
  if (Array.isArray(d.tags) && d.tags.length) return true;
  if (Array.isArray(d.alternate_greetings) && d.alternate_greetings.length) return true;
  if (Array.isArray(s.scripts) && s.scripts.length) return true;
  if (Array.isArray(s.regexes) && s.regexes.length) return true;
  if (s.mvu) return true;
  return false;
}

export async function boot({ base, version }) {
  if (!getCtx()) {
    toast('warning', '还没连上酒馆，等页面初始化完成再刷新一次');
    return;
  }

  const settings = loadSettings();
  if (!settings.enabled || !Object.keys(settings.enabled).length) settings.enabled = defaultEnabled();

  if (settings.compactChars == null) settings.compactChars = 24000;
  if (settings.autoFix == null) settings.autoFix = true;

  let slots = [];
  try { slots = await listSessions(); } catch (err) { console.warn('[写卡器] 读存档列表失败', err); }

  // v329.48：点图标重新打开直接进入上次记录；跳过空白欢迎页/只有问候没有内容的空卡
  const resumeSlot = slots.find(sessionHasBody) || slots[0] || null;
  let session = resumeSlot;
  if (!session) session = emptySession();
  else if (!session.draft) session = Object.assign(emptySession(session.id, session.name), session);

  const app = {
    version,
    settings,
    session,
    running: false,
    stopRequested: false,
    changes: null,
    ui: null,
  };

  app.state = () => ({
    settings: app.settings,
    draft: app.session.draft,
    history: app.session.history,
    scripts: app.session.scripts,
    regexes: app.session.regexes || [],
    avatar: app.session.avatar || '',
    mvu: app.session.mvu || null,
    vars: app.session.vars,
    bookName: resolveBookName({ settings: app.settings, draft: app.session.draft }),
    goal: app.session.goal || null,
    plan: app.session.plan || [],
    todos: app.session.todos || [],
    floors: app.session.floors || [],
    pendingAsk: app.session.pendingAsk || null,
    session: app.session,
    charName: charName(),
  });

  async function persist() {
    app.session.name = (app.session.draft && app.session.draft.name) || app.session.name || '未命名草稿';
    app.session.updatedAt = Date.now();
    try { await putSession(app.session); } catch (err) { console.warn('[写卡器] 存档失败', err); }
    persistSettings(app.settings);
  }

  async function refreshSlots() {
    try { slots = await listSessions(); } catch (_) { /* 忽略 */ }
    if (app.ui) app.ui.renderSessions({ sessions: slots, currentId: app.session.id, current: app.session });
  }

  let resourceDetails = null;

  function refresh() {
    const resources = describeResources(app.state());
    resources.details = resourceDetails;
    app.ui.renderInspector({
      sections: sectionStats(app.state(), app.settings.enabled),
      promptText: buildPrompt({ state: app.state(), demand: '', enabled: app.settings.enabled, budget: app.settings.budget || 6000, resources }),
      budget: app.settings.budget || 6000,
    });
    app.ui.renderPreview({
      draft: app.session.draft,
      changes: app.changes,
      resources,
      scripts: app.session.scripts,
      plan: app.session.plan || [],
      todos: app.session.todos || [],
      pendingAsk: app.session.pendingAsk || null,
    });
    app.ui.renderChat(app.session.history, app.session.trace);

    const sessionId = app.session.id;
    collectResourcePreview(app.state()).then((details) => {
      if (app.session.id !== sessionId) return;
      resourceDetails = details;
      if (!app.ui) return;
      app.ui.renderPreview({
        draft: app.session.draft,
        changes: app.changes,
        resources: Object.assign({}, describeResources(app.state()), { details }),
        scripts: app.session.scripts,
        plan: app.session.plan || [],
        todos: app.session.todos || [],
        pendingAsk: app.session.pendingAsk || null,
      });
    }).catch(() => { /* 世界书/脚本读不到时静默，预览里用草稿列表兜底 */ });
  }

  function pushFloor() {
    const last = app.session.floors && app.session.floors[0];
    const sig = JSON.stringify({ d: app.session.draft, s: app.session.scripts, h: app.session.history.length });
    if (last && last.sig === sig) return;
    const snap = {
      id: 'floor-' + Date.now().toString(36),
      ts: Date.now(),
      label: (app.session.draft && app.session.draft.name) || '未命名',
      sig,
      data: JSON.parse(JSON.stringify({
        draft: app.session.draft,
        scripts: app.session.scripts,
        vars: app.session.vars,
        versions: app.session.versions || {},
        plan: app.session.plan || [],
        todos: app.session.todos || [],
        goal: app.session.goal || null,
        history: (app.session.history || []).filter((m) => !m.streaming),
      })),
    };
    app.session.floors = [snap].concat(app.session.floors || []).slice(0, 12);
    if (app.ui) app.ui.renderFloors({ floors: app.session.floors, currentId: app.session.floors[0] && app.session.floors[0].id });
  }

  async function restoreFloor(id) {
    const snap = (app.session.floors || []).find((f) => f.id === id);
    if (!snap) { toast('error', '这个楼层找不到了'); return; }
    await persist();
    const keep = { id: app.session.id, floors: app.session.floors };
    Object.assign(app.session, JSON.parse(JSON.stringify(snap.data)), keep);
    app.session.trace = [];
    app.changes = null;
    await persist();
    refresh();
    toast('success', '已回到 ' + new Date(snap.ts).toLocaleTimeString() + ' 的楼层');
  }

  function demandNeedsMvu(text) {
    const s = String(text || '');
    if (/不要\s*MVU|关闭\s*MVU|不用\s*MVU/i.test(s)) return false;
    return /MVU|变量系统|八件套|变量结构|初始变量|变量更新|状态栏/i.test(s);
  }

  const SNAPSHOT_KEYS = ['draft', 'scripts', 'regexes', 'vars', 'versions', 'avatar', 'mvu', 'goal', 'plan', 'todos'];

  function captureCardSnapshot() {
    const out = {};
    SNAPSHOT_KEYS.forEach((key) => {
      out[key] = JSON.parse(JSON.stringify(app.session[key] == null ? (key === 'draft' ? {} : null) : app.session[key]));
    });
    return out;
  }

  function recordMessageSnapshot(index) {
    if (!Number.isFinite(index) || index < 0) return;
    app.session.messageSnapshots = app.session.messageSnapshots || {};
    app.session.messageSnapshots[String(index)] = {
      at: Date.now(),
      state: captureCardSnapshot(),
    };
    const keys = Object.keys(app.session.messageSnapshots).map(Number).sort((a, b) => b - a);
    keys.slice(36).forEach((key) => delete app.session.messageSnapshots[String(key)]);
  }

  function restoreMessageSnapshot(index, historyOverride) {
    const snap = app.session.messageSnapshots && app.session.messageSnapshots[String(index)];
    if (snap && snap.state) {
      SNAPSHOT_KEYS.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(snap.state, key)) {
          app.session[key] = JSON.parse(JSON.stringify(snap.state[key]));
        }
      });
    }
    app.session.history = Array.isArray(historyOverride)
      ? historyOverride
      : (app.session.history || []).slice(0, Math.max(0, index));
    app.session.trace = [];
    app.session.pendingAsk = null;
    app.changes = null;
  }

  function attachmentsDemand(text, attachments) {
    const list = Array.isArray(attachments) ? attachments : [];
    if (!list.length) {
      return String(text || '') + (app.settings.refPriority
        ? '\n\n资料优先：先读取现有角色卡、世界书、脚本与正则，再决定写入；不要凭记忆猜已有资产。'
        : '');
    }
    const parts = [String(text || '').trim() || '请阅读本轮附件，并按附件内容继续写卡。'];
    parts.push('\n\n【本轮用户附件】');
    list.forEach((a, i) => {
      if (a.kind === 'text' && a.text) {
        parts.push('\n--- 附件 ' + (i + 1) + '：' + a.name + ' ---\n' + String(a.text).slice(0, 120000));
      } else if (a.kind === 'image') {
        parts.push('\n--- 图片附件 ' + (i + 1) + '：' + a.name + ' ---\n（已在写卡器中选择；若当前连接支持视觉，模型会收到图片输入；否则只按文件名和上下文处理。）');
      } else {
        parts.push('\n--- 附件 ' + (i + 1) + '：' + a.name + ' ---\n（二进制文件未直接解码，只能作为素材名参考。）');
      }
    });
    if (app.settings.refPriority) parts.push('\n资料优先：先读取并引用附件与现有世界书/脚本，再决定要写什么；没有的事实不要编造。');
    return parts.join('\n');
  }

  // 用户一提 MVU，先把确定性固定层补齐；Agent 再只改内容，不再从“读不到资产”开始打转。
  async function preflightMvu(demand) {
    if (!demandNeedsMvu(demand)) return;
    try {
      const r = await ensureMvuAssets(app.state());
      app.session.history.push({ role: 'system', content: 'MVU 固定层预检完成：' + ((r && r.message) || '资产已齐') + ' 接下来只补内容和状态栏，不要重复铺固定层。' });
    } catch (err) {
      app.session.history.push({ role: 'system', content: 'MVU 固定层预检失败：' + (err.message || err) + '。先修这个错误，再继续。' });
    }
    refresh();
  }

  async function finalizePendingPlan() {
    const plan = (app.session.plan || []).filter((p) => p.status !== 'done' && p.status !== 'blocked');
    if (!plan.length) return [];
    if (!app.runBaseline) return plan;
    let details = null;
    try { details = await collectResourcePreview(app.state()); } catch (_) { details = null; }
    const now = snapshot(app.state(), details);
    plan.forEach((p) => {
      const v = verifyStep({ step: p.text, before: app.runBaseline, after: now, execLines: [] });
      p.verify = { pass: v.pass, missing: v.missing, warns: v.warns, at: Date.now(), final: true };
      if (v.pass) p.status = 'done';
    });
    return plan.filter((p) => p.status !== 'done');
  }

  function failuresFromLines(lines) {
    return (lines || []).filter((l) => /失败|未执行|版本冲突|语法没过|找不到|缺少|未命中/.test(String(l)));
  }

  async function runLoop(inputDemand, attachments, options) {
    if (app.running) return;
    const runOptions = options || {};
    const demand = attachmentsDemand(inputDemand, attachments);
    app.running = true;
    app.stopRequested = false;
    app.abort = new AbortController();
    app.changes = new ChangeSet();
    app.ui.setBusy(true);

    if (runOptions.appendUser !== false) {
      const userIndex = app.session.history.length;
      recordMessageSnapshot(userIndex);
      app.session.history.push({
        role: 'user',
        content: demand,
        time: Date.now(),
        attachments: (attachments || []).map((a) => ({
          name: a.name, size: a.size, type: a.type, kind: a.kind,
        })),
      });
    }
    const ctx = getCtx();
    const current = (ctx && ctx.characters && ctx.characters[ctx.characterId]) || null;
    const draftName = String((app.session.draft && app.session.draft.name) || '').trim();
    const wantsNewCard = /新卡|新建|建卡|做一张|创建|另一张|重做/i.test(String(demand || ''));
    let mvuDeferred = false;
    if (demandNeedsMvu(demand)) {
      if (current && !draftName && wantsNewCard) {
        // 还停在旧卡上、这一轮又要新建卡：先等草稿定名，否则 MVU 会写进旧卡的世界书。
        mvuDeferred = true;
        app.session.history.push({ role: 'system', content: '这轮先给新卡定名（::: upsert character:名称），定名后再自动铺 MVU 固定层；现在不要先读旧卡的 MVU 资产。' });
      } else {
        await preflightMvu(demand);
      }
    }
    app.session.opCounts = {};
    app.session.pendingAsk = null;
    app.session.trace = [];
    app.ui.setPhase('规划中', 'think');
    refresh();

    const maxSteps = Math.max(1, Math.min(12, app.settings.maxSteps || 8));
    let fixRounds = 0;
    let finalChecks = 0;
    app.runBaseline = null;
    try {
      let details = null;
      try { details = await collectResourcePreview(app.state()); } catch (_) { details = null; }
      app.runBaseline = snapshot(app.state(), details);
    } catch (_) { app.runBaseline = null; }
    let emptyStreak = 0;
    let wroteAny = false;
    let completed = false;
    let lastLoopStep = -1;

    try {
      for (let step = 0; step < maxSteps; step += 1) {
        lastLoopStep = step;
        if (app.stopRequested) { app.ui.setStatus('已停止'); app.ui.setPhase('已停止', 'stop'); break; }
        app.ui.setStatus('生成中 · 第 ' + (step + 1) + '/' + maxSteps + ' 轮');
        app.ui.setPhase('思考中 · 第 ' + (step + 1) + ' 轮', 'think');
        const stepTrace = { step: step + 1, phase: 'thinking', startedAt: Date.now(), ops: [] };
        app.session.trace.push(stepTrace);
        if (app.session.goal && app.session.goal.status === 'active') app.session.goal.rounds = (app.session.goal.rounds || 0) + 1;

        const resources = describeResources(app.state());
        const modelHistory = compactHistory(app.session, {
          chars: app.settings.compactChars || 24000,
          keep: 8,
        });
        const promptState = Object.assign({}, app.state(), { historyForModel: modelHistory });
        const prompt = buildPrompt({
          state: promptState,
          demand: step === 0 ? demand : '',
          enabled: app.settings.enabled,
          budget: app.settings.budget || 6000,
          resources,
        });
        const promptTokens = estimateTokens(prompt);
        if (app.ui) app.ui.setTokens(promptTokens, app.settings.budget || 6000);
        const stepStartedAt = Date.now();

        const aiMessageIndex = app.session.history.length;
        recordMessageSnapshot(aiMessageIndex);
        let reply = '';
        const useStream = app.settings.stream !== false && streamSupported();

        if (useStream) {
          let paintAt = 0;
          app.session.history.push({ role: 'assistant', content: '', streaming: true, time: Date.now() });
          try {
            reply = await generateStream(prompt, (delta, full) => {
              const msg = app.session.history[app.session.history.length - 1];
              if (msg && msg.streaming) msg.content = full;
              const now = Date.now();
              if (now - paintAt > 140) { paintAt = now; app.ui.renderChat(app.session.history, app.session.trace); }
            }, app.abort ? app.abort.signal : null, (reasoning) => {
              const msg = app.session.history[app.session.history.length - 1];
              if (msg && msg.streaming) msg.reasoning = reasoning;
              const now = Date.now();
              if (now - paintAt > 140) { paintAt = now; app.ui.renderChat(app.session.history, app.session.trace); }
            });
          } catch (err) {
            const liveIdx = app.session.history.findIndex((m) => m.streaming);
            if (liveIdx >= 0) app.session.history.splice(liveIdx, 1);
            if (app.stopRequested) { app.ui.setStatus('已停止'); break; }
            if (err && err.code === 'CW_TIMEOUT') {
              app.session.history.push({ role: 'system', content: '流式生成超时，已中止这一轮。可以调低单轮预算，或关掉流式后用整段生成。' });
              app.ui.setStatus('生成超时');
              app.ui.setPhase('已停止', 'stop');
              break;
            }
            app.session.history.push({ role: 'system', content: '流式不可用，改用整段生成：' + (err.message || err) });
            try {
              reply = await generate(prompt);
            } catch (err2) {
              app.session.history.push({ role: 'system', content: '生成失败：' + (err2.message || err2) });
              refresh();
              break;
            }
            app.session.history.push({ role: 'assistant', content: reply, time: Date.now() });
          }
          const tail = app.session.history[app.session.history.length - 1];
          if (tail && tail.streaming) { tail.streaming = false; tail.content = reply; }
          if (!String(reply || '').trim()) {
            app.session.history.push({ role: 'system', content: '流式没有拿到正文，自动改用整段生成重试。' });
            try {
              reply = await generate(prompt);
              if (tail && !tail.streaming) tail.content = reply;
            } catch (err) {
              app.session.history.push({ role: 'system', content: '整段生成也失败：' + (err.message || err) });
              break;
            }
          }
        } else {
          try {
            reply = await generate(prompt);
          } catch (err) {
            app.session.history.push({ role: 'system', content: '生成失败：' + (err.message || err) });
            refresh();
            break;
          }
          app.session.history.push({ role: 'assistant', content: reply, time: Date.now() });
        }

        if (!reply || !String(reply).trim()) {
          app.session.history.push({ role: 'system', content: '模型返回空内容，本轮结束。' });
          break;
        }
        const ops = parseOps(reply);
        const { prose } = splitOps(reply);
        void prose;

        if (!ops.length) {
          emptyStreak += 1;
          stepTrace.phase = isFinished(reply) ? 'done' : 'empty';
          stepTrace.endedAt = Date.now();
          if (isFinished(reply)) {
            const pendingFix = (app.session.lastFailures || []).slice();
            if (app.settings.autoFix !== false && pendingFix.length && fixRounds < 2) {
              fixRounds += 1;
              app.session.history.push({
                role: 'system',
                content: '【自动修正 · 第 ' + fixRounds + '/2 次】上一轮还有失败项没修，不要收工：\n' + pendingFix.join('\n')
                  + '\n只输出要修的部分（read → 小范围 replace），修完再输出「### 完成」。',
              });
              app.ui.setPhase('自动修正 · 第 ' + fixRounds + ' 次', 'fix');
              app.ui.setStatus('还有失败项，自动回传');
              continue;
            }
            const stillPending = await finalizePendingPlan();
            if (stillPending.length && finalChecks < 1) {
              finalChecks += 1;
              app.session.history.push({
                role: 'system',
                content: '【收尾核对】计划里还有步骤没通过：\n' + stillPending.map((p) => '· ' + p.text + (p.verify && p.verify.missing ? '：' + p.verify.missing.join('；') : '')).join('\n')
                  + '\n按缺口补最后一遍，再输出「### 完成」。',
              });
              app.ui.setPhase('收尾核对', 'warn');
              refresh();
              continue;
            }
            app.session.lastFailures = [];
            completed = true;
            app.ui.setPhase('已完成', 'done');
            if (wroteAny) {
              app.ui.setStatus('已写入，切到预览');
              setTimeout(() => {
                try { document.querySelector('#cw-tabs [data-tab="preview"]')?.click(); } catch (_) { /* ignore */ }
              }, 600);
            } else {
              app.ui.setStatus('');
            }
            break;
          }
          if (emptyStreak >= 2) {
            app.session.history.push({
              role: 'system',
              content: '连续两轮没有解析到 ::: 操作块，已停止空转。请检查模型是否在正文里输出了 ::: upsert …；也可以把需求拆小一点再发。',
            });
            app.ui.setStatus('未产生写入');
            app.ui.setPhase('已停止', 'stop');
            refresh();
            break;
          }
          app.session.history.push({
            role: 'system',
            content: '这一轮没有 ::: 操作块，什么都没写进卡。下一轮必须直接交付操作块，例如：\n::: upsert character:角色名\nname: 角色名\ndescription: …\nfirst_mes: …\n\n::: upsert worldinfo:条目名\nkeys: …\ncontent: …\n不要只写计划或解释；真的做完了才输出「### 完成」。',
          });
          continue;
        }

        emptyStreak = 0;
        stepTrace.phase = 'acting';
        app.ui.setPhase('执行写入', 'tool');
        const planList = app.session.plan || [];
        const cursor = Number.isFinite(app.session.planCursor) ? app.session.planCursor : planList.findIndex((p) => p.status !== 'done');
        const planStep = cursor >= 0 && cursor < planList.length ? planList[cursor] : null;
        let beforeSnap = null;
        {
          let details = null;
          try { details = await collectResourcePreview(app.state()); } catch (_) { details = null; }
          beforeSnap = snapshot(app.state(), details);
        }
        let lastPaint = 0;
        const { lines, ask } = await executeOps(ops, {
          state: app.state(),
          changes: app.changes,
          onEvent: (ev) => {
            if (ev.phase === 'start') {
              stepTrace.ops.push({ label: ev.label, status: 'running', startedAt: Date.now() });
            } else if (ev.phase === 'skip') {
              stepTrace.ops.push({ label: ev.label, status: 'skip', message: ev.message, ms: 0 });
            } else {
              const hit = stepTrace.ops.slice().reverse().find((o) => o.label === ev.label && o.status === 'running');
              if (hit) {
                hit.status = ev.phase;
                hit.ms = ev.ms || (Date.now() - (hit.startedAt || Date.now()));
                hit.message = ev.message || '';
              }
            }
            const now = Date.now();
            if (now - lastPaint > 120) {
              lastPaint = now;
              app.ui.renderChat(app.session.history, app.session.trace);
            }
          },
        });
        stepTrace.phase = 'done';
        stepTrace.endedAt = Date.now();
        if (lines.some((l) => l.includes('✅'))) wroteAny = true;

        // ★步骤门禁：对比执行前后快照，验证这一步是否真做完（不是"看起来做了"）
        let verdict = null;
        let gateStep = planStep;
        let gateCursor = cursor;
        if (!gateStep) {
          const fresh = app.session.plan || [];
          const freshCursor = fresh.findIndex((p) => p.status !== 'done');
          if (freshCursor >= 0) { gateStep = fresh[freshCursor]; gateCursor = freshCursor; }
        }
        if (gateStep && beforeSnap) {
          let afterDetails = null;
          try { afterDetails = await collectResourcePreview(app.state()); } catch (_) { afterDetails = null; }
          const afterSnap = snapshot(app.state(), afterDetails);
          verdict = verifyStep({ step: gateStep.text, before: beforeSnap, after: afterSnap, execLines: lines });
          gateStep.verify = { pass: verdict.pass, missing: verdict.missing, warns: verdict.warns, at: Date.now() };
          stepTrace.verdict = { pass: verdict.pass, missing: verdict.missing, warns: verdict.warns, step: gateStep.text };
          if (verdict.pass) {
            gateStep.status = 'done';
            app.session.planCursor = gateCursor + 1;
            lines.push('✅ 步骤门禁通过：「' + gateStep.text + '」' + (verdict.warns.length ? '（提示：' + verdict.warns.join('；') + '）' : ''));
          } else {
            gateStep.retry = (gateStep.retry || 0) + 1;
            if (gateStep.retry >= 3) {
              gateStep.status = 'blocked';
              app.session.planCursor = gateCursor + 1;
              lines.push('⚠ 步骤门禁连续 3 次未通过，已跳过：「' + gateStep.text + '」——失败项：' + verdict.missing.join('；'));
            } else {
              lines.push('🚨 步骤门禁未通过（第 ' + gateStep.retry + '/3 次）：「' + gateStep.text + '」——' + verdict.missing.join('；'));
            }
          }
          app.ui.setPhase(verdict.pass ? '步骤通过' : '待修正', verdict.pass ? 'done' : 'warn');
        }
        if (mvuDeferred && String((app.session.draft && app.session.draft.name) || '').trim()) {
          mvuDeferred = false;
          await preflightMvu('MVU');
        }
        const fixDirectives = collectFixDirectives(lines);
        app.session.lastFailures = fixDirectives.concat(verdict && !verdict.pass && gateStep
          ? ['【步骤门禁】「' + gateStep.text + '」未通过：' + verdict.missing.join('；')]
          : []);
        app.session.history.push({ role: 'system', content: buildObservation(ops, lines) });
        app.session.turnUsage = (app.session.turnUsage || []).concat([{
          round: step + 1,
          promptTokens,
          ops: ops.length,
          failures: (verdict && verdict.missing ? verdict.missing.length : 0) + failuresFromLines(lines).length,
          ms: Date.now() - stepStartedAt,
          at: Date.now(),
        }]).slice(-60);
        if (ask) {
          app.session.history.push({ role: 'ask', content: ask.question, ask, time: Date.now() });
          stepTrace.phase = 'waiting';
          app.ui.setStatus('等你回答');
          app.ui.setPhase('等你回答', 'wait');
          refresh();
          break;
        }
        refresh();

        const finished = isFinished(reply);
        const needFix = app.settings.autoFix !== false && (fixDirectives.length || (verdict && !verdict.pass));
        if (finished && needFix && fixRounds < 2) {
          fixRounds += 1;
          const gateLines = verdict && !verdict.pass
            ? ['【步骤门禁】「' + gateStep.text + '」未通过：' + verdict.missing.join('；')]
            : [];
          const fixText = '【自动修正 · 第 ' + fixRounds + '/2 次】上一轮你写了「完成」，但核验没过。先修下面这些，再重新输出操作块：\n'
            + gateLines.concat(fixDirectives).join('\n') + '\n只输出要修的部分（read → 小范围 replace），不要整卡重写，也不要复述已经成功的内容。';
          app.session.history.push({ role: 'system', content: fixText });
          app.ui.setPhase('自动修正 · 第 ' + fixRounds + ' 次', 'fix');
          app.ui.setStatus('核验未过，自动回传修正');
          refresh();
          continue;
        }
        if (finished) {
          const stillPending = await finalizePendingPlan();
          if (stillPending.length && finalChecks < 1) {
            finalChecks += 1;
            app.session.history.push({
              role: 'system',
              content: '【收尾核对】计划里还有步骤没通过：\n' + stillPending.map((p) => '· ' + p.text + (p.verify && p.verify.missing ? '：' + p.verify.missing.join('；') : '')).join('\n')
                + '\n按缺口补最后一遍，再输出「### 完成」。',
            });
            app.ui.setPhase('收尾核对', 'warn');
            refresh();
            continue;
          }
          app.session.lastFailures = [];
          completed = true;
          app.ui.setPhase('已完成', 'done');
          if (wroteAny) {
            app.ui.setStatus('已写入，切到预览');
            setTimeout(() => {
              try { document.querySelector('#cw-tabs [data-tab="preview"]')?.click(); } catch (_) { /* ignore */ }
            }, 600);
          } else {
            app.ui.setStatus('');
          }
          break;
        }
      }
      const tail = app.session.history[app.session.history.length - 1];
      if (!completed && !app.stopRequested && !app.session.pendingAsk &&
          lastLoopStep >= maxSteps - 1 && tail && tail.role === 'system' && /【执行结果】/.test(tail.content || '')) {
        app.session.history.push({
          role: 'system',
          content: '已达到单次 Agent 的 ' + maxSteps + ' 步上限，当前资产已写入并保存。回复“继续”即可从执行结果接着做，不会丢失已完成内容。',
        });
        app.ui.setPhase('待继续', 'wait');
        app.ui.setStatus('已达到单次 Agent 步数上限');
      }
    } finally {
      app.running = false;
      app.abort = null;
      app.ui.setBusy(false);
      if (app.stopRequested) app.ui.setPhase('已停止', 'stop');
      pushFloor();
      await persist();
      refresh();
      refreshSlots();
    }
  }

  const ui = createShell({
    version,
    settings,
    onSend: (text, attachments) => runLoop(text, attachments),
    onStop: () => {
      app.stopRequested = true;
      try { if (app.abort) app.abort.abort(); } catch (_) { /* ignore */ }
      app.ui.setStatus('正在收尾…');
    },
    onAskAnswer: (text) => {
      if (!text) return;
      app.session.pendingAsk = null;
      runLoop(text);
    },
    onLoadFloor: (id) => restoreFloor(id),
    onMessageAction: async (index, role, action, value) => {
      if (app.running) {
        toast('warning', 'Agent 还在执行，等这一步完成再撤回或重试');
        return;
      }
      const history = app.session.history || [];
      const msg = history[index];
      if (!msg) {
        toast('warning', '这条消息已经不在当前会话里');
        return;
      }
      if (action === 'edit') {
        msg.content = String(value == null ? '' : value);
        msg.reasoning = '';
        await persist();
        refresh();
        toast('success', '消息已修改');
        return;
      }
      if (action === 'revoke') {
        restoreMessageSnapshot(index);
        await persist();
        refresh();
        await refreshSlots();
        toast('success', '已撤回这条及其后的对话，并恢复对应的卡片状态');
        return;
      }
      if (action === 'regen') {
        let userIndex = role === 'user' ? index : -1;
        if (userIndex < 0) {
          for (let i = index - 1; i >= 0; i -= 1) {
            if (history[i] && history[i].role === 'user') { userIndex = i; break; }
          }
        }
        if (userIndex < 0) {
          toast('warning', '找不到这条回复对应的用户需求，无法重试');
          return;
        }
        const demand = history[userIndex].content || '';
        const keepHistory = role === 'user'
          ? history.slice(0, userIndex + 1)
          : history.slice(0, index);
        restoreMessageSnapshot(role === 'user' ? userIndex : index, keepHistory);
        app.session.messageSnapshots = app.session.messageSnapshots || {};
        await persist();
        refresh();
        toast('info', '已回到生成前状态，Agent 正在重试');
        runLoop(demand, [], { appendUser: false });
      }
    },
    onEditMessage: async (index, role, value) => {
      const msg = app.session.history && app.session.history[index];
      if (!msg || !['user', 'assistant'].includes(msg.role)) return;
      msg.content = String(value || '');
      msg.editedAt = Date.now();
      await persist();
      refresh();
      toast('success', '消息已修改');
    },
    onEditDraft: async (key, value) => {
      const draft = app.session.draft || (app.session.draft = {});
      if (key === 'tags') {
        draft.tags = String(value || '').split(/[,，、\n]/).map((x) => x.trim()).filter(Boolean);
      } else if (key === 'alternate_greetings') {
        draft.alternate_greetings = String(value || '').split(/\n\s*---\s*\n/).map((x) => x.trim()).filter(Boolean);
      } else {
        draft[key] = String(value || '');
      }
      await persist();
      refresh();
      toast('success', '角色卡字段已保存');
    },
    onExportReport: () => {
      try {
        const text = sessionReport(app.session);
        const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'card-writer-report-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.md';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        toast('success', '会话复盘已导出');
      } catch (err) {
        toast('error', '导出失败：' + (err.message || err));
      }
    },
    onExportChat: async () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        extension: '我的写卡器',
        version,
        session: app.session,
        uiState: { theme: app.settings.theme, maxSteps: app.settings.maxSteps },
      };
      try {
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'card-writer-chat-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        toast('success', '聊天记录已导出');
      } catch (err) {
        toast('error', '导出失败：' + (err.message || err));
      }
    },
    onReset: async () => {
      await persist();
      app.session = emptySession();
      app.changes = null;
      await persist();
      refresh();
      await refreshSlots();
      toast('success', '已开新草稿，旧草稿留在存档里');
    },
    onRollback: async () => {
      if (!app.changes || app.changes.isEmpty) return;
      const undone = await app.changes.rollback();
      app.changes = null;
      await persist();
      refresh();
      toast('success', '已回滚 ' + undone.length + ' 处改动');
    },
    onSaveCard: async () => {
      const draft = app.session.draft || {};
      if (!String(draft.name || '').trim()) {
        toast('warning', '还没有卡名，先让 Agent 写一个「名称」再建卡');
        return;
      }
      const missing = [];
      if (!draft.description && !draft.personality) missing.push('描述/性格');
      if (!draft.first_mes) missing.push('首条消息');
      if (missing.length) toast('warning', '建卡前提醒：还缺 ' + missing.join('、') + '，建完可以继续补');
      try {
        const r = await saveCharacterToTavern(draft, {
          world: resolveBookName({ settings: app.settings, draft, charName: charName() }),
          scripts: app.session.scripts || [],
          regexes: app.session.regexes || [],
          avatar: app.session.avatar || '',
        });
        app.session.avatar = r.avatar;
        if (r.world) app.session.draft.world = r.world;
        if (r.assetsMerged === false) {
          toast('warning', '角色卡已建，但脚本/正则扩展回写失败，请再点一次「执行写入」补回');
        } else {
          toast('success', '角色卡「' + r.name + '」' + (r.updated ? '已更新到原卡' : '已建') + '（' + r.avatar + '）' + (r.refreshed ? '，角色列表已刷新' : '，刷新页面后可见'));
        }
        await persist();
      } catch (err) {
        toast('error', err.message || '建卡失败');
      }
    },
    onExport: () => {
      downloadJson(buildCardSpec(app.session.draft, {
        scripts: app.session.scripts || [],
        regexes: app.session.regexes || [],
        world: resolveBookName({ settings: app.settings, draft: app.session.draft, charName: charName() }),
      }), (app.session.draft.name || 'character') + '.json');
    },
    onExportPng: async () => {
      const name = app.session.draft.name;
      if (!name) { toast('warning', '先有卡名再导出 PNG'); return; }
      try { await exportPng(name); toast('success', '已导出 PNG 卡'); }
      catch (err) { toast('error', err.message || '导出失败，先建卡再试'); }
    },
    onMvu: async () => {
      try {
        const r = await ensureMvuAssets(app.state());
        await persist();
        refresh();
        toast('success', r.message);
      } catch (err) {
        toast('error', 'MVU 写入失败：' + (err.message || err));
      }
    },
    onRegexCheck: () => {
      const issues = inspectRegexes(app.state());
      const count = (app.session.regexes || []).length;
      if (!issues.length) toast('success', '正则体检通过：卡内 ' + count + ' 条都能编译');
      else toast('warning', '正则体检发现 ' + issues.length + ' 处问题：' + issues.slice(0, 6).join('；'));
    },
    onImportCard: async (file) => {
      if (!file) return;
      try {
        const out = await importCardFile(file);
        if (out.kind === 'json') {
          app.session.draft = out.draft;
          app.session.history = [];
          app.session.messageSnapshots = {};
          app.changes = null;
          await persist();
          refresh();
          await refreshSlots();
          toast('success', 'JSON 卡已读进草稿，可以接着改');
        } else if (out.draft) {
          app.session.draft = out.draft;
          app.session.history = [];
          app.session.messageSnapshots = {};
          app.changes = null;
          await persist();
          refresh();
          await refreshSlots();
          toast('success', 'PNG 卡已导入酒馆，数据也读进草稿了');
        } else {
          toast('success', 'PNG 卡已导入酒馆：' + (out.name || '') + '（这张图里没读到卡数据，只有图）');
          await refreshSlots();
        }
      } catch (err) {
        toast('error', '导入失败：' + (err.message || err));
      }
    },
    onLoadSession: async (id) => {
      if (id === app.session.id) return;
      await persist();
      const next = await getSession(id);
      if (!next) { toast('error', '存档读不出来'); return; }
      app.session = Object.assign(emptySession(next.id, next.name), next);
      app.session.messageSnapshots = app.session.messageSnapshots || {};
      app.changes = null;
      refresh();
      await refreshSlots();
    },
    onDeleteSession: async (id) => {
      await removeSession(id);
      if (id === app.session.id) {
        const rest = (await listSessions())[0];
        app.session = rest ? Object.assign(emptySession(rest.id, rest.name), rest) : emptySession();
        app.changes = null;
      }
      refresh();
      await refreshSlots();
    },
    onUploadAvatar: async (file) => {
      try {
        await uploadAvatar(file, app.session.draft.name);
        toast('success', '头像已换上（角色卡必须已经在酒馆里）');
      } catch (err) {
        toast('error', '设头像失败：' + (err.message || err));
      }
    },
    onCopyAvatar: async (text) => {
      try {
        await navigator.clipboard.writeText(String(text || ''));
        toast('success', '头像提示词已复制');
      } catch (_) {
        toast('warning', '复制被浏览器拦了，手动从预览里选吧');
      }
    },
    onToggleSection: (id, value) => {
      app.settings.enabled[id] = value;
      persist();
      refresh();
    },
    onSettingsChange: (patch) => {
      Object.assign(app.settings, patch);
      persist();
      refresh();
    },
    onListSessions: async () => {
      let slots = [];
      try { slots = await listSessions(); } catch (_) {}
      return { sessions: slots, currentId: app.session.id, current: app.session };
    },
    onClose: () => persist(),
  });

  app.ui = ui;
  ui.mount();
  await refreshSlots();
  refresh();
  console.log('[写卡器] v' + version + ' 已就绪');
}
