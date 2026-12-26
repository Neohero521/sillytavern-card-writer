import { parseInitVar } from '../mvu/yaml.js';
import { _isInitVarComment } from '../worldbook/names.js';
export function _validateMvuPathConsistency(cd) {
    const issues = [];
    const entries = (cd.character_book && cd.character_book.entries) || [];
    const rxScripts = (cd.extensions && cd.extensions.regex_scripts) || [];

    let initVarEntry = null;
    for (let i = 0; i < entries.length; i++) {
      if (_isInitVarComment(entries[i].comment, entries[i].content)) { initVarEntry = entries[i]; break; }
    }
    if (!initVarEntry) return issues;

    const initVarKeys = {};
    try {
      const parsed = parseInitVar(initVarEntry.content || '');
      const collect = function(obj, prefix) {
        if (!obj || typeof obj !== 'object') return;
        Object.keys(obj).forEach(function(k) {
          const path = prefix ? (prefix + '.' + k) : k;
          initVarKeys[path] = true;
          const v = obj[k];
          if (v && typeof v === 'object' && !Array.isArray(v)) collect(v, path);
        });
      };
      collect(parsed, '');
    } catch (_e) {}

    let sbRegex = null;
    for (let j = 0; j < rxScripts.length; j++) {
      const r = rxScripts[j];
      if (!r) continue;
      if (String(r.findRegex || '').indexOf('StatusPlaceHolder') >= 0 && r.markdownOnly && !r.promptOnly) {
        sbRegex = r; break;
      }
    }
    if (!sbRegex) return issues;

    const html = String(sbRegex.replaceString || '');

    // 抽取所有 _.get(...) 第二参数里的 dotted 路径（兼容两种写法：
    //   _.get(allVars, "stat_data.XXX")   —— 旧写法
    //   const sd = _.get(allVars,"stat_data",{}); _.get(sd, "XXX.YYY")  —— 模板标准写法）
    const sbPaths = {};
    // 写法A：stat_data.XXX 全路径
    const getPathReA = /_\.get\s*\(\s*[^,]+,\s*["']stat_data\.([^"']+)["']/g;
    let gm;
    while ((gm = getPathReA.exec(html)) !== null) sbPaths[gm[1]] = true;
    // 写法B：第二参数是 "顶层.子层" 形式的短路径（含至少一个点，且首段是 CJK 或已知变量段）
    const getPathReB = /_\.get\s*\(\s*[^,]+,\s*["']([\u4e00-\u9fa5][\u4e00-\u9fa5\w]*\.[^"']+)["']/g;
    while ((gm = getPathReB.exec(html)) !== null) sbPaths[gm[1]] = true;
    Object.keys(sbPaths).forEach(function(p) {
      if (!initVarKeys[p]) {
        // ★修复 P1-7：prefault 场景下 initvar 可省略字段，降级为 warn
        issues.push({ level: 'warn', code: 'SB_PATH_MISMATCH',
          msg: '状态栏读取 stat_data.' + p + ' 但 [InitVar] 中不存在该路径——若 zod schema 已对该字段 .prefault(...) 则可忽略；否则运行时该变量将为空' });
      }
    });

    const usedIds = {};
    const idSelRe = /\$\(\s*['"]#([a-zA-Z0-9_-]+)['"]\s*\)/g;
    while ((gm = idSelRe.exec(html)) !== null) usedIds[gm[1]] = true;
    const definedIds = {};
    const idDefRe = /id\s*=\s*["']([a-zA-Z0-9_-]+)["']/g;
    while ((gm = idDefRe.exec(html)) !== null) definedIds[gm[1]] = true;
    // 白名单：预览时自动补的渲染根
    const ID_WHITELIST = { 'render-root': 1 };
    Object.keys(usedIds).forEach(function(id) {
      if (!definedIds[id] && !ID_WHITELIST[id]) {
        issues.push({ level: 'error', code: 'SB_ID_MISSING',
          msg: '状态栏 $(\'#' + id + '\') 引用的 id 在 HTML 中不存在，该 DOM 永远不被填充' });
      }
    });

    return issues;
  }



  // ★v236 CwRender：消息分区解析（从 openEditor 闭包外提，纯函数、可单测）
  //   解析结果决定消息如何分段（正文 / 代码 / 操作块），是消息 UI 的输入契约。
  //   ★v317：思考不再来自消息文本解析——reasoning 走独立通道（msg.reasoning），由
  //   renderMessageSections 在正文前渲染 deepseek-harness 思考行（ReasoningRow 1:1）。
  // ★v329.55：think 段内的 ::: 一律修剪掉。
  //   原因：操作块识别（parseOpBlocks / hasOpBlocks / diagnose）是直接扫原始回复文本的，
  //   think 内容里如果出现 ::: upsert … / :::，会被当成真操作块去建条目。
  //   规则：只修剪成对（或未闭合）<think…> 内部的三冒号，think 之外的正文/操作块不受影响。
  export function cwTrimThinkOpMarkers(text) {
    const src = String(text == null ? '' : text);
    if (!/<think/i.test(src)) return src;
    const tokRe = /<\/?think[^<>]*>/gi;
    const stack = [];
    const innerRanges = [];
    let m;
    while ((m = tokRe.exec(src)) !== null) {
      const isClose = m[0].charAt(1) === '/';
      if (!isClose) {
        stack.push({ end: m.index + m[0].length });
        continue;
      }
      if (!stack.length) continue;
      const open = stack.pop();
      if (!stack.length) innerRanges.push([open.end, m.index]);
    }
    // 未闭合的 think（流式中）也修剪到文本末尾
    if (stack.length) {
      const outer = stack[0];
      innerRanges.push([outer.end, src.length]);
    }
    if (!innerRanges.length) return src;
    let out = src;
    for (let i = innerRanges.length - 1; i >= 0; i--) {
      const a = innerRanges[i][0], b = innerRanges[i][1];
      if (b <= a) continue;
      out = out.slice(0, a) + out.slice(a, b).replace(/:::/g, '') + out.slice(b);
    }
    return out;
  }

