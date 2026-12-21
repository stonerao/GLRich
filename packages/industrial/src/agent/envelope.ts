import { getIndustrialAgentTool } from './tools.js';

const envelopeFields = new Set(['sceneRef', 'pageUid', 'workspace', 'process', 'args']);

export interface IndustrialAgentEnvelope {
  sceneRef?: string;
  pageUid?: string;
  workspace?: 'operations' | 'business' | 'dashboard' | 'production';
  process?: string;
  args?: Record<string, unknown>;
}

export function normalizeIndustrialAgentInput(name: string, input: Record<string, unknown>): Record<string, unknown> {
  const properties = getIndustrialAgentTool(name).parameters.properties ?? {};
  const businessFields = Object.keys(input).filter(key => key !== 'args' && key !== 'sceneRef' && key !== 'pageUid'
    && Object.prototype.hasOwnProperty.call(properties, key));
  if (Object.prototype.hasOwnProperty.call(input, 'args')) {
    const mixed = businessFields.filter(key => key !== 'workspace' && key !== 'process');
    if (mixed.length) throw new Error(`industrial_${name} 不能混合 args 与平铺参数 ${mixed.join('/')}`);
    return input;
  }
  if (!businessFields.length) return input;
  const normalized = { ...input }, args: Record<string, unknown> = {};
  for (const key of businessFields) { args[key] = input[key]; delete normalized[key]; }
  return { ...normalized, args };
}

export function validateIndustrialAgentEnvelope(name: string, input: Record<string, unknown>): asserts input is Record<string, unknown> & IndustrialAgentEnvelope {
  for (const [key, value] of Object.entries(input)) {
    if (!envelopeFields.has(key)) throw new Error(`industrial_${name} 不允许参数 ${key}`);
    if (key === 'args') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`industrial_${name}.args 参数类型无效`);
    } else if (typeof value !== 'string' || value.length > 512) throw new Error(`industrial_${name}.${key} 参数类型无效`);
  }
  if (input.workspace !== undefined && !['operations', 'business', 'dashboard', 'production'].includes(input.workspace as string)) {
    throw new Error('工业工作台只允许 operations/business/dashboard/production');
  }
}
