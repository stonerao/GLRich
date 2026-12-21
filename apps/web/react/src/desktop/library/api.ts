import { requestData } from '../../api/client';
import { extensionRequest } from '../extensions/api';

export type Protocol = 'openai' | 'anthropic';
export interface Model {
    id: string; name: string; model: string; enabled: boolean; context: number; maxTokens: number; vision: boolean; tools: boolean;
}
export interface Provider {
    id: string; name: string; protocol: Protocol; baseUrl: string; timeout: number; configured: boolean; enabled: boolean; models: Model[];
}
export interface Skill {
    id: string; name: string; description: string; module: string; enabled: boolean; source: string; version: string; digest?: string;
    versions?: { digest: string; version: string; installed: number }[];
}
export interface Library { revision: string; preferred: string; providers: Provider[]; skills: Skill[] }
export interface SiteModel { id: string; displayName: string; protocol: Protocol; modalities: string[]; contextTokens?: number }
export const readLibrary = (signal?: AbortSignal) => extensionRequest<Library>('/library', 'GET', undefined, signal);
export const libraryAction = <T = Library>(data: unknown, signal?: AbortSignal) => extensionRequest<T>('/library', 'POST', data, signal);
export const siteModels = (signal?: AbortSignal) => requestData<{ models: SiteModel[]; activeModelId?: string; messageBranch?: boolean }>('/ai/desktop-models', { signal });
export const libraryEvent = 'glrich-agent-library';
export function notifyLibraryChanged() {
    window.parent.dispatchEvent(new Event(libraryEvent));
}
export async function desktopModels(signal?: AbortSignal) {
    const [library, site] = await Promise.all([readLibrary(signal), siteModels(signal).catch(() => undefined)]);
    const models = [
        ...(site?.models || []).map(model => ({ id: model.id, enabled: true, defaultModel: '站点 / ' + model.displayName, contextTokens: model.contextTokens })),
        ...library.providers.filter(provider => provider.enabled).flatMap(provider => provider.models.filter(model => model.enabled)
            .map(model => ({ id: model.id, enabled: true, defaultModel: provider.name + ' / ' + model.name, contextTokens: model.context }))),
    ];
    return { models, activeModelId: library.preferred || site?.activeModelId, messageBranch: site?.messageBranch, skills: library.skills.filter(skill => skill.enabled) };
}
