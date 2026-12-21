import { LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { IconButton, Input, Select, Tooltip } from '@w3d/ui';
import './style.css';

const presetScales = [.1, .25, .5, .75, 1, 1.5, 2, 3, 4];
const arrowSteps: Record<string, number> = { ArrowLeft: -5, ArrowRight: 5, ArrowDown: -5, ArrowUp: 5 };

export function ZoomControls({ value, scale, locked, onChange, onLockChange }: {
    value: string; scale: number; locked: boolean;
    onChange: (value: string) => void; onLockChange: (locked: boolean) => void;
}) {
    const percent = Math.round(scale * 100);
    const label = locked ? '解锁当前比例' : '锁定当前比例';
    const options = [{ value: 'fit', label: '适应画布' }, ...presetScales.map(value => ({ value: String(value), label: value * 100 + '%' })),
        ...(value !== 'fit' && !presetScales.includes(Number(value)) ? [{ value, label: percent + '%' }] : [])];
    return <div className="screen-zoom-controls" role="group" aria-label="画布视图控制">
        <Select label="画布缩放" value={value} onValueChange={onChange} disabled={locked} options={options} className="screen-zoom-select" />
        <Tooltip content={label}><IconButton label={label} aria-pressed={locked} variant="ghost" onClick={() => onLockChange(!locked)}>
            {locked ? <LockKeyhole size={13} /> : <LockKeyholeOpen size={13} />}
        </IconButton></Tooltip>
        <Input type="range" min={5} max={400} step={1} value={percent} disabled={locked} aria-label="画布缩放滑杆" aria-valuetext={percent + '%'}
            className="screen-zoom-slider" onChange={event => onChange(String(Number(event.target.value) / 100))} onKeyDown={event => {
                const step = arrowSteps[event.key];
                if (step) { event.preventDefault(); onChange(String(Math.max(5, Math.min(400, percent + step)) / 100)); }
            }} />
        <output aria-label="当前画布比例">{percent}%</output>
    </div>;
}
