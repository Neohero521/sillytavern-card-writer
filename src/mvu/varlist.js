import { safeObj } from '../core/errors.js';
import { _entryCommentCore } from '../worldbook/names.js';


  // ===== 变量当前状态内容规范化 =====
  // ⚠️固定格式（对齐造物工坊规范）：标签内为 {{format_message_variable::stat_data}} 宏，
  // 由 MVU 脚本在注入时展开为当前剧情末尾的变量状态快照
  export function normalizeVarListContent(content) {
    // ⚠️强制重建为固定格式（不管 AI 写了什么）；开头 `---` 对齐 MVU ZOD 指南（YAML 文档分隔符），
    //   内容纯净：仅标签 + 宏，不写额外说明文字（对齐指南 5.1）
    return '---\n<status_current_variable>\n{{format_message_variable::stat_data}}\n</status_current_variable>';
  }



  // ⚠️已删除：_getParsedInitForEntries —— 模板5为完全固定格式（不按本卡 schema 动态生成
  // JSON Patch 示例路径），解析 InitVar 的需求已随 fixVarOutputFormatPaths 一并移除

  // ===== 🧹 规范化变量输出格式/变量输出格式强调条目 content =====
  // 这两个条目的 content 是固定 YAML 模板（用户模板5/6），AI 不应修改。
  // 如果 AI 把变量实际值/配置字段混入，强制重建为标准模板。
  export function normalizeVarOutputFormatContent(comment, content) {
    const core = _entryCommentCore(String(comment || ''));   // 剥 [xxx]/<xxx> 前缀
    if (core === '变量输出格式强调') return generateVarOutputEmphasis();
    if (core === '变量输出格式') return generateVarOutputFormat();
    return content;   // 非系统条目原样返回
  }



  // ===== MVU 条目内容自动生成 =====
  // 从角色名列表自动生成 initvar YAML / 变量更新规则 / 变量输出格式 / 变量输出格式强调
  // 角色 { name, ... } 数组 → 各条目的 content 字符串

  // 【写卡预设对齐】生成 [initvar] 变量初始化 YAML（br 函数）
  // ⚠️InitVar 允许（且鼓励）写出 _/$ 开头的只读/隐藏字段作为初始占位：
  //  - _开头只读系统变量（如 _关系阶段）→ AI 可见不可更新，需初始值（指南特殊变量前缀）
  //  - $开头派生显示字段（如 $成就）→ AI 不可见，仅供脚本/EJS 使用，也需初始值
  // ⚠️模板2标准顺序：角色名在前、世界在后（变量名1: 0 / 变量名2: false / 对象变量: {} / 世界: 当前日期+当前时间）
  export function generateInitVarYaml(charNames) {
    const lines = [];
    (charNames || []).forEach(function(name) {
      lines.push(name + ':');
      lines.push('  好感度: 0');
      lines.push('  心情: 平静');
      lines.push('  物品: []');
      lines.push('  衣着:');
      lines.push('    上衣: 未知');
      lines.push('    下装: 未知');
      lines.push('  _关系阶段: 泛泛之交');
    });
    if (!charNames || charNames.indexOf('主角') < 0) {
      lines.push('主角:');
      lines.push('  好感度: 0');
      lines.push('  心情: 平静');
      lines.push('  物品: []');
      lines.push('  衣着:');
      lines.push('    上衣: 未知');
      lines.push('    下装: 未知');
      lines.push('  _关系阶段: 泛泛之交');
    }
    lines.push('世界:');
    lines.push('  日期: 2025-10-22');
    lines.push('  时间: 09:00');
    lines.push('  天气: 晴');
    lines.push('$成就:');
    lines.push('  知彼知己: false');
    lines.push('  初露锋芒: false');
    lines.push('  慷慨之举: false');
    return lines.join('\n');
  }



  // 生成变量当前状态内容（固定格式，对齐造物工坊规范）
  export function generateVarListContent() {
    // 生成变量当前状态内容（固定格式，对齐指南 5.1：开头 `---` YAML 分隔符，内容纯净仅标签+宏，无说明文字）
    return '---\n<status_current_variable>\n{{format_message_variable::stat_data}}\n</status_current_variable>';
  }



  // ⚠️已删除：generateVarSegmentedPrompt（变量分段/EJS 提示模板）——
  // 不属于用户规定的 MVU 六大标准模板（结构脚本/初始变量/更新规则/变量当前状态/输出格式/格式强调），
  // 且 EJS 分段提示属于8条工作流之外的额外条目，按规范全部移除

  // 生成变量更新规则内容（YAML 格式，对齐 MVU ZOD 指南 5.2——不用 TS interface）
  export function generateVarUpdateRule(charNames) {
    const first = (charNames && charNames[0]) || '角色';
    return [
      '---',
      '变量更新规则:',
      '  世界:',
      '    当前时间:',
      '      format: YYYY年MM月DD日 星期X HH:MM',
      '      check:',
      '        - 剧情时间推进、跨日、跨场景时更新',
      '    当前地点:',
      '      check:',
      '        - 角色移动 / 场景切换时更新',
      '    近期事务:',
      '      type: |-',
      '        {',
      '          [事务名: string]: string;',
      '        }',
      '      check:',
      '        - 记录需要完成的任务、约定、重要事件',
      '        - 完成后移除，新增时及时添加，最多保持 5~8 项',
      '    天气:',
      '      type: \'晴\' | \'多云\' | \'雨\' | \'暴雨\' | \'雪\'',
      '      check:',
      '        - 剧情明确表现天气变化时更新',
      '  ' + first + ':',
      '    好感度:',
      '      type: number',
      '      range: 0~100',
      '      check:',
      '        - 根据角色对 <user> 行为的感知与反应调整 ±(3~6)',
      '        - 仅在当前回复中角色确实察觉到时更新',
      '    心情:',
      '      check:',
      '        - 根据当前场景下角色的真实情绪更新',
      '    物品:',
      '      type: |-',
      '        string[]',
      '      check:',
      '        - 获得、消耗、遗失或转移物品时新增/删除元素',
      '    衣着:',
      '      check:',
      '        - 换装、衣物损坏、特殊场合时更新',
      '        - 描述需包含颜色、材质、款式等细节',
      '  主角:',
      '    物品栏:',
      '      type: |-',
      '        {',
      '          [物品名: string]: {',
      '            描述: string;',
      '            数量?: number;  // 默认为 1',
      '          }',
      '        }',
      '      check:',
      '        - 获取、消耗、丢弃物品时更新数量',
      '        - 数量归零后该条目不再显示',
    ].join('\n');
  }



  // 规范化变量更新规则内容（YAML 格式为准；旧 TS interface 残留保留原样，不语法包装）
  export function normalizeVarUpdateRuleContent(content) {
    if (!content || !content.trim()) return generateVarUpdateRule([]);
    let text = content.replace(/```ya?ml\s*/gi, '').replace(/```typescript\s*/gi, '')
                      .replace(/```ts\s*/gi, '').replace(/```\s*$/g, '').trim();
    // 若历史数据是旧 TS interface 格式，不做语法包装（保留原样），只在必要时补 --- 头
    if (!/^---/.test(text)) text = '---\n' + text;
    return text;
  }



  // （已删除：此处曾有第二个 normalizeInitVarContent 激进版本，因函数声明提升遮蔽上方按需规范化版本；
  //  行为已合并至上方定义——按需重建，避免无条件 round-trip 丢失注释/破坏类型）

  // 简易 YAML 序列化（仅支持 plain object/数组/标量，用于 InitVar 输出）
  export function yamlDumpSimple(obj, indent, nullAs) {
    indent = indent || 0;
    obj = safeObj(obj);
    const pad = new Array(indent + 1).join(' ');
    const lines = [];
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = obj[k];
      if (v === null || v === undefined) {
        // nullAs='null' 时输出 null 字面量（回读语义=null；默认空值会被 parseYamlSimple 回读为 {}）
        lines.push(pad + k + (nullAs === 'null' ? ': null' : ':'));
      } else if (Array.isArray(v)) {
        lines.push(pad + k + ':');
        for (let j = 0; j < v.length; j++) {
          lines.push(pad + '  - ' + yamlScalar(v[j]));
        }
      } else if (typeof v === 'object') {
        lines.push(pad + k + ':');
        lines.push(yamlDumpSimple(v, indent + 2, nullAs));
      } else {
        lines.push(pad + k + ': ' + yamlScalar(v));
      }
    }
    return lines.join('\n');
  }

