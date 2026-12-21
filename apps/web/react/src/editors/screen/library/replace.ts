import { editableSelection, type ScreenComponent, type ScreenDocument, type ScreenSession } from '@w3d/screen-core';
import { subrouteViewportKey } from '../subroutes/model';

export type ReplaceSelection = (component: ScreenComponent, restoreFocus: () => void) => void;

export function replacementKey(component: ScreenComponent) {
    return component.key || component.chartConfig?.key;
}

export function canReplaceComponent(component: ScreenComponent) {
    return !component.groupList?.length && !component.childrenList?.length && replacementKey(component) !== subrouteViewportKey;
}

export function replacementLocation(document: ScreenDocument, original: ScreenComponent) {
    const [location] = editableSelection(document, [original.id]);
    if (!location || location.component.sharedComponent || replacementKey(location.component) !== replacementKey(original) || !canReplaceComponent(location.component)) {
        throw Error('原组件已变化，请关闭窗口后重新选择');
    }
    return location;
}

export function replaceComponent(session: ScreenSession, original: ScreenComponent, next: ScreenComponent) {
    return session.execute({ label: '替换组件' }, document => {
        const { component, list } = replacementLocation(document, original);
        const { id, attr, layer, parentId, containerSlot, responsive, status } = component;
        // 复用原 ID 和列表位置，让分辨率档案、父容器和画布层级继续指向同一位置。
        list[list.indexOf(component)] = { ...next, id, attr, layer, parentId, containerSlot, responsive, status };
        return [id];
    }, [original.id]);
}
