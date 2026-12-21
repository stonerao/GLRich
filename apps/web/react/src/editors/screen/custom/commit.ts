import { findComponentById, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
export function commitCustomOptions(session: ScreenSession, base: ScreenComponent, option: DataRecord, actor: string) {
    if (readToken() !== actor) throw Error('登录身份已变化，请重新打开设置');
    const document = session.getSnapshot().document, current = findComponentById(document, base.id);
    if (!current || current.option !== base.option || current.request !== base.request) throw Error('组件配置已变化，请重新打开设置');
    const before = record(base.option.manifest), after = record(option.manifest), changed = JSON.stringify(before) !== JSON.stringify(after);
    const fields = [['visualChannels', 'visualChannels'], ['events', 'eventTriggers'], ['exposedProperties', 'exposedProperties']] as const;
    const affected = fields.filter(([source]) => Object.hasOwn(before, source) || Object.hasOwn(after, source));
    if (changed && affected.some(([, target]) => JSON.stringify(current.chartConfig?.[target]) !== JSON.stringify(base.chartConfig?.[target]))) throw Error('组件能力声明已变化，请重新打开设置');
    session.updateComponent(base.id, draft => {
        draft.option = structuredClone(option);
        if (changed) for (const [source, target] of affected) draft.chartConfig = { ...draft.chartConfig, [target]: Array.isArray(after[source]) ? structuredClone(after[source]) : [] };
    }, { label: '修改自定义组件实例' });
}
