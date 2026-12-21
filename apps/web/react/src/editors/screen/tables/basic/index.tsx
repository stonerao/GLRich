import type { ScreenRendererProps } from '../../types';
import { tableComponent } from '../defaults';
import { LegacyBasicTable } from './Legacy';
import { LoadedRecords } from './Records';
import { EntityDetail } from './Detail';
import { QualityTable } from './Quality';
import { QueryRecords } from './QueryRecords';
import { record } from '@w3d/screen-core';
import { usePageControlContext } from '../../data/provider';
import '../style.css';

export function BasicTableRenderer(input: ScreenRendererProps) {
    const savedDataMode = usePageControlContext()?.savedDataMode;
    const component = tableComponent(input.component), props = { ...input, component }, mode = component.option.analysisMode;
    return <div className="screen-table-family">{mode === 'records' ? !savedDataMode && record(component.option.biQuery).enabled && component.option.dataMode !== 'sample' ? <QueryRecords {...props} /> : <LoadedRecords {...props} /> : mode === 'detail' ? <EntityDetail {...props} /> : mode === 'quality' ? <QualityTable {...props} /> : <LegacyBasicTable {...props} />}</div>;
}
