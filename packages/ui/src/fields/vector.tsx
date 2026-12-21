import { NumericField } from './numeric.js';

export function VectorField({ value, onValueCommit, label, disabled, step = 0.1, axes = ['X', 'Y', 'Z'] }: {
    value: readonly number[]; onValueCommit: (value: number[]) => void; label: string; disabled?: boolean; step?: number; axes?: readonly string[];
}) {
    return <div className="mogl-vector" role="group" aria-label={label} style={{ display: 'grid', gridTemplateColumns: `repeat(${axes.length}, minmax(0, 1fr))`, gap: 4 }}>
        {axes.map((axis, index) => <NumericField key={axis} aria-label={label + ' ' + axis}
            value={value[index] ?? 0} step={step} disabled={disabled} onValueCommit={next => {
                const vector = axes.map((_, i) => value[i] ?? 0); vector[index] = next ?? 0; onValueCommit(vector);
            }} />)}
    </div>;
}
