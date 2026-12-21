import { useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow, Select } from '@w3d/ui';
import { PaletteEditor } from '../SeriesEditor';
import { editThemePalette, themePalette } from './model';
import { extensionPalette } from './extensions';

export function PagePalette({ theme, onChange }: { theme: DataRecord; onChange: (theme: DataRecord) => void }) {
    const colors = themePalette(theme), [selected, setSelected] = useState(0), target = Math.max(0, Math.min(selected, colors.length - 1));
    const current = colors[target], stops = record(current).colorStops;
    const base = typeof current === 'string' ? current : String(record(Array.isArray(stops) ? stops[0] : null).color || '');
    const extensions = extensionPalette(base);
    return <>
        <PaletteEditor value={colors} minimum={6} repeatLast onChange={(colors, action) => onChange(editThemePalette(theme, colors, action))} />
        {colors.length > 0 && <section className="chart-theme-extensions" aria-label="主题扩展色">
            <FieldRow label="扩展色基准"><Select label="扩展色基准" value={String(target)} options={colors.map((_, index) => ({ value: String(index), label: '配色 ' + (index + 1) }))} onValueChange={value => setSelected(Number(value))} /></FieldRow>
            {typeof current !== 'string' && <p className="muted">以渐变首个色标生成扩展色。选择扩展色会将该配色设为纯色。</p>}
            {([['standard', '默认扩展色'], ['transparent', '透明扩展色']] as const).map(([kind, label]) => <div key={kind}><h4>{label}</h4><div className="chart-theme-swatches">
                {extensions[kind].map((color, index) => <Button key={index} size="sm" variant="ghost" aria-label={label + ' ' + (index + 1) + ' ' + color} title={color} style={{ backgroundColor: color }}
                    onClick={() => onChange(editThemePalette(theme, colors.map((value, i) => i === target ? color : value), { type: 'update', index: target }))} />)}
            </div></div>)}
            {extensions.error && <p className="form-error" role="status">{extensions.error}</p>}
        </section>}
    </>;
}
