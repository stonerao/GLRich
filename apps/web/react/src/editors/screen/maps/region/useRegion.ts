import { useEffect, useMemo, useRef, useState } from 'react';
import { record, type ScreenComponent } from '@w3d/screen-core';
import { registerMap } from 'echarts/core';
import { readToken } from '../../../../api/client';
import { useComponentEvent, usePageControlContext } from '../../data/provider';
import { regionCatalog } from './catalog';
import { regionMapKey, type RegionData, type RegionLocation } from './model';

export function useRegion(component: ScreenComponent, interactive: boolean) {
    const context = usePageControlContext(), actor = readToken(), config = record(component.option.mapRegion), root = String(config.adcode ?? 'china'), islands = config.showHainanIsLands !== false;
    const events = useComponentEvent(component), owner = useMemo(() => ({}), [context?.scope, component.id, actor, root]);
    const [navigation, setNavigation] = useState<{ owner: object; path: RegionLocation[] } | null>(null), [notice, setNotice] = useState('');
    const [rootRegion, setRootRegion] = useState<RegionLocation>();
    useEffect(() => {
        if (root === 'china') return;
        let live = true;
        void regionCatalog.regions().then(regions => {
            if (live) setRootRegion(regions.find(region => region.adcode === root));
        }, () => {});
        return () => { live = false; };
    }, [root]);
    const path = navigation?.owner === owner ? navigation.path : [{ adcode: root, name: root === 'china' ? '中国' : rootRegion?.adcode === root ? rootRegion.name : root }], current = path[path.length - 1], key = regionMapKey(current.adcode, islands);
    const [state, setState] = useState<{ owner: object; key: string; data: RegionData | null; error: string } | null>(null);
    const latest = useRef({ owner, key, interactive, events, canDrill: config.enter === true }); latest.current = { owner, key, interactive, events, canDrill: config.enter === true };
    const active = () => latest.current.owner === owner && latest.current.key === key && readToken() === actor;
    useEffect(() => {
        let live = true; setNotice('');
        void regionCatalog.load(current.adcode, islands).then(data => {
            if (!live || latest.current.owner !== owner || latest.current.key !== key || readToken() !== actor) return;
            registerMap(key, { geoJSON: JSON.stringify(data), specialAreas: {} }); setState({ owner, key, data, error: '' });
        }, reason => { if (live && latest.current.owner === owner && latest.current.key === key && readToken() === actor) setState({ owner, key, data: null, error: reason instanceof Error ? reason.message : '地图加载失败' }); });
        return () => { live = false; };
    }, [owner, key, current.adcode, islands, actor]);
    const resource = state?.owner === owner && state.key === key ? state : null;
    const drill = (point: Record<string, unknown>) => {
        if (!active() || !latest.current.interactive) return;
        if (point.seriesType) void latest.current.events.emit('click', { name: point.name, value: point.value, data: point.data, dataIndex: point.dataIndex, seriesName: point.seriesName, seriesIndex: point.seriesIndex });
        if (!latest.current.canDrill || point.seriesType !== 'map' || !resource?.data) return;
        const matches = resource.data.features.filter(feature => feature.properties.name === point.name);
        if (matches.length !== 1) { setNotice('区域名称不唯一，无法确定下级地图'); return; }
        const adcode = String(matches[0].properties.adcode);
        if (!regionCatalog.has(adcode) || adcode === current.adcode) { setNotice('该区域暂无下级地图资源'); return; }
        setNavigation({ owner, path: [...path, { adcode, name: String(matches[0].properties.name) }] }); setNotice('');
    };
    const back = () => {
        if (!active() || !latest.current.interactive) return;
        setNavigation({ owner, path: path.length > 1 ? path.slice(0, -1) : [{ adcode: 'china', name: '中国' }] }); setNotice('');
    };
    return { key, current, path, data: resource?.data, error: resource?.error || '', loading: !resource, notice, drill, back };
}
