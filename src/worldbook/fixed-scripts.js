



  // ============================================================================
  // SECTION 5  条目匹配 + 智能合并引擎（mergePartial · 去重/删除屏障）
  // ============================================================================
  // MVU 固定资产（bundle.js）：禁止 AI 删除/覆盖；按固定 id 或内容特征识别。
  // mergePartial 与 applyOps 共用同一判定（原先两处各有一份相同实现）。
  export const MVU_FIXED_SCRIPT_IDS = {
    '961f366d-e403-45c2-8155-3d14ec86de53': 'MVU (bundle.js)'
  };



  // ===== EJS 提示词模板插件脚本（ST-Prompt-Template 自动安装器）=====
  // 当角色卡检测到 EJS 内容（<% %> / @@装饰器 / getvar stat_data / getwi）时自动注入
  // 让用户导出到酒馆后能自动安装并启用 ST-Prompt-Template 扩展
  export const EJS_PLUGIN_SCRIPT_ID = 'e32a7fab-db6e-4755-a0e2-7e059688bea2';

export const EJS_PLUGIN_SCRIPT = {
    type: 'script',
    enabled: true,
    name: '自动安装提示词模板',
    id: EJS_PLUGIN_SCRIPT_ID,
    content: "import 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/酒馆助手/自动安装插件/index.js'",
    info: '',
    button: { enabled: true, buttons: [] },
    data: { '自动安装插件': { '提示词模板': 'https://codeberg.org/zonde306/ST-Prompt-Template' } },
    export_with: { data: true, button: true }
  };



  // 判断角色卡是否含 EJS 内容（任一命中即视为需要该插件）
  export function _hasEjsContent(cd) {
    if (!cd) return false;
    const EJS_TAG_RE = /<%_|<%#|<%=|<%-|<%[ \t\r\n]/;
    const EJS_DECORATOR_RE = /^@@(?:preprocessing|if|iframe|generate_before|generate_after|render_before|render_after|activate|dont_activate|private|initial_variables|always_enabled|only_preload|dont_preload|message_formatting)/m;
    const EJS_FUNC_RE = /getvar\s*\(\s*['"`]stat_data\.|\bgetwi\s*\(|@INJECT\s/;

    const _check = function(s) {
      s = String(s || '');
      return EJS_TAG_RE.test(s) || EJS_DECORATOR_RE.test(s) || EJS_FUNC_RE.test(s);
    };
    // 1) 世界书条目
    const entries = (cd.character_book && cd.character_book.entries) || [];
    for (let i = 0; i < entries.length; i++) {
      if (entries[i] && _check(entries[i].content)) return true;
    }
    // 2) 正则脚本（replaceString 里可能有 EJS）
    const rx = (cd.extensions && cd.extensions.regex_scripts) || [];
    for (let j = 0; j < rx.length; j++) {
      if (rx[j] && _check(rx[j].replaceString)) return true;
    }
    // 3) 顶层内容字段
    const fields = ['description', 'first_mes', 'mes_example', 'personality', 'scenario', 'system_prompt'];
    for (let k = 0; k < fields.length; k++) {
      if (_check(cd[fields[k]])) return true;
    }
    // 4) 备选开场白
    if (Array.isArray(cd.alternate_greetings)) {
      for (let g = 0; g < cd.alternate_greetings.length; g++) {
        if (_check(cd.alternate_greetings[g])) return true;
      }
    }
    return false;
  }



  // 在 cardData 层面注入 EJS 插件脚本（幂等：已存在则不重复注入）
  // 返回 true=本次新增；false=已有或不需要
  export function ensureEjsPluginScriptInCardData(cd) {
    cd = cd || (typeof window !== 'undefined' && window.__cardData) || null;
    if (!cd) return false;
    if (!_hasEjsContent(cd)) return false;
    cd.extensions = cd.extensions || {};
    cd.extensions.tavern_helper = cd.extensions.tavern_helper || { scripts: [], variables: {} };
    if (!Array.isArray(cd.extensions.tavern_helper.scripts)) cd.extensions.tavern_helper.scripts = [];
    const scripts = cd.extensions.tavern_helper.scripts;
    // 按 id / name / content 特征三重去重
    const exists = scripts.some(function(s) {
      if (!s) return false;
      if (s.id === EJS_PLUGIN_SCRIPT_ID) return true;
      if (String(s.name || '').indexOf('自动安装提示词模板') >= 0) return true;
      if (String(s.content || '').indexOf('自动安装插件/index.js') >= 0) return true;
      return false;
    });
    if (exists) return false;
    scripts.push(JSON.parse(JSON.stringify(EJS_PLUGIN_SCRIPT)));
    return true;
  }

export function isFixedMvuScript(scr) {
    if (!scr) return false;
    if (scr.id && MVU_FIXED_SCRIPT_IDS[scr.id]) return true;
    const c = String(scr.content || '');
    // 特征兜底：bundle.js / MagVarUpdate = MVU本体（唯一受保护的固定资产）
    return c.indexOf('MagVarUpdate') >= 0 || c.indexOf('bundle.js') >= 0;
  }


  // ===== 提取条目的规范前缀（用于智能匹配） =====
  export function extractEntryPrefix(comment) {
    if (!comment) return '';
    const m = String(comment).match(/^<([^>]+)>/);
    if (m) return m[1];
    const m2 = String(comment).match(/^\[([^\]]+)\]/);
    if (m2) return '[' + m2[1] + ']';
    return '';
  }



  // ===== 智能查找匹配条目：精确匹配 -> 同类型单条匹配 -> 内容相似度匹配 =====
  // ★修复#7：正文相似度比较前剔除"结构性模板行"（性格:/外貌:/能力:/身份: 等固定键前缀行），
  //   只保留具体内容参与 bigram 比较——防止两条同结构模板条目因"性格：xxx"骨架雷同被过度合并
  export function _stripStructRows(str) {
    return String(str || '').split(/\n/).filter(function(l) {
      return !/^\s*(?:性格|外貌|能力|身份|背景|特征|爱好|特长|关系|职业|年龄|身材|穿着|习惯|口头禅|弱点|优点|喜好|厌恶|目标|信念|记忆|秘密|立场|态度|举止|神情|语气|风格|气质|谈吐|社交|战斗|法术|技能|物品|装备|武器|道具|丹药|功法|境界|等级|势力|宗门|家族|地位|称号|名字|姓名|称呼|性格特点|外貌描写)[：:]\s*/.test(l);
    }).join('\n');
  }

