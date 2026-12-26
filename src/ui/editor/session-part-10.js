import { S } from '../../core/state.js';
import { logWarn, showToast } from '../../core/toast.js';
import { _diffLinesStat } from '../../edit/js-fix.js';
import { _checkHtmlTagBalance } from '../../edit/lines.js';
export function defs(E) {


        // 保存拼接好的状态栏HTML到角色卡的regex_scripts
        // ★v185 返回值升级：{ ok, rewriteWarning }——rewriteWarning 在"已有状态栏被整份重写但只改几行"时携带违规反馈
        E.saveStatusBarToCard = function saveStatusBarToCard(assembledHtml) {
          if (!assembledHtml) return { ok: false, rewriteWarning: null };
          // ⚠️改进Z6：先做全面的字段初始化，避免任何undefined导致后续push报错
          if (!S.cardData) return { ok: false, rewriteWarning: null };
          S.cardData.extensions = S.cardData.extensions || {};
          S.cardData.extensions.regex_scripts = Array.isArray(S.cardData.extensions.regex_scripts) ? S.cardData.extensions.regex_scripts : [];
          S.cardData.extensions.tavern_helper = S.cardData.extensions.tavern_helper || {
            scripts: [],
            variables: {}
          };
          if (!Array.isArray(S.cardData.extensions.tavern_helper.scripts)) S.cardData.extensions.tavern_helper.scripts = [];
          S.cardData.character_book = S.cardData.character_book || {};
          S.cardData.character_book.entries = Array.isArray(S.cardData.character_book.entries) ? S.cardData.character_book.entries : [];
          S.cardData.first_mes = typeof S.cardData.first_mes === 'string' ? S.cardData.first_mes : '';
          S.cardData.alternate_greetings = Array.isArray(S.cardData.alternate_greetings) ? S.cardData.alternate_greetings : [];

          const rxList = S.cardData.extensions.regex_scripts;
          // 收集所有「美化状态栏」脚本：findRegex 含 StatusPlaceHolder 且 markdownOnly 且 非 promptOnly
          // 同时兼容 id === 'mvu-status-bar' 的脚本（历史数据可能 findRegex 写法不一）
          const sbIdxList = [];
          for (let j = 0; j < rxList.length; j++) {
            const r = rxList[j];
            if (!r) continue;
            const isSb = (r.id === 'mvu-status-bar') ||
              ((r.findRegex || '').indexOf('StatusPlaceHolder') >= 0 && r.markdownOnly && !r.promptOnly);
            if (isSb) sbIdxList.push(j);
          }
          const wrappedHtml = assembledHtml;
          // ★v222 Fix-12：状态栏 HTML 自动注入 waitUntil 兜底——
          //   AI 生成的状态栏 init 常按知识文本写 await waitUntil(() => _.has(getVariables({type:'message'}), 'stat_data'))
          //   但状态栏由 ST 在隔离 srcdoc iframe 渲染，waitUntil 不在注入全局里 → ReferenceError: waitUntil is not defined
          //   → init 中断 → populateCharacterData 不执行 → 状态栏永远不读变量。这里在保存时给 HTML 注入幂等兜底实现
          //   （预览沙箱 buildStatusBarMockScript 已注入同款，两者行为一致），AI 怎么写都不会崩。
          const _waitUntilShim = '\n<script>\n' +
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
          const _sbHtmlHasWaitUntil = /waitUntil\s*\(/.test(wrappedHtml) && /getVariables\s*\(\s*\{\s*type\s*:\s*[\'"]message[\'"]\s*\}/.test(wrappedHtml);
          let _wrappedHtml2 = wrappedHtml;
          if (_sbHtmlHasWaitUntil && wrappedHtml.indexOf('window.waitUntil') < 0 && wrappedHtml.indexOf('<script') >= 0) {
            const _firstScriptIdx = wrappedHtml.indexOf('<script');
            _wrappedHtml2 = wrappedHtml.slice(0, _firstScriptIdx) + _waitUntilShim + wrappedHtml.slice(_firstScriptIdx);
            console.warn('[statusbar] ★v222 Fix-12：状态栏含 waitUntil 调用，已自动注入兼容兜底（隔离 iframe 无此全局）');
          }
          // ★v222 Fix-12 续：把保存值统一为注入兜底后的版本（下述写入逻辑全部改用 _wrappedHtml2）
          // ★v185 整体重写守卫（状态栏路径）：已有状态栏被整份覆盖但实际只改了几十行 → 生成违规反馈
          //   （这正是用户痛点"改个标题AI也重输整份HTML"的主通道——AI 绕过正则行级编辑直接输出完整```html时由此检测）
          let _sbRewriteWarn = null;
          if (sbIdxList.length > 0) {
            // 取第一个作为更新目标，其余重复的全部删除（按 id 或 findRegex 匹配的都算重复）
            const keepIdx = sbIdxList[0];
            const _oldSbHtml = String(rxList[keepIdx].replaceString || '');
            const _dsSb = _diffLinesStat(_oldSbHtml, wrappedHtml);
            if (_dsSb && _dsSb.sameRatio >= 0.6 && _dsSb.changed >= 3) {
              _sbRewriteWarn = '⟦[美化]MVU状态栏⟧ 状态栏HTML被整份重写（' + _dsSb.total + ' 行里只改了 ' + _dsSb.changed + ' 行，' + Math.round(_dsSb.sameRatio * 100) + '% 内容没变）——本轮已保存，但违反行级编辑协议；下次同等改动必须用 ::: upsert regex:[美化]MVU状态栏 + _action: replace + _field: replaceString 只输出改动的行，禁止重抄整份HTML';
            }
            rxList[keepIdx].replaceString = _wrappedHtml2;
            rxList[keepIdx].findRegex = '/<StatusPlaceHolderImpl\\/>/g';
            rxList[keepIdx].markdownOnly = true;
            rxList[keepIdx].promptOnly = false;
            rxList[keepIdx].placement = [2];
            rxList[keepIdx].runOnEdit = true; // 与 _tavernWriteRegexScripts 的 run_on_edit=true 一致：编辑历史消息时按当前变量重渲染状态栏
            rxList[keepIdx].disabled = false;
            rxList[keepIdx].id = 'mvu-status-bar';
            rxList[keepIdx].scriptName = '[美化]MVU状态栏';
            // 降序删除其余重复脚本（保留 keepIdx）
            if (sbIdxList.length > 1) {
              const dupToRemove = sbIdxList.slice(1).sort(function(a, b) {
                return b - a;
              });
              dupToRemove.forEach(function(idx) {
                console.warn('[statusbar] 去重：删除重复的[美化]MVU状态栏脚本:', rxList[idx].scriptName || rxList[idx].name);
                rxList.splice(idx, 1);
              });
            }
          } else {
            rxList.push({
              id: 'mvu-status-bar',
              scriptName: '[美化]MVU状态栏',
              findRegex: '/<StatusPlaceHolderImpl\\/>/g',
              replaceString: _wrappedHtml2,
              trimStrings: [],
              placement: [2],
              disabled: false,
              markdownOnly: true,
              promptOnly: false,
              // ★修复 P1-4：与更新路径 rxList[keepIdx].runOnEdit = true 及 _tavernWriteRegexScripts 的 run_on_edit=true 保持一致
              // 状态栏必须随当前楼层变量重渲染，编辑历史消息时应重新执行
              runOnEdit: true,
              substituteRegex: 0,
              minDepth: null,
              maxDepth: null
            });
          }
          S.cardData.extensions.regex_scripts = rxList;

          // ⚠️清理世界书条目中的状态栏模块残留：历史版本/旧角色卡可能已把状态栏模块
          // 代码（Step 2-6）误写入了character_book.entries。此处保存regex后主动清理，
          // 避免条目里的陈旧状态栏代码污染世界书上下文、与regex_scripts版本不一致。
          if (S.cardData.character_book && Array.isArray(S.cardData.character_book.entries)) {
            const sbCleanupRe = /状态栏.*Step\s*[2-7]|Step\s*[2-7].*状态栏|状态栏.*(配色|HTML骨架|CSS样式|变量读取|渲染函数|事件绑定)|(配色|HTML骨架|CSS样式|变量读取|渲染函数|事件绑定).*状态栏/;
            const beforeLen = S.cardData.character_book.entries.length;
            S.cardData.character_book.entries = S.cardData.character_book.entries.filter(function(e) {
              const c = String((e && e.comment) || '');
              if (sbCleanupRe.test(c)) {
                console.warn('[statusbar] 清理世界书中的状态栏残留条目:', c);
                return false;
              }
              return true;
            });
            if (S.cardData.character_book.entries.length < beforeLen) {
              console.warn('[statusbar] 共清理 ' + (beforeLen - S.cardData.character_book.entries.length) + ' 个状态栏残留条目');
            }
          }

          /* 改进8+Z6：自动追加占位符兜底——确保 first_mes 末尾有 <StatusPlaceHolderImpl/> */
          if (S.cardData.first_mes && S.cardData.first_mes.indexOf('StatusPlaceHolderImpl') < 0) {
            S.cardData.first_mes = S.cardData.first_mes.replace(/\s*$/, '') + '\n<StatusPlaceHolderImpl/>';
            console.warn('[statusbar] 改进8兜底：first_mes 末尾自动追加 <StatusPlaceHolderImpl/>');
          } else if (!S.cardData.first_mes) {
            // ⚠️修复：first_mes为空时不再注入"（默认开场白）"文本——尊重用户无开场白的意图，只追加占位符确保状态栏可显示
            S.cardData.first_mes = '<StatusPlaceHolderImpl/>';
            console.warn('[statusbar] first_mes为空，仅追加 <StatusPlaceHolderImpl/> 占位符');
          }
          /* 同样确保 alternate_greetings 每条也追加了占位符 */
          if (S.cardData.alternate_greetings && Array.isArray(S.cardData.alternate_greetings)) {
            for (let gi = 0; gi < S.cardData.alternate_greetings.length; gi++) {
              const ag = S.cardData.alternate_greetings[gi];
              if (typeof ag === 'string' && ag.indexOf('StatusPlaceHolderImpl') < 0) {
                S.cardData.alternate_greetings[gi] = ag.replace(/\s*$/, '') + '\n<StatusPlaceHolderImpl/>';
              }
            }
          }
          // ★v188 HTML标签配对体检（状态栏路径）：整份HTML提取/重写保存后即查（IDE problems 面板）
          let _sbSyntaxWarn = null;
          try {
            const _sbHtmlWarn = _checkHtmlTagBalance(assembledHtml);
            if (_sbHtmlWarn) _sbSyntaxWarn = '⟦[美化]MVU状态栏⟧ ' + _sbHtmlWarn + '——HTML标签不配对会导致状态栏渲染破碎，下轮必须用行级编辑修复';
          } catch (_) {}
          return { ok: true, rewriteWarning: _sbRewriteWarn, syntaxWarning: _sbSyntaxWarn };
        };


        // ===== 前端界面 Tab：[界面]正文美化 正则 查询/保存/提取 =====
        // 正则标识：id=frontend-beautify / frontend-beautify-<tag>，或 scriptName 含 [界面]正文美化
        // ⚠️多界面支持：正文美化可按用户意愿生成多个（不同正文标签并存，如 <story>信纸 + <diary>日记）
        E.getFrontendBeautifyRegex = function getFrontendBeautifyRegex() {
          const list = E.getFrontendBeautifyRegexes();
          return list.length > 0 ? list[0] : null;
        };


        // 全部正文美化正则（多个界面并存时逐条返回）
        E.getFrontendBeautifyRegexes = function getFrontendBeautifyRegexes() {
          if (!S.cardData || !S.cardData.extensions || !Array.isArray(S.cardData.extensions.regex_scripts)) return [];
          return S.cardData.extensions.regex_scripts.filter(function(r) {
            return r && ((r.id || '').indexOf('frontend-beautify') === 0 || (r.scriptName || '').indexOf('[界面]正文美化') >= 0);
          });
        };


        // 从正文美化HTML中提取正文标签名（extractContent 的 match(/<tag>.../) 正则推断）
        E.extractBeautifyTagFromHtml = function extractBeautifyTagFromHtml(html) {
          const h = String(html || '');
          let m1 = h.match(/match\(\s*\/<([a-zA-Z][\w-]*)>/);
          if (m1 && m1[1]) return m1[1];
          m1 = h.match(/match\(\s*\/<\\?\s*([a-zA-Z][\w-]*)/);
          if (m1 && m1[1]) return m1[1];
          return 'story';
        };


        // 保存/覆盖 [界面]正文美化 正则（统一结构：AI输出[2] + 编辑时运行 + 仅格式显示）
        // ⚠️多界面去重规则：按正文标签（findRegex）匹配——同标签覆盖旧版，不同标签新增并存
        // ★v321.5 用「任意英文标记」把裸 HTML 映射回已有正则：
    //   findRegex 里的英文词元（scene/male/DX_SETUP_… 等）都算候选，唯一性越高的词权重越大。
    //   只有最高分 ≥1 且领先第二名 ≥0.5 才认，避免多义时乱猜。
    E._matchFrontendHtmlToRegex = function _matchFrontendHtmlToRegex(html, list) {
      try {
        const hl = String(html || '').toLowerCase();
        if (!hl) return -1;
        const STOP = /^(html|body|head|div|span|style|script|class|id|true|false|null|undefined|var|let|const|function|return|width|height|color|background|margin|padding|border|position|display|flex|font|size|content|title|data|value|name|type|none|auto|block|inline|viewport|wrapper|container|replacestring|findregex|markdownonly|promptonly)$/i;
        const cands = [];
        for (let i = 0; i < list.length; i++) {
          const r = list[i];
          if (!r) continue;
          const _isFe = (r.id === 'frontend-beautify') || ((r.id || '').indexOf('frontend-beautify-') === 0) || ((r.scriptName || '').indexOf('[界面]正文美化') >= 0);
          if (_isFe) continue;
          let fr = String(r.findRegex || '');
          fr = fr.replace(/^\//, '').replace(/\/[gimsuy]*\s*$/, '');
          const toks = [];
          const re = /[A-Za-z][A-Za-z0-9_]{3,}/g;
          let m;
          while ((m = re.exec(fr)) !== null) {
            const tk = m[0].toLowerCase();
            if (!STOP.test(tk) && toks.indexOf(tk) < 0) toks.push(tk);
          }
          cands.push({ i: i, toks: toks });
        }
        if (!cands.length) return -1;
        const cnt = {};
        cands.forEach(function(c) { c.toks.forEach(function(tk) { cnt[tk] = (cnt[tk] || 0) + 1; }); });
        let best = -1, bestScore = 0, second = 0;
        cands.forEach(function(c) {
          let s = 0;
          c.toks.forEach(function(tk) { if (hl.indexOf(tk) >= 0) s += 1 / cnt[tk]; });
          if (s > bestScore) { second = bestScore; bestScore = s; best = c.i; }
          else if (s > second) second = s;
        });
        if (best >= 0 && bestScore >= 1 && (bestScore - second) >= 0.5) return best;
        return -1;
      } catch (_e) { return -1; }
    };
  E.saveFrontendRegexToCard = function saveFrontendRegexToCard(assembledHtml) {
          if (!assembledHtml || !S.cardData) return false;
          const _ff = function(s) {
            try {
              const _x = String(s || '');
              let _b = _x;
              while (/^\s*```[^\n]*\n/.test(_b)) _b = _b.replace(/^\s*```[^\n]*\n/, '');
              _b = _b.replace(/\n```\s*$/, '');
              _b = _b.replace(/^\s*html[ \t]*\r?\n/i, '').replace(/^\s+/, '');
              if (!/<(!DOCTYPE|html|body)[\s>]/i.test(_b)) return _x;
              return '```html\n' + _b + '\n```';
            } catch (_e) { return s; }
          };
          S.cardData.extensions = S.cardData.extensions || {};
          S.cardData.extensions.regex_scripts = Array.isArray(S.cardData.extensions.regex_scripts) ? S.cardData.extensions.regex_scripts : [];
          const rxList = S.cardData.extensions.regex_scripts;

          // ★v321.1 先看这块 HTML 是不是在更新某个已有面板：
          //   现存正则的 findRegex 里常带字面标记（如 ^DX_SETUP_PANEL_8K9F2A$），HTML 里出现同一标记就说明是那条正则的新内容。
          //   命中则直接更新它的 replaceString，不再新建/覆盖 [界面]正文美化（用户实况：面板被存成正文美化）。
          try {
              const _html = String(assembledHtml || '');
          const _mkIdx = E._matchFrontendHtmlToRegex(_html, rxList);
          if (_mkIdx >= 0) {
            const _mr = rxList[_mkIdx];
            rxList[_mkIdx] = Object.assign({}, _mr, { replaceString: _ff(_html) });
            console.warn('[frontend] 英文标记匹配到已有正则，更新：' + (_mr.scriptName || _mr.id));
            return true;
          }
          // 没有标记时，用「行重合度」判断是不是同一条面板的改版（≥60% 行相同）
          for (let _mi = 0; _mi < rxList.length; _mi++) {
            const _rx = rxList[_mi];
            if (!_rx) continue;
            const _isFe = (_rx.id === 'frontend-beautify') || ((_rx.id || '').indexOf('frontend-beautify-') === 0) || ((_rx.scriptName || '').indexOf('[界面]正文美化') >= 0);
            if (_isFe) continue;
            try {
              const _lines = function(s) { return String(s || '').split('\n').map(function(x) { return x.trim(); }).filter(Boolean); };
              const _A = _lines(_html), _B = _lines(_rx.replaceString);
              if (_A.length && _B.length && _html.length > 500) {
                const _set = new Set(_B);
                let _same = 0;
                for (let _ai = 0; _ai < _A.length; _ai++) { if (_set.has(_A[_ai])) _same++; }
                const _ov = _same / Math.max(_A.length, _B.length);
                if (_ov >= 0.6) {
                  rxList[_mi] = Object.assign({}, _rx, { replaceString: _ff(_html) });
                  console.warn('[frontend] 行重合度 ' + Math.round(_ov * 100) + '% 判定为同一面板改版，更新正则：' + (_rx.scriptName || _rx.id));
                  return true;
                }
              }
            } catch (_ovErr) {}
          }
        } catch (_mkErr) {}
          const wrappedHtml = E._wrapCompleteHtmlFence(assembledHtml);
          const tag = E.extractBeautifyTagFromHtml(assembledHtml);
          const findRegex = '/<' + tag + '>[\\s\\S]*?<\\/' + tag + '>/g';
          // 同标签（findRegex 相同）→ 覆盖；不同标签 → 新增并存
          let targetIdx = -1;
          for (let j = 0; j < rxList.length; j++) {
            const r = rxList[j];
            if (!r) continue;
            const isFe = (r.id === 'frontend-beautify') || ((r.id || '').indexOf('frontend-beautify-') === 0) || ((r.scriptName || '').indexOf('[界面]正文美化') >= 0);
            if (isFe && r.findRegex === findRegex) {
              targetIdx = j;
              break;
            }
          }
          const hasClassic = rxList.some(function(r) {
            return r && r.id === 'frontend-beautify';
          });
          const useClassicId = (targetIdx >= 0 && rxList[targetIdx].id === 'frontend-beautify') || !hasClassic;
          const meta = {
            id: useClassicId ? 'frontend-beautify' : ('frontend-beautify-' + tag),
            scriptName: useClassicId ? '[界面]正文美化' : ('[界面]正文美化·' + tag),
            findRegex: findRegex,
            replaceString: wrappedHtml,
            trimStrings: [],
            placement: [2],
            disabled: false,
            markdownOnly: true,
            promptOnly: false,
            runOnEdit: true, // 用户模板：在编辑时运行
            substituteRegex: 0,
            minDepth: null,
            maxDepth: null
          };
          if (targetIdx >= 0) {
            // 覆盖更新：保留原有 id/scriptName（用户可能已重命名）
            meta.id = rxList[targetIdx].id || meta.id;
            meta.scriptName = rxList[targetIdx].scriptName || meta.scriptName;
            rxList[targetIdx] = meta;
            console.warn('[frontend] 覆盖正文美化（标签<' + tag + '>）:', meta.scriptName);
          } else {
            rxList.push(meta);
            if (!useClassicId) console.warn('[frontend] 新增正文美化界面（标签<' + tag + '>，与已有界面并存）:', meta.scriptName);
          }
          S.cardData.extensions.regex_scripts = rxList;
          return true;
        };


        // ===== 兜底：从AI回复中提取前端界面HTML（当AI只输出```html而非JSON时）=====
        // 场景：用户让AI"做正文美化/改前端界面"，AI直接输出了```html代码块而非JSON的regex_scripts
        // ★用户需求：不再做严格特征检测——任何完整HTML文档都保存为前端正则
        //   仅做两个最小排除：①世界书JSON碎片 ②结构化面板（有专门提取器）
        //   状态栏HTML若已被状态栏提取器成功保存（正则6存在），跳过避免重复；否则也由本函数兜底保存
        E.tryExtractFrontendRegexHtml = function tryExtractFrontendRegexHtml(aiText) {
          if (!aiText) return false;
          // ★v222 Fix-8（同状态栏提取器）：先剥离 <thinking> XML 违禁包裹 + 块级验证
          let _aiSrc = String(aiText).replace(/<thinking>[\s\S]*?<\/thinking>/gi, '');
          aiText = _aiSrc;
          // ★3.0.13：剥离 ::: 操作块（防止 delete 后同消息操作块内 HTML 被再存回正文美化）
          aiText = E._stripOpBlocksForExtract(aiText);
          if (!aiText) return false;
          // 匹配所有 ```html 代码块
          const htmlBlocks = [];
          const htmlRe = /^[ \t]*`{3,}html[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*`{3,}[ \t]*$/gim;
          let m;
          while ((m = htmlRe.exec(aiText)) !== null) {
            const _b = m[1];
            if (/<!doctype|<!DOCTYPE|<html|<head|<body/i.test(_b.slice(0, 400))) {
              htmlBlocks.push(_b);
            }
          }
          // 也匹配无语言标记的 ``` 代码块（可能含HTML）
          if (htmlBlocks.length === 0) {
            const genericRe = /^[ \t]*`{3,}[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*`{3,}[ \t]*$/gim;
            while ((m = genericRe.exec(aiText)) !== null) {
              if (m[1].indexOf('<html') >= 0 || m[1].indexOf('<!doctype') >= 0 || m[1].indexOf('<head') >= 0) {
                htmlBlocks.push(m[1]);
              }
            }
          }
          if (htmlBlocks.length === 0) return false;

          // 结构验证：完整HTML文档特征
          const mustHaveStructure = ['<!doctype', '<html', '<style', '<script'];

          // ⚠️多界面批量：一次回复里的所有HTML代码块全部收集保存（同标签覆盖，不同标签并存）
          const frontendHtmlList = [];
          for (let i = 0; i < htmlBlocks.length; i++) {
            const block = htmlBlocks[i];
            // ── 排除1：世界书JSON碎片（无HTML根标签，却含世界书字段名）──
            if (block.indexOf('<html') < 0 && block.indexOf('<!doctype') < 0 && block.indexOf('<head') < 0) {
              if (block.indexOf('character_book') >= 0 || block.indexOf('insertion_order') >= 0) continue;
            }
            // ── 排除2：结构化数据面板（有专门提取器 extractStructuredPanelsBatch）──
            if (block.indexOf('parseData') >= 0 && block.indexOf('extractContent') < 0) continue;
            // ── 排除3：MVU状态栏/变量相关HTML（不依赖正则6是否已保存）
            //   ⚠️修复：状态栏提取成功后，同一HTML块仍会进入本提取器；此前排除特征集与
            //   状态栏提取器不一致（如 stat_data/getVariables 渲染的状态栏），导致状态栏
            //   被误存为[界面]正文美化正则（用户实测"状态栏变成正文美化正则"）
            if (/(StatusPlaceHolderImpl|populateCharacterData|waitGlobalInitialized|Mvu\.events|getAllVariables|getVariables|stat_data|registerMvuSchema|format_message_variable)/i.test(block)) continue;
            // 结构验证：至少出现2个HTML结构标签（避免把CSS/JS碎片当完整界面）
            let structCount = 0;
            for (let s = 0; s < mustHaveStructure.length; s++) {
              if (block.indexOf(mustHaveStructure[s]) >= 0) structCount++;
            }
            if (structCount < 2) continue;
            // ★3.0.13 门控落地（上方注释早已声明"仅含正文美化特征才保存"，但代码里没有这行判断）：
            //   实测一份没有任何 TavernHelper 特征的静态面板被当成"✅ 正文美化HTML已保存"，AI 以为第8条完成，
            //   门禁也因"正则有变化"放行 → 最终卡 7/8 且多出正文美化资产。没有 getMessageData/extractContent/renderPage
            //   的 HTML 一律不收，走下方"❌ 未识别"反馈让 AI 按正确模板重做。
            if (!/(getMessageData|extractContent|renderPage)/i.test(block)) continue;
            // ★门控：仅含正文美化特征的HTML才保存为[界面]正文美化（extractContent/renderPage/
            //   getMessageData/<story>——标准正文美化模板必备函数，AI按模板生成必命中）
            //   ⚠️修复：此前"任何完整HTML文档都作为前端正则保存"→ AI回复中的无关HTML
            //   （演示/草稿/示例/自定义简化界面）会被未经允许保存为[界面]正文美化正则
            //   + [前端正文美化]世界书条目 + 开场白<story>包裹（用户实测投诉）
            // ⚠️转义处理：仅当块是 JSON 转义字符串（含 \"）时才还原
            let cleaned = block;
            if (cleaned.indexOf('\\"') >= 0) {
              if (cleaned.indexOf('\\n') >= 0) cleaned = cleaned.replace(/\\n/g, '\n');
              cleaned = cleaned.replace(/\\"/g, '"');
              if (cleaned.indexOf('\\\\') >= 0) cleaned = cleaned.replace(/\\\\/g, '\\');
            }
            frontendHtmlList.push(cleaned);
          }
          if (frontendHtmlList.length === 0) return false;

          // 复用统一的保存函数（逐块保存：同正文标签覆盖，不同标签新增并存）
          let _savedAny = false;
          frontendHtmlList.forEach(function(feHtml) {
            if (E.saveFrontendRegexToCard(feHtml)) _savedAny = true;
          });
          if (_savedAny) {
            try {
              E.saveBeautifyWorldInfoEntry();
            } catch (_beErr) {
              logWarn('frontend', _beErr);
            }
            // ★v223 Fix-14：不再把开场白（first_mes）自动用 <story> 包裹——
            //   用户实测投诉"开场白错误<story>包裹"：<story> 只应由 AI 输出正文（聊天楼层）时
            //   由正文美化包裹，且只包纯正文；开场白/备用开场白属于"正文以外的东西"，
            //   连同 <StatusPlaceHolderImpl/> 等占位标记一起被包进 story 会导致正文美化正则
            //   优先吞掉占位符、状态栏渲染失效。存量已包裹的开场白由 ensureFixedMvuAssetsInCardData 解包。
            //   wrapExistingStoryWithBeautifyTag 已退役（保留函数体但不再被调用）。
          }
          return _savedAny;
        };


        // ===== 正文美化世界书条目（规范AI输出 <story> 正文，与结构化面板条目并列）=====

        // ★ 新增：EJS 多阶段人设条目提取器（31 输出协议）
        //   - 匹配 <#escape-ejs>```ejs...```<#/escape-ejs> 或裸 ```ejs...```
        //   - 从紧随其后的 ```yaml...``` 中读取条目名称与 order
        //   - 保存为常驻条目：constant=true、position=1（角色定义后）、prevent/exclude recursion=true、probability=100
        //   返回 { name, order } 或 false
        // ★ 增强版：支持三种 EJS 交付格式
        //   ① 主格式（多阶段人设）：<#escape-ejs>```ejs...```<#/escape-ejs> + ```yaml 配置
        //   ② 装饰器条目：```(可选语言) 内容以 @@装饰器 开头 ...```
        //   ③ @INJECT 条目：```(可选语言) 内容以 @INJECT 开头 ...```
        //   返回 { name, order, scene } 或 false
        // ★ 重写版：多阶段人设 = 1 控制器 + N 阶段条目
        //   路径A：多阶段人设组（主流程）——控制器 ```ejs + N 段【阶段条目】标注 + ```yaml 配置
        //   路径B：装饰器/单条目（场景 1-4）——见 EJS_DOMAIN_SPEC
        //   返回数组 [{name, order, scene, enabled}] 或 []
        E.extractEjsEntriesBatch = function extractEjsEntriesBatch(aiText) {
          if (!aiText) return [];
          const saved = [];
          const text = String(aiText);
          // ★修复 #3：默认条目名带内容 hash——多个无名条目（@@if 检定/多个单条目）不再互相覆盖
          const _shortHash = function(str) {
            let h = 5381;
            const s = String(str || '');
            for (let i = 0; i < s.length; i++) { h = ((h << 5) + h + s.charCodeAt(i)) | 0; }
            return (h >>> 0).toString(36).slice(0, 6);
          };

          // ===== 路径A：多阶段人设组（1 控制器 + N 阶段） =====
          // 1. 提取控制器（优先 <#escape-ejs> 包裹的 ```ejs；回退裸 ```ejs）
          let ctrlMatch = text.match(/<#escape-ejs>\s*```(?:ejs|js|javascript)?\s*([\s\S]*?)```\s*<#\/escape-ejs>/i);
          if (!ctrlMatch) {
            // ★修复 P1-4：兼容 AI 用 ```js / ```javascript / 无语言标记输出控制器（回退候选需含 await getwi 才采用）
            // ★修复 #4：遍历所有代码块找含 await getwi 的（String.match 非贪婪只取第一个，AI 输出顺序被打乱时失配）
            const _bareRe = /```(?:ejs|js|javascript)?\s*([\s\S]*?)```/gi;
            let _bm;
            while ((_bm = _bareRe.exec(text)) !== null) {
              // ★修复 #2：缺 await 的控制器也能命中（\bgetwi\b 含裸调用）——否则会被路径D 吞成普通单条目
              if (/\bgetwi\s*\(/.test(_bm[1])) { ctrlMatch = _bm; break; }
            }
          }

          // 2. 提取 yaml 配置（可能含控制器名 / 阶段条目清单）
          let yamlCfg = null;
          const yamlMatch = text.match(/```yaml\s*([\s\S]*?)```/i);
          if (yamlMatch) yamlCfg = yamlMatch[1];

          // 3. 提取全部【阶段条目】标注 + 紧随其后的代码块
          //    格式：【阶段条目】条目名\n```\n内容\n```  （也允许 ```ejs / 无语言标记）
          const stageEntries = [];
          const stageRe = /【阶段条目】\s*([^\n【】`]{2,80})\s*\r?\n\s*```[a-zA-Z]*\s*\r?\n([\s\S]*?)```/g;
          let sm;
          while ((sm = stageRe.exec(text)) !== null) {
            // ★修复 P2-11：剥离 Markdown 加粗/斜体残留（AI 可能输出 **名称** / _名称_）
            const sName = String(sm[1]).trim().replace(/^\*+|\*+$/g, '').replace(/^_+|_+$/g, '').trim();
            const sBody = String(sm[2] || '').trim();
            if (!sName || !sBody) continue;
            stageEntries.push({ name: sName, content: sBody });
          }

          // ===== 分支A1：有控制器 + ≥1 阶段条目 → 组模式 =====
          if (ctrlMatch && stageEntries.length > 0) {
            let ctrlBody = String(ctrlMatch[1] || '').trim();
            // ★容错：AI 最常漏写 await（getwi 是 async，不 await 拿不到阶段内容）——
            //   对 `<%- getwi(` / `<%= getwi(` 派发位机械补 await，再校验
            ctrlBody = ctrlBody.replace(/(<%[-=]\s*)getwi\s*\(/g, '$1await getwi(');
            // 控制器校验
            const _vCtrl = E.validateEjsEntry(ctrlBody, 'controller');
            if (!_vCtrl.ok) {
              console.warn('[ejs] 控制器校验未通过：', _vCtrl.issues);
              try { showToast('⚠️ 控制器校验未通过，未保存：' + _vCtrl.issues.slice(0, 2).join('；'), 'warning', 7000); } catch (_) {}
              return [];
            }
            // 控制器名：从 yaml 读；无则从"角色名"或 getwi 前缀推断
            let ctrlName = '';
            let ctrlOrder = 1;
            if (yamlCfg) {
              const nm = yamlCfg.match(/控制器[\s\S]*?条目名称\s*[:：]\s*([^\n]+)/);
              if (nm) ctrlName = String(nm[1]).trim().replace(/^["']|["']$/g, '');
              const om = yamlCfg.match(/顺序\s*[:：]\s*(\d+)/);
              if (om) ctrlOrder = parseInt(om[1], 10);
              if (!isFinite(ctrlOrder) || ctrlOrder < 1 || ctrlOrder > 8) ctrlOrder = 1;
            }
            // 控制器名兜底：从阶段条目名推共同前缀
            if (!ctrlName && stageEntries.length > 0) {
              const firstName = stageEntries[0].name;
              const prefixMatch = firstName.match(/^(.+?)_阶段/);
              if (prefixMatch && prefixMatch[1]) ctrlName = prefixMatch[1] + '_阶段控制器';
            }
            if (!ctrlName) ctrlName = 'EJS多阶段人设控制器';

            // 4. getwi 目标 vs 阶段条目名一致性校验
            const targets = (_vCtrl.meta && _vCtrl.meta.getwiTargets) || [];
            const _targetSet = {};
            targets.forEach(function(t) { _targetSet[t] = true; });
            const stageNameSet = {};
            stageEntries.forEach(function(s) { stageNameSet[s.name] = true; });
            const _missTargets = targets.filter(function(t) { return !stageNameSet[t]; });
            if (_missTargets.length > 0) {
              console.warn('[ejs] 控制器的 getwi 目标缺少对应阶段条目：', _missTargets);
              try {
                showToast('⚠️ 控制器的 getwi 目标缺少对应阶段条目：' + _missTargets.slice(0, 3).join('、') +
                  '。请让 AI 补齐这些阶段条目后重试（已暂缓保存本次 EJS 组）', 'warning', 10000);
              } catch (_) {}
              return [];
            }
            const _unusedStages = Object.keys(stageNameSet).filter(function(n) { return targets.indexOf(n) < 0; });
            if (_unusedStages.length > 0) {
              console.warn('[ejs] 存在未被控制器 getwi 引用的阶段条目（已一并保存，但可能浪费）：', _unusedStages);
            }

            // 5. 校验每个阶段条目（纯文本）——★修复 P2-15：跳过非法阶段而非整组丢弃，
            //    但保留原子性保护：控制器 getwi 引用的目标若被跳过则整组不保存
            const _validStages = [];
            for (let i = 0; i < stageEntries.length; i++) {
              const _vStage = E.validateEjsEntry(stageEntries[i].content, 'stage');
              if (_vStage.ok) {
                _validStages.push(stageEntries[i]);
              } else {
                console.warn('[ejs] 阶段条目「' + stageEntries[i].name + '」校验未通过：', _vStage.issues);
                try { showToast('⚠️ 阶段条目「' + stageEntries[i].name + '」已跳过：' + _vStage.issues.slice(0, 2).join('；'), 'warning', 6000); } catch (_) {}
              }
            }
            // 原子性保护：控制器 getwi 目标缺失（因校验跳过）→ 整组不保存
            const _missing = targets.filter(function(t) {
              return !_validStages.some(function(s) { return s.name === t; });
            });
            if (_missing.length > 0) {
              // ★修复 #9：不再整组丢弃——保留控制器与其余有效阶段条目（ST 对 getwi 缺失条目返回空，不崩溃），
              //   明确 toast 列出被跳过的阶段，用户可迭代修复
              console.warn('[ejs] 控制器引用了未通过校验的阶段条目（已保存其余部分）：', _missing);
              try { showToast('⚠️ 阶段条目缺失（控制器引用了未通过校验的条目）：' + _missing.join('、') + '，已保存控制器与其余阶段条目；修复后重生成缺失项即可', 'warning', 9000); } catch (_) {}
            }
            if (_validStages.length === 0) return [];

            // 6. 落盘：先删同前缀旧控制器 + 旧阶段条目（覆盖式重建），再写入新的一套
            S.cardData.character_book = S.cardData.character_book || { entries: [] };
            S.cardData.character_book.entries = Array.isArray(S.cardData.character_book.entries) ? S.cardData.character_book.entries : [];
            let entries = S.cardData.character_book.entries;
            // ★修复 #2：兜底控制器名（无 _阶段控制器/_控制器 后缀）时，从本组阶段条目/getwi 目标反推共同前缀，
            //   否则覆盖过滤条件匹配不到旧阶段条目，重跑时旧条目全部残留（越生成越多）
            let _prefixForOverwrite = ctrlName.replace(/_阶段控制器$/, '').replace(/_控制器$/, '');
            if (!_prefixForOverwrite || _prefixForOverwrite === ctrlName) {
              const _candNames = targets.concat(stageEntries.map(function(_s2) { return String(_s2.name || ''); }));
              for (let _pi2 = 0; _pi2 < _candNames.length; _pi2++) {
                const _pm2 = String(_candNames[_pi2]).match(/^(.+?)_阶段[0-9一二三四五六七八九十百]+_/);
                if (_pm2 && _pm2[1]) { _prefixForOverwrite = _pm2[1]; break; }
              }
            }
            // 覆盖旧版：控制器本体 + 本组 getwi 目标 + 同前缀旧阶段条目（三级兜底）
            // ★修复 P0-3：即使 AI 用了非标准控制器命名，只要 getwi 目标清单一致，旧条目也能被清理
            entries = entries.filter(function(e) {
              if (!e) return false;
              const c = String(e.comment || '');
              if (c === ctrlName) return false;
              if (_targetSet[c]) return false;
              if (_prefixForOverwrite && c.indexOf(_prefixForOverwrite + '_阶段') === 0) return false;
              return true;
            });

            // 6.1 写入控制器（蓝灯常驻）
            entries.push({
              comment: ctrlName,
              content: ctrlBody,
              keys: [],
              secondary_keys: [],
              constant: true,
              selective: false,
              insertion_order: ctrlOrder,
              enabled: true,
              use_regex: true,
              extensions: {
                position: 1,           // after_character_definition
                depth: 0,
                role: 0,
                probability: 100,
                useProbability: false,
                prevent_recursion: true,
                exclude_recursion: false,   // 控制器要 getwi 派发阶段条目 → 允许激活其他条目
                delay_until_recursion: false,
                group: '',
                group_weight: 100,
                match_whole_words: false
              }
            });

            // 6.2 写入全部阶段条目（禁用）——仅写入通过校验的 _validStages
            _validStages.forEach(function(s) {
              entries.push({
                comment: s.name,
                content: s.content,
                keys: [],
                secondary_keys: [],
                constant: false,
                selective: false,
                insertion_order: ctrlOrder,  // 阶段条目自身不参与注入，order 与控制器对齐即可
                enabled: false,              // ★ 关键：禁用，由控制器 getwi 加载
                use_regex: true,
                extensions: {
                  position: 1,
                  depth: 0,
                  role: 0,
                  probability: 100,
                  useProbability: false,
                  prevent_recursion: true,
                  exclude_recursion: true,   // 阶段条目不再激活其他条目
                  delay_until_recursion: false,
                  group: '',
                  group_weight: 100,
                  match_whole_words: false
                }
              });
            });

            S.cardData.character_book.entries = entries;

            saved.push({ name: ctrlName, order: ctrlOrder, scene: 'controller', enabled: true });
            _validStages.forEach(function(s) {
              saved.push({ name: s.name, order: ctrlOrder, scene: 'stage', enabled: false });
            });
            return saved;
          }

          // ===== 分支A2：只有控制器，没有阶段条目 =====
          // ★修复：先检查 cardData 里是否已存在该控制器的 getwi 目标阶段条目——
          //   若之前已生成过阶段条目、本轮只是补充/修订控制器，则允许单独保存控制器（阶段条目保持原样）
          if (ctrlMatch && stageEntries.length === 0) {
            let _ctrlOnlyBody = String(ctrlMatch[1] || '').trim();
            // ★容错：派发位漏写 await 时机械补上（与 A1 一致；getwi 是 async，不 await 拿不到内容）
            _ctrlOnlyBody = _ctrlOnlyBody.replace(/(<%[-=]\s*)getwi\s*\(/g, '$1await getwi(');
            // ★修复 #1：仅检查 ctrlBody 顶部连续装饰器行（与 validateEjsEntry decorator 分支同款逻辑），
            //   不再用 /m 标志全文扫（代码内部行首 @@ 注释会误判）；@@private 是唯一允许控制器的装饰器，白名单放行
            const _topDecLines = (function() {
              const _ls0 = _ctrlOnlyBody.split(/\r?\n/);
              const _decs0 = [];
              for (let _li0 = 0; _li0 < _ls0.length; _li0++) {
                const _tl0 = _ls0[_li0].trim();
                if (_tl0 === '' || !_tl0.startsWith('@@')) break;
                _decs0.push(_tl0);
              }
              return _decs0;
            })();
            const _isTopDecorator = _topDecLines.some(function(l) { return /^@@(?!private\b)/.test(l); });
            const _isTopInject = /^@INJECT\s/.test((_ctrlOnlyBody.split(/\r?\n/)[0] || '').trim());
            if (_isTopDecorator || _isTopInject) {
              ctrlMatch = null;
            } else {
              const _vCtrlOnly = E.validateEjsEntry(_ctrlOnlyBody, 'controller');
              if (_vCtrlOnly.ok) {
                // 提取 yaml 里的控制器名（若有）
                let _ctrlNameOnly = '';
                if (yamlCfg) {
                  const _nm2 = yamlCfg.match(/控制器[\s\S]*?条目名称\s*[:：]\s*([^\n]+)/);
                  if (_nm2) _ctrlNameOnly = String(_nm2[1]).trim().replace(/^["']|["']$/g, '');
                }
                const _targetsOnly = (_vCtrlOnly.meta && _vCtrlOnly.meta.getwiTargets) || [];
                const _existingEntries2 = (S.cardData.character_book && S.cardData.character_book.entries) || [];
                const _existingByComment = {};
                _existingEntries2.forEach(function(e) {
                  if (e && e.comment) _existingByComment[String(e.comment)] = e;
                });
                // 找已存在的 getwi 目标条目
                const _existingTargets = _targetsOnly.filter(function(t) { return !!_existingByComment[t]; });
                if (_existingTargets.length > 0) {
                  // 控制器名兜底：从已存在的阶段条目前缀推断
                  if (!_ctrlNameOnly) {
                    const _pm2 = _existingTargets[0].match(/^(.+?)_阶段[0-9一二三四五六七八九十百]+_/);
                    if (_pm2 && _pm2[1]) _ctrlNameOnly = _pm2[1] + '_阶段控制器';
                  }
                  if (!_ctrlNameOnly) _ctrlNameOnly = 'EJS多阶段人设控制器';
                  let _orderOnly = 1;
                  if (yamlCfg) {
                    const _om2 = yamlCfg.match(/顺序\s*[:：]\s*(\d+)/);
                    if (_om2) {
                      const _n2 = parseInt(_om2[1], 10);
                      if (isFinite(_n2) && _n2 >= 1 && _n2 <= 8) _orderOnly = _n2;
                    }
                  }
                  S.cardData.character_book = S.cardData.character_book || { entries: [] };
                  S.cardData.character_book.entries = Array.isArray(S.cardData.character_book.entries) ? S.cardData.character_book.entries : [];
                  const _entriesOnly = S.cardData.character_book.entries;
                  let _ctrlIdx = -1;
                  for (let _ci = 0; _ci < _entriesOnly.length; _ci++) {
                    if (String((_entriesOnly[_ci] && _entriesOnly[_ci].comment) || '') === _ctrlNameOnly) { _ctrlIdx = _ci; break; }
                  }
                  const _ctrlEntry = {
                    comment: _ctrlNameOnly,
                    content: _ctrlOnlyBody,
                    keys: [],
                    secondary_keys: [],
                    constant: true,
                    selective: false,
                    insertion_order: _orderOnly,
                    enabled: true,
                    use_regex: true,
                    extensions: {
                      position: 1, depth: 0, role: 0, probability: 100,
                      useProbability: false, prevent_recursion: true, exclude_recursion: false,
                      delay_until_recursion: false, group: '', group_weight: 100, match_whole_words: false
                    }
                  };
                  if (_ctrlIdx >= 0) _entriesOnly[_ctrlIdx] = Object.assign({}, _entriesOnly[_ctrlIdx], _ctrlEntry);
                  else _entriesOnly.push(_ctrlEntry);
                  saved.push({ name: _ctrlNameOnly, order: _orderOnly, scene: 'controller', enabled: true });
                  // ★修复 #10：明确提示这是「控制器补丁」而非「整组重生成」，避免用户误判
                  console.warn('[ejs] 已按「控制器补丁」处理（匹配 ' + _existingTargets.length + ' 个既有阶段条目）；若期望整组重新生成，请让 AI 重新输出全部【阶段条目】代码块');
                  try {
                    showToast('✅ 已更新 EJS 控制器「' + _ctrlNameOnly + '」（阶段条目保持原样，已匹配 ' + _existingTargets.length + ' 个目标）——按「控制器补丁」处理；如需整组重生成请让 AI 重新输出全部阶段条目', 'success', 8000);
                  } catch (_) {}
                  return saved;
                }
              }
              // 目标阶段条目在 cardData 中一个都不存在 → 确实漏输出阶段条目，保留原提示
              console.warn('[ejs] 检测到控制器但缺少【阶段条目】标注，且 cardData 中无匹配目标条目');
              try {
                showToast('⚠️ 检测到控制器 EJS，但缺少【阶段条目】代码块（cardData 中也没有对应的阶段条目）——请让 AI 为每个阶段各输出一个【阶段条目】xxx 代码块后重试（已暂缓保存）', 'warning', 10000);
              } catch (_) {}
              return [];
            }
          }

          // ===== 路径B：装饰器条目（场景 1-4）=====
          // ★修复 #8：遍历全部装饰器代码块（多条目一次输出全部保存，不再只取第一组）
          const _decRe = /```[a-zA-Z]*\s*\r?\n?(@@[a-z_][\s\S]*?)```/gi;
          let _decMatch;
          let _decFail = 0;
          while ((_decMatch = _decRe.exec(text)) !== null) {
            const ejs = String(_decMatch[1] || '').trim();
            if (ejs.length < 40) continue;
            const _v = E.validateEjsEntry(ejs, 'decorator');
            if (!_v.ok) {
              console.warn('[ejs] 装饰器条目校验未通过，跳过：', _v.issues);
              _decFail++;
              continue;
            }
            // ★修复 #3：优先从代码块前文抽取【EJS条目】/【条目名】/条目名/名称；默认名带内容 hash 防互相覆盖
            const _nameCtx = text.slice(Math.max(0, (_decMatch.index || 0) - 200), _decMatch.index || 0);
            const _n1 = _nameCtx.match(/(?:【EJS条目】|【条目名】|条目名|名称|name)\s*[:：]?\s*([^\n【】]{2,40})/i);
            let name = _n1 ? _n1[1].trim() : '';
            if (!name) {
              if (/@@preprocessing/.test(ejs)) name = 'EJS动态激活控制器';
              else if (/@@iframe/.test(ejs)) name = 'EJS渲染界面';
              else if (/@@generate_(before|after)/.test(ejs)) name = 'EJS提示词注入';
              else name = 'EJS装饰器条目_' + _shortHash(ejs);
            }
            // ★修复 #5：按装饰器类型分派 position / recursion 配置（不再一刀切）：
            //   @@preprocessing 需要被关键词正常激活（exclude_recursion=false）；
            //   @@iframe 通常配合 @@render_after，position=2（before_author_note）更合理
            const _isPreproc = /@@preprocessing/.test(ejs);
            const _isRender = /@@render_(before|after)/.test(ejs);
            const _isIframe = /@@iframe/.test(ejs);
            const entry = {
              comment: name, content: ejs, keys: [], secondary_keys: [],
              constant: true, selective: false, insertion_order: 1, enabled: true, use_regex: true,
              extensions: {
                position: (_isRender || _isIframe) ? 2 : 1, depth: 0, role: 0,
                probability: 100, useProbability: false,
                prevent_recursion: true, exclude_recursion: _isPreproc ? false : true,
                delay_until_recursion: false, group: '', group_weight: 100, match_whole_words: false
              }
            };
            S.cardData.character_book = S.cardData.character_book || { entries: [] };
            S.cardData.character_book.entries = Array.isArray(S.cardData.character_book.entries) ? S.cardData.character_book.entries : [];
            let idx = -1;
            const entries = S.cardData.character_book.entries;
            for (let i = 0; i < entries.length; i++) {
              if (String((entries[i] && entries[i].comment) || '') === name) { idx = i; break; }
            }
            if (idx >= 0) entries[idx] = Object.assign({}, entries[idx], entry);
            else entries.push(entry);
            saved.push({ name: name, order: 1, scene: 'decorator', enabled: true });
          }
          if (_decFail > 0) {
            try { showToast('⚠️ ' + _decFail + ' 个装饰器条目未通过校验已跳过（详情见 Console [ejs] 日志）', 'warning', 7000); } catch (_) {}
          }
          if (saved.length > 0) return saved;

          // ===== 路径C：@INJECT 条目（场景 6）=====
          // ★修复 #8：遍历全部 @INJECT 代码块（多条目一次输出全部保存）
          const _injRe = /```[a-zA-Z]*\s*\r?\n?(@INJECT\s[\s\S]*?)```/gi;
          let _injMatch;
          let _injFail = 0;
          while ((_injMatch = _injRe.exec(text)) !== null) {
            const ejs = String(_injMatch[1] || '').trim();
            if (ejs.length < 20) continue;
            const _v = E.validateEjsEntry(ejs, 'inject');
            if (!_v.ok) {
              console.warn('[ejs] @INJECT 条目校验未通过，跳过：', _v.issues);
              _injFail++;
              continue;
            }
            const _nameCtx2 = text.slice(Math.max(0, (_injMatch.index || 0) - 200), _injMatch.index || 0);
            const _n2 = _nameCtx2.match(/(?:【EJS条目】|【条目名】|条目名|名称|name)\s*[:：]?\s*([^\n【】]{2,40})/i);
            const name = _n2 ? _n2[1].trim() : 'EJS Prompt注入_' + _shortHash(ejs);
            const entry = {
              comment: name, content: ejs, keys: [], secondary_keys: [],
              constant: false, selective: false, insertion_order: 100, enabled: false, use_regex: true,
              extensions: {
                position: 1, depth: 0, role: 0,
                probability: 100, useProbability: false,
                prevent_recursion: true, exclude_recursion: true,
                delay_until_recursion: false, group: '', group_weight: 100, match_whole_words: false
              }
            };
            S.cardData.character_book = S.cardData.character_book || { entries: [] };
            S.cardData.character_book.entries = Array.isArray(S.cardData.character_book.entries) ? S.cardData.character_book.entries : [];
            let idx = -1;
            const entries = S.cardData.character_book.entries;
            for (let i = 0; i < entries.length; i++) {
              if (String((entries[i] && entries[i].comment) || '') === name) { idx = i; break; }
            }
            if (idx >= 0) entries[idx] = Object.assign({}, entries[idx], entry);
            else entries.push(entry);
            saved.push({ name: name, order: 100, scene: 'inject', enabled: false });
          }
          if (_injFail > 0) {
            try { showToast('⚠️ ' + _injFail + ' 个 @INJECT 条目未通过校验已跳过（详情见 Console [ejs] 日志）', 'warning', 7000); } catch (_) {}
          }
          if (saved.length > 0) return saved;

          // ===== 路径D：单条目内联 EJS（指南核心形态：无控制器/装饰器/注入标记）=====
          // ★修复 #1：官方指南最常见的写法——单条目内联 if/else（如 <attitude> 条目内
          //   <%_ if (getvar('stat_data.x') < 40) { _%>...），无 await getwi、不以 @@/@INJECT 开头，但含 EJS 标签
          const _singleRe = /```(?:ejs|js|javascript)?\s*([\s\S]*?)```/gi;
          let _sm2;
          while ((_sm2 = _singleRe.exec(text)) !== null) {
            const _body2 = String(_sm2[1] || '').trim();
            if (!_body2 || _body2.length < 10) continue;
            if (!/<%[-_=#]?/.test(_body2)) continue;                          // 必须含 EJS 标签
            if (/\bgetwi\s*\(/.test(_body2)) continue;                // 控制器（已有路径A 处理；含缺 await 的裸调用，防被吞成单条目）
            // ★修复 #10：仅检查顶部连续装饰器行（与 A2/validateEjsEntry 同款），不再用 /m 全文扫（EJS 内部行首 @@ 注释会误判）
            const _dTopLines = (function() {
              const _lsD = _body2.split(/\r?\n/);
              const _decsD = [];
              for (let _liD = 0; _liD < _lsD.length; _liD++) {
                const _tlD = _lsD[_liD].trim();
                if (_tlD === '' || !_tlD.startsWith('@@')) break;
                _decsD.push(_tlD);
              }
              return _decsD;
            })();
            if (_dTopLines.some(function(l) { return /^@@(?!private\b)/.test(l); }) ||
                /^@INJECT\s/.test((_body2.split(/\r?\n/)[0] || '').trim())) continue; // 装饰器/注入（已有路径B/C）
            const _vD = E.validateEjsEntry(_body2, 'single');                   // 单条目宽松校验（标签配对）
            if (!_vD.ok) {
              console.warn('[ejs] 单条目 EJS 校验未通过，跳过：', _vD.issues);
              continue;
            }
            // 条目名：从代码块前文【EJS条目】/【条目名】/名称 提取，回退「EJS动态条目」
            const _ctxD = text.slice(Math.max(0, (_sm2.index || 0) - 200), _sm2.index || 0);
            const _nmD = _ctxD.match(/(?:【EJS条目】|【条目名】|条目名|名称)\s*[:：]?\s*([^\n【】`]{2,40})/i);
            const nameD = _nmD ? _nmD[1].trim() : 'EJS动态条目_' + _shortHash(_body2);
            const entryD = {
              comment: nameD, content: _body2, keys: [], secondary_keys: [],
              constant: true, selective: false, insertion_order: 200, enabled: true, use_regex: true,
              extensions: {
                position: 1, depth: 0, role: 0,
                probability: 100, useProbability: false,
                prevent_recursion: true, exclude_recursion: false,
                delay_until_recursion: false, group: '', group_weight: 100, match_whole_words: false
              }
            };
            S.cardData.character_book = S.cardData.character_book || { entries: [] };
            S.cardData.character_book.entries = Array.isArray(S.cardData.character_book.entries) ? S.cardData.character_book.entries : [];
            let _idxD = -1;
            const _entriesD = S.cardData.character_book.entries;
            for (let _di = 0; _di < _entriesD.length; _di++) {
              if (String((_entriesD[_di] && _entriesD[_di].comment) || '') === nameD) { _idxD = _di; break; }
            }
            if (_idxD >= 0) _entriesD[_idxD] = Object.assign({}, _entriesD[_idxD], entryD);
            else _entriesD.push(entryD);
            saved.push({ name: nameD, order: 200, scene: 'single', enabled: true });
          }
          if (saved.length > 0) return saved;

          return [];
        };
  E.validateEjsEntry = function validateEjsEntry(ejs, kind) {
          const issues = [];
          const warns = [];
          let _meta = null;   // ★修复 P0-3：结构化元信息（getwi 目标清单等），替代挂在 warns 上的临时字段
          const src = String(ejs || '');
          // kind: 'controller' | 'stage' | 'decorator' | 'inject' | undefined(自动推断)
          let _kind = kind;

          // ===== 0. 自动推断类型 =====
          const _hasEjsTags = /<%[-_=#]?/.test(src) && /%>/.test(src);
          // ★修复 #1/#10：只检查顶部连续装饰器行（与 decorator 分支同款逻辑），不再用 /m 标志全文扫（行首 @@ 注释会误判）；
          //   @@private 是唯一允许控制器的装饰器，自动推断时白名单放行（不判为 decorator）
          const _topDecLines = (function() {
            const _ls0 = src.split(/\r?\n/);
            const _decs0 = [];
            for (let _li0 = 0; _li0 < _ls0.length; _li0++) {
              const _tl0 = _ls0[_li0].trim();
              if (_tl0 === '' || !_tl0.startsWith('@@')) break;
              _decs0.push(_tl0);
            }
            return _decs0;
          })();
          const _hasDecorator = _topDecLines.some(function(l) { return /^@@(?!private\b)/.test(l); });
          const _hasInjectMarker = /^@INJECT\s/.test((src.split(/\r?\n/)[0] || '').trim());
          const _hasGetwi = /await\s+getwi\s*\(/.test(src);
          if (!_kind) {
            if (_hasDecorator) _kind = 'decorator';
            else if (_hasInjectMarker) _kind = 'inject';
            else if (_hasEjsTags) _kind = 'controller';   // 有 EJS 标签即视为控制器
            else _kind = 'stage';
          }

          // ★修复 #4：@@private + typeof 守卫混用检测上移到所有 kind 之前——带 @@private 的条目即便自动推断为
          //   decorator 也能触发（原逻辑在 controller 分支内，自动推断时永不执行）
          if (/^@@private\b/m.test(src) && /typeof\s+\w+\s*===\s*['"]undefined['"]/.test(src)) {
            issues.push('@@private 与 typeof 守卫混用：var 是函数作用域，@@private 的块拦不住 var，隔离会失效（typeof 守卫依赖 var 外泄才能跨条目共享，二者语义冲突）——请二选一：@@private 内用 let/const（块级真正隔离），或去掉 @@private 用 typeof 守卫 + var');
          }

          // ===== 1. 阶段条目：纯文本校验 =====
          if (_kind === 'stage') {
            // ★修复（用户实况"没有 <%__%> 就报错"）：`100%>` 等百分比写法不是 EJS 分隔符，
            //   原 /%>/ 会把 `100%>` 误判为 EJS 闭合标签报错——排除字母/数字紧跟的 `%>` 误报
            if (/<%/.test(src) || /%>/.test(src.replace(/[0-9A-Za-z]%>/g, ''))) {
              issues.push('阶段条目不得含有 EJS 分隔符 <% 或 %>（阶段条目是纯文本，只承载阶段正文）');
            }
            // ★修复 #6：阶段条目不得以 @@ 开头（ST-Prompt-Template 会把条目顶部的 @@xxx 当装饰器求值，行为不可预期）
            if (/^@@/m.test(String(src).trim())) {
              issues.push('阶段条目正文不得以 @@ 开头（会被酒馆当装饰器求值，行为不可预期）——@@ 开头的内容请放到控制器或装饰器条目');
            }
            return { ok: issues.length === 0, issues: issues, warnings: warns };
          }

          // ===== 2. 基础 EJS 标签配对（控制器/装饰器/注入）=====
          // ★修复（用户实况"没有 <%__%> 就报错"）：原逻辑只数 `<%` 与 `%>` 的数量，HTML/文本里的
          //   `100%>`、`50%></div>`（百分比+`>`）会被误当成 EJS 闭合标签 → 数量不等 → 整条被拒，
          //   用户被迫塞 `<%__%>` 空标签凑数（空标签还会被 ST 当 EJS 执行，污染导出内容）。
          //   改为顺序配对扫描：`%>` 前一个字符是字母/数字 → 视为百分比+HTML 不算标签；
          //   其余按出现顺序配对，剩余未配对的才报错，并给出具体行号与修复建议。
          if (_hasEjsTags) {
            const _ejsRe = /<%|%>/g;
            const _unclosed = [];
            const _extraClose = [];
            let _em;
            while ((_em = _ejsRe.exec(src)) !== null) {
              if (_em[0] === '<%') {
                _unclosed.push({ pos: _em.index });
              } else {
                // `%>` 前一个字符是字母/数字 → 概率是 `100%>`（百分比+HTML 或文本），不是 EJS 闭合
                if (_em.index > 0 && /[0-9A-Za-z]/.test(src[_em.index - 1])) continue;
                if (_unclosed.length > 0) {
                  _unclosed.pop();
                } else {
                  _extraClose.push(_em.index);
                }
              }
            }
            const _lineAt = function(_p) { return src.slice(0, _p).split(/\r?\n/).length; };
            if (_unclosed.length > 0) {
              issues.push('EJS 标签未闭合：第 ' + _lineAt(_unclosed[0].pos) + ' 行有未配对的 `<%`（请补全对应 `%>`；不要用 `<%__%>` 空标签掩盖，它会被 ST 当 EJS 执行）');
            }
            if (_extraClose.length > 0) {
              issues.push('第 ' + _lineAt(_extraClose[0]) + ' 行出现多余的 `%>`（若是 `100%>` 等百分比写法已自动忽略；否则请删除多余 `%>`）');
            }
          }

          // ===== 3. 控制器专属校验 =====
          if (_kind === 'controller') {
            if (!/<%[-_]?\s*if\s*\(/.test(src)) issues.push('控制器缺少 if 条件');
            if (!/<%[-_]?\s*}\s*else\b/.test(src)) issues.push('控制器缺少 else 回退');

            // getvar 路径必须带 stat_data.
            const _paths = [];
            const _pathRe = /getvar\s*\(\s*(['"`])([^'"`]+)\1/g;
            let _pm;
            while ((_pm = _pathRe.exec(src)) !== null) _paths.push(_pm[2]);
            if (_paths.length === 0) issues.push('控制器未读取任何变量（未找到 getvar）');
            _paths.forEach(function(p) {
              if (p.indexOf('stat_data.') !== 0) issues.push('getvar 路径未以 stat_data. 开头：' + p);
            });

            // ★修复 #12：getvar 未带第二参数（{defaults}）时 warn（规范强调 defaults 防变量缺失返回 undefined）
            const _noDefaults = [];
            const _gvNoDefRe = /getvar\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g;
            let _gvnd;
            while ((_gvnd = _gvNoDefRe.exec(src)) !== null) _noDefaults.push(_gvnd[2]);
            if (_noDefaults.length > 0) {
              warns.push('getvar 未带 { defaults } 选项（' + _noDefaults.slice(0, 3).join('、') + '）——规范要求 getvar(\'stat_data.xxx\', { defaults: 0 }) 防变量缺失时返回 undefined');
            }

            // getwi 必须 await
            // ★修复 P1-6：移除 lookbehind（Safari < 16.4 / 部分旧版 Chrome 会抛语法错误），改用哨兵替换
            const _strippedGetwi = src.replace(/await\s+getwi\s*\(/g, '____AWAIT_GETWI____');
            const _badGetwi = /\bgetwi\s*\(/.test(_strippedGetwi);
            if (_badGetwi) issues.push('getwi 必须加 await：`await getwi(\'阶段条目名\')`');
            if (!/await\s+getwi\s*\(/.test(src)) {
              warns.push('控制器内未发现 getwi 调用——多阶段人设的控制器应至少有一个 getwi 派发分支');
            }

            // 提取全部 getwi 目标条目名，供调用方核对
            const _getwiTargets = [];
            const _getwiRe = /await\s+getwi\s*\(\s*(['"`])([^'"`]+)\1/g;
            let _gm;
            while ((_gm = _getwiRe.exec(src)) !== null) _getwiTargets.push(_gm[2]);
            _meta = { getwiTargets: _getwiTargets };

            // 控制器禁用能力
            // ★修复 #6：凡 @@ 开头且非 @@private 的装饰器一律禁用（@@activate/@@dont_activate/@@render_/@@iframe/@@initial_variables 等全涵盖）
            const _forbidden = /(\bactivewi\b|\bactivateWorldInfoByKeywords\b|\bsetvar\b|\bincvar\b|\bdecvar\b|\bdelvar\b|\binsvar\b|\bpatchVariables\b|\binjectPrompt\b|\bgetPromptsInjected\b|\bmatchChatMessages\b|\bgetChatMessage\b|\bgetChatMessages\b|\bactivateRegex\b|\bexecute\b|\bevalTemplate\b|@@(?!private\b)|\bimport\s*\(|\bfetch\s*\()/;
            if (_forbidden.test(src)) {
              issues.push('控制器包含禁用能力（activewi/setvar/injectPrompt/装饰器/import/fetch 等）——控制器只允许 getvar 读变量 + getwi 派发阶段条目');
            }

            // EJS 分隔符白名单
            if (/<%[^_#=\-\s]/.test(src)) issues.push('存在未知 EJS 标签前缀，可能误解析');

            // ★修复 #8：控制器不应夹杂阶段正文/大段自然语言（BUILD 提示词要求"不要在控制器里写任何阶段正文"）
            const _bareText = src.replace(/<%[-_=#]?[\s\S]*?%>/g, ' ').replace(/^\s+|\s+$/g, '');
            if (_bareText.length > 200) {
              warns.push('控制器内夹杂大段非 EJS 文本（约 ' + _bareText.length + ' 字）——阶段正文应放在各阶段条目里，控制器只做条件派发');
            }

            // （混用检测已上移到全部 kind 之前，见上；此处仅保留"无守卫"建议）
            if (!/^@@private\b/m.test(src) && /\bvar\s+\w+\s*=/.test(src) && !/typeof\s+\w+\s*===\s*['"]undefined['"]/.test(src)) {
              warns.push('建议给控制器内局部变量加 `if (typeof x === "undefined") var x = ...` 防止跨条目重复声明；或改用 @@private 装饰器');
            }
          }

          // ===== 4. 装饰器条目校验 =====
          if (_kind === 'decorator') {
            const _lines = src.split(/\r?\n/);
            let _decoratorEnd = -1;
            for (let i = 0; i < _lines.length; i++) {
              const t = _lines[i].trim();
              if (t === '') { _decoratorEnd = i; break; }
              if (!t.startsWith('@@')) { _decoratorEnd = i; break; }
            }
            if (_decoratorEnd >= 0) {
              for (let i = 0; i < _decoratorEnd; i++) {
                if (_lines[i].trim() === '') {
                  issues.push('装饰器之间存在空行，会中断装饰器解析（装饰器之间不能空行）');
                  break;
                }
              }
            }
            if (/@@preprocessing/.test(src) && /@@generate_(before|after)/.test(src)) {
              warns.push('@@preprocessing 与 @@generate_before/after 同时存在——同时用时 @@preprocessing 会被忽略（条目按 generate 流程执行），建议二选一');
            }
            const _ifMatches = src.match(/^@@if\s+([^\n]+)/gm);
            if (_ifMatches) {
              _ifMatches.forEach(function(line) {
                const cond = line.replace(/^@@if\s+/, '').trim();
                if (cond.length === 0) issues.push('@@if 条件为空');
                if (/[\n;{}]/.test(cond)) issues.push('@@if 条件必须是单行表达式（不能含换行/分号/大括号）');
              });
            }
            if (/@@iframe/.test(src) && !/<\s*(html|body|div|section|p|span)/i.test(src)) {
              warns.push('@@iframe 后似乎没有 HTML 结构——通常需要 <html>/<body>/<div> 包裹');
            }
          }

          // ===== 5. @INJECT 条目校验 =====
          if (_kind === 'inject') {
            const _injectLines = src.split(/\r?\n/).filter(function(l) { return /^@INJECT\s/.test(l.trim()); });
            _injectLines.forEach(function(l) {
              const hasPos = /pos\s*=/.test(l);
              const hasTarget = /target\s*=/.test(l);
              const hasRegex = /regex\s*=/.test(l);
              if (!hasPos && !hasTarget && !hasRegex) {
                issues.push('@INJECT 缺少定位参数（需含 pos= / target= / regex= 之一）：' + l.trim().slice(0, 60));
              }
              const hasRole = /role\s*=\s*(system|user|assistant)/.test(l);
              if (!hasRole) {
                warns.push('@INJECT 建议显式指定 role=system/user/assistant（默认 system 但建议写明）：' + l.trim().slice(0, 60));
              }
            });
          }

          return { ok: issues.length === 0, issues: issues, warnings: warns, meta: _meta };
        };

        // 保存/覆盖「规范AI输出」的正文美化世界书条目（[前端正文美化]）
        // ⚠️多界面：正文美化有多个（不同正文标签）时，条目列出全部标签供AI按场景选用
        E.saveBeautifyWorldInfoEntry = function saveBeautifyWorldInfoEntry() {
          if (!S.cardData) return false;
          S.cardData.character_book = S.cardData.character_book || {
            entries: []
          };
          S.cardData.character_book.entries = Array.isArray(S.cardData.character_book.entries) ? S.cardData.character_book.entries : [];
          const entries = S.cardData.character_book.entries;
          const entryName = '[界面]正文美化';
          const comment = '[前端正文美化]';
          // 收集当前全部正文美化标签（多界面并存时全部列出）
          const feList = E.getFrontendBeautifyRegexes();
          const tags = feList.map(function(r) {
            return E.extractBeautifyTagFromHtml(String(r.replaceString || ''));
          }).filter(function(t, i, a) {
            return t && a.indexOf(t) === i;
          });
          if (tags.length === 0) tags.push('story');
          const primary = tags[0];
          const tagRules = tags.map(function(t) {
            return '<' + t + '>\n（正文内容，对话行与叙述行按场景自由排版，可使用{{char}}/{{user}}等宏）\n</' + t + '>';
          }).join('\n（或）\n');
          const content = '<正文>\n' +
            '**注意事项**：1) AI输出的正文内容（对话、叙述、旁白）必须放在 <' + primary + '> 与 </' + primary + '> 标签之间' +
            (tags.length > 1 ? '（存在多种正文界面时按场景选用其一：' + tags.join('、') + '，禁止嵌套使用）' : '') +
            '；2) 严禁使用<think>、<thinking>、<content>标签；3) 闭合正文标签后禁止输出其他内容；4) {{}}不是格式的一部分，输出时禁止携带。\n\n' +
            '#触发条件说明\n' +
            '当AI输出正文/叙述/对话内容时，必须按以下 Format 输出：\n' +
            'Format:\n' +
            tagRules;
          // 去重：按 comment 或 name 匹配覆盖
          let targetIdx = -1;
          for (let j = 0; j < entries.length; j++) {
            const e = entries[j];
            if ((e.comment || '').indexOf('[前端正文美化]') >= 0 || (e.name === entryName)) {
              targetIdx = j;
              break;
            }
          }
          const entry = {
            uid: 'frontend-wi-beautify-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            keys: ['正文', 'story'],
            comment: comment,
            content: content,
            constant: false,
            selective: true,
            insertion_order: 100,
            enabled: true,
            name: entryName,
            extensions: {
              position: 1
            }
          };
          if (targetIdx >= 0) {
            entry.uid = entries[targetIdx].uid || entry.uid;
            entries[targetIdx] = entry;
          } else {
            entries.push(entry);
          }
          S.cardData.character_book.entries = entries;
          return true;
        };


        // 删除正文美化世界书条目（清除正则时联动）
        E.removeBeautifyWorldInfoEntry = function removeBeautifyWorldInfoEntry() {
          if (!S.cardData || !Array.isArray(S.cardData.character_book && S.cardData.character_book.entries)) return false;
          S.cardData.character_book.entries = S.cardData.character_book.entries.filter(function(e) {
            return !((e.comment || '').indexOf('[前端正文美化]') >= 0);
          });
          return true;
        };


        // 自动把现有正文（开场白 first_mes）用正文标签包裹（生成正文美化后立即生效）
        // ⚠️多界面：用首个正文美化的标签包裹；已被任一正文标签包裹则跳过（防重复包裹）
        // ★v223 Fix-14：本函数已退役——不再自动把开场白用 <story> 包裹（用户实测投诉：
        //   <story> 只应包裹 AI 输出正文，开场白/状态栏占位符等正文以外内容被包会导致
        //   正文美化正则优先吞掉占位符、状态栏渲染失效）。所有调用点已移除；
        //   存量已包裹的开场白由 ensureFixedMvuAssetsInCardData 统一解包。
        E.wrapExistingStoryWithBeautifyTag = function wrapExistingStoryWithBeautifyTag() {
          return false;
        };


        // ====================================================================
        // ===== 结构化数据美化模板（[界面]页面名称 正则 + 规范AI输出的世界书条目）=====
        // ====================================================================
        // 适用于状态栏、论坛、任务面板等「AI输出特定格式数据」的界面美化（非MVU变量美化）。
        // 生成三件套：① [界面]页面名称 正则（<标签名>...</标签名> → HTML）② 界面HTML代码 ③ 规范AI输出的世界书条目

        // 当前全部结构化数据正则（id 前缀 frontend-structured-）
        E.getFrontendStructuredRegexes = function getFrontendStructuredRegexes() {
          if (!S.cardData || !S.cardData.extensions || !Array.isArray(S.cardData.extensions.regex_scripts)) return [];
          return S.cardData.extensions.regex_scripts.filter(function(r) {
            return r && (r.id || '').indexOf('frontend-structured-') === 0;
          });
        };


        // 从HTML推断数据格式：pipe=[字段名|值] | kv=键值对 | both=两者兼容
        E.detectStructuredDataFormat = function detectStructuredDataFormat(html) {
          const h = html || '';
          const hasPipe = (h.indexOf("split('|')") >= 0) || (h.indexOf("split(\"|\")") >= 0) || /\[\w+\|[\s\S]*?\]/.test(h);
          const hasKv = (h.indexOf("split(':')") >= 0) || (h.indexOf("split(\":\")") >= 0) || (h.indexOf('kv[0].trim()') >= 0);
          if (hasPipe && hasKv) return 'both';
          if (hasPipe) return 'pipe';
          if (hasKv) return 'kv';
          return 'pipe';
        };


        // 从AI回复提取页面名称：【页面名称】xxx / 页面名称：xxx
        E.extractPageNameFromReply = function extractPageNameFromReply(aiText) {
          if (!aiText) return '';
          const m1 = aiText.match(/【页面名称】\s*([^\n【】]+)/);
          if (m1 && m1[1]) return m1[1].trim();
          const m2 = aiText.match(/【页面名】\s*([^\n【】]+)/);
          if (m2 && m2[1]) return m2[1].trim();
          const m3 = aiText.match(/页面名称?\s*[:：]\s*([^\n]+)/);
          if (m3 && m3[1]) return m3[1].trim();
          return '';
        };


        // 从AI回复提取标签名：【标签名】xxx / 标签名：xxx
        E.extractTagNameFromReply = function extractTagNameFromReply(aiText) {
          if (!aiText) return '';
          const m1 = aiText.match(/【标签名】\s*([^\n【】]+)/);
          if (m1 && m1[1]) return m1[1].trim();
          const m2 = aiText.match(/标签名\s*[:：]\s*([^\n]+)/);
          if (m2 && m2[1]) return m2[1].trim();
          return '';
        };


        // 保存/覆盖 [界面]页面名称 正则（按 scriptName 去重）
        E.saveStructuredFrontendRegex = function saveStructuredFrontendRegex(pageName, tagName, assembledHtml) {
          if (!pageName || !tagName || !assembledHtml || !S.cardData) return false;
          S.cardData.extensions = S.cardData.extensions || {};
          S.cardData.extensions.regex_scripts = Array.isArray(S.cardData.extensions.regex_scripts) ? S.cardData.extensions.regex_scripts : [];
          const rxList = S.cardData.extensions.regex_scripts;
          const wrappedHtml = E._wrapCompleteHtmlFence(assembledHtml);
          const scriptName = '[界面]' + pageName;
          const idBase = 'frontend-structured-' + String(pageName).replace(/[^\w\u4e00-\u9fa5]/g, '');
          // 去重：scriptName 相同或 id 相同则覆盖
          let targetIdx = -1;
          for (let j = 0; j < rxList.length; j++) {
            const r = rxList[j];
            if (!r) continue;
            const isSt = (r.id === idBase) || ((r.scriptName || '') === scriptName);
            if (isSt) {
              targetIdx = j;
              break;
            }
          }
          const findRegex = '/<' + tagName + '>[\\s\\S]*?<\\/' + tagName + '>/g';
          const meta = {
            id: idBase,
            scriptName: scriptName,
            findRegex: findRegex,
            replaceString: wrappedHtml,
            trimStrings: [],
            placement: [2],
            disabled: false,
            markdownOnly: true,
            promptOnly: false,
            runOnEdit: true, // 用户模板：在编辑时运行
            substituteRegex: 0,
            minDepth: null,
            maxDepth: null
          };
          if (targetIdx >= 0) {
            rxList[targetIdx] = meta;
          } else {
            rxList.push(meta);
          }
          S.cardData.extensions.regex_scripts = rxList;
          return true;
        };


        // 保存/覆盖「规范AI输出」的结构化世界书条目（标题=此前端名称）
        E.saveStructuredWorldInfoEntry = function saveStructuredWorldInfoEntry(pageName, tagName, dataFormat) {
          if (!pageName || !tagName || !S.cardData) return false;
          S.cardData.character_book = S.cardData.character_book || {
            entries: []
          };
          S.cardData.character_book.entries = Array.isArray(S.cardData.character_book.entries) ? S.cardData.character_book.entries : [];
          const entries = S.cardData.character_book.entries;
          const entryName = '[界面]' + pageName;
          const comment = '[前端数据面板]' + pageName;
          // 数据格式示例行（按推断的格式生成）
          let fmtLines = '';
          if (dataFormat === 'kv') {
            fmtLines = '字段名: 值\n字段名2: 值2';
          } else if (dataFormat === 'both') {
            fmtLines = '[字段名|值]\n[字段名2|值2]\n字段名: 值';
          } else {
            fmtLines = '[字段名|值]\n[字段名2|值2]';
          }
          const content = '<' + pageName + '>\n' +
            '**注意事项**：1) 严禁使用<think>、<thinking>、<content>标签；2) 闭合</' + tagName + '>标签后禁止输出其他内容；3) {{}}不是格式的一部分，输出时禁止携带。\n\n' +
            '#触发条件说明\n' +
            '当需要展示' + pageName + '相关数据时，必须按以下 Format 输出：\n' +
            'Format:\n' +
            '<' + tagName + '>\n' + fmtLines + '\n' +
            '</' + tagName + '>';
          // 去重：按 comment 或 name 匹配覆盖
          let targetIdx = -1;
          for (let j = 0; j < entries.length; j++) {
            const e = entries[j];
            const cmt = (e.comment || '');
            if (cmt.indexOf('[前端数据面板]') >= 0 && (cmt === comment || (e.name === entryName))) {
              targetIdx = j;
              break;
            }
          }
          const entry = {
            uid: 'frontend-wi-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            keys: [tagName, pageName],
            comment: comment,
            content: content,
            constant: false,
            selective: true,
            insertion_order: 100,
            enabled: true,
            name: entryName,
            extensions: {
              position: 1
            }
          };
          if (targetIdx >= 0) {
            entry.uid = entries[targetIdx].uid || entry.uid;
            entries[targetIdx] = entry;
          } else {
            entries.push(entry);
          }
          S.cardData.character_book.entries = entries;
          return true;
        };


        // 清除全部结构化数据面板（正则 + 世界书条目 + 开场白注入的示例块）
        E.removeStructuredFrontendAll = function removeStructuredFrontendAll() {
          if (!S.cardData) return false;
          S.cardData.extensions = S.cardData.extensions || {};
          S.cardData.extensions.regex_scripts = Array.isArray(S.cardData.extensions.regex_scripts) ? S.cardData.extensions.regex_scripts : [];
          S.cardData.extensions.regex_scripts = S.cardData.extensions.regex_scripts.filter(function(r) {
            return !(r && (r.id || '').indexOf('frontend-structured-') === 0);
          });
          if (S.cardData.character_book && Array.isArray(S.cardData.character_book.entries)) {
            S.cardData.character_book.entries = S.cardData.character_book.entries.filter(function(e) {
              return !((e.comment || '').indexOf('[前端数据面板]') >= 0);
            });
          }
          // 还原开场白：移除写卡器注入的示例块（带特征注释 <!-- 写卡器注入[标签]示例 -->）
          try {
            const mes = String(S.cardData.first_mes || '');
            if (mes) {
              S.cardData.first_mes = mes.replace(/\n{0,2}\s*<!--\s*写卡器注入\[[^\]]+\]示例\s*-->[\s\S]*?<\/[a-zA-Z][\w-]*>/g, '');
            }
          } catch (_cleanErr) {}
          return true;
        };


        // 从AI回复提取可选的开场白示例：【开场白示例】...（可选，AI可提供具体示例数据，写卡器自动包裹标签注入开场白）
        E.extractFirstMesSampleFromReply = function extractFirstMesSampleFromReply(aiText) {
          if (!aiText) return '';
          const m = aiText.match(/【开场白示例】\s*([\s\S]*?)(?=\n\s*【[^】]+】|$)/);
          if (m && m[1]) return m[1].trim();
          return '';
        };


        // 按推断的数据格式生成通用示例（与结构化世界书条目的 Format 对齐）
        E.buildStructuredSampleByFormat = function buildStructuredSampleByFormat(dataFormat) {
          if (dataFormat === 'kv') return '字段名: 值\n字段名2: 值2';
          if (dataFormat === 'both') return '[字段名|值]\n[字段名2|值2]\n字段名: 值';
          return '[字段名|值]\n[字段名2|值2]';
        };


        // 自动把结构化面板示例注入开场白（生成结构化面板后立即生效，让正则一进酒馆就能渲染）
        // 带特征注释便于清除；开场白已含该标签则跳过（不重复注入）
        E.injectStructuredSampleToFirstMes = function injectStructuredSampleToFirstMes(tagName, sampleText) {
          if (!S.cardData || !tagName) return false;
          const mes = String(S.cardData.first_mes || '');
          const _escTagName = String(tagName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const tagRe = new RegExp('<' + _escTagName + '[\\s>]');
          if (tagRe.test(mes)) return false;
          const sample = (sampleText && String(sampleText).trim()) ? String(sampleText).trim() : E.buildStructuredSampleByFormat('pipe');
          const injected = '\n\n<!-- 写卡器注入[' + tagName + ']示例 -->\n<' + tagName + '>\n' + sample + '\n</' + tagName + '>';
          S.cardData.first_mes = mes + injected;
          return true;
        };


        // 从AI回复提取结构化面板三件套（【页面名称】【标签名】+ HTML → 正则 + 世界书条目）
        // 成功返回 {pageName, tagName}，失败返回 null
        // ⚠️统一委托批量版：单面板/多面板/标记在HTML后/无标记兜底 全走 extractStructuredPanelsBatch 同一套逻辑
        E.tryExtractStructuredFrontendHtml = function tryExtractStructuredFrontendHtml(aiText) {
          if (!aiText) return null;
          const savedList = E.extractStructuredPanelsBatch(aiText);
          if (!Array.isArray(savedList) || savedList.length === 0) return null;
          const pageName = savedList[0];
          const rx = E.getFrontendStructuredRegexes().filter(function(r) {
            return r && r.scriptName === '[界面]' + pageName;
          })[0];
          let tagName = '';
          if (rx) {
            const fm = String(rx.findRegex || '').match(/<([a-zA-Z][\w-]*)>/);
            tagName = fm && fm[1] ? fm[1] : '';
          }
          return {
            pageName: pageName,
            tagName: tagName
          };
        };


        // ===== 批量提取结构化面板（Agent Loop 批量产出配套，可按用户意愿生成任意多个）=====
        // 一次AI回复可包含多个面板组（【页面名称】+【标签名】+【HTML】代码块 各自成组）。
        // ⚠️修复（用户反馈"生成其他前端美化都加不到写卡器里"）：
        //   旧实现按【页面名称】分段、段内找HTML——①标记在HTML代码块之后时段内无HTML→整组丢失；
        //   ②AI漏写【页面名称】标记时面板HTML被所有提取器静默丢弃。
        //   新实现：全局收集面板块与标记，按位置就近配对；无标记的面板块按parseData正则推断标签兜底保存。
        E.extractStructuredPanelsBatch = function extractStructuredPanelsBatch(aiText) {
          if (!aiText) return [];
          const saved = [];
          const text = String(aiText);
          const stBlacklist = ['<statusblock>', '</statusblock>', 'stat_data', 'getAllVariables',
            'VARIABLE_UPDATE_ENDED', 'Mvu.events', 'InitVar', 'mvu_update', '变量更新规则',
            '变量输出格式', 'character_book', 'insertion_order', '信息完整度'
          ];
          // 1. 全局收集HTML代码块（带位置，```html 优先，回退任意```含HTML文档特征的块）
          const htmlBlocks = [];
          const htmlRe = /^[ \t]*`{3,}html[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*`{3,}[ \t]*$/gim;
          let m;
          while ((m = htmlRe.exec(text)) !== null) {
            htmlBlocks.push({ content: m[1], start: m.index, end: m.index + m[0].length });
          }
          if (htmlBlocks.length === 0) {
            const genericRe = /^[ \t]*`{3,}[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*`{3,}[ \t]*$/gim;
            while ((m = genericRe.exec(text)) !== null) {
              if (/<html|<!doctype|<head/i.test(m[1])) {
                htmlBlocks.push({ content: m[1], start: m.index, end: m.index + m[0].length });
              }
            }
          }
          if (htmlBlocks.length === 0) return [];
          // 2. 判定面板块：parseData特征（必备）+ 黑名单 + 完整文档 + 排除MVU状态栏特征
          const isPanelBlock = function(block) {
            for (let b = 0; b < stBlacklist.length; b++) {
              if (block.indexOf(stBlacklist[b]) >= 0) return false;
            }
            // MVU状态栏特征（populateCharacterData/waitGlobalInitialized）不是数据面板
            if (block.indexOf('populateCharacterData') >= 0 || block.indexOf('waitGlobalInitialized') >= 0) return false;
            if (!/<!doctype|<html|<head/i.test(block)) return false;
            // 面板必备 parseData；含 extractContent 无 parseData 的是正文美化块（互斥）
            if (block.indexOf('parseData') < 0) return false;
            return true;
          };
          const panelBlocks = htmlBlocks.filter(function(pb) {
            return isPanelBlock(pb.content);
          });
          if (panelBlocks.length === 0) return [];
          // 3. 全局收集【页面名称】/【标签名】标记（带位置）
          const markers = [];
          const mkRe = /【页面名称】\s*([^\n【]+)/g;
          while ((m = mkRe.exec(text)) !== null) {
            const pageName = String(m[1]).trim();
            if (!pageName) continue;
            const tm = text.slice(m.index, m.index + 600).match(/【标签名】\s*([^\n【]+)/);
            markers.push({ pageName: pageName, tagName: tm ? String(tm[1]).trim() : '', pos: m.index });
          }
          // 4. 配对：每个标记优先取其后最近的未用面板块；没有则回退取其前最近的未用块（标记在HTML后的场景）
          const used = {};
          const pairs = [];
          markers.forEach(function(mk) {
            let target = -1;
            for (let i = 0; i < panelBlocks.length; i++) {
              if (!used[i] && panelBlocks[i].start > mk.pos) { target = i; break; }
            }
            if (target < 0) {
              // 回退配对：取位置最接近标记的未用块（避免"块1、标记1、块2、标记2"顺序交错时乱配）
              let bestDist = Infinity;
              for (let i = 0; i < panelBlocks.length; i++) {
                if (used[i]) continue;
                const d = Math.abs(panelBlocks[i].start - mk.pos);
                if (d < bestDist) { bestDist = d; target = i; }
              }
            }
            if (target >= 0) {
              used[target] = true;
              pairs.push({ pageName: mk.pageName, tagName: mk.tagName, block: panelBlocks[target].content, sampleText: '' });
            }
          });
          // 5. 兜底：无标记的面板块（AI漏写【页面名称】）→ 从parseData正则推断标签，按标签名保存（不再丢弃）
          panelBlocks.forEach(function(pb, i) {
            if (used[i]) return;
            let tagName = '';
            const tagGuess = pb.content.match(/match\(\s*\/<([a-zA-Z][\w-]*)/);
            if (tagGuess && tagGuess[1]) tagName = tagGuess[1];
            if (!tagName) {
              const tagGuess2 = pb.content.match(/<([a-zA-Z][\w-]*)>\\?\(/);
              if (tagGuess2) tagName = tagGuess2[1];
            }
            if (!tagName) tagName = 'panel';
            pairs.push({ pageName: tagName, tagName: tagName, block: pb.content, sampleText: '', inferred: true });
            console.warn('[frontendBatch] 面板HTML未带【页面名称】标记，已按标签<' + tagName + '>兜底保存（不丢弃）');
          });
          // 6. 逐组保存（正则 + 世界书条目 + 开场白示例注入）
          pairs.forEach(function(p) {
            try {
              // 标签名兜底：从 parseData 的 match(/<xxx>...<\/xxx>/) 正则推断
              if (!p.tagName) {
                const tagGuess = p.block.match(/match\(\s*\/<([a-zA-Z][\w-]*)/);
                p.tagName = tagGuess ? tagGuess[1] : 'panel';
              }
              const okRx = E.saveStructuredFrontendRegex(p.pageName, p.tagName, p.block);
              if (!okRx) return;
              const dataFormat = E.detectStructuredDataFormat(p.block);
              E.saveStructuredWorldInfoEntry(p.pageName, p.tagName, dataFormat);
              // 开场白示例注入（多面板各自注入；无标记兜底组用格式默认示例）
              try {
                const sampleText = p.sampleText || E.extractFirstMesSampleFromReply(text) || E.buildStructuredSampleByFormat(dataFormat);
                E.injectStructuredSampleToFirstMes(p.tagName, sampleText);
              } catch (_injErr) {
                logWarn('frontendBatch', _injErr);
              }
              saved.push(p.pageName);
            } catch (e) {
              logWarn('frontendBatch', e);
            }
          });
          return saved;
        };
}

export async function run(E) {

}
