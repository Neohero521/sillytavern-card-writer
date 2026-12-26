


  // ===== Agent Loop 步数上限（防失控）=====
  // 硬上限 50，软上限 12；按计划长度动态取 min(50, max(12, steps*4))
  export const AGENT_LOOP_MAX_STEPS_HARD = 50;

export const AGENT_LOOP_MAX_STEPS_SOFT = 12;

export const AGENT_LOOP_MAX_STEPS = AGENT_LOOP_MAX_STEPS_HARD;

 // 兼容旧引用（parseAgentPlan 截断用）
  export function _computeStepLimit(plan) {
    if (!plan || !plan.steps || !plan.steps.length) return AGENT_LOOP_MAX_STEPS_SOFT;
    return Math.min(AGENT_LOOP_MAX_STEPS_HARD,
                    Math.max(AGENT_LOOP_MAX_STEPS_SOFT, plan.steps.length * 4));
  }



  // ★v194.3 实体名卫生检查：防"常驻""写清两室一厅布局"这类属性词/动词短语被当成条目名——
  //   实测（chatlog 03:43）：垃圾名进 names 断言 → 条目永远"判缺" → 3连败自动跳过风暴 → 计划报废
  export const _NAME_STOPWORDS = /^(?:常驻|触发|触发型|条目|角色|NPC|人物|设定|世界观|状态栏|界面|脚本|变量|开场白|总纲|性格|外观|背景|正文|内容|描述|说明|可选|轻量|主力|默认|全部|其余|其他|新建|新增|修改|补充|完善|清单|总览|概览)$/;

export const _NAME_VERB_PREFIX = /^(?:写|画|做|列|补|改|串|带|每|新增|生成|创建|添加|完善|描述|说明|列出|包含|回改|重写|扩写|拆分|标出|设置|勾选|启用|关闭|输出|格式|结构)/;

export function _looksLikeEntityName(x) {
    const t = String(x || '').trim();
    if (!t || t.length < 2 || t.length > 10) return false;
    if (_NAME_STOPWORDS.test(t)) return false;
    if (_NAME_VERB_PREFIX.test(t)) return false;
    return true;
  }



  // ★v194 复合步骤拆分（豆包工作模式"原子粒度"）：一步一产物，每步独立过门禁——
  //   "生成白娅、林月、苏晚" 拆成 3 步（≥2 项即拆；单名不拆）。物理消除复合步骤的糊弄空间。
  //   ★复查修复：两遍法 + dependsOn 索引重映射——拆分移动后续步骤索引，原索引依赖会指向错误
  //   目标（"步骤3依赖步骤2"在步骤1拆成3片后指到碎片上）；重映射规则：依赖 d → d 的最后一个
  //   碎片的新索引（全部碎片完成才算前置完成），后续索引整体右移。
  export function _splitStepIfCompound(steps) {
    const _SPLIT_VERBS = ['生成', '新增', '添加', '创建', '写', '补全', '补充', '完善', '加'];
    const VERB = '(?:' + _SPLIT_VERBS.join('|') + ')';
    // —— pass 1：每个原步骤的碎片列表（拆分 或 [原步骤]）——
    const piecesPer = [];
    for (let si = 0; si < steps.length; si++) {
      const s = steps[si];
      if (!s || !s.desc) { piecesPer.push([s]); continue; }
      const d = String(s.desc);
      let names = null, verb = '', tail = '';
      // ★v194.3 实测回退（灾难修复）：只拆「显式引号名单」（生成「白娅、林月、苏晚」）。
      //   实测聊天记录证明自由文本/括号/连词拆分是灾难源——步骤"新增条目【公寓格局】（常驻，写清两室
      //   一厅布局、门帘窗位置、走光合理性锚点）"被旧 m4 拆成「常驻」「写清两室一厅布局」等 4 个垃圾
      //   "名字"→ names 断言要求条目叫这些名字 → AI 写出正确条目反而 3 连败自动跳过 ×3 → 计划报废。
      //   复合步骤保持整步执行：AI 一次回复输出全部条目（用户要的效果），count/names 断言对整步照样校验。
      const m3 = d.match(new RegExp('^' + VERB + '\\s*[「『]([\\u4e00-\\u9fa5A-Za-z0-9_]{2,8}?(?:\\s*[、\\/]\\s*[\\u4e00-\\u9fa5A-Za-z0-9_]{2,8}?){1,})[」』]'));
      if (m3) {
        // ★修复：verb 剥掉尾随开引号——"生成「白娅…」"的 slice 会带上「→ 碎片名变"生成「「白娅」」"
        verb = d.slice(0, d.indexOf(m3[1])).replace(/[「『"'\s]+$/, '');
        names = m3[1].split(/\s*[、\/]\s*/);   // 引号内只认顿号/斜杠（逗号=从句分隔，不是名单）
      }
      // 名单卫生检查：全部名字必须像实体名（非属性词/动词短语），任何一个不过关 → 整步不拆（保守）
      if (names && names.length >= 2 && !names.every(function(n) { return _looksLikeEntityName(n); })) {
        names = null;
      }
      // ★尾缀保留：拆分时保留名单之后的限定语（"补充「白娅」的背景设定"而非丢失限定语）
      if (names && names.length >= 2) {
        const _lastNm = names[names.length - 1];
        const _lastPos = d.indexOf(_lastNm);
        if (_lastPos >= 0) {
          tail = d.slice(_lastPos + _lastNm.length).replace(/^[）)」』"'\s]+/, '');
        }
        const pieces = [];
        names.filter(Boolean).forEach(function(n, i) {
          pieces.push({ desc: (verb || '生成') + '「' + n + '」' + tail + (i === 0 ? '（原复合步骤已拆分为' + names.length + '小步）' : ''), done: false, dependsOn: [], _splitFrom: d });
        });
        piecesPer.push(pieces);
      } else {
        piecesPer.push([s]);
      }
    }
    // —— pass 2：原步骤 i 的首个碎片新索引 ——
    const startIdx = [];
    let _cur = 0;
    piecesPer.forEach(function(ps) { startIdx.push(_cur); _cur += ps.length; });
    // —— pass 3：组装 + 依赖重映射（依赖 d → startIdx[d] + 碎片数-1 = d 最后一片的新索引）——
    const out = [];
    const _lastPieceOf = function(dep) {
      return (dep >= 0 && dep < steps.length) ? (startIdx[dep] + piecesPer[dep].length - 1) : dep;
    };
    steps.forEach(function(s, i) {
      const ps = piecesPer[i];
      const isSplit = ps.length > 1;
      if (!isSplit) {
        if (s && s.dependsOn && s.dependsOn.length) {
          s.dependsOn = s.dependsOn.map(_lastPieceOf);
        }
        out.push(s);
      } else {
        ps.forEach(function(p) {
          // 碎片继承原步骤的前置依赖（重映射后）——每个碎片都需要该前置完成
          if (s && s.dependsOn && s.dependsOn.length) {
            p.dependsOn = s.dependsOn.map(_lastPieceOf);
          }
          out.push(p);
        });
      }
    });
    return out;
  }

