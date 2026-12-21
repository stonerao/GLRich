import { AmbientLight, DirectionalLight, Group } from 'three';
import type { DataRecord } from '@w3d/screen-core';
import type { ComponentRuntimeMethods } from '../../runtime/events';
import { AnimationManager, CoordTransform, EventEmitter, InteractionManager, MapBuilder, SceneManager, mapPlanarScale, mapDepth, parseMapContent, type CameraParams, type DrillPathItem, type MapOutlineCache, type ParsedMapData, type RegionObject } from './core';
import { LayerManager, type LayerConfig, type LayerData } from './layers';
import { disposeMapObject } from './dispose';
import { loadMapGeoJsonText, mapName } from './mapList';
import { coordinateTransform, defaultHoverHeight, drillFilters, filterMapDataset, layerBinding, layerData, layerSourceMode, svgConfig, validateSvgConfig, type SvgMapConfig } from './model';
import { MapDrill, regionKey, type MapTransition } from './drill';
import { regionAnchors, type MapArea } from './regions';
import { mockLayerDataset } from './data/mock';
import { earthTextureUrl } from './earthImagery';

const sdkEvents: Record<string, string> = { onMouseDown: 'click', onMouseIn: 'mouseenter', onMouseOut: 'mouseleave', onCarousel: 'carousel' };
function publicRegion({ name, adcode, level, regionId }: DrillPathItem) { return { name, adcode, mapId: adcode, level, regionId }; }
export async function fetchMapText(url: string, signal: AbortSignal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw Error('地图读取失败：HTTP ' + response.status);
    return response.text();
}

export interface SvgMapState {
    navigating: boolean; mapVisible: boolean; earthImagery: boolean; loading: boolean; error: string; notice: string; layerNotice: string; selected: string | null; regions: MapArea[];
    layerVisibility: Record<string, { configured: boolean; visible: boolean }>; layerVisibilityRevision: number;
    path: DrillPathItem[];
}

interface MapTooltip {
    data: { name: string; value?: number };
    clientX: number;
    clientY: number;
}

export const mapTooltipGap = 10;
export const emptyMapState = (): SvgMapState => ({ navigating: false, mapVisible: true, earthImagery: false, loading: true, error: '', notice: '', layerNotice: '', layerVisibility: {}, layerVisibilityRevision: 0, selected: null, regions: [], path: [] });
export interface SvgMapPreviewCamera {
    configured: CameraParams;
    view: CameraParams;
}

export function matchingPreviewCamera(preview: SvgMapPreviewCamera | null | undefined, configured: CameraParams) {
    return preview && JSON.stringify(preview.configured) === JSON.stringify(configured) ? preview.view : undefined;
}

function geometrySignature(config: SvgMapConfig) {
    const { sceneStyle: style, controls, baseLayer, sideWall } = config;
    const depth = mapDepth(controls);
    return JSON.stringify([
        config.drillDown.regionKey,
        style.sdkAppearance, style.blockColor, style.borderColor, style.borderWidth, style.borderHLColor,
        style.outBorderColor, style.outBorderWidth, style.outBorderTexture, style.surfaceImagery,
        style.surfaceImagery === 'style' ? [style.blockTexture, style.textureHighlightMode] : null,
        depth,
        depth > 0 && sideWall.mode === 'texture' ? sideWall.texture : '',
        controls.shadow ? [controls.shadowRate, controls.shadowType, controls.shadowLayers, controls.shadowColor] : null,
        baseLayer.enabled ? baseLayer : null
    ]);
}

