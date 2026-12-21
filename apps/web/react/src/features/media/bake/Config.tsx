import { Button, Checkbox, ColorField, FieldRow, Input, NumericField, Select } from '@w3d/ui';
import type { BakeAnalysis, BakeMesh } from './api';
import type { BakeLight, BakeParams, BakeSettings, DynamicSky } from './model';

type UpdateSettings = (change: (current: BakeSettings) => BakeSettings) => void;
const choices = (values: string[]) => values.map(value => ({ value, label: value }));
const presets = [
    { label: '快速', samples: 64, texture_size: 512, margin: 8, quality_profile: 'FAST' },
    { label: '标准', samples: 512, texture_size: 1024, margin: 16, quality_profile: 'BALANCED' },
    { label: '高质量', samples: 2048, texture_size: 2048, margin: 16, quality_profile: 'HIGH_QUALITY' },
    { label: '超高质量', samples: 4096, texture_size: 4096, margin: 32, quality_profile: 'HIGH_QUALITY' }
];

export function BakeConfig({ analysis, settings, change }: { analysis: BakeAnalysis; settings: BakeSettings; change: UpdateSettings }) {
    const { params, sky, lights, meshes, hdr, overrideLights } = settings, all = analysis.mesh_results || [];
    const available = (mesh: BakeMesh, limit = params.max_face_count) => mesh.faces <= limit;
    const patchParams = (patch: Partial<BakeParams>) => change(current => ({ ...current, params: { ...current.params, ...patch },
        meshes: patch.max_face_count === undefined ? current.meshes : current.meshes.filter(name => all.some(mesh => mesh.name === name && available(mesh, patch.max_face_count))) }));
    const patchSky = (patch: Partial<DynamicSky>) => change(current => ({ ...current, sky: { ...current.sky, ...patch } }));
    const patchLight = (index: number, patch: Partial<BakeLight>) => change(current => ({ ...current, lights: current.lights.map((light, at) => at === index ? { ...light, ...patch } : light) }));
    const numeric = (label: string, key: keyof BakeParams, min: number, max?: number, step = 1) => <FieldRow key={key} label={label}><NumericField aria-label={label} value={params[key] as number} min={min} max={max} step={step} onValueCommit={value => { if (value !== null) patchParams({ [key]: value }); }} /></FieldRow>;
    const select = (label: string, key: keyof BakeParams, options: { value: string; label: string }[]) => <FieldRow key={key} label={label}><Select label={label} value={String(params[key])} options={options} onValueChange={value => {
        if (key === 'texture_output_mode') patchParams({ texture_output_mode: value, texture_binding_mode: value, ...(value === 'EMBEDDED' ? { texture_apply_to_model: true, output_format: 'glb' } : {}) });
        else if (key === 'process_mode') patchParams({ process_mode: value as BakeParams['process_mode'], ...(value === 'UV_ONLY' ? { texture_apply_to_model: false } : {}) });
        else patchParams({ [key]: key === 'texture_size' ? Number(value) : value });
    }} /></FieldRow>;
    const flag = (label: string, key: 'texture_apply_to_model' | 'pass_direct' | 'pass_indirect' | 'pass_color') => <FieldRow key={key} label={label}><Checkbox aria-label={label} checked={params[key]} onCheckedChange={value => patchParams({ [key]: value === true })} /></FieldRow>;
    const numberSky = (label: string, key: keyof DynamicSky, min: number, max: number, step = 0.1) => <FieldRow key={key} label={label}><NumericField aria-label={label} value={sky[key] as number} min={min} max={max} step={step} onValueCommit={value => { if (value !== null) patchSky({ [key]: value }); }} /></FieldRow>;
    const baking = params.process_mode !== 'UV_ONLY', embedded = params.texture_output_mode === 'EMBEDDED';
    return <div className="bake-config">
        <div><h3>分析与配置</h3><p className="muted">选择参与处理的 Mesh，并设置输出、灯光和环境。</p></div>
        <div className="bake-summary"><span>Mesh <strong>{analysis.summary?.mesh_count ?? all.length}</strong></span><span>面数 <strong>{(analysis.summary?.total_faces ?? 0).toLocaleString()}</strong></span><span>顶点 <strong>{(analysis.summary?.total_vertices ?? 0).toLocaleString()}</strong></span><span>已选 <strong>{meshes.length}</strong></span></div>
        <section><div className="bake-section-head"><h4>Mesh 选择</h4><div><Button size="sm" onClick={() => change(current => ({ ...current, meshes: all.filter(mesh => available(mesh)).map(mesh => mesh.name) }))}>全选可用</Button><Button size="sm" onClick={() => change(current => ({ ...current, meshes: [] }))}>清空</Button></div></div>
            <div className="bake-mesh-list">{all.map((mesh, index) => <label key={mesh.name + ':' + index} className="bake-mesh"><Checkbox checked={meshes.includes(mesh.name)} disabled={!available(mesh)} onCheckedChange={value => change(current => ({ ...current, meshes: value === true ? [...new Set([...current.meshes, mesh.name])] : current.meshes.filter(name => name !== mesh.name) }))} />
                <span><strong>{mesh.name}</strong><small>面 {mesh.faces.toLocaleString()} · 顶点 {mesh.vertices.toLocaleString()} · 材质 {mesh.material_count ?? 0} · UV {mesh.uv_layer_count ?? 0}{!available(mesh) ? ' · 超过面数限制' : ''}</small></span></label>)}</div>
        </section>
        <section><h4>核心参数</h4><div className="bake-actions">{presets.map(preset => <Button key={preset.label} size="sm" onClick={() => patchParams({ samples: preset.samples, texture_size: preset.texture_size, margin: preset.margin, quality_profile: preset.quality_profile })}>{preset.label}</Button>)}</div>
            <div className="bake-fields">
                {select('处理模式', 'process_mode', [{ value: 'UV_BAKE', label: '展开 UV + 烘焙' }, { value: 'UV_ONLY', label: '仅展开 UV' }, { value: 'BAKE_ONLY', label: '仅烘焙' }])}
                {baking && select('贴图输出', 'texture_output_mode', [{ value: 'EXTERNAL', label: '外置贴图' }, { value: 'EMBEDDED', label: '嵌入模型' }])}
                {numeric('目标 UV 通道', 'uv_channel', 1, 4)}{numeric('最大面数限制', 'max_face_count', 1, undefined, 1000)}
                {baking && select('烘焙类型', 'bake_type', choices(['DIFFUSE', 'COMBINED', 'AO', 'SHADOW', 'NORMAL', 'EMIT', 'ROUGHNESS', 'GLOSSY']))}
                {select('质量档位', 'quality_profile', choices(['FAST', 'BALANCED', 'HIGH_QUALITY']))}
                {baking && numeric('采样数', 'samples', 16, undefined, 16)}{baking && numeric('边距', 'margin', 1)}
                {baking && select('贴图尺寸', 'texture_size', choices(['512', '1024', '2048', '4096']))}
                {baking && !embedded && select('贴图格式', 'texture_format', choices(['PNG', 'JPEG']))}
                {baking && !embedded && flag('贴图回写模型', 'texture_apply_to_model')}
                {baking && !embedded && select('输出模型格式', 'output_format', choices(['glb', 'gltf', 'fbx', 'obj']))}
                {select('渲染设备', 'render_device', choices(['GPU', 'CPU']))}{numeric('环境光强度', 'ambient_intensity', 0, 4, 0.05)}
            </div>
            {embedded && baking && <p className="muted">嵌入贴图会回写模型并固定输出 GLB。</p>}
            {params.process_mode === 'UV_ONLY' && <p className="muted">仅展开 UV，不执行烘焙或输出贴图。</p>}
            {params.process_mode === 'BAKE_ONLY' && <p className="muted">仅烘焙会复用模型已有 UV。</p>}
        </section>
        <details open><summary>高级参数与环境</summary><div className="bake-fields">
            {numeric('AO 强度', 'ao_strength', 0, 5, 0.1)}{numeric('阴影强度', 'shadow_strength', 0, 5, 0.1)}
            {flag('直射通道', 'pass_direct')}{flag('间接通道', 'pass_indirect')}{flag('颜色通道', 'pass_color')}
            <FieldRow label="动态天空"><Checkbox aria-label="动态天空" checked={sky.enabled} onCheckedChange={value => patchSky({ enabled: value === true })} /></FieldRow>
        </div>
        {!sky.enabled ? <><div className="bake-fields"><FieldRow label="覆盖模板灯光"><Checkbox aria-label="覆盖模板灯光" checked={overrideLights} onCheckedChange={value => change(current => ({ ...current, overrideLights: value === true }))} /></FieldRow>
            <FieldRow label="HDR 环境"><Input key={hdr ? hdr.name + ':' + hdr.lastModified : 'empty'} aria-label="HDR 环境文件" type="file" accept=".hdr,.exr" onChange={event => { const value = event.target.files?.[0] || null; change(current => ({ ...current, hdr: value })); }} /></FieldRow></div>
            {hdr && <p className="muted">{hdr.name} <Button size="sm" onClick={() => change(current => ({ ...current, hdr: null }))}>清除 HDR</Button></p>}
            <div className="bake-section-head"><h4>灯光</h4><Button size="sm" disabled={!overrideLights} onClick={() => change(current => ({ ...current, lights: [...current.lights, { type: 'POINT', energy: 3, angle: 45, r: 1, g: 1, b: 1 }] }))}>添加灯光</Button></div>
            {lights.map((light, index) => <section key={index} className="bake-light"><div className="bake-section-head"><strong>灯光 {index + 1}</strong><Button size="sm" disabled={!overrideLights || lights.length <= 1} onClick={() => change(current => ({ ...current, lights: current.lights.filter((_, at) => at !== index) }))}>删除</Button></div><div className="bake-fields">
                <FieldRow label="类型"><Select label={'灯光 ' + (index + 1) + ' 类型'} disabled={!overrideLights} value={light.type} options={choices(['SUN', 'POINT', 'SPOT', 'AREA'])} onValueChange={value => patchLight(index, { type: value })} /></FieldRow>
                {([['强度', 'energy', 0, undefined, 0.5], ['角度', 'angle', 0, 180, 1], ['R', 'r', 0, 1, 0.1], ['G', 'g', 0, 1, 0.1], ['B', 'b', 0, 1, 0.1]] as const).map(([label, key, min, max, step]) => <FieldRow key={key} label={label}><NumericField aria-label={'灯光 ' + (index + 1) + ' ' + label} value={light[key]} disabled={!overrideLights} min={min} max={max} step={step} onValueCommit={value => { if (value !== null) patchLight(index, { [key]: value }); }} /></FieldRow>)}
            </div></section>)}
        </> : <div className="bake-fields">
            {numberSky('天空亮度', 'brightness', 0, 10)}{numberSky('阴影饱和度', 'shadow_saturation', 0, 10)}{numberSky('太阳强度', 'sun_value', 0, 10)}
            {([['天空颜色', 'sky_color'], ['地平线颜色', 'horizon_color'], ['云层颜色', 'cloud_color'], ['太阳颜色', 'sun_color']] as const).map(([label, key]) => <FieldRow key={key} label={label}><ColorField label={label} value={sky[key]} showAlpha={false} onValueChange={value => patchSky({ [key]: value })} /></FieldRow>)}
            {numberSky('云层透明度', 'cloud_opacity', 0, 1, 0.01)}{numberSky('云层密度', 'cloud_density', 0, 1, 0.01)}{numberSky('软硬程度', 'soft_hard', 0, 1, 0.01)}
            {numberSky('太阳方向 X', 'sun_direction_x', -1, 1)}{numberSky('太阳方向 Y', 'sun_direction_y', -1, 1)}{numberSky('太阳方向 Z', 'sun_direction_z', -1, 1)}
        </div>}
        </details>
    </div>;
}
