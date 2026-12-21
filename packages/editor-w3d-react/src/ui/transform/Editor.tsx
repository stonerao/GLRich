import { useState } from 'react';
import { LockKeyhole, UnlockKeyhole } from 'lucide-react';
import { FieldRow, IconButton, NumericField, VectorField } from '@w3d/ui';
import { scaleValue, vector3, type Config, type W3DComponent, type W3DSession } from '../../core/index.js';
import { VariableBinding } from '../variables/Binding.js';

export function TransformEditor({ component, session, commit }: { component: W3DComponent; session: W3DSession; commit: (config: Config) => void }) {
    const position = vector3(component.config.position), rotation = vector3(component.config.rotation), scale = scaleValue(component.config.scale), axes = typeof scale === 'number' ? [scale, scale, scale] : scale;
    const [override, setOverride] = useState<boolean | null>(null), uniform = axes.every(value => Math.abs(value - axes[0]) < 0.0001), locked = uniform && override !== false;
    const header = (property: 'position' | 'rotation' | 'scale') => <span className="w3dr-transform-heading"><span>{property === 'position' ? '位置' : property === 'rotation' ? '旋转（度）' : '缩放'}</span><VariableBinding componentId={component.id} session={session} property={property} disabled={component.locked} /></span>;
    return <div className="w3dr-transform">
        <div>{header('position')}<VectorField label="位置" value={position} disabled={component.locked} step={0.1} onValueCommit={next => commit({ position: next })} /></div>
        <div>{header('rotation')}<VectorField label="旋转（度）" value={rotation.map(value => Math.round(value * 180 / Math.PI))} disabled={component.locked} step={1} onValueCommit={next => {
            const changed = next.findIndex((value, index) => value !== Math.round(rotation[index] * 180 / Math.PI));
            if (changed >= 0) { const radians = [...rotation]; radians[changed] = next[changed] * Math.PI / 180; commit({ rotation: radians }); }
        }} /></div>
        <div>{header('scale')}<FieldRow label="统一缩放"><div className="w3dr-uniform-scale"><NumericField aria-label="统一缩放" min={0.01} step={0.1} value={axes[0]} disabled={component.locked} onValueCommit={value => { if (value !== null) commit({ scale: locked ? value : [value, value, value] }); }} /><IconButton label={locked ? '解锁缩放比例' : '锁定缩放比例'} aria-pressed={locked} disabled={component.locked} onClick={() => { setOverride(!locked); commit({ scale: locked ? [...axes] : axes[0] }); }}>{locked ? <LockKeyhole size={14} /> : <UnlockKeyhole size={14} />}</IconButton></div></FieldRow>
            {!locked && <div className="w3dr-scale-axes">{['X', 'Y', 'Z'].map((axis, index) => <NumericField key={axis} aria-label={'缩放 ' + axis} value={axes[index]} disabled={component.locked} min={0.01} step={0.1} onValueCommit={value => { if (value === null) return; const next = [...axes]; next[index] = value; commit({ scale: next }); }} />)}</div>}
        </div>
    </div>;
}
