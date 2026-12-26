import { _cwRxAutoStripOn, _cwRxAutoSyncOn } from '../ai/model.js';
import { safeStr } from '../core/errors.js';
import { showToast } from '../core/toast.js';
import { NEKO_COMPLETE_HTML, NEKO_THINKING_HTML } from '../mvu/statusbar.js';
import { _tavernFn } from './tavern-core.js';
import { _tavernSyncTree } from './tavern-scripts.js';
import { _sanitizeRegexListInPlace, _sanitizeTavernAvatar, _tavernEnsureCharacter, _tavernValidateName } from './tavern-write.js';
import { _cwStripRegexMarkdown } from '../ui/regex-manager.js';
import { normalizeRegexScripts } from '../worldbook/regex.js';


  // 用代码块包裹 HTML
  export function _wrapHtml(html) {
    let trimmed = safeStr(html).trim();
    if (!trimmed) return '';
    while (/^```[^\n]*\n/.test(trimmed)) trimmed = trimmed.replace(/^```[^\n]*\n/, '');
    trimmed = trimmed.replace(/\n```\s*$/, '');
    trimmed = trimmed.replace(/^\s*html[ \t]*\r?\n/i, '').replace(/^\s+/, '');
    return '```html\n' + trimmed + '\n```';
  }



  // 转换内部正则格式到 SillyTavern 正则脚本格式（ri）— 对齐 tavern_helper TavernRegex 规范
  // ★3.0.13：导出角色卡专用——转 ST 原生 RegexScript（camelCase，ST regex/engine.js 的读取结构）。
  //   与 _convertRegexScript（TavernHelper API 入参，snake_case）用途不同，不可混用。
  export function _toStRegexScript(s) {
    if (!s || typeof s !== 'object') return null;
    const rawName = String(s.scriptName || s.script_name || s.name || '').trim();
    if (!rawName) return null;   // 丢弃无名正则（ST 端会变成 scriptName=undefined 的脏条目）
    const n = normalizeRegexScripts([s])[0] || {};
    const name = rawName;
    const _numOrNull = function(v) {
      if (v === undefined || v === null || v === '') return null;
      const _n = Number(v);
      return isNaN(_n) ? null : _n;
    };
    return {
      id: n.id || ('regex_script_' + Date.now() + '_' + Math.floor(Math.random() * 1e6)),
      scriptName: name,
      findRegex: String(n.findRegex || ''),
      replaceString: String(n.replaceString || ''),
      trimStrings: Array.isArray(n.trimStrings) ? n.trimStrings.slice() : [],
      placement: Array.isArray(n.placement) && n.placement.length ? n.placement.slice() : [2],
      disabled: !!n.disabled,
      markdownOnly: !!n.markdownOnly,
      promptOnly: !!n.promptOnly,
      runOnEdit: !!n.runOnEdit,
      substituteRegex: Number(n.substituteRegex) || 0,
      minDepth: _numOrNull(n.minDepth),
      maxDepth: _numOrNull(n.maxDepth)
    };
  }

export function _convertRegexScript(s) {
    s = s || {};
    const placement = s.placement || (s.source ? (function(src) {
      const arr = [];
      if (src.user_input) arr.push(1);
      if (src.ai_output) arr.push(2);
      if (src.slash_command) arr.push(3);
      if (src.world_info) arr.push(4);
      if (src.reasoning) arr.push(5);
      return arr.length ? arr : [2];
    })(s.source) : [2]);
    const dest = s.destination || {};
    const markdownOnly = s.markdownOnly !== undefined ? s.markdownOnly :
      (s.markdown_only !== undefined ? s.markdown_only : (dest.display !== undefined ? !!dest.display : false));
    const promptOnly = s.promptOnly !== undefined ? s.promptOnly :
      (s.prompt_only !== undefined ? s.prompt_only : (dest.prompt !== undefined ? !!dest.prompt : false));
    // ★3.1.35 写入酒馆转换时同样按开关剥除 markdown 外壳，避免 AI 误包围栏导致酒馆正则失效
    // ★3.1.66：只剥「查找正则」，替换内容里的 ```html 围栏属于界面外壳，写入酒馆时原样保留
    let _convFind = s.findRegex || s.find_regex || s.find || '';
    let _convRepl = s.replaceString || s.replace_string || s.replace || '';
    if (typeof _cwRxAutoStripOn === 'function' && _cwRxAutoStripOn()) {
      try { if (typeof _cwStripRegexMarkdown === 'function') { _convFind = _cwStripRegexMarkdown(_convFind); } } catch (_) {}
    }
    return {
      id: s.id,
      script_name: s.scriptName || s.script_name || s.name || '正则脚本',
      enabled: (s.enabled !== undefined ? s.enabled : (s.disabled !== undefined ? !s.disabled : true)),
      find_regex: _convFind,
      replace_string: _convRepl,
      trim_strings: Array.isArray(s.trimStrings) ? s.trimStrings : (Array.isArray(s.trim_strings) ? s.trim_strings : []),
      source: {
        user_input: placement.indexOf(1) >= 0,
        ai_output: placement.indexOf(2) >= 0,
        slash_command: placement.indexOf(3) >= 0,
        world_info: placement.indexOf(4) >= 0,
        reasoning: placement.indexOf(5) >= 0
      },
      destination: {
        display: markdownOnly === true,
        prompt: promptOnly === true,
        marked_only: dest.marked_only === true
      },
      substitute_regex: s.substituteRegex !== undefined ? s.substituteRegex : (s.substitute_regex !== undefined ? s.substitute_regex : 0),
      run_on_edit: s.runOnEdit !== undefined ? s.runOnEdit : (s.run_on_edit !== undefined ? s.run_on_edit : false),
      min_depth: s.minDepth !== undefined ? s.minDepth : (s.min_depth !== undefined ? s.min_depth : null),
      max_depth: s.maxDepth !== undefined ? s.maxDepth : (s.max_depth !== undefined ? s.max_depth : null)
    };
  }



  // ★v224 全链路审计：状态栏 waitUntil 兼容兜底注入（顶层纯函数，导出直写与导入自愈共用）
  //   Fix-12 只在写卡器内部 saveStatusBarToCard 注入；旧卡状态栏含 waitUntil 直接导出到酒馆
  //   时 srcdoc iframe 无该全局 → ReferenceError 崩 init → 状态栏不读变量。此处对任意状态栏
  //   HTML 做幂等注入：检测 waitUntil 调用 + getVariables({type:'message'}) 且未注入过且有 <script>
  export function _shimStatusBarHtml(html) {
    try {
      let _h = String(html || '');
      if (!_h) return _h;
      // ★v319.7 修 AI 常见错误①：VARIABLE_UPDATE_ENDED 回调签名是 (new_variables, old_variables)，
      //   不是 {new_variables} 对象——AI 常写 populateCharacterData(data?.new_variables) → 恒为 undefined，
      //   表现为「状态栏永远读不到变量」。统一改成用回调第一个参数（它就是 MvuData，含 stat_data）。
      _h = _h.replace(/populateCharacterData\(\s*([\w$]+)\s*\??\.\s*new_variables\s*\)/g, 'populateCharacterData($1)');
      // 原有：srcdoc iframe 无 waitUntil 全局 → 注入兜底实现（幂等）
      if (/waitUntil\s*\(/.test(_h) && /getVariables\s*\(\s*\{\s*type\s*:\s*['"]message['"]\s*\}/.test(_h) &&
          _h.indexOf('window.waitUntil') < 0 && _h.indexOf('<script') >= 0) {
        const _shim = '\n<script>\n' +
          '(function(){\n' +
          '  if (typeof window.waitUntil === "function") return;\n' +
          '  window.waitUntil = function(fn, timeout) {\n' +
          '    var _t = timeout || 5000, _st = Date.now();\n' +
          '    return new Promise(function(_res) {\n' +
          '      (function _poll() {\n' +
          '        try {\n' +
          '          if (fn && fn()) return _res(true);\n' +
          '        } catch(e) { return _res(false); }\n' +
          '        if (Date.now() - _st > _t) return _res(false);\n' +
          '        setTimeout(_poll, 50);\n' +
          '      })();\n' +
          '    });\n' +
          '  };\n' +
          '})();\n' +
          '</script>\n';
        const _idx = _h.indexOf('<script');
        return _h.slice(0, _idx) + _shim + _h.slice(_idx);
      }
      return _h;
    } catch (_e) { return String(html || ''); }
  }



  // 写入正则脚本（含状态栏 HTML）（oi - 借鉴 javascript-format (7).js）
  export async function _tavernWriteRegexScripts(name, statusBarHtml, extraRegexList, opts) {
    if (opts && opts.auto && !_cwRxAutoSyncOn()) { try { showToast('已跳过正则同步（正则管理中关闭了「写入酒馆时同步正则」）', 'info', 3200); } catch (_) {} return { skipped: true }; }
    const validated = _tavernValidateName(name);
    // ★v224 全链路审计：导出直写前对状态栏 HTML 补 waitUntil 兜底（旧卡直出不再报错）
    statusBarHtml = _shimStatusBarHtml(statusBarHtml);

    const scripts = [
      // 1. 仅格式思维链 - 从提示词移除 <Analysis> 段
      _convertRegexScript({
        id: 'd668c8a6-fa6a-444d-a5d6-8f68b73a3c36',
        scriptName: '仅格式思维链',
        findRegex: '/<Analysis>[\\s\\S]+?<\\/Analysis>/gm',
        replaceString: '',
        trimStrings: [],
        placement: [2],
        markdownOnly: false,
        promptOnly: true,
        runOnEdit: false, // 与 ensureFixedMvuAssetsInCardData 一致：避免编辑消息时重复移除 <Analysis>
        minDepth: null,
        maxDepth: null
      }),
      // 2. 只发送最新2楼的变量更新
      _convertRegexScript({
        id: '5bb4b588-23ca-4564-8df5-882104eff764',
        scriptName: '只发送最新2楼的变量更新',
        findRegex: '/<(UpdateVariable|JSONPatch|initvar)>[\\s\\S]*?<\\/\\1>/gm',
        replaceString: '',
        trimStrings: [],
        placement: [2],
        markdownOnly: false,
        promptOnly: true,
        runOnEdit: false, // 与卡片内一致：避免编辑消息时重复剥离旧变量更新
        minDepth: 4,
        maxDepth: null
      }),
      // 3. [美化]变量完成
      _convertRegexScript({
        id: '6fb572ae-a9ea-436d-9779-ad100f1ff7f5',
        scriptName: '[美化]变量完成',
        findRegex: '/<UpdateVariable(?:variable)?>\\s*([\\s\\S]*?)\\s*<\\/UpdateVariable(?:variable)?>/gsi',
        replaceString: NEKO_COMPLETE_HTML,
        trimStrings: [],
        placement: [2],
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        minDepth: null,
        maxDepth: null
      }),
      // 4. [美化]变量更新中
      _convertRegexScript({
        id: 'bf1b7441-5cf1-426d-bd6c-911332be9923',
        scriptName: '[美化]变量更新中',
        findRegex: '/<UpdateVariable(?:variable)?>(?!.*<\\/UpdateVariable(?:variable)?>)\\s*(.*)\\s*$/gsi',
        replaceString: NEKO_THINKING_HTML,
        trimStrings: [],
        placement: [2],
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        minDepth: null,
        maxDepth: null
      }),
      // 5. 隐藏状态栏标记（display:false, prompt:true）
      // ⚠️修复：id 固定为 'mvu-status-hide'（与 ensureFixedMvuAssetsInCardData 注入/去重/识别完全一致，
      // 原先 _genId 每次写入生成新id，重命名脚本后残留旧版本）
      {
        id: 'mvu-status-hide',
        script_name: '[不发送]隐藏状态栏标记',
        enabled: true,
        find_regex: '/<StatusPlaceHolderImpl\\/>/g',
        replace_string: '',
        trim_strings: [],
        source: {
          user_input: false,
          ai_output: true,
          slash_command: false,
          world_info: false,
          reasoning: false
        },
        destination: {
          display: false,
          prompt: true
        },
        run_on_edit: false, // 与卡片内一致：编辑消息时无需重复剥离占位符
        min_depth: null,
        max_depth: null
      },
      // 6. MVU状态栏（display:true, prompt:false）
      // ⚠️注意：状态栏保留 run_on_edit:true（见 saveStatusBarToCard）——编辑历史消息时需按当前变量重渲染状态栏
      // ⚠️修复：id/script_name 与 saveStatusBarToCard 完全统一（id='mvu-status-bar'、name='[美化]MVU状态栏'），
      // 否则两处各自写入同名不同 id 的脚本会在酒馆里重复渲染状态栏
      {
        id: 'mvu-status-bar',
        script_name: '[美化]MVU状态栏',
        enabled: true,
        find_regex: '/<StatusPlaceHolderImpl\\/>/g',
        replace_string: _wrapHtml(statusBarHtml),
        trim_strings: [],
        source: {
          user_input: false,
          ai_output: true,
          slash_command: false,
          world_info: false,
          reasoning: false
        },
        destination: {
          display: true,
          prompt: false
        },
        run_on_edit: true,
        min_depth: null,
        max_depth: null
      }
    ];

    // ★自由正则协议：追加用户/AI 生成的自定义正则（排除系统固定6条，按 script_name 去重）
    //   自定义正则随写卡器写入酒馆，不再局限于"美化正文"固定几条
    if (Array.isArray(extraRegexList)) {
      const FIXED_RX_IDS = {
        'd668c8a6-fa6a-444d-a5d6-8f68b73a3c36': 1,
        '5bb4b588-23ca-4564-8df5-882104eff764': 1,
        '6fb572ae-a9ea-436d-9779-ad100f1ff7f5': 1,
        'bf1b7441-5cf1-426d-bd6c-911332be9923': 1,
        'mvu-beautify-complete': 1,
        'mvu-beautify-thinking': 1,
        'mvu-status-hide': 1,
        'mvu-status-bar': 1
      };
      extraRegexList.forEach(function(rx) {
        if (!rx || typeof rx !== 'object') return;
        const _rid = rx.id || rx.uid || '';
        if (FIXED_RX_IDS[_rid]) return; // 系统固定正则已在上方写入
        try {
          scripts.push(_convertRegexScript(rx));
        } catch (_rxErr) {
          console.warn('[tavernWriteRegex] 跳过异常自定义正则:', rx.scriptName || rx.script_name || rx.id, _rxErr);
        }
      });
    }

    // ★v186.5 写入前体检：剔除界面类空壳正则 + 同名去重（同名'[界面]正文美化'空壳+正常版并存曾导致酒馆保存角色卡失败）
    const _rxSkipped = _sanitizeRegexListInPlace(scripts);
    if (_rxSkipped.length) {
      try { showToast('⚠️ 正则体检：' + _rxSkipped.join('；'), 'warning', 8000); } catch (_) {}
    }
    // 按 script_name 去重旧脚本后追加新脚本（同时清理遗留的无名 StatusPlaceHolderImpl 正则）
    const nameSet = {};
    scripts.forEach(function(s) {
      nameSet[s.script_name] = true;
    });
    // ⚠️修复：兼容旧命名——历史写入可能残留 script_name='MVU状态栏' 的旧脚本，同样视为重复删除
    nameSet['MVU状态栏'] = true;
    const newFindRegexes = {};
    scripts.forEach(function(s) {
      const fr = String(s.find_regex || s.findRegex || '');
      if (fr.indexOf('StatusPlaceHolderImpl') >= 0) newFindRegexes['StatusPlaceHolderImpl'] = true;
    });

    const updateCharacterWith = _tavernFn('updateCharacterWith');
    if (!updateCharacterWith) throw new Error('酒馆不支持 updateCharacterWith API');
    await _tavernEnsureCharacter(validated);
    await updateCharacterWith(validated, function(charData) {
      _sanitizeTavernAvatar(charData); // ★v186.2 清残留webp头像（防保存必炸）
      if (!charData.extensions) charData.extensions = {
        regex_scripts: [],
        tavern_helper: {
          scripts: [],
          variables: {}
        }
      };
      const existing = charData.extensions.regex_scripts || [];
      const filtered = existing.filter(function(r) {
        if (nameSet[r.script_name]) return false; // 按 script_name 去重
        // 额外清理：遗留的无名 StatusPlaceHolderImpl 正则
        if (!r.script_name) {
          const fr = String(r.find_regex || r.findRegex || '');
          const id = String(r.id || '');
          if (newFindRegexes['StatusPlaceHolderImpl'] && fr.indexOf('StatusPlaceHolderImpl') >= 0) return false;
          if (newFindRegexes['StatusPlaceHolderImpl'] && (id.indexOf('mvu-status') >= 0 || id.indexOf('regex-mvu-status') >= 0)) return false;
        }
        return true;
      });
      charData.extensions.regex_scripts = filtered.concat(scripts);
      return charData;
    });

    // 同步当前角色的正则树（★修复"写入成功但酒馆看不到"：条件放宽+强制刷新正则面板）
    const treeResult = await _tavernSyncTree('regex', validated, function(existing) {
      const filtered = (existing || []).filter(function(r) {
        if (r && r.script_name && nameSet[r.script_name]) return false;
        if (r && !r.script_name) {
          const fr = String(r.find_regex || r.findRegex || '');
          const id = String(r.id || '');
          if (newFindRegexes['StatusPlaceHolderImpl'] && fr.indexOf('StatusPlaceHolderImpl') >= 0) return false;
          if (newFindRegexes['StatusPlaceHolderImpl'] && (id.indexOf('mvu-status') >= 0 || id.indexOf('regex-mvu-status') >= 0)) return false;
        }
        return true;
      });
      return filtered.concat(scripts);
    });
    if (!treeResult.synced && treeResult.reason === 'mismatch') {
      try { showToast('正则已写入角色卡数据；当前聊天角色与目标角色不一致，切换到「' + validated + '」后可在酒馆正则面板看到', 'info', 5000); } catch (_) {}
    }
  }



  // ★非 MVU 卡的自定义正则写入：只写用户/AI 生成的自定义正则（不含 MVU 固定6条）
  //   修复"用户自己做的正则写入酒馆不显示"：此前自定义正则只在 hasMVU 分支随固定6条写入，
  //   非 MVU 卡（只有自定义正则/脚本）的自定义正则从未写入酒馆
  export async function _tavernWriteCustomRegexes(name, customList, opts) {
    if (opts && opts.auto && !_cwRxAutoSyncOn()) { try { showToast('已跳过正则同步（正则管理中关闭了「写入酒馆时同步正则」）', 'info', 3200); } catch (_) {} return { skipped: true }; }
    const validated = _tavernValidateName(name);
    const scripts = [];
    const FIXED_RX_IDS = {
      'd668c8a6-fa6a-444d-a5d6-8f68b73a3c36': 1,
      '5bb4b588-23ca-4564-8df5-882104eff764': 1,
      '6fb572ae-a9ea-436d-9779-ad100f1ff7f5': 1,
      'bf1b7441-5cf1-426d-bd6c-911332be9923': 1,
      'mvu-beautify-complete': 1,
      'mvu-beautify-thinking': 1,
      'mvu-status-hide': 1,
      'mvu-status-bar': 1
    };
    (customList || []).forEach(function(rx) {
      if (!rx || typeof rx !== 'object') return;
      if (FIXED_RX_IDS[rx.id || rx.uid || '']) return;
      try {
        const converted = _convertRegexScript(rx);
        if (converted && converted.script_name) scripts.push(converted);
      } catch (_e) {
        console.warn('[tavernWriteCustomRegex] 跳过异常正则:', rx.scriptName || rx.script_name || rx.id, _e);
      }
    });
    // ★v186.5 写入前体检：剔除界面类空壳正则 + 同名去重（防同名空壳写入导致酒馆保存失败）
    const _rxSkipped = _sanitizeRegexListInPlace(scripts);
    if (_rxSkipped.length) {
      try { showToast('⚠️ 正则体检：' + _rxSkipped.join('；'), 'warning', 8000); } catch (_) {}
    }
    if (scripts.length === 0) return;
    const nameSet = {};
    scripts.forEach(function(s) {
      nameSet[s.script_name] = true;
    });
    const updateCharacterWith = _tavernFn('updateCharacterWith');
    if (!updateCharacterWith) throw new Error('酒馆不支持 updateCharacterWith API');
    await _tavernEnsureCharacter(validated);
    await updateCharacterWith(validated, function(charData) {
      _sanitizeTavernAvatar(charData); // ★v186.2 清残留webp头像（防保存必炸）
      if (!charData.extensions) charData.extensions = {};
      if (!Array.isArray(charData.extensions.regex_scripts)) charData.extensions.regex_scripts = [];
      const filtered = charData.extensions.regex_scripts.filter(function(r) {
        if (r && r.script_name && nameSet[r.script_name]) return false;
        return true;
      });
      charData.extensions.regex_scripts = filtered.concat(scripts);
      return charData;
    });
    const treeResult = await _tavernSyncTree('regex', validated, function(existing) {
      const filtered = (existing || []).filter(function(r) {
        if (r && r.script_name && nameSet[r.script_name]) return false;
        return true;
      });
      return filtered.concat(scripts);
    });
    if (!treeResult.synced && treeResult.reason === 'mismatch') {
      try { showToast('自定义正则已写入角色卡数据；当前聊天角色与目标角色不一致，切换后可在酒馆正则面板看到', 'info', 5000); } catch (_) {}
    }
  }



  // 写入前端界面正则（[界面]正文美化 + [界面]页面名称 结构化面板）
  // ⚠️修复：写入酒馆时此前只写 MVU 状态栏正则，前端正则（正文美化/结构化）从未写入，导致酒馆里没有界面效果。
  // 与 _tavernWriteRegexScripts 相同写入方式（updateCharacterWith + updateTavernRegexesWith），按 script_name 去重。
  export async function _tavernWriteFrontendRegexes(name, feRegexList, opts) {
    if (opts && opts.auto && !_cwRxAutoSyncOn()) { try { showToast('已跳过正则同步（正则管理中关闭了「写入酒馆时同步正则」）', 'info', 3200); } catch (_) {} return { skipped: true }; }
    const validated = _tavernValidateName(name);
    const scripts = (feRegexList || []).map(function(r) {
      if (!r) return null;
      const name = String(r.scriptName || r.script_name || '').trim();
      if (!name) return null;   // ← 新增：丢弃无名正则（避免 ST 端写入 script_name=undefined 的脏条目）
      return _convertRegexScript({
        id: r.id,
        scriptName: name,
        findRegex: r.findRegex || r.find_regex,
        replaceString: r.replaceString || r.replace_string,
        trimStrings: r.trimStrings || r.trim_strings,
        placement: r.placement || [2],
        markdownOnly: (r.markdownOnly !== undefined ? r.markdownOnly : (r.destination ? !!r.destination.display : true)),
        promptOnly: (r.promptOnly !== undefined ? r.promptOnly : (r.destination ? !!r.destination.prompt : false)),
        runOnEdit: (r.runOnEdit !== undefined ? r.runOnEdit : true),
        minDepth: r.minDepth !== undefined ? r.minDepth : null,
        maxDepth: r.maxDepth !== undefined ? r.maxDepth : null
      });
    }).filter(Boolean);
    // ★v186.5 写入前体检：剔除界面类空壳正则 + 同名去重（同名'[界面]正文美化'空壳+正常版并存曾导致酒馆保存角色卡失败）
    const _rxSkipped = _sanitizeRegexListInPlace(scripts);
    if (_rxSkipped.length) {
      try { showToast('⚠️ 正则体检：' + _rxSkipped.join('；'), 'warning', 8000); } catch (_) {}
    }
    if (scripts.length === 0) return;
    const nameSet = {};
    scripts.forEach(function(s) {
      if (s.script_name) nameSet[s.script_name] = true;
    });

    // ⚠️修复：与 _tavernWriteRegexScripts 一致，先从酒馆API取到 updateCharacterWith，
    // 否则下方直接 await 会抛 ReferenceError: updateCharacterWith is not defined
    const updateCharacterWith = _tavernFn('updateCharacterWith');
    if (!updateCharacterWith) throw new Error('酒馆不支持 updateCharacterWith API');

    await _tavernEnsureCharacter(validated);
    await updateCharacterWith(validated, function(charData) {
      _sanitizeTavernAvatar(charData); // ★v186.2 清残留webp头像（防保存必炸）
      if (!charData.extensions) charData.extensions = {};
      if (!Array.isArray(charData.extensions.regex_scripts)) charData.extensions.regex_scripts = [];
      const filtered = charData.extensions.regex_scripts.filter(function(r) {
        if (r && r.script_name && nameSet[r.script_name]) return false;
        return true;
      });
      charData.extensions.regex_scripts = filtered.concat(scripts);
      return charData;
    });

    // 同步当前角色的正则树（★修复"写入成功但酒馆看不到"：条件放宽+强制刷新正则面板）
    const treeResult = await _tavernSyncTree('regex', validated, function(existing) {
      const filtered = (existing || []).filter(function(r) {
        if (r && r.script_name && nameSet[r.script_name]) return false;
        return true;
      });
      return filtered.concat(scripts);
    });
    if (!treeResult.synced && treeResult.reason === 'mismatch') {
      try { showToast('界面正则已写入角色卡数据；当前聊天角色与目标角色不一致，切换后可在酒馆正则面板看到', 'info', 5000); } catch (_) {}
    }
  }