export class SvgMapController {
    private scene = new SceneManager(); private animation = new AnimationManager(); private interaction = new InteractionManager();
    private layers = new LayerManager(); private emitter = new EventEmitter(); private transform = new CoordTransform();
    private drill: MapDrill;
    private builder: MapBuilder | null = null; private loading = new AbortController(); private active = true;
    private regions: Record<string, RegionObject> = {}; private state = emptyMapState(); private config: SvgMapConfig;
    private option: DataRecord; private signature = ''; private hasRoot = false; private source = ''; private requestedSource?: string; private interactive = false;
    private built?: { data: ParsedMapData; sdkAppearance: boolean; outlines: MapOutlineCache };
    private tooltip: MapTooltip | null = null;
    private tooltipListeners = new Set<() => void>();
    private coordinateSignature = ''; private layerSignature = '';
    private configurationValid = false; private layerVersion = 0; private captureRevision = 0; private layerVisibilityRevision = 0; private pickOnly = false; private datasetModelSource = false;
    private visible = true; private covered = false; private graphicsLost = false;
    private hovered: string | null = null; private carousel = false; private lastFrame: number | null = null;
    private pendingFocus?: number;
    private entrance?: object;
    private visibilityAnimation?: Animation;
    private regionValues = new Map<string, number>();
    private authoredLayers = new Set<string>(); private configuredVisibility = new Map<string, boolean>(); private modelData = new Map<string, { binding: string; data: LayerData }>();
    readonly canvas: HTMLCanvasElement;
    constructor(private container: HTMLDivElement, option: DataRecord, private changed: (state: SvgMapState) => void, private event: (name: string, data: DataRecord) => void, previewCamera?: SvgMapPreviewCamera | null, private readSource = fetchMapText) {
        this.option = option; this.config = svgConfig(option); this.canvas = document.createElement('canvas'); this.canvas.setAttribute('aria-label', 'SVG 三维地图画布'); this.container.append(this.canvas);
        this.carousel = this.config.dynamic?.carousel === true;
        this.drill = new MapDrill(this.config.drillDown,
            loadMapGeoJsonText,
            (source, signal, transition, commit) => this.rebuild(source, signal, transition, commit),
            notice => this.publish({ notice }), navigating => this.publish({ navigating }));
        try {
            const configured = this.config.setCameraParams;
            this.scene.init(container, this.canvas, matchingPreviewCamera(previewCamera, configured) ?? configured, { antialias: true, renderOnDemand: true });
            this.layers.init(this.scene.scene!, this.transform);
            this.scene.onFrame = time => {
                const delta = this.lastFrame === null ? 0 : Math.min((time - this.lastFrame) / 1000, 0.1);
                const highlighting = this.interaction.updateHighlight(time);
                const animatingLayers = this.layers.animate(delta);
                this.lastFrame = animatingLayers ? time : null;
                if (highlighting || animatingLayers || this.animation.animating) this.scene.requestRender();
            };
            this.interaction.onHighlightChange = this.scene.requestRender;
            this.layers.onHoverChange = this.scene.requestRender;
            this.interaction.onTooltipHide = () => this.setTooltip(null);
            this.animation.onCarousel = this.onCarousel;
            container.addEventListener('mousemove', this.move); container.addEventListener('click', this.click); container.addEventListener('dblclick', this.doubleClick); container.addEventListener('mouseleave', this.leave);
            this.canvas.addEventListener('webglcontextlost', this.contextLost);
        } catch (reason) { this.dispose(); throw reason; }
    }
    private assertActive() { if (!this.active) throw Error('三维地图实例已释放'); }
    private publish(patch: Partial<SvgMapState>) { if (!this.active) return; this.state = { ...this.state, ...patch }; this.changed(this.state); }
    getTooltip = () => this.tooltip;
    subscribeTooltip = (listener: () => void) => {
        this.tooltipListeners.add(listener);
        return () => { this.tooltipListeners.delete(listener); };
    };
    private setTooltip(tooltip: MapTooltip | null) {
        const current = this.tooltip;
        if (current === tooltip || current && tooltip && current.clientX === tooltip.clientX && current.clientY === tooltip.clientY &&
            current.data.name === tooltip.data.name && current.data.value === tooltip.data.value) return;
        this.tooltip = tooltip;
        this.tooltipListeners.forEach(listener => listener());
    }
    private fail(reason: unknown) { if (this.active && !(reason instanceof DOMException && reason.name === 'AbortError')) this.publish({ loading: false, error: reason instanceof Error ? reason.message : '三维地图处理失败' }); }
    private eventContext() {
        const current = this.drill.current;
        return { mapId: current.adcode, level: current.level, path: this.drill.path.map(publicRegion) };
    }
    private emit(name: string, data: DataRecord = {}, event?: MouseEvent, localData?: DataRecord) {
        if (!this.active || !this.interactive) return;
        const payload = { ...this.eventContext(), ...data };
        this.emitter.emit(name, localData ?? payload, event);
        const alias = sdkEvents[name];
        if (alias) this.emitter.emit(alias, name === 'onCarousel' ? payload : { area: payload }, event);
        this.event(name, payload);
    }
    private area(id: string): MapArea & DataRecord {
        const region = this.regions[id].data;
        const key = regionKey({ ...region, id }, this.config.drillDown.regionKey);
        return { id, name: region.name, mapId: this.drill.current.adcode, regionKey: key, featureId: region.featureId, properties: region.properties,
            value: this.regionValues.get(key) ?? this.regionValues.get(region.name) ?? region.value };
    }
    private get liftHeight() { return this.config.controls.suspend ? this.config.controls.suspendHeight ?? defaultHoverHeight(this.config.controls) : 0; }
    private onCarousel = (id: string) => {
        if (!this.pointerReady() || !this.regions[id]) return;
        this.interaction.highlightRegion(id, this.regions, this.config.sceneStyle, this.liftHeight);
        this.emit('onCarousel', this.area(id));
    };
    private pointerReady() { return this.active && this.interactive && this.visible && !this.covered && this.state.mapVisible && this.configurationValid && !this.state.loading && !this.state.error; }
    private syncRenderPause() {
        const paused = !this.visible || this.covered || this.graphicsLost || (!this.state.mapVisible && !this.visibilityAnimation);
        if (paused) this.lastFrame = null;
        this.scene.setPaused(paused);
    }

