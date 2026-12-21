import { walkComponents, type ScreenComponent, type SharedComponentSummary, type SharedComponentUsage } from '@w3d/screen-core';

export function withCurrentPageUsage(items: SharedComponentSummary[], pageUid: string, pageName: string, components: ScreenComponent[]) {
    const current = new Map<string, SharedComponentUsage[]>();
    for (const { id, sharedComponent } of walkComponents(components)) {
        if (!sharedComponent) continue;
        const usage = { pageUid, pageName, instanceId: id };
        const usages = current.get(sharedComponent.id);
        if (usages) usages.push(usage);
        else current.set(sharedComponent.id, [usage]);
    }
    return items.map(item => {
        const index = item.usage.findIndex(usage => usage.pageUid === pageUid);
        const usage = item.usage.filter(reference => reference.pageUid !== pageUid);
        usage.splice(index === -1 ? usage.length : index, 0, ...(current.get(item.id) ?? []));
        return { ...item, usage };
    });
}
