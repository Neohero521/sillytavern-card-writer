import { logWarn } from '../core/toast.js';
import { generateInitVarYaml, yamlDumpSimple } from './varlist.js';
import { parseInitVar } from './yaml.js';


  // ⚠️防御性过滤：剥离 AI 误写的 stat_data 根键（MVU 底层会自动挂载到 stat_data，再写一层会套娃）
  // 同时过滤 _/$ 开头的只读派生字段（由 zod prefault/transform 生成，不应出现在初始变量中）
  // 剥离 AI 误写的 stat_data 根键，但保留 `_` 和 `$` 字段（初始变量允许只读/派生字段占位）
  export function stripStatDataRoot(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
    const keys = Object.keys(obj);
    // 若顶层只有一个键且为 stat_data，则下钻一层
    if (keys.length === 1 && keys[0] === 'stat_data') {
      const inner = obj.stat_data;
      if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
        return stripStatDataRoot(inner);
      }
    }
    // 递归剥离 stat_data 根键，但不再过滤 _/$ 开头字段
    const result = {};
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = obj[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        result[k] = stripStatDataRoot(v);
      } else {
        result[k] = v;
      }
    }
    return result;
  }



  // 规范化 InitVar 条目内容：剥离 AI 误写的 stat_data 根键
  // MVU 底层自动挂载到 stat_data，InitVar 中再写一层会导致套娃
  // ⚠️ 按需规范化：仅当检测到 stat_data 根键 / 代码围栏 / JSON 格式时才重建 YAML，
  // 其余情况原样返回（避免无条件 round-trip 丢失注释、破坏字符串类型）
  // 注：本文件曾有第二个同名激进版本（无条件重建）因函数声明提升将其遮蔽，已删除合并至此
  // ★v317.4 初始值中性化：递归把 InitVar 叶子值改成中性默认（数字=0，其余=null；保留键结构与嵌套）
  export function neutralizeInitVarValues(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(function(v) { return neutralizeInitVarValues(v); });
    const out = {};
    Object.keys(obj).forEach(function(k) {
      const v = obj[k];
      if (v === null || v === undefined) out[k] = null;
      else if (typeof v === 'object') out[k] = neutralizeInitVarValues(v);
      else if (typeof v === 'number') out[k] = 0;
      else out[k] = null;
    });
    return out;
  }


  // ★v317.4 新建 [InitVar] 时强制初始值中性化（AI 编造具体剧情数值 → 数字0/其他null）
  export function neutralizeInitVarContent(content) {
    if (!content || !content.trim()) return content;
    const parsed = parseInitVar(content);
    if (!parsed || typeof parsed !== 'object') return content;
    const neu = neutralizeInitVarValues(parsed);
    try {
      const y = yamlDumpSimple(neu, 0, 'null');   // null 输出字面量，回读语义=null（非空对象）
      return (y && y.trim()) ? y : content;
    } catch (e) { logWarn("neutralizeInitVarContent", e); return content; }
  }