    setCovered(covered: boolean) {
        if (this.covered === covered) return;
        this.covered = covered;
        this.syncRenderPause();
        if (covered) { this.cancelFocus(); this.leave(); }
        this.refreshCarousel();
    }
    private cancelFocus() { window.clearTimeout(this.pendingFocus); this.pendingFocus = undefined; }
    private contextLost = (event: Event) => {
        event.preventDefault();
        if (!this.active) return;
        this.graphicsLost = true;
        this.syncRenderPause();
        this.fail(Error('地图图形上下文已中断，请重新加载地图'));
    };
    private move = (event: MouseEvent) => {
        if (!this.pointerReady() || this.config.controls.enableHover === false || !this.scene.camera || !this.scene.mapGroup) return;
        this.layers.queueHover(event, this.container, this.scene.camera);
        const id = this.interaction.handleMouseMove(event, this.container, this.scene.camera, this.scene.mapGroup, this.regions, this.config.sceneStyle, this.liftHeight);
        const region = id === null ? undefined : this.regions[id]?.data;
        this.setTooltip(region ? {
            data: { name: region.name || region._id, value: region.value },
            clientX: event.clientX,
            clientY: event.clientY
        } : null);
        if (id === this.hovered) return;
        if (this.hovered && this.regions[this.hovered]) this.emit('onMouseOut', this.area(this.hovered), event);
        if (id && this.regions[id]) this.emit('onMouseIn', this.area(id), event); this.hovered = id;
    };
    private leave = (event?: MouseEvent) => {
        this.layers.clearHover();
        if (this.hovered && this.regions[this.hovered]) this.emit('onMouseOut', this.area(this.hovered), event);
        this.hovered = null;
        this.interaction.clearHighlight(this.regions);
        this.setTooltip(null);
    };
    private click = (event: MouseEvent) => {
        this.cancelFocus();
        const { camera, controls, mapGroup } = this.scene;
        if (!this.pointerReady() || this.config.controls.enableClick === false || !camera || !mapGroup || !controls) return;
        const regions = this.regions, id = this.interaction.pick(event, this.container, camera, mapGroup);
        if (id) this.select(id, event);
        if (this.pickOnly || !this.pointerReady() || regions !== this.regions) return;
        const type = this.config.drillDown.type;
        if (id && type === '1') { void this.drillRegion(id).catch(reason => this.fail(reason)); return; }
        const focus = () => {
            this.pendingFocus = undefined;
            if (this.pointerReady() && regions === this.regions) {
                this.interaction.handleClick(event, this.container, camera, controls, mapGroup, regions, this.config.controls, id);
                this.scene.requestRender();
            }
        };
        if (id && type === '2') {
            // 保留旧版双击窗口，避免第一次点击移动相机后第二次点不到原区域。
            if (this.config.controls.blockMouseDown === 1 && event.detail <= 1) this.pendingFocus = window.setTimeout(focus, 300);
            return;
        }
        focus();
    };
    private doubleClick = (event: MouseEvent) => {
        if (!this.pointerReady() || this.config.controls.enableClick === false || !this.scene.camera || !this.scene.mapGroup) return;
        const id = this.interaction.pick(event, this.container, this.scene.camera, this.scene.mapGroup);
        if (!id || !this.regions[id]) return;
        this.cancelFocus();
        this.emit('onDblClick', this.area(id), event);
        if (!this.pickOnly && this.config.drillDown.type === '2') void this.drillRegion(id);
    };
    select(id: string, event?: MouseEvent) {
        this.assertActive(); if (!this.interactive || !this.configurationValid || !this.regions[id] || this.state.loading) return;
        this.emit('onMouseDown', this.area(id), event);
        if (id !== this.state.selected) {
            if (this.state.selected && this.regions[this.state.selected]) this.emit('unSelected', this.area(this.state.selected), event);
            this.publish({ selected: id }); this.interaction.highlightRegion(id, this.regions, this.config.sceneStyle, this.liftHeight); this.emit('onSelected', this.area(id), event);
        }
    }
    update(option: DataRecord, interactive: boolean, visible: boolean, pickOnly = false, datasetModelSource = false, regionValues?: Map<string, number>) {
        this.assertActive();
        const activityChanged = this.interactive !== interactive || this.visible !== visible;
        const wasValid = this.configurationValid;
        if (regionValues) this.regionValues = regionValues;
        this.interactive = interactive;
        this.visible = visible;
        this.pickOnly = pickOnly;
        this.datasetModelSource = datasetModelSource;
        this.configurationValid = false;
        if (!visible || !interactive || pickOnly) this.cancelFocus();
        this.syncRenderPause();
        this.scene.updateControls({ ...this.config.controls, enablePan: false, enableZoom: false, enableRotate: false });
        if (!interactive) this.drill.cancel();
        if ((!visible || !interactive) && activityChanged) {
            this.leave();
            this.interaction.resetHighlight();
        }

        const config = validateSvgConfig(option), previous = this.config;
        this.option = option;
        this.config = config;
        this.configurationValid = true;
        this.interaction.setHoverMotion(config.hoverMotion);
        const carouselChanged = config.dynamic?.carousel !== previous.dynamic?.carousel;
        if (carouselChanged) this.carousel = config.dynamic?.carousel === true;
        if (!this.hasRoot || config.sceneStyle.sdkAppearance !== previous.sceneStyle.sdkAppearance) {
            this.scene.scene?.traverse(light => {
                if (light instanceof AmbientLight) light.intensity = config.sceneStyle.sdkAppearance ? .8 : .7;
                if (light instanceof DirectionalLight) light.intensity = config.sceneStyle.sdkAppearance ? 1 : .6;
            });
        }
        if (config.drillDown.type !== previous.drillDown.type || config.controls.blockMouseDown !== previous.controls.blockMouseDown) this.cancelFocus();
        this.scene.updateControls({
            ...config.controls,
            enablePan: interactive && config.controls.enablePan,
            enableRotate: interactive && config.controls.enableRotate,
            enableZoom: interactive && config.controls.enableZoom
        });
        if (JSON.stringify(previous.setCameraParams) !== JSON.stringify(config.setCameraParams)) {
            this.cancelFocus();
            this.scene.updateCamera(config.setCameraParams);
        }

        const coordinates = config.coordTrans, coordinateSignature = JSON.stringify(coordinates);
        if (coordinateSignature !== this.coordinateSignature) {
            this.coordinateSignature = coordinateSignature;
            this.transform = coordinateTransform(coordinates);
            this.layers.setCoordTransform(this.transform);
            this.syncLayers(true);
        }

        const rootChanged = !this.hasRoot || config.svgSource !== previous.svgSource || config.mapCode !== previous.mapCode;
        this.drill.configure({
            source: config.svgSource,
            code: config.mapCode || (config.svgSource ? '' : '100000'),
            name: config.svgName || (config.mapCode ? mapName(config.mapCode) : config.svgSource ? '地图' : '中国')
        }, config.drillDown, rootChanged);
        if (rootChanged) {
            this.hasRoot = true;
            this.source = '';
            this.interaction.resetVisual();
            this.setTooltip(null);
            this.publish({ path: [], selected: null, notice: '' });
        }

        const signature = geometrySignature(config);
        if (rootChanged || signature !== this.signature) {
            this.signature = signature;
            void this.rebuild(this.source || undefined).catch(reason => this.fail(reason));
        } else {
            this.updateAppearance(previous);
            this.syncLayers();
            if (this.built && !this.state.loading && !this.state.navigating &&
                (config.admissionDynamic.type !== previous.admissionDynamic.type || config.admissionDynamic.perTime !== previous.admissionDynamic.perTime)) {
                this.playEntrance(this.loading.signal);
            }
            if (activityChanged || !wasValid || carouselChanged || config.dynamic?.carouTime !== previous.dynamic?.carouTime) this.refreshCarousel();
        }
    }

