import { logWarn, showToast } from '../core/toast.js';
import { _genId, _tavernFn } from './tavern-core.js';
import { _sanitizeTavernAvatar, _tavernEnsureCharacter, _tavernValidateName } from './tavern-write.js';


  // 规范化脚本对象（Hr）— 对齐 tavern_helper Script 规范
  export function _normalizeScript(s) {
    s = s || {};
    return {
      type: s.type || 'script',
      enabled: s.enabled !== undefined ? !!s.enabled : true,
      name: s.name,
      id: s.id || _genId('qz-character-script'),
      content: s.content,
      info: s.info || '',
      button: {
        enabled: (s.button && s.button.enabled !== undefined) ? s.button.enabled : true,
        buttons: (s.button && s.button.buttons) || []
      },
      data: s.data || {},
      export_with: s.export_with || {
        data: true,
        button: true
      }
    };
  }



  // 按 id 或 name 去重后更新脚本（Qr）
  export function _upsertScript(scripts, newScript) {
    const arr = scripts.slice();
    const newName = String((newScript && newScript.name) || '').toLowerCase();
    let idx = -1;
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      if (s.type !== 'script' && !s.name) continue;
      const sName = String(s.name || s.scriptName || '').toLowerCase();
      if (s.id === newScript.id || (newName && sName === newName)) {
        idx = i;
        break;
      }
    }
    const merged = Object.assign({}, arr[idx] || {}, newScript, {
      name: newScript.name,
      content: newScript.content,
      enabled: true
    });
    if (idx >= 0) {
      arr[idx] = _normalizeScript(merged);
    } else {
      arr.push(_normalizeScript(newScript));
    }
    return arr;
  }



  // ★修复"写入酒馆显示成功但酒馆里看不到"：统一树同步辅助
  //  1) getCurrentCharacterName 不可用 → 不再静默跳过，尝试同步（假定目标即当前角色）
  //  2) 同步后调用 renderRegexList 强制重渲染正则面板（ST 的 updateTavernRegexesWith 后不会自动刷新 UI）
  //  3) 目标角色 ≠ 当前角色 → 不污染当前角色，返回 mismatch 供调用处提示"切换角色后可见"
  export async function _tavernSyncTree(kind, validated, applyFn) {
    const getCurrentCharacterName = _tavernFn('getCurrentCharacterName');
    const updater = kind === 'regex' ? _tavernFn('updateTavernRegexesWith') : _tavernFn('updateScriptTreesWith');
    if (!updater) return { synced: false, reason: 'no-api' };
    const curName = getCurrentCharacterName ? getCurrentCharacterName() : null;
    if (getCurrentCharacterName && curName !== validated) return { synced: false, reason: 'mismatch' };
    try {
      await updater(function(existing) {
        return applyFn(existing || []);
      }, {
        type: 'character'
      });
      if (kind === 'regex') {
        const renderRegexList = _tavernFn('renderRegexList');
        if (renderRegexList) {
          try { renderRegexList(); } catch (e) { logWarn('renderRegexList', e); }
        }
      }
      return { synced: true };
    } catch (e) {
      console.warn('[tavern] ' + kind + ' 树同步失败:', e);
      return { synced: false, reason: 'error' };
    }
  }



  // 写入 tavern_helper 脚本（Rr）
  export async function _tavernWriteScript(name, script) {
    const validated = _tavernValidateName(name);
    await _tavernEnsureCharacter(validated);
    const updateCharacterWith = _tavernFn('updateCharacterWith');
    if (!updateCharacterWith) throw new Error('酒馆不支持 updateCharacterWith API');
    const normalized = _normalizeScript(script);
    await updateCharacterWith(validated, function(charData) {
      _sanitizeTavernAvatar(charData); // ★v186.2 清残留webp头像（防保存必炸）
      if (!charData.extensions) charData.extensions = {
        regex_scripts: [],
        tavern_helper: {
          scripts: [],
          variables: {}
        }
      };
      if (!charData.extensions.regex_scripts) charData.extensions.regex_scripts = [];
      if (!charData.extensions.tavern_helper) charData.extensions.tavern_helper = {
        scripts: [],
        variables: {}
      };
      if (!charData.extensions.tavern_helper.scripts) charData.extensions.tavern_helper.scripts = [];
      if (!charData.extensions.tavern_helper.variables) charData.extensions.tavern_helper.variables = {};
      charData.extensions.tavern_helper.scripts = _upsertScript(charData.extensions.tavern_helper.scripts, normalized);
      return charData;
    });
    // 同步当前角色的脚本树（★修复"写入成功但酒馆看不到"：条件放宽）
    const treeResult = await _tavernSyncTree('script', validated, function(existing) {
      return _upsertScript(existing || [], normalized);
    });
    if (!treeResult.synced && treeResult.reason === 'mismatch') {
      try { showToast('脚本已写入角色卡数据；当前聊天角色与目标角色不一致，切换到「' + validated + '」后可在酒馆看到', 'info', 5000); } catch (_) {}
    }
  }



  // 写入 MVU schema 脚本（Dr）
  export async function _tavernWriteMvuSchema(name, schemaContent) {
    await _tavernWriteScript(name, {
      name: '变量结构',
      id: 'mvu-schema',
      content: schemaContent,
      info: '自动生成的 MVU 变量结构脚本。',
      button: {
        enabled: true,
        buttons: []
      },
      data: {}
    });
  }



  // 写入 MVU 运行时 bundle.js 脚本
  export async function _tavernWriteMvuRuntime(name) {
    await _tavernWriteScript(name, {
      type: 'script',
      enabled: true,
      name: 'MVU',
      id: '961f366d-e403-45c2-8155-3d14ec86de53',
      content: "import'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate@008f155167284a2201dd68c700199eef195845cb/artifact/bundle.js';",
      info: '',
      button: {
        enabled: true,
        buttons: [{
            name: '重新处理变量',
            visible: false
          },
          {
            name: '重新读取初始变量',
            visible: false
          },
          {
            name: '快照楼层',
            visible: false
          },
          {
            name: '重演楼层',
            visible: false
          },
          {
            name: '重试额外模型解析',
            visible: false
          },
          {
            name: '清除旧楼层变量',
            visible: false
          }
        ]
      },
      data: {}
    });
  }