export function normalizeInitVarContent(content) {
    if (!content || !content.trim()) return generateInitVarYaml([]);
    const text = content.replace(/```ya?ml\s*/gi, '').replace(/```json\s*/gi, '').replace(/```\s*$/g, '').trim();
    const parsed = parseInitVar(text);
    if (!parsed || typeof parsed !== 'object') return text;
    // 检测是否真的需要重建：
    const trimmed = text.replace(/^---\s*\n/, '');
    const hasStatDataRoot = /^stat_data\s*:/.test(trimmed);
    const hadFence = /```/.test(content);
    const wasJson = trimmed.charAt(0) === '{';
    if (hasStatDataRoot || hadFence || wasJson) {
      // ⚠️_/$ 开头字段（只读/派生）已允许出现在初始变量中，不再作为重建触发条件
      // stripStatDataRoot 已在 parseInitVar 内调用，此处再保险调一次
      return yamlDumpSimple(stripStatDataRoot(parsed));
    }
    return content;
  }



  // ★v319.5 修复 zod 可空字段：AI 常写 `z.string().prefault(null)`——string 不接受 null，
  //   开局 MVU 初始化会报「期望 string，实际接收 空值(null)」。落盘前统一补 .nullable()。
  // ★v319.12 变量结构脚本「可运行化」：AI 常写 import { z } from 'zod'、
  //   缺少 mvu_zod 的 registerMvuSchema 导入、裸调 registerMvuSchema(Schema) ——
  //   在模块脚本里裸 import zod 会直接加载失败，schema 根本没注册（变量系统形同虚设）。
  // ★v319.17 判定「这是不是 MVU 变量结构脚本」——用于去重/复用，避免生成两份变量结构
  export function _isMvuSchemaScript(s) {
    try {
      if (!s) return false;
      const name = String(s.name || '');
      const c = String(s.content || '');
      if (s.id === 'mvu-schema') return true;
      if (/变量结构|mvu[-_ ]?zod[-_ ]?schema/i.test(name)) return true;
      return /registerMvuSchema\s*\(/.test(c) && /(export\s+const\s+Schema\b|z\.object\s*\()/.test(c);
    } catch (_e) { return false; }
  }


  // ★v319.17 只保留一份变量结构脚本：按「id=mvu-schema > 名称含变量结构 > 含 mvu_zod > 内容更长」打分留一份，其余删除
  export function _dedupeMvuSchemaScripts(list) {
    try {
      if (!Array.isArray(list)) return 0;
      const idxs = [];
      for (let i = 0; i < list.length; i++) { if (_isMvuSchemaScript(list[i])) idxs.push(i); }
      if (idxs.length <= 1) {
        if (idxs.length === 1) { const only = list[idxs[0]]; only.id = 'mvu-schema'; only.name = '变量结构'; }
        return 0;
      }
      const score = function(s) { return (s.id === 'mvu-schema' ? 100 : 0) + (/变量结构/.test(String(s.name || '')) ? 50 : 0) + (/mvu_zod/.test(String(s.content || '')) ? 20 : 0) + Math.min(10, Math.floor(String(s.content || '').length / 1000)); };
      let best = idxs[0];
      for (let k = 1; k < idxs.length; k++) { if (score(list[idxs[k]]) > score(list[best])) best = idxs[k]; }
      const keep = list[best];
      let removed = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i] !== keep && _isMvuSchemaScript(list[i])) { list.splice(i, 1); removed++; }
      }
      keep.id = 'mvu-schema';
      keep.name = '变量结构';
      return removed;
    } catch (_e) { return 0; }
  }

export function _findMvuSchemaScriptIndex(list) {
    try {
      if (!Array.isArray(list)) return -1;
      for (let i = 0; i < list.length; i++) { if (_isMvuSchemaScript(list[i])) return i; }
    } catch (_e) {}
    return -1;
  }

export function _fixSchemaHeaderFooter(s) {
    let out = String(s || '');
    // 1) 剥 markdown 围栏
    out = out.replace(/^\s*```[a-z]*\s*\r?\n([\s\S]*?)\r?\n```\s*$/i, '$1');
    // 2) 剥 import { z } from 'zod'（z 在酒馆助手 iframe 里是全局，裸 import 会崩）
    out = out.replace(/^\s*import\s*\{[^}]*\bz\b[^}]*\}\s*from\s*['"][^'"]*['"];?[ \t]*$/gm, '');
    // 3) 没有 mvu_zod 导入 → 补标准头
    if (!/mvu_zod\.js/.test(out)) {
      const _head = "import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js';";
      out = _head + '\n\n' + out.replace(/^\s+/, '');
    }
    // 4) 裸调用 registerMvuSchema(Schema) → 包进 $(() => ...)（保证注册时机）
    if (!/\$\(\s*\(\s*\)\s*=>\s*\{[\s\S]*?registerMvuSchema/.test(out)) {
      out = out.replace(/^\s*registerMvuSchema\s*\(\s*Schema\s*\)\s*;?[ \t]*$/m, '$(() => { registerMvuSchema(Schema); });');
    }
    // 5) 压缩多余空行
    out = out.replace(/\n{3,}/g, '\n\n');
    return out.trim() + '\n';
  }

export function normalizeMvuSchemaSource(src) {
    let out = _fixSchemaHeaderFooter(src);
    try {
      // 对象字面量后直接接 null 默认值：'}).prefault(null)' -> '}).nullable().prefault(null)'（逐链扫描会因含 } 跳过）
      out = out.replace(/\}\s*\)\s*\.prefault\(\s*null\s*\)/g, '}).nullable().prefault(null)');
      let _from = 0;
      let _guard = 0;
      while (_from < out.length && _guard++ < 800) {
        const _rest = out.slice(_from);
        const _m = /\.prefault\s*\(\s*null\s*\)/.exec(_rest);
        if (!_m) break;
        const _idx = _from + _m.index;
        const _before = out.slice(0, _idx);
        const _cs = _before.lastIndexOf('z.');
        let _insert = false;
        if (_cs >= 0) {
          const _chain = out.slice(_cs, _idx);
          // 只处理单条 zod 链（允许换行/空白，但不能跨语句或跨字段）
          if (/^z\.[A-Za-z_$]/.test(_chain) && _chain.length < 240 && _chain.indexOf(';') < 0 &&
            !/\.nullable\s*\(/.test(_chain) && _chain.indexOf('}') < 0) {
            _insert = true;
          }
        }
        if (_insert) {
          out = out.slice(0, _idx) + '.nullable()' + out.slice(_idx);
          _from = _idx + 11 + _m[0].length;
        } else {
          _from = _idx + _m[0].length;
        }
      }
    } catch (_nzErr) {}
    return out;
  }

