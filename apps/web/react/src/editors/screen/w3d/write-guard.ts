import { locateComponents, type ScreenSession } from '@w3d/screen-core';
import { projectSessionDocument } from '../profiles/session';

export function assertEmbeddedSceneWritable(parent: ScreenSession, view: ScreenSession, id: string, options: { disabled?: boolean; allowAgent?: boolean } = {}) {
    const snapshot = parent.getSnapshot();
    if (options.disabled || snapshot.committing || snapshot.saveState === 'saving' || snapshot.agentExecuting && !options.allowAgent) throw Error('当前页面正在处理操作，请稍后再编辑三维场景');
    const authored = locateComponents(snapshot.document).find(item => item.component.id === id);
    const document = view === parent ? snapshot.document : projectSessionDocument(view, snapshot.document);
    const projected = document && (view === parent ? authored : locateComponents(document).find(item => item.component.id === id));
    if (!authored || !projected || (authored.component.key || authored.component.chartConfig?.key) !== 'W3DEditor' || (projected.component.key || projected.component.chartConfig?.key) !== 'W3DEditor') throw Error('三维组件已不存在或已变化');
    return authored.component;
}
