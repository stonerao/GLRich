import { findComponentById, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { resolvePondRequest, sourceMode } from '../request';
import { canChangeSourceMode } from '../mode';
import { updateDataBinding } from '../project/binding';
import { prepareBindings } from './model';

export function commitDistributor(session: ScreenSession, base: ScreenComponent, next: ScreenComponent, columns: string[], actor: string, global: DataRecord, canonical = false, requestGlobal = global) {
    if (readToken() !== actor) throw Error('登录身份已变化，请重新打开设置');
    const document = session.getSnapshot().document, current = findComponentById(document, base.id);
    if (!current || current.option !== base.option || current.request !== base.request || current.filter !== base.filter || document.requestGlobalConfig !== global) throw Error('数据配置已变化，请重新打开设置');
    const option = prepareBindings(next.option, document, base.id, columns, base.option, canonical), request = structuredClone(record(next.request));
    if (!canChangeSourceMode(next, sourceMode(request), sourceMode(base.request))) throw Error('当前组件不支持切换到该数据来源');
    const leaf = resolvePondRequest(request, requestGlobal), body = record(record(leaf.requestParams).Body);
    if (sourceMode(leaf) === 1 && leaf.requestParamsBodyType === 'json' && typeof body.json === 'string' && body.json.trim() && !body.json.includes('{{') && !body.json.startsWith('javascript:')) JSON.parse(body.json);
    if (typeof next.filter === 'string' && next.filter.trim()) new Function('data', 'res', next.filter);
    updateDataBinding(session, base.id, requestGlobal, '修改数据源与组件绑定', component => {
        component.option = option;
        if (JSON.stringify(request) !== JSON.stringify(base.request || {})) component.request = request;
        if (next.filter !== base.filter) component.filter = next.filter;
    });
}
