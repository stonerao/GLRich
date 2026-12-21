import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, ColorField, FieldRow, Input, NumericField, Select, VectorField } from '@w3d/ui';
import { asRecord, mergeConfig, type Config, type W3DSession } from '../../core/index.js';
import { sceneDefaults } from '../../runtime/options.js';
import type { AssetPickerRequest } from '../ResourcePicker.js';
import { PointCoordinateSettings } from './coordinates/Settings.js';

export function SceneInspector({ session, openAsset, focusBackground, pickPoint }: { session: W3DSession; openAsset: (request: AssetPickerRequest) => void; focusBackground?: boolean; pickPoint: (onPick: (point: number[]) => void) => () => void }) {
    const scene = mergeConfig(sceneDefaults, session.getSnapshot().document.scene), renderer = asRecord(scene.renderer), camera = asRecord(scene.camera), controls = asRecord(scene.controls), background = asRecord(scene.background), helpers = asRecord(scene.helpers), grid = asRecord(helpers.grid), axes = asRecord(helpers.axes), loading = asRecord(scene.loading), [error, setError] = useState('');
    const update = (config: Config) => { try { session.execute({ type: 'update_scene', config }); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '修改场景失败'); } };
    const check = (label: string, value: boolean, commit: (value: boolean) => void) => <label className="w3dr-scene-toggle"><span>{label}</span><Checkbox aria-label={label} checked={value} onCheckedChange={checked => commit(checked === true)} /></label>;
    const number = (label: string, value: number, commit: (value: number) => void, min?: number, max?: number, step = .1) => <FieldRow label={label}><NumericField aria-label={label} value={value} min={min} max={max} step={step} onValueCommit={value => { if (value !== null) commit(value); }} /></FieldRow>;
    const controlNumber = (key: string, label: string, min?: number, max?: number, step = .1) => number(label, Number(controls[key]), value => update({ controls: { [key]: value } }), min, max, step);
    const sourceUrl = String(background.type === 'hdr' ? background.hdrUrl || '' : background.imageUrl || '');
    const backgroundSection = useRef<HTMLDetailsElement>(null);
    useEffect(() => { if (focusBackground && backgroundSection.current) { backgroundSection.current.open = true; backgroundSection.current.scrollIntoView({ block: 'nearest' }); } }, [focusBackground]);
    return <div className="w3dr-fields w3dr-scene-settings" data-mogl-density="compact"><div className="w3dr-inspector-title"><strong>场景设置</strong></div>{error && <p className="w3dr-error" role="alert">{error}</p>}
        <details open><summary>渲染器</summary><div className="w3dr-scene-section">
            {check('抗锯齿', renderer.antialias !== false, antialias => update({ renderer: { antialias } }))}
            {check('阴影', renderer.shadowEnabled === true, shadowEnabled => update({ renderer: { shadowEnabled } }))}
            <FieldRow label="输出色彩空间"><Select label="输出色彩空间" value={renderer.outputColorSpace === 'srgb-linear' ? 'linear' : String(renderer.outputColorSpace)} options={[{ value: 'srgb', label: 'sRGB' }, { value: 'linear', label: 'Linear' }]} onValueChange={outputColorSpace => update({ renderer: { outputColorSpace } })} /></FieldRow>
        </div></details>
        <details open><summary>相机</summary><div className="w3dr-scene-section">
            <FieldRow label="投影类型"><Select label="投影类型" value={String(camera.type)} options={[{ value: 'perspective', label: '透视相机' }, { value: 'orthographic', label: '正交相机' }]} onValueChange={type => update({ camera: { type } })} /></FieldRow>
            {camera.type === 'perspective' && number('相机视角', Number(camera.fov), fov => update({ camera: { fov } }), 10, 120, 1)}
            {number('近裁剪面', Number(camera.near), near => update({ camera: { near } }), .001, undefined, .01)}
            <FieldRow label="相机位置"><VectorField label="相机位置" value={camera.position as number[]} onValueCommit={position => update({ camera: { position } })} /></FieldRow>
            <FieldRow label="目标点"><VectorField label="目标点" value={camera.lookAt as number[]} onValueCommit={lookAt => update({ camera: { lookAt } })} /></FieldRow>
        </div></details>
        <details ref={backgroundSection}><summary>背景</summary><div className="w3dr-scene-section">
            <FieldRow label="背景类型"><Select label="背景类型" value={String(background.type)} onValueChange={type => update({ background: { type }, ...(type === 'transparent' ? { renderer: { alpha: true } } : {}) })} options={[{ value: 'color', label: '纯色' }, { value: 'gradient', label: '渐变' }, { value: 'image', label: '图片' }, { value: 'hdr', label: 'HDR 环境' }, { value: 'transparent', label: '透明' }]} /></FieldRow>
            {background.type === 'color' && <FieldRow label="背景颜色"><ColorField label="背景颜色" value={String(background.color)} onValueChange={color => update({ background: { color } })} /></FieldRow>}
            {background.type === 'gradient' && [['gradientTop', '顶部颜色', '#87ceeb'], ['gradientBottom', '底部颜色', '#ffffff']].map(([key, label, fallback]) => <FieldRow key={key} label={label}><ColorField label={label} value={String(background[key] ?? fallback)} onValueChange={color => update({ background: { [key]: color } })} /></FieldRow>)}
            {(background.type === 'image' || background.type === 'hdr') && <FieldRow label="资源地址"><div className="w3dr-asset-field"><Input aria-label="背景资源地址" key={background.type + ':' + sourceUrl} defaultValue={sourceUrl} onBlur={event => { if (event.target.value !== sourceUrl) update({ background: { [background.type === 'hdr' ? 'hdrUrl' : 'imageUrl']: event.target.value } }); }} /><Button size="sm" onClick={() => openAsset({ field: background.type === 'hdr' ? 'hdrUrl' : 'imageUrl', category: background.type === 'hdr' ? 'hdr' : 'image', label: background.type === 'hdr' ? 'HDR 环境' : '背景图片', currentValue: sourceUrl })}>选择资源</Button></div></FieldRow>}
        </div></details>
        <details><summary>控制器</summary><div className="w3dr-scene-section">
            {([['enableDamping', '阻尼'], ['enableZoom', '缩放'], ['enableRotate', '旋转'], ['enablePan', '平移'], ['autoRotate', '自动旋转'], ['screenSpacePanning', '沿屏幕平移']] as const).map(([key, label]) => <div key={key}>{check(label, controls[key] === true, value => update({ controls: { [key]: value } }))}</div>)}
            {controlNumber('dampingFactor', '阻尼系数', 0, .2, .001)}
            {controlNumber('panSpeed', '平移速度', 0, undefined, .01)}{controlNumber('zoomSpeed', '缩放速度', 0, undefined, .01)}{controlNumber('rotateSpeed', '旋转速度', 0, undefined, .01)}
            {controlNumber('minPolarAngle', '最小极角（弧度）', 0, Math.PI, .01)}{controlNumber('maxPolarAngle', '最大极角（弧度）', 0, Math.PI, .01)}
            {controlNumber('autoRotateSpeed', '自动旋转速度', 0, 10)}{controlNumber('minDistance', '最小距离')}{controlNumber('maxDistance', '最大距离')}
        </div></details>
        <details><summary>辅助显示</summary><div className="w3dr-scene-section">
            <p className="w3dr-scene-hint">{grid.hideInPreview === false ? '当前预览模式会显示网格' : '当前预览模式会自动隐藏网格'}</p>
            <Button size="sm" onClick={() => update({ helpers: structuredClone(sceneDefaults.helpers) })}>重置辅助显示</Button>
            {check('显示网格', grid.enabled === true, enabled => update({ helpers: { grid: { enabled } } }))}
            {check('预览时隐藏', grid.hideInPreview !== false, hideInPreview => update({ helpers: { grid: { hideInPreview } } }))}
            {number('网格大小', Number(grid.size), size => update({ helpers: { grid: { size } } }), 50, 500, 1)}
            {number('分割数量', Number(grid.divisions), divisions => update({ helpers: { grid: { divisions } } }), 1, 200, 1)}
            <FieldRow label="网格颜色"><ColorField label="网格颜色" value={String(grid.color)} onValueChange={color => update({ helpers: { grid: { color } } })} /></FieldRow>
            {check('坐标轴', axes.enabled === true, enabled => update({ helpers: { axes: { enabled } } }))}
            {number('坐标轴大小', Number(axes.size), size => update({ helpers: { axes: { size } } }), 1, 50, 1)}
        </div></details>
        <details><summary>Loading</summary><div className="w3dr-scene-section">
            {check('显示加载效果', loading.enabled !== false, enabled => update({ loading: { enabled } }))}
            <FieldRow label="加载效果"><Select label="加载效果" value={String(loading.effect)} options={[{ value: 'spinner', label: '点阵波纹' }, { value: 'dots', label: '跳动点' }, { value: 'pulse', label: '脉冲条' }]} onValueChange={effect => update({ loading: { effect } })} /></FieldRow>
            {number('就绪等待预算', Number(loading.readinessTimeoutMs), readinessTimeoutMs => update({ loading: { readinessTimeoutMs } }), 1, 2147483647, 1000)}
            <p className="w3dr-scene-hint">等待预算以毫秒计。关闭加载效果仍会检查资源与渲染就绪；超时后可重试或延长预算。</p>
        </div></details>
        <details><summary>性能</summary><div className="w3dr-scene-section">{number('最大帧率', Number(asRecord(scene.performance).maxFPS), maxFPS => update({ performance: { maxFPS } }), 1, 240, 1)}</div></details>
        <details><summary>点位坐标转换</summary><div className="w3dr-scene-section"><PointCoordinateSettings session={session} pickPoint={pickPoint} /></div></details>
    </div>;
}
