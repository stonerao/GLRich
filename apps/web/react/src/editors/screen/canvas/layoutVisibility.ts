import { record, type ContainerViewport, type ScreenComponent, type ScreenDocument } from '@w3d/screen-core';

export function editorLayoutViewports(document: ScreenDocument, viewports: ReadonlyMap<string, ContainerViewport>, eventsEnabled: boolean, requested: (component: ScreenComponent) => boolean) {
    const requestedTree = new Map<string, boolean>();
    const collect = (component: ScreenComponent): boolean => {
        let active = eventsEnabled && requested(component);
        for (const child of [...component.childrenList || [], ...component.groupList || []]) active = collect(child) || active;
        requestedTree.set(component.id, active); return active;
    };
    document.componentList.forEach(collect);
    let result: Map<string, ContainerViewport> | undefined;
    const visit = (component: ScreenComponent, parentControlled = false) => {
        const controlled = parentControlled || requestedTree.get(component.id) === true;
        if (component.childrenList && ['flex', 'grid'].includes(String(record(component.containerConfig).layout))) {
            const hidden = component.childrenList.filter(child => record(child.status).editorHide && !controlled && !requestedTree.get(child.id)).map(child => child.id);
            if (hidden.length) {
                result ||= new Map(viewports);
                const viewport = viewports.get(component.id) || { w: 0, h: 0, scrollLeft: 0, scrollTop: 0, layoutOnly: true };
                result.set(component.id, { ...viewport, hiddenFromLayout: hidden });
            }
        }
        for (const child of [...component.childrenList || [], ...component.groupList || []]) visit(child, controlled);
    };
    document.componentList.forEach(component => visit(component));
    return result || viewports;
}
