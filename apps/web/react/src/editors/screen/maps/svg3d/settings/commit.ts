import { findComponentById, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { readToken } from '../../../../../api/client';
import { validateSvgConfig } from '../model';

export function commitSvgMapOptions(session: ScreenSession, base: ScreenComponent, option: DataRecord, actor: string) {
    if (readToken() !== actor) throw Error('登录身份已变化，请重新打开设置');
    const document = session.getSnapshot().document, current = findComponentById(document, base.id);
    if (!current || current.option !== base.option || JSON.stringify(current.request) !== JSON.stringify(base.request)) throw Error('地图配置已变化，请重新打开设置');
    validateSvgConfig(option);
    session.updateComponent(base.id, component => { component.option = structuredClone(option); }, { label: '修改 SVG 三维地图配置' });
}
