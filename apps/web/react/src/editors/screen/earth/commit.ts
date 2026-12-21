import { findComponentById, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { readToken } from '../../../api/client';

export function commitEarthOptions(session: ScreenSession, base: ScreenComponent, option: DataRecord, actor: string) {
    if (readToken() !== actor) throw Error('登录身份已变化，请重新打开设置');
    const document = session.getSnapshot().document, current = findComponentById(document, base.id);
    if (!current || current.option !== base.option || current.request !== base.request) throw Error('地球配置已变化，请重新打开设置');
    session.updateComponent(base.id, draft => { draft.option = structuredClone(option); }, { label: '修改三维地球航线' });
}
