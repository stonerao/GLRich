import { requestData } from '../../../api/client';
import type { GeneratedRule, ManagementConfig, RulesConfig, RuleTarget, RuleTestResult } from './types';
export const fetchManagement = (signal?: AbortSignal) => requestData<ManagementConfig>('/ai/management', { signal });
export const saveRules = (data: RulesConfig) => requestData<ManagementConfig>('/ai/management', { method: 'POST', data });
export const testRules = (prompt: string, config: RulesConfig) => requestData<RuleTestResult>('/ai/management/test', { method: 'POST', data: { prompt, config } });
export const generateRule = (targetType: RuleTarget, prompt: string, config: RulesConfig, image?: { dataUrl: string; name: string }) => requestData<GeneratedRule>('/ai/management/generate-item', { method: 'POST', timeout: 180000, data: { targetType, prompt, config, ...(image ? { imageDataUrl: image.dataUrl, imageName: image.name } : {}) } });
