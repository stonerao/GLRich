import { industrialAgentTools } from './catalog.js';
export { industrialAgentTools } from './catalog.js';

function freezeCatalog(value: unknown): void {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
    for (const child of Object.values(value)) freezeCatalog(child);
    Object.freeze(value);
}
freezeCatalog(industrialAgentTools);

export interface IndustrialParameterSchema {
  type: string;
  properties?: Record<string, IndustrialParameterSchema>;
  items?: IndustrialParameterSchema;
  required?: readonly string[];
  enum?: readonly unknown[];
  additionalProperties?: boolean;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  pattern?: string;
  description?: string;
}
export interface IndustrialAgentTool {
  name: string;
  domain: string;
  description: string;
  parameters: IndustrialParameterSchema;
}

export function getIndustrialAgentTool(name: string) {
  const tool = industrialAgentTools.find(item => item.name === name);
  if (!tool) throw new Error(`未注册的工业运行工具: ${name}`);
  return tool;
}

export function validateIndustrialAgentArguments(name: string, value: unknown): asserts value is Record<string, unknown> {
  const visit = (schema: IndustrialParameterSchema, input: unknown, path: string): void => {
    if (schema.enum && !schema.enum.includes(input)) throw new Error(`${path} 不在允许选项中`);
    if (schema.type === 'object') {
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error(`${path} 必须是对象`);
      const record = input as Record<string, unknown>;
      for (const key of schema.required || []) if (record[key] === undefined) throw new Error(`${path} 缺少 ${key}`);
      for (const [key, child] of Object.entries(record)) {
        const field = schema.properties && Object.prototype.hasOwnProperty.call(schema.properties, key) ? schema.properties[key] : undefined;
        if (!field) throw new Error(`${path} 不允许参数 ${key}`);
        visit(field, child, `${path}.${key}`);
      }
    } else if (schema.type === 'array') {
      if (!Array.isArray(input) || input.length < (schema.minItems || 0) || input.length > (schema.maxItems ?? 100)) throw new Error(`${path} 数组长度无效`);
      for (const child of input) visit(schema.items!, child, path);
    } else if (schema.type === 'string') {
      if (typeof input !== 'string' || input.trim().length < (schema.minLength || 0) || input.length > (schema.maxLength ?? 500) || (schema.pattern && !new RegExp(schema.pattern).test(input))) throw new Error(`${path} 文本格式无效`);
    } else if (schema.type === 'number' || schema.type === 'integer') {
      if (typeof input !== 'number' || !Number.isFinite(input) || (schema.type === 'integer' && !Number.isInteger(input)) || input < (schema.minimum ?? -Infinity) || input > (schema.maximum ?? Infinity)) throw new Error(`${path} 数值无效`);
    } else if (schema.type === 'boolean' && typeof input !== 'boolean') throw new Error(`${path} 必须是布尔值`);
  };
  visit(getIndustrialAgentTool(name).parameters, value, name);
}
