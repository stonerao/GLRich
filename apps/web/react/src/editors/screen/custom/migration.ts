import { isLocked, locateComponents, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import type { CustomComponent } from '../../../features/custom-components/source';
import { customOptionPath } from './capabilities';
import { customFramework } from './framework';
import { isCustomComponent } from './identity';
import { customSourcePatch } from './library';

const entries = (value: unknown) => Array.isArray(value) ? value.map(record) : [];
const keyOf = (entry: DataRecord) => typeof entry.key === 'string' ? entry.key : '';
const propertyPath = (entry: DataRecord) => customOptionPath(entry)?.join('.') || '';
const fieldType = (entry: DataRecord) => entry.valueType || entry.type || 'any';

function missingDeclarations(previous: DataRecord[], next: DataRecord[], matches: (before: DataRecord, after: DataRecord) => boolean, identity = keyOf) {
    return [...new Set(previous.filter(entry => identity(entry) && !next.some(candidate =>
        identity(entry) === identity(candidate) && matches(entry, candidate))).map(identity))];
}

export function legacyCustomInstance(instance: ScreenComponent) {
    const { manifest, script, template } = instance.option;
    return isCustomComponent(instance.key || instance.chartConfig?.key) && customFramework({ manifest, script, template }) === 'vue';
}

export const publishedReactSource = (source: CustomComponent) => source.status === 'published' && source.manifest?.framework === 'react';

export function customMigrationDifferences(instance: ScreenComponent, source: CustomComponent): string[] {
    const previous = record(instance.option.manifest), chart = record(instance.chartConfig), next = source.manifest;
    const fields = (left: DataRecord, right: DataRecord) => fieldType(left) === fieldType(right) && (right.required !== true || left.required === true);
    const data = missingDeclarations(entries(previous.dataSchema), entries(next.dataSchema), fields);
    const channels = missingDeclarations([...entries(previous.visualChannels), ...entries(chart.visualChannels)], entries(next.visualChannels),
        (left, right) => fields(left, right) && (left.multiple !== true || right.multiple === true));
    const events = missingDeclarations([...entries(previous.events), ...entries(chart.eventTriggers)], entries(next.events),
        (left, right) => !missingDeclarations(entries(left.params), entries(right.params), (a, b) => fieldType(a) === fieldType(b)).length);
    const properties = missingDeclarations([...entries(previous.exposedProperties), ...entries(chart.exposedProperties)], entries(next.exposedProperties),
        (left, right) => fieldType(left) === fieldType(right) && (left.writable !== true || right.writable === true), propertyPath);
    return [
        ...data.map(key => '数据字段「' + key + '」'),
        ...channels.map(key => '视觉通道「' + key + '」'),
        ...events.map(key => '事件或参数「' + key + '」'),
        ...properties.map(path => '公开属性「option.' + path + '」')
    ];
}

export function reactInstancePatch(instance: ScreenComponent, source: CustomComponent) {
    const patch = customSourcePatch(instance, source);
    const original = record(instance.chartConfig);
    const chartConfig: NonNullable<ScreenComponent['chartConfig']> = { ...patch.chartConfig, title: instance.chartConfig?.title ?? source.name, image: source.previewImage || '' };
    if (original.customOption && typeof original.customOption === 'object' && !Array.isArray(original.customOption)) {
        chartConfig.customOption = { ...record(original.customOption), componentId: source.id, componentName: source.name,
            template: source.template, script: source.script, style: source.style, manifest: structuredClone(source.manifest) };
    }
    return { ...patch, chartConfig };
}

export function migrateCustomInstance(session: ScreenSession, base: ScreenComponent, source: CustomComponent, actor: string) {
    if (actor !== readToken()) throw Error('登录身份已变化，请重新打开替换窗口');
    const snapshot = session.getSnapshot();
    const location = locateComponents(snapshot.document).find(item => item.component.id === base.id);
    if (!location || location.component !== base) throw Error('当前实例已变化，请重新打开替换窗口');
    if (isLocked(location)) throw Error('实例或其父容器已锁定');
    if (snapshot.saveState === 'saving') throw Error('页面正在保存，请稍后替换');
    if (!legacyCustomInstance(base) || !publishedReactSource(source)) throw Error('请选择已发布的 React 组件');
    if (customMigrationDifferences(base, source).length) throw Error('请先补齐目标组件缺少或已变更的能力声明');
    const patch = reactInstancePatch(base, source);
    session.updateComponent(base.id, draft => { Object.assign(draft, patch); }, { label: '将自定义组件实例替换为 React' });
}
