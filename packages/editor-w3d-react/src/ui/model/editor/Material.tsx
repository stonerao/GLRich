import { ColorField, FieldRow, NumericField } from '@w3d/ui';
import type { Config } from '../../../core/index.js';
import { CameraToggle } from '../../camera/Fields.js';

export function MeshMaterial({ value, disabled, update }: { value: Config; disabled: boolean; update(key: string, value: unknown): void }) {
    const color = (key: string, label: string, fallback: string) => <FieldRow key={key} label={label}><ColorField label={'Mesh ' + label} value={String(value[key] || fallback)} disabled={disabled} onValueChange={next => update(key, next)} /></FieldRow>;
    const number = (key: string, label: string, max = 1) => <FieldRow key={key} label={label}><NumericField aria-label={'Mesh ' + label} value={Number(value[key] ?? (key === 'opacity' ? 1 : 0))} min={0} max={max} step={0.01} disabled={disabled} onValueCommit={next => { if (next !== null) update(key, next); }} /></FieldRow>;
    return <section className="w3dr-model-edit-section" aria-label="Mesh 材质"><strong>材质</strong>{color('color', '颜色', '#ffffff')}<CameraToggle label="Mesh 启用透明" value={value.transparent} disabled={disabled} onChange={next => update('transparent', next)} />{number('opacity', '不透明度')}{value.metalness !== undefined && number('metalness', '金属度')}{value.roughness !== undefined && number('roughness', '粗糙度')}{value.emissive !== undefined && color('emissive', '发光色', '#000000')}{value.emissiveIntensity !== undefined && number('emissiveIntensity', '发光强度', 2)}<CameraToggle label="Mesh 线框模式" value={value.wireframe} disabled={disabled} onChange={next => update('wireframe', next)} /></section>;
}
