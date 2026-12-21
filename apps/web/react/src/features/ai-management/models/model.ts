export type ModelProtocol = 'openai' | 'anthropic';
export type Modality = 'text' | 'image' | 'video';
export interface ModelConfig {
    id: string; protocol: ModelProtocol; displayName: string; baseUrl: string; apiKey?: string;
    defaultModel: string; advancedModel: string; fastModel: string; enabled: boolean; modalities?: Modality[];
    temperature: number; maxTokens: number; timeoutMs: number; contextTokens?: number;
    inputTokenEstimator?: 'utf8-bytes' | 'utf8-half-bytes'; inputReserveTokens?: number; imageTokenEstimate?: number;
    apiKeyConfigured?: boolean; apiKeyMask?: string;
}
export interface ModelList { models: ModelConfig[]; activeModelId: string | null }
export interface VerifyResult { ok: boolean; code?: string; message: string; latencyMs: number; protocol: ModelProtocol; model: string; usedDraftApiKey: boolean }
export const protocolOptions = [{ value: 'openai', label: 'OpenAI 兼容' }, { value: 'anthropic', label: 'Anthropic' }];
export const modalityOptions: { value: Modality; label: string }[] = [{ value: 'text', label: '文本' }, { value: 'image', label: '图片' }, { value: 'video', label: '视频' }];
export function blankModel(): ModelConfig { return { id: '', protocol: 'openai', displayName: '', baseUrl: '', defaultModel: '', advancedModel: '', fastModel: '', temperature: 0.7, maxTokens: 2000, contextTokens: 32768, inputTokenEstimator: 'utf8-bytes', inputReserveTokens: 1024, imageTokenEstimate: 4096, timeoutMs: 60000, enabled: true, modalities: ['text'], apiKey: '' }; }
export const modelId = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
export function suggestedId(value: string, models: ModelConfig[]) { const base = modelId(value) || 'model'; let id = base, n = 2; while (models.some(item => item.id === id)) id = base + '-' + n++; return id; }
export function cleanEntry(model: ModelConfig): ModelConfig {
    const id = modelId(model.id), main = model.defaultModel.trim();
    return { id, protocol: model.protocol, displayName: model.displayName.trim() || id, baseUrl: model.baseUrl.trim(), defaultModel: main, advancedModel: model.advancedModel.trim() || main, fastModel: model.fastModel.trim() || main, temperature: model.temperature, maxTokens: model.maxTokens, contextTokens: model.contextTokens ?? 32768, inputTokenEstimator: model.inputTokenEstimator || 'utf8-bytes', inputReserveTokens: model.inputReserveTokens ?? 1024, imageTokenEstimate: model.imageTokenEstimate ?? 4096, timeoutMs: model.timeoutMs, enabled: model.enabled, modalities: model.modalities?.length ? [...model.modalities] : ['text'], ...(model.apiKey?.trim() ? { apiKey: model.apiKey.trim() } : {}) };
}
export function editableList(remote: ModelList): ModelList { return { models: remote.models.map(item => ({ ...blankModel(), ...item, apiKey: '' })), activeModelId: remote.activeModelId }; }
export function modelPayload(config: ModelList): ModelList { return { models: config.models.map(cleanEntry), activeModelId: config.activeModelId }; }
export function removeModel(config: ModelList, id: string): ModelList { const models = config.models.filter(item => item.id !== id); return { models, activeModelId: config.activeModelId === id ? (models.find(item => item.enabled) || models[0])?.id || null : config.activeModelId }; }
export function commitModel(config: ModelList, draft: ModelConfig, originalId: string | null): ModelList {
    const entry = cleanEntry(draft), original = config.models.find(item => item.id === originalId), model = { ...entry, ...(originalId === entry.id && original ? { apiKeyConfigured: original.apiKeyConfigured, apiKeyMask: original.apiKeyMask } : {}) };
    return { models: original ? config.models.map(item => item.id === originalId ? model : item) : [...config.models, model], activeModelId: config.activeModelId === originalId || !config.activeModelId ? entry.id : config.activeModelId };
}
export function verifyTitle(result: VerifyResult) { return result.ok ? '连接可用' : ({ AI_KEY_INVALID: 'API Key 无效', AI_MODEL_NOT_FOUND: '模型不存在', AI_ENDPOINT_UNREACHABLE: '端点不可达', AI_NOT_CONFIGURED: '尚未配置 API Key' }[result.code || ''] || '验证失败'); }
