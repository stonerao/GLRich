import { useState } from 'react';
import { Button, FieldRow } from '@w3d/ui';
import { findComponentById, record, type DataRecord, type ScreenSession } from '@w3d/screen-core';
import { tableComponent } from '../../defaults';
import { recordColumns } from '../../model';
import { sameEditSnapshot, type EditSnapshot } from '../GuardedInput';
import type { OptionEdit } from '../column-edit';
import { PresentationDialog } from '../PresentationDialog';
import { patchBasicColumnPresentation } from '../presentation';

const pendingKey = 'record-column-presentation';

export function RecordDisplaySettings({ id, option, session, edit, disabled, pending }: {
    id: string; option: DataRecord; session: ScreenSession; edit: OptionEdit; disabled?: boolean;
    pending: (key: string, active: boolean) => void;
}) {
    const [dialog, setDialog] = useState<{ field: string; value: unknown; snapshot: EditSnapshot } | null>(null);
    const columns = new Map(recordColumns(option.recordColumns).map(column => [String(column.field), String(column.title || column.field)]));
    const live = (field: string) => {
        const document = session.getSnapshot().document, saved = findComponentById(document, id);
        if (!saved || (saved.key || saved.chartConfig?.key) !== 'TablesBasic') return null;
        const { option } = tableComponent(saved);
        if (option.analysisMode !== 'records' || !recordColumns(option.recordColumns).some(column => String(column.field) === field)) return null;
        const presentations = record(option.columnPresentation), value = Object.hasOwn(presentations, field) ? presentations[field] : undefined;
        return { value, snapshot: { available: true, parts: [saved.request, document.requestGlobalConfig, saved.option.recordColumns, saved.option.biQuery, saved.option.dataMode, value] } };
    };
    return <>
        {[...columns].map(([field, label]) => <FieldRow key={field} label={label}>
            <Button size="sm" variant="secondary" aria-label={'配置明细列显示 ' + field} disabled={disabled} onClick={() => {
                const state = live(field);
                if (!state) return;
                pending(pendingKey, true); setDialog({ field, ...state });
            }}>配置列显示</Button>
        </FieldRow>)}
        {dialog && <PresentationDialog field={dialog.field} value={dialog.value} current={live(dialog.field)?.value} disabled={disabled}
            close={() => { pending(pendingKey, false); setDialog(null); }} save={(patch, reviewed) => {
                const current = live(dialog.field);
                if (!current) return { message: '字段已不在明细的展示列中，输入已保留。', retry: true };
                if (!reviewed && !sameEditSnapshot(dialog.snapshot, current.snapshot)) return { message: '展示列或数据来源已变化，请核对当前值。', retry: true };
                return edit(draft => patchBasicColumnPresentation(draft, dialog.field, patch)) === false
                    ? { message: '当前页面未接受修改，请检查页面状态后重试。', retry: true } : null;
            }} />}
    </>;
}
