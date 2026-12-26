import { _cwAutoContOn } from './bridge.js';
import { CwAI } from './cwai.js';
import { CW_PREFER_RAW_KEY, _cwEffectiveMaxTokens, _cwLsWrite } from './model.js';
import { classifyError } from '../core/errors.js';
import { logWarn } from '../core/toast.js';


  // ============================================================================
  // SECTION 6.5  ★IDE式截断检测与自动续写引擎（像真实IDE/solo agent写大文件）★
  // ----------------------------------------------------------------------------
  // 痛点：大型脚本/正则/HTML 超过模型单次输出上限被截断时——
  //   旧逻辑：未闭合的 ::: 操作块被 parseOpBlocks 整块丢弃、未闭合的 ``` 围栏被提取器丢弃
  //           → 大型代码"凭空消失"，用户只能"重新生成"（还可能再被截断）。
  // 新逻辑（像真实 IDE 的编码智能体）：
  //   ① detectTruncation     —— 结构化检测输出是否被截断（未闭合操作块/未闭合代码围栏）
  //   ② autoContinueTruncatedOutput —— 检测到截断 → 自动向 AI 发"从断点续写"请求 →
  //                                       stitchContinuation 拼接 → 循环直至闭合（最多8段）
  //   ③ salvageUnclosedBlocks —— 续写后仍未闭合 → 自动闭合兜底，保住已生成部分
  //   ④ _robustFindCodeSegment —— 行级编辑三级降级匹配（剥行号前缀/空白归一化），
  //                               失败写入 _scriptEditFailures 反馈给下轮 AI 修正
  // ============================================================================
  export const IDE_CONTINUE_MAX_ROUNDS = 8;

