import { record, writePath, type DataRecord } from '@w3d/screen-core';
import { Button, ColorField, CommitTextField, FieldRow, NumericField, Select, Switch } from '@w3d/ui';
import { ChartSection, type EditOption } from '../../../charts/Fields';
import { option as defaults } from '../../../components/Charts/Maps/SvgMap3D/defaults';
import { MediaPicker } from '../../../../../features/media/Picker';
import type { MapSideWall } from '../core/types';
import { defaultHoverHeight, svgConfig, type SvgMapConfig } from '../model';
import { AtomicMapFields } from './Fields';

const base = record(defaults.svgMap3D);
const { glowShow, glowColor, glowIntensity, glowSize, glowPlace, isGlowBlending } = record(base.outerGlow);
const glowFields = { glowShow, glowColor, glowIntensity, glowSize, glowPlace, isGlowBlending };
const wallModes = [{ value: 'gradient', label: '上下渐变' }, { value: 'texture', label: '贴图' }, { value: 'style', label: '沿用区块侧色' }] as const;

export function applyReliefPreset(option: DataRecord) {
    const config = svgConfig(option), map = record(option.svgMap3D), sdk = config.sceneStyle.sdkAppearance;
    map.sceneStyle = {
        ...record(map.sceneStyle),
        surfaceImagery: config.sceneStyle.surfaceImagery === 'style' && !config.svgSource ? 'earth' : config.sceneStyle.surfaceImagery,
        blockColor: [config.sceneStyle.blockColor[0], '#3f8bb2', ...config.sceneStyle.blockColor.slice(2)],
        borderHLColor: '#8df5ff',
        isHighlight: true
    };
    map.controls = { ...record(map.controls), suspend: true, suspendHeight: sdk ? 0.75 : 1.6 };
    map.hoverMotion = { ...record(base.hoverMotion) };
    map.baseLayer = { enabled: true, color: '#102e58', thickness: sdk ? 0.9 : 2.2, gap: sdk ? 0.36 : 0.9 };
    map.outerGlow = {
        ...record(map.outerGlow), glowShow: true, glowColor: '#32d9ff', glowSize: 0.65,
        glowIntensity: 0.55, glowPlace: 3, isGlowBlending: true
    };
    map.builtInStyleIndex = 'relief';
    option.svgMap3D = map;
}

export function MapVisualSettings({ config, option, edit, projectId }: { config: SvgMapConfig; option: DataRecord; edit: EditOption; projectId: string }) {
    const glowOption = { ...option, svgMap3D: { ...record(option.svgMap3D), outerGlow: config.outerGlow } };
    const { showBackground, backgroundColor } = config.sceneStyle;
    const { sideWall } = config;
    const topColor = sideWall.topColor || config.sceneStyle.blockColor[1] || config.sceneStyle.blockColor[0] || '#9fefef';
    const setWall = (key: keyof MapSideWall, value: string) =>
        edit(draft => writePath(draft, ['svgMap3D', 'sideWall', key], value));
    return <>
        <ChartSection title="地图背景">
            <FieldRow label="显示地图底色"><Switch aria-label="显示地图底色" checked={showBackground}
                onCheckedChange={show => edit(draft => writePath(draft, ['svgMap3D', 'sceneStyle', 'showBackground'], show))} /></FieldRow>
            {showBackground && <>
                <FieldRow label="自定义底色"><ColorField label="地图底色" value={backgroundColor || ''}
                    onValueChange={color => edit(draft => writePath(draft, ['svgMap3D', 'sceneStyle', 'backgroundColor'], color))} /></FieldRow>
                <p className="muted">底色留空时使用默认渐变。</p>
            </>}
        </ChartSection>
        <ChartSection title="底座侧壁">
            <FieldRow label="侧壁材质"><Select label="侧壁材质" value={sideWall.mode} options={wallModes} onValueChange={mode => setWall('mode', mode)} /></FieldRow>
            {sideWall.mode === 'gradient' && <>
                <FieldRow label="顶部颜色"><ColorField label="侧壁顶部颜色" value={topColor} onValueChange={color => setWall('topColor', color)} /></FieldRow>
                <FieldRow label="底部颜色"><ColorField label="侧壁底部颜色" value={sideWall.bottomColor} onValueChange={color => setWall('bottomColor', color)} /></FieldRow>
            </>}
            {sideWall.mode === 'texture' && <>
                <FieldRow label="贴图地址"><CommitTextField label="侧壁贴图地址" value={sideWall.texture}
                    placeholder="留空使用上下渐变" onValueCommit={value => setWall('texture', value.trim())} /></FieldRow>
                <div className="svg3d-actions">
                    <MediaPicker projectId={projectId} resourceType="IMAGE" types={['IMAGE']} label="选择侧壁贴图" choose={resource => setWall('texture', resource.url)} />
                    <Button size="sm" disabled={!sideWall.texture} onClick={() => setWall('texture', '')}>清除贴图</Button>
                </div>
            </>}
        </ChartSection>
        <ChartSection title="悬停缓动">
            <FieldRow label="区块悬浮"><Switch aria-label="区块悬浮" checked={config.controls.suspend}
                onCheckedChange={enabled => edit(draft => writePath(draft, ['svgMap3D', 'controls', 'suspend'], enabled))} /></FieldRow>
            {config.controls.suspend && <FieldRow label="悬浮高度">
                <NumericField aria-label="区域悬浮高度" min={0} step={0.05} nullable value={config.controls.suspendHeight ?? null}
                    placeholder={`自动（${Number(defaultHoverHeight(config.controls).toFixed(2))}）`}
                    onValueCommit={height => edit(draft => {
                        const map = record(draft.svgMap3D), controls = { ...record(map.controls) };
                        if (height == null) delete controls.suspendHeight;
                        else controls.suspendHeight = height;
                        draft.svgMap3D = { ...map, controls };
                    })} />
            </FieldRow>}
            <AtomicMapFields option={option} edit={edit} defaults={base.hoverMotion} prefix={['svgMap3D', 'hoverMotion']} />
        </ChartSection>
        <ChartSection title="地图分层">
            <AtomicMapFields option={option} edit={edit} defaults={base.baseLayer} prefix={['svgMap3D', 'baseLayer']} />
        </ChartSection>
        <ChartSection title="外框动效">
            <AtomicMapFields option={glowOption} edit={edit} defaults={glowFields} prefix={['svgMap3D', 'outerGlow']} />
        </ChartSection>
    </>;
}
