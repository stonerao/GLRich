import type { Config, W3DComponent, W3DProject } from './types.js';

export interface ComponentEventsCommand {
    type: 'update_component_events';
    id: string;
    events: Config[];
    expectedEvents?: unknown;
}

export function updateComponentEvents(
    project: W3DProject,
    component: W3DComponent,
    command: ComponentEventsCommand
): W3DProject {
    if (Object.hasOwn(command, 'expectedEvents') && component.events !== command.expectedEvents) {
        throw new Error('组件事件已变化，请重新打开事件配置');
    }

    const events = structuredClone(command.events);
    return {
        ...project,
        components: project.components.map(item => item === component ? { ...item, events } : item)
    };
}