    private updateAppearance(previous: SvgMapConfig) {
        const { tags, outerGlow, sideWall, controls, sceneStyle } = this.config;
        if (controls.enableHover === false && previous.controls.enableHover !== false) this.leave();
        if (controls.suspend !== previous.controls.suspend || controls.suspendHeight !== previous.controls.suspendHeight ||
            sceneStyle.isHighlight !== previous.sceneStyle.isHighlight || sceneStyle.highLightColor !== previous.sceneStyle.highLightColor) {
            this.interaction.resetHighlight();
        }
        if (!this.builder || !this.built) return;
        const labelsChanged = JSON.stringify(tags) !== JSON.stringify(previous.tags);
        const glowChanged = JSON.stringify(outerGlow) !== JSON.stringify(previous.outerGlow);
        const wallChanged = JSON.stringify(sideWall) !== JSON.stringify(previous.sideWall);
        if (labelsChanged) this.builder.updateLabels(this.scene.labelGroup!, this.built.data, tags, this.regions);
        if (glowChanged) this.builder.updateOuterGlow(outerGlow);
        if (wallChanged) {
            this.interaction.resetHighlight();
            this.builder.updateSideWall(sideWall);
        }
        if (labelsChanged || glowChanged || wallChanged) {
            this.captureRevision++;
            this.scene.requestRender();
        }
    }

