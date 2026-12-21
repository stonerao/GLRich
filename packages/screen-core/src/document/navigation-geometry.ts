import { copyComponents } from './clipboard.js';
import { projectNavigationDocument } from './navigation-layout.js';
import { walkComponents } from './serialization.js';
import type { ContainerViewport } from './tree.js';
import type { ScreenComponent, ScreenDocument } from './types.js';

function changedConfigs(document: ScreenDocument, viewports?: ReadonlyMap<string, ContainerViewport>) {
    const projected = projectNavigationDocument(document, viewports), original = new Map([...walkComponents(document.componentList)].map(component => [component.id, component]));
    return [...walkComponents(projected.componentList)].flatMap(component => {
        const source = original.get(component.id);
        return source && source.containerConfig !== component.containerConfig ? [{ source, config: component.containerConfig }] : [];
    });
}

export function withNavigationGeometry<T>(document: ScreenDocument, viewports: ReadonlyMap<string, ContainerViewport> | undefined, execute: () => T): T {
    // 投影只参与本次坐标运算，原配置不能写入历史或剪贴板。
    const saved = changedConfigs(document, viewports).map(({ source, config }) => {
        const original = source.containerConfig, existed = Object.prototype.hasOwnProperty.call(source, 'containerConfig');
        source.containerConfig = config;
        return { source, original, existed };
    });
    try { return execute(); }
    finally { for (const { source, original, existed } of saved) { if (existed) source.containerConfig = original; else delete source.containerConfig; } }
}

export function copyWithNavigationGeometry(document: ScreenDocument, ids: readonly string[], viewports?: ReadonlyMap<string, ContainerViewport>) {
    const projected = projectNavigationDocument(document, viewports), clipboard = copyComponents(projected, ids, viewports);
    const originals = new Map([...walkComponents(document.componentList)].map(component => [component.id, component]));
    for (const component of walkComponents(clipboard.components)) {
        const source: ScreenComponent | undefined = originals.get(component.id);
        if (!source) continue;
        if (Object.prototype.hasOwnProperty.call(source, 'containerConfig')) component.containerConfig = structuredClone(source.containerConfig);
        else delete component.containerConfig;
    }
    return clipboard;
}
