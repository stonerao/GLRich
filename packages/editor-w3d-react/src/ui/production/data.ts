import { createComponentMetadata } from '@w3d/components/catalog';
import { asRecord, mergeConfig, type Config, type W3DProject } from '../../core/index.js';

export type DraftDomain = 'business' | 'component';
export type DraftPath = readonly (string | number)[];
export interface ProductionDraft { business: Config; component: Config }
export const records = (value: unknown): Config[] => Array.isArray(value) ? value as Config[] : [];
export const strings = (value: unknown): string[] => Array.isArray(value) ? value as string[] : [];
export const branchLabels = { mother: '母液回用', seed: '晶种回用', redmud: '赤泥处理', utility: '辅助系统' }, displayLabels = { cargo: '物料', arrows: '流向箭头', names: '名称与数据卡' };
export const production = (draft: ProductionDraft): Config => asRecord(asRecord(draft.business.rules).production);
export const productionConfig = (config: Config): Config => mergeConfig(createComponentMetadata('ProductionFlow')?.defaultConfig || {}, config);
export function prepareProductionDraft(project: W3DProject, config: Config): ProductionDraft {
    const business = asRecord(project.businessRuntime);
    if (!asRecord(business.rules).production) throw new Error('请先配置工业业务及生产工艺数据');
    return structuredClone({ business, component: productionConfig(config) });
}
export function readDraft(draft: ProductionDraft, domain: DraftDomain, path: DraftPath): unknown { return path.reduce<unknown>((value, key) => (value as Config)?.[String(key)], draft[domain]); }
export function changeDraft(draft: ProductionDraft, domain: DraftDomain, path: DraftPath, value: unknown): ProductionDraft {
    const next = structuredClone(draft); let cursor = next[domain];
    for (const key of path.slice(0, -1)) cursor = cursor[String(key)] as Config;
    const key = String(path.at(-1)); if (value === undefined) delete cursor[key]; else cursor[key] = value;
    return next;
}
export function changeEndpoint(draft: ProductionDraft, index: number, key: 'from' | 'to', value: string): ProductionDraft {
    const next = structuredClone(draft), rules = production(next), link = records(rules.productionLinks)[index], materials = asRecord(rules.linkMaterials), old = String(link.from) + '-' + String(link.to), material = materials[old];
    delete materials[old]; link[key] = value; materials[String(link.from) + '-' + String(link.to)] = material;
    return next;
}
export const splitList = (value: string): string[] => value.split(',').map(item => item.trim()).filter(Boolean);
