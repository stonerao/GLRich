import { findComponentById, type ScreenSession } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import { parseProcessGraph, processIssues, type ProcessGraph } from './model';

export function commitProcessGraph(session: ScreenSession, id: string, graph: ProcessGraph, base: string, actor: string) {
    if (readToken() !== actor) throw Error('登录身份已变化，请取消后重新编辑');
    const document = session.getSnapshot().document, current = findComponentById(document, id);
    if (!current || JSON.stringify(current.option.graph) !== base) throw Error('工艺结构已变化，请取消后重新编辑');
    const value = parseProcessGraph(graph), issues = processIssues(value); if (issues.length) throw Error(issues.join('；'));
    if (JSON.stringify(value) === base) return false;
    session.updateComponent(id, target => { target.option.graph = structuredClone(value); }, { label: '应用工艺结构' });
    return true;
}
