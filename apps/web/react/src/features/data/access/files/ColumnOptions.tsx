import { FieldRow, NumericField } from '@w3d/ui';
import type { FileColumn } from '../../../../api/data-access';

export function FileColumnOptions({ column, change, disabled }: { column: FileColumn; change: (value: Partial<FileColumn>) => void; disabled?: boolean }) {
    return <div className="file-column-options">{column.dataType === 'VARCHAR' && <FieldRow label="长度" hint="留空按文件内容推断。"><NumericField aria-label={column.originalColumnName + '字符长度'} value={column.maxLength ?? null} nullable min={1} max={1000} step={1} disabled={disabled} onValueCommit={maxLength => change({ maxLength: maxLength ?? undefined })} /></FieldRow>}
        {column.dataType === 'DECIMAL' && <><FieldRow label="精度"><NumericField aria-label={column.originalColumnName + '数值精度'} value={column.precision ?? 20} min={1} max={65} step={1} disabled={disabled} onValueCommit={precision => { const next = precision ?? 20; change({ precision: next, scale: Math.min(column.scale ?? 4, Math.max(0, next - 1), 30) }); }} /></FieldRow><FieldRow label="小数位"><NumericField aria-label={column.originalColumnName + '小数位数'} value={column.scale ?? 4} min={0} max={Math.min(30, (column.precision ?? 20) - 1)} step={1} disabled={disabled} onValueCommit={scale => change({ scale: scale ?? 4 })} /></FieldRow></>}
    </div>;
}
