/**
 * 应用编排：把状态、提示词、Agent 循环、UI 串起来
 */
import { getCtx, generate, toast, charName } from './st.js';
import { loadSettings, persistSettings, getSession, putSession, emptySession, DEFAULT_SETTINGS } from './store.js';
import { buildPrompt, defaultEnabled, sectionStats } from './prompt.js';
import { parseOps, splitOps } from './ops.js';
import { executeOps, buildObservation, isFinished, ChangeSet } from './agent.js';
import { describeResources, resolveBookName, buildCardSpec, saveCharacterToTavern, downloadJson } from './resources.js';
import { createShell } from './ui/shell.js';

export async function boot({ base, version }) {
  if (!getCtx()) {
    toast('warning', '还没连上酒馆，等页面初始化完成再刷新一次');
    return;
  }

  const settings = loadSettings();
  if (!settings.enabled || !Object.keys(settings.enabled).length) settings.enabled = defaultEnabled();

  let session = emptySession();
  try {
    const saved = await getSession('current');
    if (saved && saved.draft) session = Object.assign(emptySession(), saved);
  } catch (err) {
    console.warn('[写卡器] 读存档失败，用新会话', err);
  }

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
    vars: app.session.vars,
    bookName: resolveBookName({ settings: app.settings, draft: app.session.draft }),
    charName: charName(),
  });

  async function persist() {
    app.session.updatedAt = Date.now();
    try { await putSession(app.session); } catch (err) { console.warn('[写卡器] 存档失败', err); }
    persistSettings(app.settings);
  }

  function refresh() {
    const resources = describeResources(app.state());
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
_debug: false,
    });
    app.ui.renderChat(app.session.history);
  }

  async function runLoop(demand) {
    if (app.running) return;
    app.running = true;
    app.stopRequested = false;
    app.changes = new ChangeSet();
    app.ui.setBusy(true);

    app.session.history.push({ role: 'user', content: demand });
    refresh();

    const maxSteps = Math.max(1, Math.min(8, app.settings.maxSteps || 4));

    try {
      for (let step = 0; step < maxSteps; step += 1) {
        if (app.stopRequested) {
          app.ui.setStatus('已停止');
          break;
        }
        app.ui.setStatus('生成中 · 第 ' + (step + 1) + '/' + maxSteps + ' 轮');

        const resources = describeResources(app.state());
        const prompt = buildPrompt({
          state: app.state(),
          demand: step === 0 ? demand : '',
          enabled: app.settings.enabled,
          budget: app.settings.budget || 6000,
          resources,
        });

        let reply = '';
        try {
          reply = await generate(prompt);
        } catch (err) {
          app.session.history.push({ role: 'system', content: '生成失败：' + (err.message || err) });
          refresh();
          break;
        }

        if (!reply || !String(reply).trim()) {
          app.session.history.push({ role: 'system', content: '模型返回空内容，本轮结束。' });
          break;
        }

        app.session.history.push({ role: 'assistant', content: reply });
        const ops = parseOps(reply);
        const { prose } = splitOps(reply);

        if (!ops.length) {
          if (isFinished(reply)) {
            app.ui.setStatus('完成');
            break;
          }
          app.session.history.push({
            role: 'system',
            content: '这一轮没有 ::: 操作块，什么都没写进卡。要么按协议补操作块，要么输出「### 完成」。',
          });
          continue;
        }

        const lines = await executeOps(ops, { state: app.state(), changes: app.changes });
        app.session.history.push({ role: 'system', content: buildObservation(ops, lines) });
        refresh();

        if (isFinished(reply)) break;
      }
    } finally {
      app.running = false;
      app.ui.setBusy(false);
      await persist();
      refresh();
    }
  }

  const ui = createShell({
    version,
    settings,
    onSend: (text) => runLoop(text),
    onStop: () => { app.stopRequested = true; app.ui.setStatus('正在收尾…'); },
    onReset: async () => {
      app.session = emptySession();
      app.changes = null;
      await persist();
      refresh();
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
      try {
        const r = await saveCharacterToTavern(app.session.draft);
        toast('success', '角色卡已建（' + r.via + '），去角色列表看看');
      } catch (err) {
        toast('error', err.message || '建卡失败');
      }
    },
    onExport: () => {
      downloadJson(buildCardSpec(app.session.draft), (app.session.draft.name || 'character') + '.json');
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
    onClose: () => persist(),
  });

  app.ui = ui;
  ui.mount();
  refresh();
  console.log('[写卡器] v' + version + ' 已就绪');
}
