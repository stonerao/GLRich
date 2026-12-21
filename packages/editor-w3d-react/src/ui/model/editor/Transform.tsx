import { NumericField } from '@w3d/ui';
import { asRecord, type Config } from '../../../core/index.js';

export function MeshTransform({ value, disabled, update }: { value: Config; disabled: boolean; update(key: string, axis: string, value: number): void }) {
    return <section className="w3dr-model-edit-section" aria-label="Mesh 变换"><strong>变换</strong>{(['position', 'rotation', 'scale'] as const).map((key, index) => <div key={key} role="group" aria-label={'Mesh ' + ['位置', '旋转（度）', '缩放'][index]}><span>{['位置', '旋转（度）', '缩放'][index]}</span><div className="w3dr-model-mesh-vector">{['x', 'y', 'z'].map(axis => {
        const current = Number(asRecord(value[key])[axis] ?? (key === 'scale' ? 1 : 0)), displayed = key === 'rotation' ? current * 180 / Math.PI : current;
        return <NumericField key={axis} aria-label={'Mesh ' + ['位置', '旋转', '缩放'][index] + ' ' + axis.toUpperCase()} value={Number(displayed.toFixed(key === 'rotation' ? 1 : 3))} step={key === 'rotation' ? 1 : 0.1} disabled={disabled} onValueCommit={next => { if (next !== null) update(key, axis, key === 'rotation' ? next * Math.PI / 180 : next); }} />;
    })}</div></div>)}</section>;
}
