import { FieldRow, Select } from '@w3d/ui';

export function RendererField({ value, inherit, onChange }: { value: unknown; inherit?: boolean; onChange: (value: string) => void }) {
    return <FieldRow label="渲染方式"><Select label={inherit ? '图表渲染方式' : '页面图表渲染方式'} value={String(value || (inherit ? 'page' : 'canvas'))}
        options={[...(inherit ? [{ value: 'page', label: '跟随页面' }] : []), { value: 'canvas', label: 'Canvas' }, { value: 'svg', label: 'SVG' }]} onValueChange={onChange} /></FieldRow>;
}
