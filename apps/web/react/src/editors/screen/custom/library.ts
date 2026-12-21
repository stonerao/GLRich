import { customChartConfig, locateComponents, record, type ScreenComponent, type ScreenDocument, type ScreenSession } from '@w3d/screen-core';
export { createCustomInstance, customChartConfig } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import type { CustomComponent } from '../../../features/custom-components/source';

export function customSourcePatch(instance: ScreenComponent, source: CustomComponent): Pick<ScreenComponent, 'key' | 'chartConfig' | 'option'> {
    const chartConfig = customChartConfig(source);
    return {
        key: chartConfig.key,
        chartConfig: { ...instance.chartConfig, ...chartConfig },
        option: { ...instance.option, componentId: source.id, componentName: source.name, template: source.template, script: source.script, style: source.style, manifest: structuredClone(source.manifest) }
    };
}
export function synchronizeCustomInstances(session: ScreenSession, base: ScreenDocument, source: CustomComponent, actor: string) {
    if (actor !== readToken()) throw Error('登录身份已变化，请重新打开组件库');
    if (session.getSnapshot().document !== base) throw Error('画布已变化，请重新确认同步范围');
    const matches = locateComponents(base).filter(item => item.component.option.componentId === source.id);
    session.execute({ label: '同步自定义组件源码' }, draft => {
        for (const { component } of locateComponents(draft).filter(item => item.component.option.componentId === source.id)) {
            Object.assign(component, customSourcePatch(component, source));
        }
    });
    return matches.length;
}
export function parseCustomDrag(value: string): CustomComponent {
    const input = record(JSON.parse(value));
    if (typeof input.id !== 'string' || typeof input.name !== 'string' || typeof input.template !== 'string' || typeof input.script !== 'string' || typeof input.style !== 'string' || !input.manifest || typeof input.manifest !== 'object' || Array.isArray(input.manifest) || input.status !== 'published') throw Error('自定义组件拖放内容无效，请重新拖动');
    return input as unknown as CustomComponent;
}