export const IDE_CONTINUE_TOTAL_CHARS = 60000;

   // ★v315.1 续写总增量预算（服务端每段被砍到固定长度时，靠多段累计拼完）  // 自动续写段数上限（每段≈一次完整模型输出，足够写完超大型脚本）
  export const IDE_CONT_TAIL_LINES = 30;

    // 续写时回显给 AI 的"已输出尾部"行数（断点锚）

  // ===== 截断检测：返回 { type: 'opblock'|'fence', tail } 或 null =====
  // type=opblock：最后一个 ::: 行是操作块开头（upsert/update/...）且其后没有任何闭合:::
  // type=fence  ：独立围栏行（```开头）计数为奇数（有围栏没闭合）
  export function detectTruncation(text) {
    if (!text || typeof text !== 'string') return null;
    const t = String(text).replace(/\r\n/g, '\n').trimEnd();
    if (t.length < 200) return null; // 太短的回复谈不上"大型代码被截断"
    const lines = t.split('\n');
    // ★3.1.15：先算「每一行是否处于围栏内部」——用来排除假阳性：
    //   ① 正文里讲「用 ::: upsert script: 开头」这种说明文字；② 代码块里的 ::: 示例。
    //   旧版只数 ::: 行，会把这类正常回复判成截断 → 白跑一轮续写 + 一条"输出被截断"红字提示
    //   （用户实况：经常显示截断，脚本版从来没有）。
    const _inFence = [];
    let _fenceOpen = false;
    for (let i = 0; i < lines.length; i++) {
      if (/^[ \t]*```/.test(lines[i])) { _inFence[i] = true; _fenceOpen = !_fenceOpen; }
      else _inFence[i] = _fenceOpen;
    }
    // ① 未闭合 ::: 操作块（最后一个 ::: 行是块开头，且它不在代码围栏里）
    let lastOpenerIdx = -1, lastColonIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^[ \t]*:::/.test(lines[i])) {
        lastColonIdx = i;
        if (/^[ \t]*:::\s*(upsert|update|delete|set|rename)\s+\S/.test(lines[i])) lastOpenerIdx = i;
      }
    }
    if (lastColonIdx >= 0 && lastColonIdx === lastOpenerIdx && !_inFence[lastOpenerIdx]) {
      const body = lines.slice(lastOpenerIdx + 1).join('\n');
      if (body.trim().length >= 20 || lines.length - lastOpenerIdx > 2) {
        return { type: 'opblock', opener: lines[lastOpenerIdx], tail: t.split('\n').slice(-IDE_CONT_TAIL_LINES).join('\n') };
      }
    }
    // ② 未闭合代码围栏：扫到最后仍然"在围栏里"才算
    if (_fenceOpen) {
      return { type: 'fence', tail: t.split('\n').slice(-IDE_CONT_TAIL_LINES).join('\n') };
    }
    // ③ 未闭合的变量/标签块（MVU 的 <UpdateVariable>、<JSONPatch>、状态栏占位等）
    // ★3.1.27（Arua 实况：一写备用开场白就跳"变量/标签块未闭合"并反复续写失败）：
    //   a) 标签扫描必须排除代码围栏内部——```html 示例里的 <StatusPlaceHolderImpl/> 不是截断；
    //   b) 自闭合标签（<StatusPlaceHolderImpl/> 是开场白/MVU 的标准写法，保存时还会自动补）
    //      天然闭合，不能按"有开标签、无闭标签"误判；
    //   c) 新增酒馆宏 {{...}} 断在中间的检测（开场白宏密集，旧版只认 XML 标签，宏截断无信号）。
    const _scanLines = lines.map(function(l, i) { return _inFence[i] ? '' : l; });
    const _scan = _scanLines.join('\n');
    const _scanNoSelfClose = _scan.replace(/<([A-Za-z][\w:.-]*)\b[^>]*?\/>/g, '');
    const _tagPairs = [
      ['<UpdateVariable', '</UpdateVariable>'],
      ['<JSONPatch', '</JSONPatch>'],
      ['<Analysis', '</Analysis>'],
      ['<StatusPlaceHolderImpl', '</StatusPlaceHolderImpl'],
      ['<status_current_variable', '</status_current_variable>']
    ];
    for (let i = 0; i < _tagPairs.length; i++) {
      // ★3.1.15：计数法（open>close）会把"正文里顺口提一句 <UpdateVariable>"判成截断，
      //   改成位置法：只有"最后一次出现的开标签晚于最后一次闭标签"才算真没闭合。
      const _lo = _scanNoSelfClose.lastIndexOf(_tagPairs[i][0]);
      if (_lo < 0) continue;
      const _lc = _scanNoSelfClose.lastIndexOf(_tagPairs[i][1]);
      if (_lo > _lc) {
        return { type: 'tag', closeTag: _tagPairs[i][1], opener: _tagPairs[i][0], tail: t.split('\n').slice(-IDE_CONT_TAIL_LINES).join('\n') };
      }
    }
    // ④ 未闭合酒馆宏 {{...}}：最后一个 {{ 晚于最后一个 }} 即断在宏内部（围栏内已被掩码排除）
    const _macroLo = _scan.lastIndexOf('{{');
    const _macroCl = _scan.lastIndexOf('}}');
    if (_macroLo >= 0 && _macroLo > _macroCl) {
      return { type: 'macro', tail: t.split('\n').slice(-IDE_CONT_TAIL_LINES).join('\n') };
    }
    return null;
  }



  // ===== 兜底打捞：为仍未闭合的围栏/操作块追加闭合符，保住已生成部分 =====
  export function salvageUnclosedBlocks(text) {
    let t = String(text || '');
    for (let i = 0; i < 4; i++) {
      const trunc = detectTruncation(t);
      if (!trunc) break;
      if (trunc.type === 'wire') break;   // ★v315 纯长度截断：没有可补的闭合符，交给续写处理
      if (trunc.type === 'tag') {
        // ★v310：标签类按"配对闭合"补上正确结尾（补 ::: 会把变量块彻底弄坏）
        t = t + '\n' + (trunc.closeTag || '');
      } else if (trunc.type === 'macro') {
        // ★3.1.27：断在 {{宏}} 中间 → 补 }} 闭合，保住已生成的宏文本
        t = t + '}}';
      } else {
        t = t + (trunc.type === 'fence' ? '\n```\n' : '\n:::\n');
      }
    }
    return t;
  }



  // ===== ★v3.1.39 尖括号开标签补全：AI 偶发把 <Analysis 写成漏结尾 '>'（在下一个 < 前 / 文末补 >）=====
  // 用户明确规则：
  //   ① 前提是文本里有 '<'，没有则原样返回（避免给普通文本误加 '>'）；
  //   ② 仅对「标签形态」的 '<' 生效：可选 '/' 后紧跟字母起始的标签名（<Tag / </Tag），
  //      像 'a < b'、'< 1'、'<=' 这类非标签 '<' 不进入标签态；
  //   ③ 标签态中遇到下一个标签形态 '<' 时，先在它前面补 '>'（闭合前一个漏写的开尖括号）；
  //      全文扫描结束仍处于标签态，则在末尾补 '>'；
  //   ④ 代码区域整体保护、不做补全：``` 代码围栏、行首 ':::' 操作块（块内 script/regex JS）、
  //      行内反引号代码；代码区跨越时保留外层标签态（代码块不是标签边界）。
  // 注意：这里补的是「开标签自身的结尾 '>'」，不是补 '</Tag>' 闭合标签；配对闭合标签仍由
  //       detectTruncation / salvageUnclosedBlocks 负责。
  export function _cwCloseUnclosedAngleTags(text) {
    if (text == null) return '';
    const s = String(text);
    if (s.indexOf('<') < 0) return s; // 前提：有 '<' 才处理
    const n = s.length;
    let out = '';
    let i = 0;
    let mode = 'normal'; // normal | fence | opblock | inline
    let inTag = false;    // 仅 normal：已见标签形态 '<' 但尚未遇到 '>'
    const atLineStart = function (idx) {
      let j = idx;
      while (j > 0 && (s[j - 1] === ' ' || s[j - 1] === '\t')) j--;
      return j === 0 || s[j - 1] === '\n';
    };
    while (i < n) {
      const ch = s[i];
      // —— 代码围栏：原样输出，直到行首闭合 ``` ——
      if (mode === 'fence') {
        out += ch; i++;
        if (ch === '\n') {
          let k = i;
          while (k < n && (s[k] === ' ' || s[k] === '\t')) k++;
          if (k < n && s[k] === '`' && s[k + 1] === '`' && s[k + 2] === '`') {
            let le = s.indexOf('\n', k);
            if (le < 0) le = n;
            out += s.slice(i, le);
            i = le;
            mode = 'normal';
          }
        }
        continue;
      }
      // —— ::: 操作块：原样输出，直到行首闭合 ::: ——
      if (mode === 'opblock') {
        out += ch; i++;
        if (ch === '\n') {
          let k = i;
          while (k < n && (s[k] === ' ' || s[k] === '\t')) k++;
          if (k < n && s[k] === ':' && s[k + 1] === ':' && s[k + 2] === ':') {
            let le = s.indexOf('\n', k);
            if (le < 0) le = n;
            out += s.slice(i, le);
            i = le;
            mode = 'normal';
          }
        }
        continue;
      }
      // —— 行内代码：原样输出，遇到反引号或换行退出 ——
      if (mode === 'inline') {
        out += ch; i++;
        if (ch === '`' || ch === '\n') mode = 'normal';
        continue;
      }
      // —— normal：反引号 → 围栏 / 行内代码 ——
      if (ch === '`') {
        let k = i, bt = 0;
        while (k < n && s[k] === '`') { bt++; k++; }
        if (atLineStart(i) && bt >= 3) {
          mode = 'fence';
          out += s.slice(i, k);
          i = k;
        } else {
          mode = 'inline';
          out += ch; i++;
        }
        continue;
      }
      // —— normal：行首 ::: 动作头 → 操作块 ——
      if (ch === ':' && atLineStart(i)) {
        const le = s.indexOf('\n', i);
        const line = s.slice(i, le < 0 ? n : le);
        if (/^[ \t]*:::\s*(?:upsert|update|delete|set|rename)\s+\S/i.test(line)) {
          mode = 'opblock';
          out += line;
          i = le < 0 ? n : le;
          continue;
        }
      }
      // —— normal：标签形态 '<' ——
      if (ch === '<') {
        let k = i + 1;
        if (k < n && s[k] === '/') k++;
        if (k < n && /[A-Za-z]/.test(s[k])) {
          if (inTag) out += '>'; // 前一个标签漏了 '>'，在下一个 '<' 前补上
          inTag = true;
          out += ch; i++;
          continue;
        }
        out += ch; i++; // 非标签形态（a < b、<=、<1）原样
        continue;
      }
      // —— normal：'>' 结束当前标签态 ——
      if (ch === '>') {
        inTag = false;
        out += ch; i++;
        continue;
      }
      out += ch; i++;
    }
    if (inTag) out += '>'; // 全文结束仍未闭合 → 文末补 '>'
    return out;
  }



  // ===== ★v3.1.40 MVU 开场白标签检测 =====
  // MVU 卡的开场白（first_mes / alternate_greetings）必须含 <UpdateVariable> 开局初始化块与
  // <StatusPlaceHolderImpl/> 占位符；空开场白（按需未生成）跳过。仅检测 + 告警，不自动编造
  // <UpdateVariable> YAML（非法 initvar 会导致 MVU 开局解析失败），StatusPlaceHolder 由装配层兜底追加。
  export function _cwCheckMvuOpeningTags(firstMes, altGreetings, hasMvu) {
    const missing = [];
    if (!hasMvu) return missing;
    const checkOne = function (label, text) {
      const s = String(text == null ? '' : text);
      if (!s.trim()) return; // 开场白按需生成：空开场白不检查
      if (s.indexOf('<UpdateVariable') < 0) {
        missing.push(label + ' 缺少 <UpdateVariable> 开局初始化块（<initvar> 或 <JSONPatch>）');
      }
      if (s.indexOf('<StatusPlaceHolderImpl') < 0) {
        missing.push(label + ' 缺少 <StatusPlaceHolderImpl/> 状态栏占位符');
      }
    };
    checkOne('开场白1(first_mes)', firstMes);
    const alts = Array.isArray(altGreetings) ? altGreetings : [];
    for (let i = 0; i < alts.length; i++) {
      checkOne('备用开场白' + (i + 1), alts[i]);
    }
    return missing;
  }



  // ===== 续写拼接：把续写内容无损接到截断文本后面（去重复围栏行/行重叠/半行重叠）=====
  export function stitchContinuation(prev, next) {
    let base = String(prev || '').replace(/\r\n/g, '\n');
    let add = String(next || '').replace(/\r\n/g, '\n');
    if (!add.trim()) return base;
    let aLines = add.split('\n');
    // ① 前导围栏去重：上文截断在未闭合围栏内、续写又以围栏行开头 → 去掉重复围栏行
    {
      let firstNonEmpty = 0;
      while (firstNonEmpty < aLines.length && aLines[firstNonEmpty].trim() === '') firstNonEmpty++;
      if (firstNonEmpty < aLines.length) {
        let fenceCnt = 0;
        base.split('\n').forEach(function(l) { if (/^[ \t]*```/.test(l)) fenceCnt++; });
        if (fenceCnt % 2 === 1 && /^[ \t]*```[a-zA-Z0-9_-]*\s*$/.test(aLines[firstNonEmpty])) {
          aLines.splice(firstNonEmpty, 1);
          add = aLines.join('\n');
        }
      }
    }
    // ② 整行重叠剥离：续写开头重复了上文结尾的若干行（模型常见的"接缝重复"）→ 去重
    {
      const bLines = base.split('\n');
      aLines = add.split('\n');
      for (let k = Math.min(15, bLines.length, aLines.length); k > 0; k--) {
        const tail = bLines.slice(bLines.length - k).join('\n');
        const head = aLines.slice(0, k).join('\n');
        if (tail.trim() !== '' && tail === head) { aLines = aLines.slice(k); break; }
      }
      add = aLines.join('\n');
    }
    // ③ 半行重叠剥离：上文最后一行被截在行中间、续写重传了整行 → 用续写行替换上文残行
    {
      const bLines = base.split('\n');
      aLines = add.split('\n');
      if (bLines.length > 0 && aLines.length > 0) {
        const bl = bLines[bLines.length - 1].trimEnd();
        const al = aLines[0];
        if (bl && bl.length >= 8 && al.length > bl.length && al.indexOf(bl) === 0) {
          bLines[bLines.length - 1] = al;
          aLines.shift();
          base = bLines.join('\n');
          add = aLines.join('\n');
        }
      }
    }
    if (!add.trim()) return base;
    return base + (add.startsWith('\n') ? '' : '\n') + add;
  }



  // ===== 续写提示词：自包含（generate 每次调用独立），只带断点锚 =====
  export function buildContinuationPrompt(prevText, trunc) {
    const tail = (trunc && trunc.tail) || String(prevText || '').split('\n').slice(-IDE_CONT_TAIL_LINES).join('\n');
    // ★3.1.27：按断点类型给精确续写规则——旧版统一提示"输出被截断"，
    //   模型在 ::: set alternate_greetings 块内常重发块头/重复开场白，导致拼接后仍未闭合、反复续写失败。
    let _typeHint = '';
    if (trunc && trunc.type === 'opblock') {
      _typeHint = '【断点类型：::: 操作块未闭合】\n' +
        '断点位于操作块「' + String(trunc.opener || '').slice(0, 120) + '」内部。\n' +
        '· 禁止重发该操作块的开头行（::: set/upsert/update ...），第一个字符直接续写块内正文；\n' +
        '· 若为 ::: set alternate_greetings：直接续写当前这条备选开场白正文；多条开场白之间用单独一行 `---分割---` 分隔，全部写完后另起一行输出单独的 `:::` 收尾；\n' +
        '· 若为 ::: set first_mes：直接续写开场白正文，最后单独一行 `:::` 收尾；\n' +
        '· 若为 ::: upsert script:/regex:：续写剩余代码/正则，最后单独一行 `:::` 收尾。\n\n';
    } else if (trunc && trunc.type === 'tag') {
      _typeHint = '【断点类型：XML 风格标签未闭合】\n断点位于 ' + (trunc.closeTag || '对应闭合标签') + ' 内部，续写内容后必须补上对应的闭合标签（单独成行或紧跟结尾均可）。\n\n';
    } else if (trunc && trunc.type === 'macro') {
      _typeHint = '【断点类型：酒馆宏未闭合】\n断点位于 {{...}} 宏内部：补全宏名与参数并以 }} 收尾，不要重写已输出的宏开头。\n\n';
    } else if (trunc && trunc.type === 'fence') {
      _typeHint = '【断点类型：代码围栏未闭合】\n续写剩余代码后，用单独一行 ``` 闭合围栏。\n\n';
    }
    return '⚠️【系统检测：你的上一次输出在长度上限处被截断了】\n\n' +
      '你刚才正在为「我的写卡器」（SillyTavern角色卡生成器）输出内容，输出被截断了。' +
      '已输出部分的最后 ' + IDE_CONT_TAIL_LINES + ' 行如下（供你定位断点；若行首带"数字: "行号前缀，那不是代码的一部分）：\n\n' +
      '──────── 已输出部分的末尾 ────────\n' +
      tail + '\n' +
      '──────── 断点（下一行从这里继续）────────\n\n' +
      _typeHint +
      '【续写铁律】\n' +
      '1. 直接输出剩余内容：第一个字符起就是续写本体，从断点的下一行继续写。\n' +
      '2. 禁止任何解释/道歉/开场白（如"好的，继续"），禁止重复上面已输出的任何一行。\n' +
      '3. 保持与已输出部分完全一致的代码风格、缩进、命名。\n' +
      '4. 写完后按原协议正常收尾：代码围栏用单独一行 ``` 闭合；:::操作块用单独一行 ::: 闭合；XML 标签与 {{宏}} 必须成对闭合。\n' +
      '5. 若你改为重新输出 `::: upsert script:同名` 操作块，块内第一行必须写 `_action: append`（已有部分已保存，只追加剩余代码，不要重抄已输出的部分）。\n' +
      '6. 若断点在 `::: set alternate_greetings` 块内，续写的是开场白正文本身：不要重新输出 `::: set alternate_greetings` 开头，不要重复已写过的开场白，只从断点继续。\n';
  }



  // ===== 自动续写主循环：检测截断 → 续写 → 拼接 → 直至闭合 =====
  // opts（全部可选）：{
  //   clean: 回调（清洗续写回复，传 cleanAIReply）,
  //   isAborted: 回调（用户请求中止时返回 true）,
  //   onProgress: 回调（进度提示文案）
  // }
  // 返回 { text: 拼接完整后的全文, info: { rounds: 续写了几段, salvaged: 是否兜底闭合 } }
  // ★v315 抓包得到的"真截断"信号：服务端把 max_tokens 悄悄压小后，响应会以 finish_reason="length" 结束。
  //   这比语法判据（未闭合围栏/标签）可靠得多——状态栏这类纯文本不会留下任何"未闭合"痕迹，
  //   以前的续写根本不会触发，用户看到的就是"输出到 4092 就没了"。
  export function _cwWireTruncated(maxAgeMs) {
    try {
      const r = window.__cwWireLast;
      if (!r || String(r.finish || '') !== 'length') return false;
      if (maxAgeMs && (Date.now() - Number(r.at || 0)) > maxAgeMs) return false;
      return true;
    } catch (_wtrErr) { return false; }
  }


  // ★v315.1 只认"本轮这次请求"的 finish_reason：旧版用 30 分钟全局窗口，
  //   上一轮生成的 length 会在半小时内把后面每一轮都误判成截断（续写停不下来 / 该停的时候不停）。
  export function _cwWireTruncatedSince(sinceAt) {
    try {
      const r = window.__cwWireLast;
      if (!r || String(r.finish || '') !== 'length') return false;
      if (sinceAt && Number(r.at || 0) < Number(sinceAt)) return false;
      return true;
    } catch (_wtsErr) { return false; }
  }

export async function autoContinueTruncatedOutput(text, opts) {
    opts = opts || {};
    const info = { rounds: 0, salvaged: false, providerCap: 0 };
    let cur = String(text || '');
    // ★3.1.15：尊重「自动续写」开关（生成设置里可关）。关掉时一律秒返回，绝不发续写请求。
    if (!_cwAutoContOn()) { info.disabled = true; return { text: cur, info: info }; }
    const _addLens = [];   // ★v311 每段新增字符数：判「服务端是不是偷偷砍到某个固定长度」
    const _capNow = _cwEffectiveMaxTokens();
    let _reqStart = Number(opts.sinceAt || 0);
    for (let round = 1; round <= IDE_CONTINUE_MAX_ROUNDS; round++) {
      if (opts.isAborted && opts.isAborted()) break;
      // ★v315 语法判据 + 服务端 finish_reason 双保险：后者能抓住"纯文本半截"这种语法上看不出截断的情况。
      // ★v315.1 窗口改为"本轮请求之后"（_reqStart），不再用全局 30 分钟。
      const _wireCut = _cwWireTruncatedSince(_reqStart);
      const trunc = detectTruncation(cur) || (_wireCut ? { type: 'wire', tail: cur.split('\n').slice(-IDE_CONT_TAIL_LINES).join('\n') } : null);
      if (!trunc) return { text: cur, info: info };
      // ★3.1.15：把每次"判定为截断"的证据留档（最近 12 条），便于事后核对是真截断还是误判
      try {
        const _lg = (window.__cwTruncLog = window.__cwTruncLog || []);
        _lg.push({
          at: Date.now(), round: round, type: trunc.type || '', chars: cur.length,
          wire: !!_wireCut, finish: (window.__cwWireLast || {}).finish || '',
          maxTokens: (window.__cwWireLast || {}).maxTokens,
          tail: String(cur).slice(-140)
        });
        if (_lg.length > 12) _lg.splice(0, _lg.length - 12);
      } catch (_tlErr) {}
      if (opts.onProgress) {
        try {
          opts.onProgress('检测到输出被截断（' + (trunc.type === 'fence' ? '代码围栏未闭合' : trunc.type === 'tag' ? '变量/标签块未闭合' : trunc.type === 'wire' ? '服务端达到输出上限（finish_reason=length）' : '操作块未闭合') +
            '），IDE式自动续写第 ' + round + '/' + IDE_CONTINUE_MAX_ROUNDS + ' 段…');
        } catch (_) {}
      }
      let cont;
      _reqStart = Date.now();   // ★v315.1 本段请求的起点：finish_reason 只看这一段的
      // ★3.1.13：续写与主轮共用「流式传输」开关（szxq_stream_mode）——
      //   原实现恒走 CwAI.call 非流式，在只有流式才保活的通道（如 gg 站 124s 非流式上限、
      //   假流式后缀模型）会让续写那枪被掐断，而主轮明明正常。
      //   现在：开关开 → 先走 CwAI.stream（handlers 全空、不接管界面，正文只取返回值）；
      //   开关关 → 仍然 CwAI.call。流式拿不到正文（含流式不可用/内部已回退失败）时，
      //   再用一次非流式补取，保证「续写」这件事本身不因为选了流式而更容易失败。
      const _contPrompt = buildContinuationPrompt(cur, trunc);
      const _contStreamOn = (function() {
        try { return (typeof getStreamMode === 'function') ? (getStreamMode() !== 'off') : true; } catch (_gsmErr) { return true; }
      })();
      let _streamErr = null;
      try {
        let _contDiag = { at: Date.now(), round: round, stream: false, streamed: false, fallback: '' };
        if (_contStreamOn && typeof CwAI.stream === 'function') {
          _contDiag.stream = true;
          let _sr = null;
          try {
            // ★v310 同语义：续写只补"断点后那几行"，不需要再拼一遍插件注入（省 token、避免被注入内容带偏）
            _sr = await CwAI.stream(_contPrompt, { noPlugins: true });
          } catch (_cStreamErr) {
            _streamErr = _cStreamErr;
            logWarn('ideContinue.stream', _cStreamErr);
          }
          cont = _sr && _sr.text ? String(_sr.text) : '';
          _contDiag.streamed = !!(_sr && _sr.streamed);
          if (!cont.trim() && !(opts.isAborted && opts.isAborted())) {
            // ★3.1.27：流式失败若已被归类为上游故障（502/503/连接重置/配额），不再用非流式补枪——
            //   同一中转站大概率同样失败，连开两枪只会让用户看到"第4/8段一直写失败"并多耗额度；
            //   直接记录结构化错误并跳出，由调用方提示"上游暂不可用、内容已保留、恢复后回复继续"。
            const _clsS = _streamErr ? (function() { try { return classifyError(_streamErr); } catch (_ce) { return null; } })() : null;
            if (_clsS && (_clsS.code === 'upstream-down' || _clsS.code === 'ai-quota')) {
              info.upstreamError = {
                code: _clsS.code, title: _clsS.title, message: _clsS.message,
                detail: _clsS.detail || String((_streamErr && _streamErr.message) || _streamErr)
              };
              _contDiag.fallback = 'skipped-upstream';
              try { window.__cwContinueReq = _contDiag; } catch (_ccdErr) {}
              break;
            }
            _contDiag.fallback = 'callAI';
            cont = await CwAI.call(_contPrompt, { noPlugins: true });
          }
        } else {
          cont = await CwAI.call(_contPrompt, { noPlugins: true });
        }
        try { window.__cwContinueReq = _contDiag; } catch (_ccdErr) {}
      } catch (e) {
        logWarn('ideContinue.callAI', e);
        // ★3.1.27：上游故障/配额 → 记录结构化错误再停止（旧逻辑静默 break，调用方只看到"没写完"，
        //   用户无法区分"模型输出截断"还是"中转站挂了"，误以为写卡器在开场白上反复出错）
        try {
          const _clsE = classifyError(e);
          if (_clsE && (_clsE.code === 'upstream-down' || _clsE.code === 'ai-quota')) {
            info.upstreamError = {
              code: _clsE.code, title: _clsE.title, message: _clsE.message,
              detail: _clsE.detail || String((e && e.message) || e)
            };
          }
        } catch (_ce2) {}
        break; // 续写调用失败（超时/后端异常）→ 带着已有内容走兜底
      }
      if (opts.isAborted && opts.isAborted()) break;
      cont = opts.clean ? String(opts.clean(cont) || '') : String(cont || '');
      if (!cont || !cont.trim()) break; // 空续写 → 停止
      // 模型口头声明"已输出完"而非续写代码 → 停止（不拼接污染代码）
      if (!/[;{}()=<>\/[\]:]|:::|```/.test(cont) && cont.length < 300) break;
      const stitched = stitchContinuation(cur, cont);
      const _added = stitched.length - cur.length;
      if (_added <= 5) break; // 停滞保护：几乎没新增内容
      cur = stitched;
      info.rounds = round;
      _addLens.push(_added);
      // ★v311 固定长度砍断识别（用户实况：设了 16384 却每段只给 ~4096）——
      //   连续两段新增长度几乎相同且明显短于设定上限 → 判定服务端把上限压到了这个值。
      //   继续续写只会一轮轮撞同一个墙（多花额度、接缝处语义漂移），所以直接停下并如实上报。
      if (_addLens.length >= 2) {
        const _a1 = _addLens[_addLens.length - 1], _a2 = _addLens[_addLens.length - 2];
        const _near = Math.abs(_a1 - _a2) <= Math.max(80, Math.round(Math.max(_a1, _a2) * 0.05));
        if (_near && _a1 > 1200 && _a2 > 1200) {
          // ★v315.1 连续两段新增长度几乎一样 = 服务端把单次输出砍在固定长度。
          //   旧版在这里直接停手，结果是"写一半就没了 + 提示未续写完整"（用户实况）。
          //   现在：如实记录实测值，但**继续续写**（每段虽然短，拼起来仍然能写完），
          //   只在总增量超过预算时才停，避免无限烧额度。
          info.providerCapChars = Math.round((_a1 + _a2) / 2);
          try { _cwLsWrite(CW_PREFER_RAW_KEY, '1'); } catch (_prErr) {}
          if ((cur.length - String(text || '').length) > IDE_CONTINUE_TOTAL_CHARS) break;
          continue;
        }
      }
    }
    // 循环结束仍未闭合 → 兜底闭合（保住已生成部分，避免整块被 parseOpBlocks 丢弃）
    if (detectTruncation(cur)) {
      cur = salvageUnclosedBlocks(cur);
      info.salvaged = true;
    }
    info.interrupted = !!info.upstreamError;   // ★3.1.27：供调用方区分"写完/兜底闭合/上游中断"
    return { text: cur, info: info };
  }

