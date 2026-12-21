import type { BusinessRuntimeConfig } from '../../core/business.js';

export const businessSections = [
    { key: 'objects', label: '运行对象', description: '编辑名称、位置、模型/组件引用及对象参数。ref 是稳定身份，引用它的路线和工序须同步更新。' },
    { key: 'routes', label: '路线', description: '编辑道路、航线、巡视及流向的三维点列，坐标单位沿用场景。source 中保留原路线的速度、停站与专用参数。' },
    { key: 'processes', label: '工序映射', description: '将工序关联到已有对象、路线和场景节点。仅使用项目中实际存在的引用。' },
    { key: 'rules', label: '业务规则', description: '编辑运行阈值、巡视、工序指标与生产章节。校验通过后，三维运行与业务服务使用同一份配置。' },
    { key: 'dataSources', label: '数据来源', description: '保留演示、查询或实时来源标识及已授权接入引用。演示数据不会改称现场数据。当前运行时仅支持铝厂演示来源。' }
] as const;
export type BusinessSection = typeof businessSections[number]['key'];
export const businessScenarios = [
    { value: 'normal', label: '日常运行' }, { value: 'dissolve', label: '溶出异常' }, { value: 'rawmaterial', label: '原料异常' },
    { value: 'decompose', label: '分解异常' }, { value: 'storage', label: '储运异常' }, { value: 'missing', label: '数据缺失' }, { value: 'maintenance', label: '检修维护' }
] as const;
export function businessSectionText(config: BusinessRuntimeConfig): Record<BusinessSection, string> {
    return { objects: JSON.stringify(config.objects, null, 2), routes: JSON.stringify(config.routes, null, 2), processes: JSON.stringify(config.processes, null, 2), rules: JSON.stringify(config.rules, null, 2), dataSources: JSON.stringify(config.dataSources, null, 2) };
}
export function prepareBusinessDraft(draft: BusinessRuntimeConfig, text: Record<BusinessSection, string>): unknown {
    const value = structuredClone(draft);
    for (const section of businessSections) {
        try { value[section.key] = JSON.parse(text[section.key]); }
        catch { throw new Error(`${section.label}不是有效的 JSON`); }
    }
    return value;
}
export function businessError(reason: unknown): string {
    if (reason && typeof reason === 'object' && 'issues' in reason && Array.isArray(reason.issues)) return reason.issues.map(issue => `${issue.path.join('.')}：${issue.message}`).join('；');
    return reason instanceof Error ? reason.message : '业务配置处理失败';
}
