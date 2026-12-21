import { useEffect, useRef, useState } from 'react';
import { record, writePath, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow, NumericField, Select } from '@w3d/ui';
import type { EditOption } from '../../../charts/Fields';
import type { TagsConfig } from '../core/types';
import type { SvgMapController } from '../Controller';
import { commitMapInputs } from './input';

export function RegionLabelSize({ tags, width, height, edit }: { tags: TagsConfig; width: number; height: number; edit: EditOption }) {
    const reference = tags.fontSizeReference ?? { width, height };
    const fixed = tags.fontSizeMode === 'fixed';
    const setSize = (patch: Pick<TagsConfig, 'fontSizeMode'> | Pick<TagsConfig, 'fontSize'>) => edit(draft => {
        const path = ['svgMap3D', 'tags'];
        writePath(draft, path, { ...record(record(draft.svgMap3D).tags), ...patch, fontSizeReference: reference });
    });
    return <>
        <FieldRow label="字号模式"><Select label="区域标签字号模式" value={fixed ? 'fixed' : 'responsive'}
            options={[{ value: 'fixed', label: '固定大小' }, { value: 'responsive', label: '随屏幕缩放' }]}
            onValueChange={mode => setSize({ fontSizeMode: mode === 'fixed' ? 'fixed' : 'responsive' })} /></FieldRow>
        <FieldRow label={fixed ? '字号（px）' : '基准字号（px）'}><NumericField aria-label="区域标签字号（px）"
            min={5} max={100} step={.5} value={(tags.fontSize || 1.35) * 10} onValueCommit={pixels => { if (pixels !== null) setSize({ fontSize: pixels / 10 }); }} /></FieldRow>
        {!fixed && <p className="muted">地图显示为 {reference.width} × {reference.height} px 时使用基准字号，其他尺寸按宽高等比缩放。</p>}
    </>;
}

export function LabelOffsetEditor({ id, name, option, edit, controller, close, pending, available, loading }: {
    id: string; name: string; option: DataRecord; edit: EditOption; controller: SvgMapController; close: () => void; pending: (value: boolean) => void; available: boolean; loading: boolean;
}) {
    const [base] = useState(() => { const saved = record(record(record(option.svgMap3D).tags).labelOffsets)[id]; const value = record(saved); return { x: typeof value.x === 'number' ? value.x : 0, y: typeof value.y === 'number' ? value.y : 0 }; });
    const [offset, setOffset] = useState(base), [error, setError] = useState(''), restore = useRef(base), current = useRef(base), root = useRef<HTMLElement>(null), dirty = offset.x !== base.x || offset.y !== base.y;
    useEffect(() => pending(dirty), [dirty, pending]);
    useEffect(() => { if (available) controller.previewLabelOffset(id, current.current); }, [available, controller, id]);
    useEffect(() => () => { try { controller.previewLabelOffset(id, restore.current); } finally { pending(false); } }, [controller, id, pending]);
    const preview = (value: typeof offset) => { current.current = value; setOffset(value); pending(value.x !== base.x || value.y !== base.y); controller.previewLabelOffset(id, value); setError(''); };
    const prepare = () => { if (commitMapInputs(root.current)) return true; setError('请先修正标签位置输入，或按 Esc 放弃'); return false; };
    return <section ref={root} className="svg3d-label-editor" aria-label="区域标签位置编辑"><strong>{name || id} · 标签位置</strong>
        {!available && <p role="status">{loading ? '地图正在加载，标签草稿已保留。' : '当前地图没有该区域，请取消标签修改或返回原地图。'}</p>}
        {(['x', 'y'] as const).map(axis => <FieldRow key={axis} label={axis.toUpperCase() + ' 偏移'}><NumericField aria-label={'区域标签 ' + axis.toUpperCase() + ' 偏移'} value={offset[axis]} disabled={!available} onValueCommit={value => preview({ ...current.current, [axis]: value })} /></FieldRow>)}
        {error && <p role="alert">{error}</p>}
        <div className="svg3d-actions"><Button size="sm" disabled={!available} onClick={() => { if (prepare()) preview({ x: 0, y: 0 }); }}>重置偏移</Button><Button size="sm" onClick={close}>取消标签修改</Button><Button size="sm" variant="primary" disabled={!available} onClick={() => { if (!prepare()) return; const value = current.current; edit(draft => writePath(draft, ['svgMap3D', 'tags', 'labelOffsets', id], { ...record(record(record(record(draft.svgMap3D).tags).labelOffsets)[id]), ...value })); restore.current = value; pending(false); close(); }}>应用标签位置</Button></div>
    </section>;
}
