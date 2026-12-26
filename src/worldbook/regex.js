import { _cwRxAutoStripOn } from '../ai/model.js';
import { _cwStripRegexMarkdown } from '../ui/regex-manager.js';
import { getEntryTemplate } from './infer.js';
import { isMVUEntry } from './keys.js';


  // ST规范：转换 regex_scripts 格式（导入/导出共用）
  export function normalizeRegexScripts(rxScripts) {
    if (!rxScripts || !Array.isArray(rxScripts)) return [];
    return rxScripts.map(function(script, idx) {
      let findRegex = script.findRegex || script.find_regex || script.find || '';
      let replaceString = script.replaceString || script.replace_string || script.replace || '';
      // ★3.1.35 自动剥壳：开关开启时去掉 AI 误加的首尾 ```markdown 围栏（幂等无损，仅剥成对围栏）；
      //   typeof 守卫兼容测试把本函数抽出独立 eval（作用域内无外部 helper）的场景
      // ★3.1.66：只剥「查找正则」外壳——替换内容里的 ```html 围栏往往是作者特意写的界面外壳，
      //   自动剥掉会让保存后的正则少一层包裹（用户实况），替换串一律原样保留。
      if (typeof _cwRxAutoStripOn === 'function' && _cwRxAutoStripOn()) {
        try {
          if (typeof _cwStripRegexMarkdown === 'function') {
            findRegex = _cwStripRegexMarkdown(findRegex);
          }
        } catch (_) {}
      }
      const rawPlacement = script.placement !== undefined ? script.placement :
        (script.source ? (function(s) {
          const arr = [];
          if (s.user_input) arr.push(1);
          if (s.ai_output) arr.push(2);
          if (s.slash_command) arr.push(3);
          if (s.world_info) arr.push(4);
          if (s.reasoning) arr.push(5);
          return arr.length ? arr : [2];
        })(script.source) : 2);
      const placement = Array.isArray(rawPlacement) ? rawPlacement : [rawPlacement];
      // 兼容 destination 字段（部分实现用 destination.display/prompt 而非 markdownOnly/promptOnly）
      const dest = script.destination || {};
      const markdownOnly = script.markdownOnly !== undefined ? script.markdownOnly :
        (script.markdown_only !== undefined ? script.markdown_only :
          (dest.display !== undefined ? !!dest.display : false));
      const promptOnly = script.promptOnly !== undefined ? script.promptOnly :
        (script.prompt_only !== undefined ? script.prompt_only :
          (dest.prompt !== undefined ? !!dest.prompt : false));
      return {
        id: script.id || ('regex_script_' + Date.now() + '_' + idx),
        scriptName: script.scriptName || script.script_name || script.name || '正则脚本',
        findRegex: findRegex,
        replaceString: replaceString,
        trimStrings: script.trimStrings || script.trim_strings || [],
        placement: placement,
        disabled: script.disabled !== undefined ? script.disabled : (script.enabled !== undefined ? !script.enabled : false),
        markdownOnly: markdownOnly,
        promptOnly: promptOnly,
        runOnEdit: script.runOnEdit !== undefined ? script.runOnEdit : (script.run_on_edit !== undefined ? script.run_on_edit : false),
        /* 改进K：默认false与ST一致 */
        substituteRegex: script.substituteRegex !== undefined ? script.substituteRegex : (script.substitute_regex !== undefined ? script.substitute_regex : 0),
        minDepth: script.minDepth !== undefined ? script.minDepth : (script.min_depth !== undefined ? script.min_depth : null),
        maxDepth: script.maxDepth !== undefined ? script.maxDepth : (script.max_depth !== undefined ? script.max_depth : null)
      };
    });
  }



  // UI显示分组（基于条目类型，非ST group字段）
  export function getDisplayGroup(e) {
    e = e || {};
    const comment = e.comment || '';
    // 变量系统优先判断（避免被 constant=true 的常驻体系拦截）
    if (isMVUEntry(comment)) return '变量系统';
    // 常驻体系判断
    const tmpl = getEntryTemplate(comment);
    const isConst = e.constant !== undefined ? e.constant : (tmpl ? tmpl.constant : false);
    if (isConst) return '常驻体系';
    const m = comment.match(/^<([^>]+)>/);
    const prefixKey = m ? m[1] : '';
    if (['状态栏'].indexOf(prefixKey) >= 0) return '动态系统';
    return '触发体系';
  }

