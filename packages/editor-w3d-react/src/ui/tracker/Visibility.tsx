import { useEffect, useId, useState } from 'react';
import { Button, FieldRow, Select } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import type { RuntimeEvents } from '../runtime/State.js';
import { trackerEntities } from './data.js';

export interface TrackerInstance extends RuntimeEvents { getStatus(): Config; getTimeState(): Config; refreshBindings(): unknown; setEntityVisible(ref: string, visible: boolean, options: { owner: string }): unknown; restoreVisibility(owner: string): unknown }
export function TrackerVisibility({ componentId, instance, status, disabled, run }: { componentId: string; instance: TrackerInstance | null; status: Config; disabled: boolean; run(action: (target: TrackerInstance) => unknown, cleanup?: boolean): void }) {
    const panelId = useId(), owner = 'editor-visibility:' + componentId + ':' + panelId, [selected, setSelected] = useState(''), entities = trackerEntities(status), index = entities.findIndex(row => row.id === selected), current = index >= 0 ? selected : '';
    useEffect(() => () => { instance?.restoreVisibility(owner); }, [instance, owner]);
    return <fieldset className="w3dr-tracker-model"><legend>临时实体显示</legend><FieldRow label="实际实体"><Select label="临时显示实际实体" value={index >= 0 ? String(index) : 'empty'} options={[{ value: 'empty', label: '请选择' }, ...entities.map((row, at) => ({ value: String(at), label: row.id + ' · ' + (row.visible ? '显示' : '隐藏') }))]} onValueChange={value => setSelected(value === 'empty' ? '' : entities[Number(value)].id)} /></FieldRow>
        <div className="w3dr-tracker-actions"><Button size="sm" disabled={disabled || !instance || !current} onClick={() => run(target => target.setEntityVisible(current, false, { owner }))}>隐藏实体</Button><Button size="sm" disabled={disabled || !instance || !current} onClick={() => run(target => target.setEntityVisible(current, true, { owner }))}>显示实体</Button><Button size="sm" disabled={!instance} onClick={() => run(target => target.restoreVisibility(owner), true)}>恢复本面板覆盖</Button></div>
        <p className="w3dr-property-message">仅影响本次运行，分类和工作台筛选仍生效。切换组件或关闭面板后释放本面板覆盖；保存设置不会持久化临时显隐。</p>
    </fieldset>;
}
