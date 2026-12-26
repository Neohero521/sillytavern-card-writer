import { MVU_STATUS_BAR_TEMPLATE } from './mvu-html.js';
export const MVU_STATUS_BAR_HTML = MVU_STATUS_BAR_TEMPLATE;

export const ENTRY_TEMPLATES = {
    '世界元数据': {
      constant: true,
      selective: false,
      position: 0,
      depth: 0,
      order: 240,
      prevent_recursion: true,
      exclude_recursion: false,
      delay_until_recursion: 0,
      cooldown: null,
      delay: null,
      sticky: null,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 0,
      selectiveLogic: 0,
      probability: 100,
      useProbability: false,
      group: '',
      group_weight: 100
    },
    '状态栏': {
      constant: false,
      selective: true,
      position: 2,
      depth: 2,
      order: 35,
      sticky: null,
      cooldown: null,
      delay: null,
      prevent_recursion: false,
      exclude_recursion: false,
      delay_until_recursion: 0,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 3,
      selectiveLogic: 0,
      probability: 100,
      useProbability: true,
      group: '',
      group_weight: 100
    },
    '统一输出格式': {
      constant: true,
      selective: false,
      position: 0,
      depth: 1,
      order: 85,
      prevent_recursion: true,
      exclude_recursion: false,
      delay_until_recursion: 0,
      cooldown: null,
      delay: null,
      sticky: null,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 0,
      selectiveLogic: 0,
      probability: 100,
      useProbability: false,
      group: '',
      group_weight: 100
    },
    '角色边界': {
      constant: true,
      selective: false,
      position: 0,
      depth: 2,
      order: 80,
      prevent_recursion: true,
      exclude_recursion: false,
      delay_until_recursion: 0,
      cooldown: null,
      delay: null,
      sticky: null,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 0,
      selectiveLogic: 0,
      probability: 100,
      useProbability: false,
      group: '',
      group_weight: 100
    },
    '禁止项': {
      constant: true,
      selective: false,
      position: 0,
      depth: 3,
      order: 70,
      prevent_recursion: true,
      exclude_recursion: true,
      delay_until_recursion: 0,
      cooldown: null,
      delay: null,
      sticky: null,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 0,
      selectiveLogic: 0,
      probability: 100,
      useProbability: false,
      group: '',
      group_weight: 100
    },
    '自定义条目': {
      constant: false,
      selective: true,
      position: 1,
      depth: 4,
      order: 55,
      cooldown: null,
      delay: null,
      sticky: null,
      prevent_recursion: false,
      exclude_recursion: false,
      delay_until_recursion: 0,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 5,
      selectiveLogic: 0,
      probability: 100,
      useProbability: true,
      group: '',
      group_weight: 100
    },
    '[InitVar]初始变量': {
      constant: true,
      selective: false,
      position: 0,
      order: 100,
      insertion_order: 100,
      prevent_recursion: true,
      exclude_recursion: false,
      delay_until_recursion: 0,
      cooldown: null,
      delay: null,
      sticky: null,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 0,
      selectiveLogic: 0,
      probability: 100,
      useProbability: false,
      group: '',
      group_weight: 100,
      enabled: false
    },
    '变量列表': {
      constant: true,
      selective: false,
      position: 4,
      depth: 1,
      order: 200,
      prevent_recursion: true,
      exclude_recursion: false,
      delay_until_recursion: 0,
      cooldown: null,
      delay: null,
      sticky: null,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 0,
      selectiveLogic: 0,
      probability: 100,
      useProbability: false,
      group: '',
      group_weight: 100
    },
    '变量更新规则': {
      constant: true,
      selective: false,
      position: 4,
      depth: 0,
      order: 200,
      prevent_recursion: true,
      exclude_recursion: false,
      delay_until_recursion: 0,
      cooldown: null,
      delay: null,
      sticky: null,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 0,
      selectiveLogic: 0,
      probability: 100,
      useProbability: false,
      group: '',
      group_weight: 100
    },
    '变量输出格式': {
      constant: true,
      selective: false,
      position: 4,
      depth: 0,
      order: 200,
      prevent_recursion: true,
      exclude_recursion: false,
      delay_until_recursion: 0,
      cooldown: null,
      delay: null,
      sticky: null,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 0,
      selectiveLogic: 0,
      probability: 100,
      useProbability: false,
      group: '',
      group_weight: 100
    },
    '变量输出格式强调': {
      constant: true,
      selective: false,
      position: 4,
      depth: 0,
      order: 200,
      prevent_recursion: true,
      exclude_recursion: false,
      delay_until_recursion: 0,
      cooldown: null,
      delay: null,
      sticky: null,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 0,
      selectiveLogic: 0,
      probability: 100,
      useProbability: false,
      group: '',
      group_weight: 100,
      enabled: false
    },
    '状态变量输出': {
      constant: false,
      selective: true,
      position: 2,
      depth: 2,
      order: 45,
      sticky: null,
      cooldown: null,
      delay: null,
      prevent_recursion: false,
      exclude_recursion: false,
      delay_until_recursion: 0,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 3,
      selectiveLogic: 0,
      probability: 100,
      useProbability: true,
      group: '',
      group_weight: 100,
      secondary_keys: []
    },
    // ★第7条专用模板（修复：<状态栏>占位符提醒 若命中通用「状态栏」模板会变触发式 constant=false，
    //   蓝灯(常驻)丢失、关键字/权重错乱。专用模板 constant=true + position=4 depth=0 order=200，
    //   与 MVU ZOD 指南第7条 D0 及最初版生成效果一致）
    '<状态栏>占位符提醒': {
      constant: true,
      selective: false,
      position: 4,
      depth: 0,
      order: 250, // ★用户要求"蓝灯常驻、权重弄高一点"：高于其他 MVU 条目（200），保证提醒权重优先
      enabled: true,
      sticky: null,
      cooldown: null,
      delay: null,
      prevent_recursion: false,
      exclude_recursion: false,
      delay_until_recursion: 0,
      use_regex: true,
      match_whole_words: null,
      scan_depth: 3,
      selectiveLogic: 0,
      probability: 100,
      useProbability: true,
      group: '',
      group_weight: 100,
      keys: ['StatusPlaceHolderImpl', '状态栏', '占位符提醒'],
      secondary_keys: []
    }
  };



  // ===== 权重等级映射（用于权重可视化预览） =====
  // 依据 ST 优先级链推导：position 主导大区，order 大区内定排序，depth 越小越强
  export function _inferWeightLevel(e) {
    const ext = (e && e.extensions) || {};
    const pos = ext.position !== undefined ? ext.position : 4;
    const ord = e.insertion_order !== undefined ? e.insertion_order :
                (ext.order !== undefined ? ext.order : 100);
    const depth = ext.depth !== undefined ? ext.depth : 4;
    const posBase = { 0: 20, 1: 40, 2: 55, 3: 65, 5: 45, 6: 50, 7: 60 }[pos];
    let score;
    if (pos === 4) {
      const depthScore = Math.max(0, 80 - depth * 8);
      score = 40 + depthScore * 0.7 + Math.min(30, ord / 10);
    } else if (posBase !== undefined) {
      score = posBase + Math.min(35, ord / 10);
    } else {
      score = 40 + Math.min(35, ord / 10);
    }
    if (e.constant) score += 8;
    if (ext.ignore_budget) score += 15;
    if ((ext.useProbability || ext.useProbability === undefined) && ext.probability < 100) {
      score -= 10;
    }
    // ⚠️E1：不再返回裸 hex，改用 CSS 变量 + 显式 bg/border（避免 'var(...)' + '20' 拼接非法）
    if (score >= 95) return { level: '最高', color: 'var(--w-level-max)',   bg: 'var(--w-level-max-bg)',   border: 'var(--w-level-max-border)',   desc: 'ignoreBudget 强制保留 / AN 底部强约束' };
    if (score >= 80) return { level: '极高', color: 'var(--w-level-max2)',  bg: 'var(--w-level-max2-bg)',  border: 'var(--w-level-max2-border)',  desc: 'AN 区 / @D depth≤1 / order≥200' };
    if (score >= 65) return { level: '高',   color: 'var(--w-level-high)',  bg: 'var(--w-level-high-bg)',  border: 'var(--w-level-high-border)',  desc: 'AN 区中部 / @D depth≤3 / order≥150' };
    if (score >= 50) return { level: '中高', color: 'var(--w-level-high)',  bg: 'var(--w-level-high-bg)',  border: 'var(--w-level-high-border)',  desc: '角色定义后 / @D depth≤4' };
    if (score >= 38) return { level: '中',   color: 'var(--w-level-mid)',   bg: 'var(--w-level-mid-bg)',   border: 'var(--w-level-mid-border)',   desc: '常规触发条目 / 示例区' };
    if (score >= 25) return { level: '中低', color: 'var(--w-level-midlow)',bg: 'var(--w-level-midlow-bg)',border: 'var(--w-level-midlow-border)',desc: '角色定义之前 / order 偏小' };
    if (score >= 12) return { level: '低',   color: 'var(--w-level-low)',   bg: 'var(--w-level-low-bg)',   border: 'var(--w-level-low-border)',   desc: '角色定义之前 / order 极小的常驻' };
    return { level: '极低', color: 'var(--w-level-min)', bg: 'var(--w-level-min-bg)', border: 'var(--w-level-min-border)', desc: '底层打底条目 / 常驻弱影响' };
  }