export function yamlScalar(v) {
    if (typeof v === 'string') {
      // 含特殊字符则加引号
      if (/[:#\[\]{}&*!|>'"%@`]/.test(v) || v.trim() !== v || v === '') {
        return '"' + v.replace(/"/g, '\\"') + '"';
      }
      // ⚠️ 数字/布尔/null 样式的字符串必须加引号，否则回读时被 parseScalar 强转类型
      // （如 "007"→7、"true"→true、"2025"→2025，导致 zod 校验失败）
      if (/^(?:true|false|null|~|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/.test(v)) {
        return '"' + v + '"';
      }
      return v;
    }
    return String(v);
  }



  // 生成变量输出格式内容（rule 规范 + format 模板两块，5 种操作，对齐 MVU ZOD 指南 5.3 · 中文版）
  // ⚠️固定中文模板，原封不动输出（不要改字段名、不要加注释、不要替换占位符、不要动态生成路径示例）
  // ⚠️JSON 键名（op/path/value/from/to）必须保持英文（RFC6902 标准）；路径段用中文变量名
  // ★v319.1：变量块位置改为「正文末尾」（在 <StatusPlaceHolderImpl/> 之前），并补历史去重/操作语义规则
  export function generateVarOutputFormat() {
    return [
      '---',
      '变量输出格式:',
      '  rule:',
      '    - 你必须在下次回复正文的末尾同时输出「更新分析」和「实际更新命令」',
      '    - 所有变量内容只能根据 <变量更新规则> 计算并更新',
      '    - 更新命令必须遵循 JSON Patch (RFC 6902) 标准，是一个合法的 JSON 数组，仅支持以下操作：',
      '      - replace: 替换已存在路径的值（用于字符串、布尔、枚举，或设置绝对数值）',
      '      - delta: 按增减值更新已存在的数值路径（value 为变动值，不是最终值）',
      '      - insert: 向对象或数组插入新项（对象用于创建新属性；数组用 `-` 表示追加到末尾）',
      '      - remove: 删除已存在的路径',
      '      - move: 移动现有值（from → to）',
      '    - 数值增减必须用 delta；设置绝对新值必须用 replace；insert 只能用于新属性/新元素，不得用于模拟已有数值/字符串更新',
      '    - 不要更新以 `_` 开头的字段（只读变量，AI 可见不可更新，例如 `_关系阶段`）',
      '    - 不要更新以 `$` 开头的字段（派生显示字段，AI 不可见，由脚本/EJS 维护，例如 `$成就`）',
      '    - 更新前必须进行历史上下文去重：扫描先前消息中已反映变量变化的事件（如交易、获得/失去物品、金钱收支等）；若该变化已在历史中处理过，不得重复更新；仅依据本次回复中的新事件更新',
      '  format: |-',
      '    <UpdateVariable>',
      '    <Analysis>（用中文，不超过80字，按要点简写）',
      '    - ${计算经过的时间：...}',
      '    - ${是否允许剧情重大变化：是/否（特殊剧情或时间跨度较大时允许）}',
      '    - ${历史查重：列出先前消息中已反映变量变化的事件；若无则写“无”}',
      '    - ${仅依据本次回复，结合每个变量对应的 check 逐一分析；跳过历史已处理变量：...}',
      '    - ${逐项列出变化：当前值 → 新值，或 当前值 + delta → 新值；确认数值增减用 delta、绝对赋值用 replace、新键/新元素用 insert、移动用 move、删除用 remove，且不触碰 `_`/`$` 字段}',
      '    </Analysis>',
      '    <JSONPatch>',
      '    [',
      '      { "op": "replace", "path": "${/到/已存在/变量/的路径}", "value": "${新值}" },',
      '      { "op": "delta", "path": "${/到/数值/变量/的路径}", "value": "${正或负的变动值}" },',
      '      { "op": "insert", "path": "${/到/对象/的新键}", "value": "${新值}" },',
      '      { "op": "insert", "path": "${/到/数组/-}", "value": "${新值}" },',
      '      { "op": "remove", "path": "${/到/对象/的键}" },',
      '      { "op": "move", "from": "${/到/变量/的路径}", "to": "${/到/另/一/路径}" }',
      '    ]',
      '    </JSONPatch>',
      '    </UpdateVariable>'
    ].join('\n');
  }



  // 生成变量输出格式强调内容（中文版）
  // ⚠️完全固定，原封不动输出；默认关闭（enabled=false），AI不输出<UpdateVariable>时才启用
  export function generateVarOutputEmphasis() {
    return [
      '---',
      '变量输出格式强调:',
      // ★v319.1 用户要求：变量块属于「正文末尾」，不是整条回复的末尾（回复最末尾留给占位符）
      '  rule: 以下内容必须插入到正文末尾，不可省略',
      '  format: |-',
      '    <UpdateVariable>',
      '    ...',
      '    </UpdateVariable>'
    ].join('\n');
  }



  // ★v280 第7条「状态栏占位提醒」固定模板（用户实况：AI 写的内容五花八门，统一成 rule + format）
  //   注意：comment 是 <状态栏>占位符提醒，内容里的键名按用户给的「状态栏占位提醒」写。
  //   ★v319.1 用户要求：占位符必须放在整条回复的最末尾（正文 → 变量块 → 占位符）
  export function generateStatusPlaceholder() {
    // ★v319.3 用户要求：去掉「说明」段，只保留 rule + format
    return [
      '---',
      '状态栏占位提醒:',
      '  rule: 仅在当前最新一条回复的最末尾（正文与 <UpdateVariable> 变量更新块之后）单独输出一行状态栏占位符，不得省略、不得改写；同一条回复只输出一次，不要在开场白、历史回顾或非最新楼层重复输出',
      '  format: <StatusPlaceHolderImpl/>'
    ].join('\n');
  }

export function normalizeStatusPlaceholderContent(_content) {
    return generateStatusPlaceholder();
  }

