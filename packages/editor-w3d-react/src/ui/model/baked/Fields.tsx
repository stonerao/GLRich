import { FieldRow, Input, NumericField } from '@w3d/ui';
import { asRecord, type Config } from '../../../core/index.js';
import { CameraSelect, CameraToggle } from '../../camera/Fields.js';

export function BakedFields({ draft, locked, busy, update }: { draft: Config; locked: boolean; busy: boolean; update(patch: Config): void }) {
    const disabled = locked || busy || !draft.enabled;
    const dualAtlas = asRecord(draft.dualAtlas);
    const number = (key: string, label: string, step: number, min?: number, max?: number) => <FieldRow key={key} label={label}><NumericField aria-label={label} value={Number(draft[key])} step={step} min={min} max={max} disabled={disabled} onValueCommit={value => { if (value !== null) update({ [key]: value }); }} /></FieldRow>;
    return <section aria-label="烘焙全局参数"><CameraToggle label="启用烘焙光照" value={draft.enabled} disabled={locked || busy} onChange={enabled => update({ enabled })} /><div className="w3dr-baked-fields">
        <CameraSelect label="烘焙模式" value={draft.mode} disabled={disabled} options={[['dualAtlas', 'UV2 双图集'], ['tone', '明暗与色彩分离（铝厂）'], ['bake', 'bake'], ['lightMap', 'lightMap'], ['map', 'map']]} onChange={mode => update({ mode })} />
        {draft.mode !== 'tone' && number('intensity', '烘焙强度', 0.1, 0, 10)}
        {draft.mode === 'dualAtlas' ? <>
            {([['manifestUrl', '漫反射清单地址'], ['diffuseUrl', '漫反射图集目录'], ['radianceUrl', '高光与透射图集目录']] as const).map(([key, label]) => (
                <FieldRow key={key} label={label}><Input aria-label={label} key={String(dualAtlas[key] ?? '')} defaultValue={String(dualAtlas[key] ?? '')} disabled={disabled}
                    onBlur={event => { if (event.target.value !== (dualAtlas[key] ?? '')) update({ dualAtlas: { ...dualAtlas, [key]: event.target.value.trim() } }); }} /></FieldRow>
            ))}
        </> : <>
        {draft.mode === 'tone' && (['scale', 'saturation', 'strength'] as const).map((key, index) => <FieldRow label={['明暗指数', '烘焙色彩', '混合强度'][index]} key={key}><NumericField aria-label={['明暗指数', '烘焙色彩', '混合强度'][index]} value={Number(asRecord(draft.tone)[key])} min={0} max={index ? 1 : undefined} step={index ? 0.01 : 0.05} disabled={disabled} onValueCommit={value => { if (value !== null) update({ tone: { ...asRecord(draft.tone), [key]: value } }); }} /></FieldRow>)}
        {draft.mode === 'bake' && number('exponent', 'RGB 指数', 0.1, 0)}
        <CameraSelect label="贴图色彩空间" value={draft.colorSpace} disabled={disabled} options={[['srgb', 'sRGB'], ['linear', '线性 sRGB'], ['none', '数据贴图（无色彩转换）']]} onChange={colorSpace => update({ colorSpace })} />
        <CameraSelect label="烘焙 UV 通道" value={draft.channel} disabled={disabled} options={[['0', '0'], ['1', '1'], ['2', '2']]} onChange={channel => update({ channel: Number(channel) })} />
        <CameraToggle label="翻转 Y 轴" value={draft.flipY} disabled={disabled} onChange={flipY => update({ flipY })} />
        <CameraToggle label="独立材质" value={draft.IndependentMaterial} disabled={disabled} onChange={IndependentMaterial => update({ IndependentMaterial })} />
        {number('applyChunkSize', '分批应用数量', 4, 8, 200)}
        </>}
        <CameraToggle label="编辑态不加载烘焙贴图" value={draft.disableInEditor} disabled={disabled} onChange={disableInEditor => update({ disableInEditor })} />
    </div></section>;
}
