import { logWarn } from '../core/toast.js';
import { stripStatDataRoot } from './initvar.js';
import { parseYamlSimple } from '../prompts/build.js';
export function normalizeTupleValues(obj) {
    if (Array.isArray(obj)) {
      if (obj.length >= 1) return normalizeTupleValues(obj[0]);
      return null;
    }
    if (obj && typeof obj === 'object') {
      const result = {};
      Object.keys(obj).forEach(function(k) {
        const v = normalizeTupleValues(obj[k]);
        if (v !== null && v !== undefined) result[k] = v;
      });
      return result;
    }
    return obj;
  }

export function parseInitVar(text) {
    if (!text || !text.trim()) return null;
    const cleaned = (text || '').replace(/```ya?ml\s*/gi, '').replace(/```json\s*/gi, '').replace(/```\s*$/g, '').trim();
    if (cleaned.charAt(0) === '{') {
      try {
        const jsonObj = JSON.parse(cleaned);
        return normalizeTupleValues(stripStatDataRoot(jsonObj));
      } catch (e) { logWarn("parseInitVar", e); }
    }
    const parsed = parseYamlSimple(text);
    return stripStatDataRoot(parsed);
  }

