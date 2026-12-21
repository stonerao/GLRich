import type { Config, W3DSession } from '../../core/index.js';

export function commitComponentTransform(session: W3DSession, value: { componentId: string; config: Config; patch: Config }): void {
    const component = session.getSnapshot().document.components.find(item => item.id === value.componentId);
    if (!component || component.config !== value.config) throw new Error('组件配置已变化，请重新拖动');
    session.execute({ type: 'update_component', id: component.id, config: value.patch });
}
