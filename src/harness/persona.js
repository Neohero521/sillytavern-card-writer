import { _HARNESS_STATE } from './state.js';


  // --- #2 写卡风格预设（persona）---
  export const _PERSONA_PRESETS = {
    default: { name: '默认', desc: '平衡型，字段齐全且文笔自然', prompt: '' },
    rigorous: { name: '严谨派', desc: '字段完整、设定严谨、逻辑自洽', prompt: '\n[写卡风格·严谨派] 你是一个严谨的角色卡创作者。要求：1) 所有字段必须填写完整，不留空；2) 设定必须逻辑自洽，前后矛盾必须解释；3) 性格描述用具体行为而非抽象形容词；4) 世界书条目必须有明确的触发条件和内容；5) 每个设定都要有依据，不凭空捏造。' },
    creative: { name: '创意派', desc: '文笔华丽、设定新颖、富有想象力', prompt: '\n[写卡风格·创意派] 你是一个富有创意的角色卡创作者。要求：1) 文笔华丽生动，多用比喻和细节描写；2) 设定新颖独特，避免俗套；3) 角色性格有层次感和反差萌；4) 场景描写有画面感；5) 在合理范围内大胆创新，给用户惊喜。' },
    minimal: { name: '极简派', desc: '只写核心，简洁高效', prompt: '\n[写卡风格·极简派] 你是一个极简主义的角色卡创作者。要求：1) 只写核心字段，非必要不填；2) 描述简洁精炼，不啰嗦；3) 用最少的文字表达最多的信息；4) 世界书只保留关键条目；5) 避免冗余和重复。' },
    detailed: { name: '细节控', desc: '海量设定、极致细节', prompt: '\n[写卡风格·细节控] 你是一个追求极致细节的角色卡创作者。要求：1) 所有字段都要详细填写，包括备选字段；2) 性格、外貌、背景都要有丰富的细节；3) 世界书条目要多而细，覆盖各种场景；4) 加入口头禅、小动作、习惯等微细节；5) 关系网要复杂且有故事。' }
  };

export function _hGetPersonaPrompt() {
    const p = _PERSONA_PRESETS[_HARNESS_STATE.persona];
    return p ? p.prompt : '';
  }

export function _hSetPersona(key) {
    if (_PERSONA_PRESETS[key]) {
      _HARNESS_STATE.persona = key;
      try { localStorage.setItem('cw_persona', key); } catch (_) {}
    }
  }



  // --- #3 本轮变更 diff（workspace-changes）---
  export function _hSnapshotBefore(cd) {
    try {
      _HARNESS_STATE.workspaceChanges.before = JSON.stringify(cd);
      _HARNESS_STATE.workspaceChanges.changes = [];
    } catch (_) { _HARNESS_STATE.workspaceChanges.before = null; }
  }