    private playEntrance(signal: AbortSignal) {
        const entrance = {};
        this.entrance = entrance;
        this.animation.stopEntryAnimation();
        this.scene.requestRender();
        const { type, perTime } = this.config.admissionDynamic;
        if (type === '0' || !this.visible || this.covered || !this.state.mapVisible || signal.aborted) return;
        this.emit('beforeEntrance');
        if (!this.active || signal.aborted || this.entrance !== entrance) return;
        void this.animation.playEntryAnimation(this.scene.mapGroup!, type, Number(perTime) * 1000).then(() => {
            if (this.active && !signal.aborted && this.entrance === entrance) this.emit('afterEntrance');
        });
    }
    private async rebuild(source?: string, parentSignal?: AbortSignal, transition?: MapTransition, commit?: (content: string) => void) {
        this.cancelFocus();
        // 非下钻重建会取代正在生成的地图，也必须取消下钻事务，避免提交未显示的路径。
        if (!parentSignal) this.drill.cancel();
        this.layers.clearHover();
        this.requestedSource = source;
        this.loading.abort(); const loading = new AbortController(); this.loading = loading; const signal = parentSignal ? AbortSignal.any([loading.signal, parentSignal]) : loading.signal;
        const config = this.config, builder = new MapBuilder(), group = new Group(), labels = new Group();
        if (!transition) {
            this.setTooltip(null);
            this.publish({ loading: true, error: '', selected: null });
            this.refreshCarousel();
        }
        try {
            let content = source ?? config.svgSource;
            if (!content) content = await loadMapGeoJsonText(config.mapCode || '100000', signal);
            else if (!/^\s*(?:<|\{|\[)/u.test(content)) content = await this.readSource(content, signal);
            signal.throwIfAborted();
            const parsed = parseMapContent(content, config.sceneStyle.sdkAppearance ? 0 : content.length > 500000 ? 0.02 : content.length > 200000 ? 0.01 : 0);
            if (!parsed?.series.some(region => !region.isBorder)) throw Error('地图没有可渲染的 SVG 路径或 GeoJSON 区域');
            const style = config.sceneStyle;
            const texture = earthTextureUrl(parsed, style.surfaceImagery);
            const surface = style.surfaceImagery === 'style' ? style : { ...style, blockTexture: '' };
            const sdkAppearance = Boolean(style.sdkAppearance);
            const outlines = content === this.source && this.built?.sdkAppearance === sdkAppearance ? this.built.outlines : {};
            const regions = await builder.build(parsed, group, labels, surface, config.controls, config.tags, signal, texture, config, outlines);
            signal.throwIfAborted();
            if (!Object.keys(regions).length) throw Error('地图区域无法生成有效几何体');
            // 构建期间修改的标签和外发光随新地图一起显示。
            if (config.tags !== this.config.tags) builder.updateLabels(labels, parsed, this.config.tags, regions);
            if (config.outerGlow !== this.config.outerGlow) builder.updateOuterGlow(this.config.outerGlow);
            if (config.sideWall !== this.config.sideWall) builder.updateSideWall(this.config.sideWall);
            // 先验证新路径的数据筛选，再同步提交几何与路径。失败仍可在原地图继续操作。
            const dataset = this.layerDataset(transition?.path ?? this.state.path);
            this.animation.dispose(); this.animation = new AnimationManager(); this.animation.onCarousel = this.onCarousel;
            commit?.(content);
            this.interaction.resetVisual(); this.hovered = null;
            this.setTooltip(null);
            this.scene.clearLabelGroup(); this.scene.clearMapGroup(); this.builder?.dispose(); this.builder = builder;
            this.built = { data: parsed, sdkAppearance, outlines };
            const map = this.scene.mapGroup!, label = this.scene.labelGroup!;
            map.rotation.copy(group.rotation); for (const child of [...group.children]) map.add(child);
            // 区域网格和标签共用地图变换，避免入场时两层投影分离。
            label.rotation.set(0, 0, 0);
            for (const child of [...labels.children]) label.add(child);
            map.add(label);
            this.regions = regions; this.source = content; this.scene.clearBoundingBoxCache();
            this.layers.setRegionAnchors(regionAnchors(regions, map, this.config.drillDown.regionKey));
            this.layerVersion++;
            if (!parentSignal && !this.drill.path.length) this.drill.rootSource(content);
            const width = parsed._width || 100, height = parsed._height || 100;
            const scale = mapPlanarScale(width, height, config.sceneStyle.sdkAppearance, parsed.geojson === true);
            this.layers.setMapParams({ coordinateRange: parsed.coordinateRange || [], geoJsonScale: scale, mapWidth: width * scale, mapHeight: height * scale, mapDepth: mapDepth(config.controls) });
            this.publish({ path: this.drill.path, selected: null, earthImagery: Boolean(texture), loading: false, error: '', regions: Object.keys(regions).map(id => this.area(id)) });
            this.syncLayers(true, dataset);
            this.emit('dataLoaded', { areaCount: Object.keys(regions).length }, undefined, { ...this.eventContext(), ...parsed, areaCount: Object.keys(regions).length });
            if (transition && (transition.direction === 'down' || config.drillDown.backPath.triggerEvent)) {
                const details = { from: publicRegion(transition.from), to: publicRegion(transition.to), index: transition.index };
                this.emit(transition.direction === 'down' ? 'onDrillDown' : 'onDrillBack', details, undefined,
                    { ...this.eventContext(), ...details, path: this.drill.path });
            }
            this.playEntrance(signal);
            this.refreshCarousel();
        } catch (reason) {
            disposeMapObject(group); disposeMapObject(labels); if (this.builder !== builder) builder.dispose();
            if (!signal.aborted) throw reason;
            if (!transition && this.loading === loading) this.publish({ loading: false });
        }
    }
    private layerDataset(path: DrillPathItem[]) {
        return this.config.layers.some(layer => layerSourceMode(layer.dataBinding) === 'dataset')
            ? filterMapDataset(this.option.dataset, this.config.drillDown, path, this.datasetModelSource) : this.option.dataset;
    }
    private syncLayers(force = false, preparedDataset?: unknown) {
        if (!Object.keys(this.regions).length) return;
        const signature = JSON.stringify([this.config.layers, this.option.dataset, this.datasetModelSource, drillFilters(this.config.drillDown, this.state.path)]);
        if (!force && signature === this.layerSignature) return; if (signature !== this.layerSignature) this.layerVersion++; this.layerSignature = signature;
        const dataset = preparedDataset ?? this.layerDataset(this.state.path);
        this.layers.clearHover();
        const definitions = this.config.layers, next = new Set(definitions.map(layer => layer.id));
        for (const id of this.authoredLayers) if (!next.has(id)) { this.layers.removeLayer(id); this.configuredVisibility.delete(id); this.modelData.delete(id); }
        this.authoredLayers = next;
        for (const config of definitions) {
            let layer = this.layers.getLayer(config.id);
            if (layer && layer.type !== config.layerType) { this.layers.removeLayer(config.id); layer = null; }
            if (!layer) { this.layers.addLayer(structuredClone(config)); layer = this.layers.getLayer(config.id); }
            else layer.setConfig(structuredClone(config));
            const configured = config.visible !== false;
            if (this.configuredVisibility.get(config.id) !== configured && layer?.visible !== configured) layer?.setVisible(configured);
            this.configuredVisibility.set(config.id, configured);
            const binding = layerBinding(config, this.config.drillDown, this.state.path);
            let data: LayerData;
            switch (layerSourceMode(binding)) {
                case 'mock': {
                    const sample = mockLayerDataset(config.layerType, this.state.regions);
                    const relation = Object.fromEntries(sample.dimensions.map(field => [field, field]));
                    data = layerData(sample, { relation });
                    break;
                }
                case 'model': {
                    const model = this.modelData.get(config.id);
                    data = model?.binding === JSON.stringify(binding) ? model.data : layerData(null, binding);
                    break;
                }
                default:
                    data = layerData(dataset, binding, this.datasetModelSource);
            }
            this.layers.setLayerData(config.id, data);
        }
        this.layers.setLayerOrder(definitions.map(layer => layer.id));
        this.publishLayerState();
    }
    private publishLayerState() {
        this.scene.requestRender();
        const layers = this.layers.getAllLayers(), byId = new Map(layers.map(layer => [layer.id, layer]));
        const layerVisibility = Object.fromEntries(this.config.layers.flatMap(config => {
            const layer = byId.get(config.id);
            return layer ? [[config.id, { configured: config.visible !== false, visible: layer.visible }]] : [];
        }));
        this.publish({ layerVisibility, layerVisibilityRevision: ++this.layerVisibilityRevision, layerNotice: layers.filter(layer => layer.visible && layer.unplacedRows > 0).map(layer => layer.name + '：' + layer.unplacedRows + ' 行缺少有效坐标、标定或度量，未绘制').join('；') });
    }
    setModelData(id: string, binding: DataRecord, dataset: unknown) { const layer = this.config.layers.find(layer => layer.id === id); if (!this.active || !layer || layerSourceMode(layer.dataBinding) !== 'model' || JSON.stringify(layerBinding(layer, this.config.drillDown, this.state.path)) !== JSON.stringify(binding)) return; this.modelData.set(id, { binding: JSON.stringify(binding), data: layerData(dataset, binding) }); this.syncLayers(true); }
    async back(index: number) { this.assertActive(); if (this.interactive) await this.drill.back(index); }
    async drillRegion(id: string) { this.assertActive(); if (this.interactive && this.regions[id]) await this.drill.down(this.area(id)); }
    previewLabelOffset(id: string, offset: { x: number; y: number }) {
        if (!this.active) return;
        const label = this.regions[id]?.label, anchor = label?.userData.originalPosition;
        if (label && anchor) {
            label.position.x = anchor.x + offset.x;
            label.position.y = anchor.y + offset.y;
            this.captureRevision++;
            this.scene.requestRender();
        }
    }
    restoreView() {
        this.assertActive();
        this.interaction.resetVisual();
        for (const region of Object.values(this.regions)) {
            region.mesh.visible = true;
            if (region.label) region.label.visible = true;
        }
        this.scene.mapGroup?.children.forEach(child => { child.visible = true; });
        this.scene.updateCamera(this.config.setCameraParams);
        this.setTooltip(null);
        this.publish({ selected: null });
    }
    private refreshCarousel() {
        this.animation.stopCarousel();
        if (this.carousel && this.pointerReady()) this.animation.startCarousel(this.regions, (this.config.dynamic?.carouTime ?? 3) * 1000);
    }
    async setMapVisible(visible: boolean, seconds = .5) {
        this.assertActive();
        const opacity = getComputedStyle(this.container).opacity;
        this.cancelFocus(); this.leave();
        this.visibilityAnimation?.cancel();
        this.container.style.opacity = visible ? '1' : '0';
        this.publish({ mapVisible: visible });
        this.refreshCarousel();
        const animation = this.container.animate([{ opacity }, { opacity: visible ? 1 : 0 }], { duration: Math.max(0, seconds * 1000) });
        this.visibilityAnimation = animation;
        this.syncRenderPause();
        try { await animation.finished; } catch { return; }
        finally {
            if (this.active && this.visibilityAnimation === animation) {
                this.visibilityAnimation = undefined;
                this.syncRenderPause();
            }
        }
    }
    camera(): CameraParams { this.assertActive(); return { fov: this.scene.camera!.fov, position: this.scene.camera!.position.toArray(), target: this.scene.controls!.target.toArray() }; }
    previewCamera(): SvgMapPreviewCamera { return { configured: this.config.setCameraParams, view: this.camera() }; }
    captureImage() {
        const renderer = this.scene.renderer, scene = this.scene.scene, camera = this.scene.camera, state = this.state, tooltip = this.tooltip, version = this.layerVersion, captureRevision = this.captureRevision;
        const host = this.container.closest<HTMLElement>('.screen-svg3d');
        const cameraState = camera && JSON.stringify([camera.position.toArray(), camera.quaternion.toArray(), camera.fov, camera.aspect, this.scene.controls?.target.toArray()]);
        const current = () => Boolean(this.active && this.configurationValid && this.state === state && this.tooltip === tooltip && this.layerVersion === version && this.captureRevision === captureRevision && !state.loading && !state.navigating && !state.error &&
            this.canvas.isConnected && host?.dataset.mapReady === 'true' && (!host.hasAttribute('data-map-layer-revision') || host.dataset.mapLayerRevision === String(state.layerVisibilityRevision)) && renderer && scene && camera && this.scene.renderer === renderer && this.scene.scene === scene && this.scene.camera === camera &&
            renderer.domElement === this.canvas && !renderer.getContext().isContextLost() && cameraState === JSON.stringify([camera.position.toArray(), camera.quaternion.toArray(), camera.fov, camera.aspect, this.scene.controls?.target.toArray()]));
        if (!current()) throw Error('三维地图尚未就绪，请稍后重试');
        renderer!.render(scene!, camera!);
        this.scene.labelRenderer?.render(scene!, camera!);
        let image: string;
        try { image = this.canvas.toDataURL('image/png'); }
        catch { throw Error('三维地图图片无法读取，请检查资源的跨域设置'); }
        if (!image.startsWith('data:image/png;base64,')) throw Error('三维地图截图失败');
        return { image, current };
    }
    resize() { if (this.active) this.scene.handleResize(); }
    retry() { this.assertActive(); void this.rebuild(this.requestedSource).catch(reason => this.fail(reason)); }
    private layerView(id: string) {
        const layer = this.layers.getLayer(id), version = this.layerVersion; if (!layer) return null;
        return new Proxy(layer, { get: (target, key) => { const value = Reflect.get(target, key, target); return typeof value !== 'function' ? value : (...args: unknown[]) => {
            this.assertActive(); if (!this.interactive || !this.configurationValid || version !== this.layerVersion || this.layers.getLayer(target.id) !== target) throw Error('图层实例或所属页面已变化，请重新取得图层');
            const visible = target.visible, unplaced = target.unplacedRows;
            try { return Reflect.apply(value, target, args); }
            finally {
                this.captureRevision++;
                this.scene.requestRender();
                if (target.visible !== visible || target.unplacedRows !== unplaced) this.publishLayerState();
            }
        }; } });
    }
    private recordLayerMutation<T>(result: T): T { if (result) { this.captureRevision++; this.publishLayerState(); } return result; }
    methods(): ComponentRuntimeMethods {
        const guarded = (action: (...args: unknown[]) => unknown) => (...args: unknown[]) => { this.assertActive(); if (!this.interactive || !this.configurationValid) throw Error('当前地图不可交互'); return action(...args); };
        return {
            setCoordTrans: guarded((xy, jw, mercator) => { this.transform = coordinateTransform({ xyCoords: xy as number[][], jwCoords: jw as number[][] }, mercator === undefined ? true : Boolean(mercator)); this.layers.setCoordTransform(this.transform); this.syncLayers(true); }),
            setEvent: guarded((name, callback, once) => { if (typeof name !== 'string' || typeof callback !== 'function') throw Error('事件需要名称与回调函数'); this.emitter.on(name, (...args: unknown[]) => { if (this.active && this.interactive) callback(...args); }, once === true); }),
            addLayer: guarded(config => this.recordLayerMutation(this.layers.addLayer(structuredClone(config) as LayerConfig))), removeLayer: guarded(id => this.recordLayerMutation(this.layers.removeLayer(String(id)))),
            setLayerData: guarded((id, data) => this.recordLayerMutation(this.layers.setLayerData(String(id), structuredClone(data) as LayerData))), getLayerInstance: guarded(id => this.layerView(String(id))),
            startCarousel: guarded(() => { this.carousel = true; this.refreshCarousel(); }), stopCarousel: guarded(() => { this.carousel = false; this.refreshCarousel(); }),
            hide: guarded(seconds => this.setMapVisible(false, seconds === undefined ? .5 : Number(seconds))),
            show: guarded(seconds => this.setMapVisible(true, seconds === undefined ? .5 : Number(seconds))),
            resetCamera: guarded(() => this.restoreView()), drillBack: guarded(index => this.back(index === undefined ? this.drill.path.length - 2 : Number(index))),
            getCameraParams: guarded(() => this.camera()), selectRegion: guarded(id => this.select(String(id))), drillRegion: guarded(id => this.drillRegion(String(id))), getRenderState: guarded(() => this.snapshot())
        };
    }
    snapshot() {
        const tooltip = this.tooltip;
        const bounds = tooltip ? this.container.getBoundingClientRect() : null;
        return {
            ...this.state,
            tooltip: tooltip && bounds ? {
                data: tooltip.data,
                x: tooltip.clientX - bounds.left + mapTooltipGap,
                y: tooltip.clientY - bounds.top + mapTooltipGap
            } : null,
            layers: this.layers.getAllLayers().map(layer => ({ id: layer.id, type: layer.type, visible: layer.visible, rows: layer.data?.fieldCont.length || 0 })),
            canvases: this.container.querySelectorAll('canvas').length
        };
    }
    dispose() {
        if (!this.active) return; this.active = false; this.visibilityAnimation?.cancel(); this.cancelFocus(); this.loading.abort(); this.drill.dispose(); this.interaction.dispose(); this.animation.dispose(); this.layers.dispose(); this.builder?.dispose(); this.emitter.clear();
        this.container.removeEventListener('mousemove', this.move); this.container.removeEventListener('click', this.click); this.container.removeEventListener('dblclick', this.doubleClick); this.container.removeEventListener('mouseleave', this.leave);
        this.canvas.removeEventListener('webglcontextlost', this.contextLost); this.scene.dispose(); this.canvas.remove(); this.regions = {}; this.built = undefined; this.tooltipListeners.clear(); this.configuredVisibility.clear(); this.modelData.clear();
    }
}