export function generateMvuSchemaScript(initVarContent) {
    // ⚠️对齐用户规范（zod 4 + lodash 默认可用，不需要 import
    // 1. HEADER 只 import registerMvuSchema（z 和 _ 运行期全局可用，不要 import）
    // 2. FOOTER 补 registerMvuSchema(Schema) 注册
    // 3. transform 用 _.clamp（_ 默认可用
    const HEADER = "import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js';\n\nexport const Schema = z.object({";

    function escapeKey(key) {
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) || /^[\u4e00-\u9fff\w]+$/.test(key)) {
        return key;
      }
      return "'" + String(key).replace(/'/g, "\\'") + "'";
    }

    // 生成值的 zod 表达式
    // ⚠️核心原则（对齐 MVU_ZOD 指南）：schema 只定义「类型 + 结构」，不承载具体值。
    //   - 数值/字符串/布尔：只给基础类型，不 prefault 具体值（具体值由 [InitVar] 提供）
    //   - 空对象：z.record(...).prefault({})（指南推荐：JSON Patch remove 后可重建）
    //   - 非空对象：z.object({...})，不加 prefault 具体值
    //   - 数组：z.array(子类型)，不加 prefault
    //   - 不加任何自动约束（如 0~100 clamp）——指南明确 "only impose these restrictions when Explorer requests it"
    function genValueZod(key, val) {
      // ★v319.5 null 默认值必须配 .nullable()，否则开局报「期望 string，实际接收 null」
      if (val === null || val === undefined) return 'z.string().nullable().prefault(null)';
      if (typeof val === 'boolean') return 'z.boolean()';
      if (typeof val === 'number') return 'z.coerce.number()';
      if (typeof val === 'string') return 'z.string()';
      if (Array.isArray(val)) {
        let itemType = 'z.string()';
        if (val.length > 0) {
          if (typeof val[0] === 'number') itemType = 'z.coerce.number()';
          else if (typeof val[0] === 'boolean') itemType = 'z.boolean()';
          else if (val[0] && typeof val[0] === 'object' && !Array.isArray(val[0])) {
            itemType = 'z.object({\n' + genObjectLines(val[0], 4) + '\n    })';
          }
        }
        return 'z.array(' + itemType + ')';
      }
      return 'z.string()';
    }

    // 递归生成对象字段的 zod 代码行
    // ⚠️对齐指南：仅当对象**自身**需要 prefault 时（用户明确要求 / 需要 remove 后可重建），
    //   才使用 .prefault(...)，且此时其所有子字段也必须 prefault（保证幂等 + 结构一致）。
    //   从 [InitVar] 反推 schema 时默认不添加 prefault。
    function genObjectLines(obj, indent) {
      const padStr = new Array(indent + 1).join(' ');
      let lines = [];
      const keys = Object.keys(obj);
      keys.forEach(function(key, i) {
        const val = obj[key];
        const comma = i < keys.length - 1 ? ',' : '';
        if (val !== null && val !== undefined && typeof val === 'object' && !Array.isArray(val)) {
          if (Object.keys(val).length === 0) {
            // 空对象 → 动态键 record + prefault({})（指南推荐：可被 JSON Patch remove 后重建）
            lines.push(padStr + escapeKey(key) + ": z.record(z.string(), z.string()).prefault({})" + comma);
          } else {
            // 非空对象 → 只生成 z.object({...})，不加 prefault（让 [InitVar] 承载具体值）
            lines.push(padStr + escapeKey(key) + ': z.object({');
            lines = lines.concat(genObjectLines(val, indent + 2));
            lines.push(padStr + '})' + comma);
          }
        } else {
          lines.push(padStr + escapeKey(key) + ': ' + genValueZod(key, val) + comma);
        }
      });
      return lines;
    }

    let parsed = parseInitVar(initVarContent);
    if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).length === 0) {
      // 兜底骨架：只提供字段名，不带具体值（值由 [InitVar] 提供）
      parsed = {
        '世界': {
          '当前日期': '',
          '当前时间': ''
        }
      };
    }

    const bodyLines = genObjectLines(parsed, 2);
    const bodyStr = bodyLines.join('\n');
    // FOOTER：固定 $(() => { registerMvuSchema(Schema); })
    const FOOTER = "});\n\n$(() => {\n  registerMvuSchema(Schema);\n});";
    return HEADER + '\n' + bodyStr + '\n' + FOOTER;
  }