export const WEIGHT_LEVELS = {
    '世界元数据': {
      level: '极低',
      color: 'var(--w-level-min)', bg: 'var(--w-level-min-bg)', border: 'var(--w-level-min-border)',
      desc: 'position=0 常驻，底层背景'
    },
    '状态栏': {
      level: '极高',
      color: 'var(--w-level-max2)', bg: 'var(--w-level-max2-bg)', border: 'var(--w-level-max2-border)',
      desc: 'position=2 depth=2 sticky粘性'
    },
    '统一输出格式': {
      level: '极低',
      color: 'var(--w-level-min)', bg: 'var(--w-level-min-bg)', border: 'var(--w-level-min-border)',
      desc: 'position=0 常驻'
    },
    '角色边界': {
      level: '极低',
      color: 'var(--w-level-min)', bg: 'var(--w-level-min-bg)', border: 'var(--w-level-min-border)',
      desc: 'position=0 常驻'
    },
    '禁止项': {
      level: '极低',
      color: 'var(--w-level-min)', bg: 'var(--w-level-min-bg)', border: 'var(--w-level-min-border)',
      desc: 'position=0 常驻，禁止规则'
    },
    '自定义条目': {
      level: '中',
      color: 'var(--w-level-mid)', bg: 'var(--w-level-mid-bg)', border: 'var(--w-level-mid-border)',
      desc: '用户自定义'
    },
    '[InitVar]初始变量': {
      level: '极低',
      color: 'var(--w-level-min)', bg: 'var(--w-level-min-bg)', border: 'var(--w-level-min-border)',
      desc: '第2条 | position=0(before_character_definition) insertion_order=100 常驻(enabled=false)，MVU变量初始化YAML'
    },
    '变量列表': {
      level: '极低',
      color: 'var(--w-level-min)', bg: 'var(--w-level-min-bg)', border: 'var(--w-level-min-border)',
      desc: '第4条 | position=4(at_depth d=1) order=200 常驻，注入当前变量状态给LLM'
    },
    '[mvu_update]变量更新规则': {
      level: '低',
      color: 'var(--w-level-low)', bg: 'var(--w-level-low-bg)', border: 'var(--w-level-low-border)',
      desc: '第3条 | position=4(at_depth d=0) 常驻，依据schema生成check/type/range'
    },
    '[mvu_update]变量输出格式': {
      level: '低',
      color: 'var(--w-level-low)', bg: 'var(--w-level-low-bg)', border: 'var(--w-level-low-border)',
      desc: '第5条 | position=4(at_depth d=0) 常驻，固定中文格式定义<UpdateVariable>输出格式'
    },
    '[mvu_update]变量输出格式强调': {
      level: '低',
      color: 'var(--w-level-low)', bg: 'var(--w-level-low-bg)', border: 'var(--w-level-low-border)',
      desc: '第6条 | position=4(at_depth d=0) 默认enabled=false，AI不输出<UpdateVariable>时启用'
    },
    '<状态栏>占位符提醒': {
      level: '高',
      color: 'var(--w-level-high)', bg: 'var(--w-level-high-bg)', border: 'var(--w-level-high-border)',
      desc: '第7条 | position=4(at_depth d=0) 常驻，提醒AI输出<StatusPlaceHolderImpl/>'
    },
    '状态变量输出': {
      level: '中',
      color: 'var(--w-level-mid)', bg: 'var(--w-level-mid-bg)', border: 'var(--w-level-mid-border)',
      desc: 'position=2 触发，输出当前变量状态给LLM'
    }
  };

