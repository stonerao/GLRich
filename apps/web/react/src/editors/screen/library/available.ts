import { useCallback, useMemo } from 'react';
import { findComponent, type ComponentMetadata } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import { fetchPublishedComponents } from '../../../features/custom-components/api';
import { useResource } from '../../../features/data/useResource';
import { createCustomInstance, customChartConfig } from '../custom/library';
import { createRegisteredComponent, screenRenderers, type RegisteredScreenKey } from '../registry';

const unlistedComponents = new Set<RegisteredScreenKey>([
    'GeofencePanel', 'FloorPlanView', 'SceneLegend', 'SceneTimeController',
    'BuildingFloorSelector', 'SceneLayerControl', 'SceneViewNavigator', 'SceneToolbar',
    'ProcessDiagram', 'SceneViewPanel', 'ProductionFlowController', 'VideoWall',
    'CameraBrowser', 'TaskWorkbench', 'BusinessActionPanel',
    'EntityTree', 'StatusMatrix', 'EventFeed', 'StatusIndicator'
]);

export function useAvailableComponents(allowed?: (key: RegisteredScreenKey) => boolean) {
    const custom = useResource(readToken() || '', fetchPublishedComponents);
    const builtins = useMemo(() => (Object.keys(screenRenderers) as RegisteredScreenKey[])
        .filter(key => !unlistedComponents.has(key) && (!allowed || allowed(key)))
        .flatMap(key => {
            const entry = findComponent(key);
            return entry?.visibility === 'public' ? [entry.metadata] : [];
        }), [allowed]);
    const library = useMemo(() => {
        const items: ComponentMetadata[] = [...builtins];
        const customSources = new Map((custom.data || []).map(source => {
            const config = customChartConfig(source);
            items.push({ ...config, description: source.description || '', manifest: source.manifest, previewImage: source.previewImage });
            return [config.key, source] as const;
        }));
        return { items, customSources };
    }, [builtins, custom.data]);
    const create = useCallback((key: string, id: string) => {
        const source = library.customSources.get(key);
        return source ? createCustomInstance(source, id) : createRegisteredComponent(key as RegisteredScreenKey, id);
    }, [library.customSources]);
    return { ...library, custom, create };
}
