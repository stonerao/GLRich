import { findComponentById, projectDataSources, record, syncProjectDataSources, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { pauseBiSource } from '../../charts/analysis/query/draft-source';

export function updateDataBinding(session: ScreenSession, id: string, global: DataRecord, label: string, update: (component: ScreenComponent) => void) {
    session.execute({ label }, document => {
        const target = findComponentById(document, id);
        if (!target) throw Error('组件已被移除');
        const previous = record(target.request);
        update(target);
        const next = record(target.request);
        if (Number(next.requestDataType) === 5 && (Number(previous.requestDataType) !== 5 || next.projectDataSourceId !== previous.projectDataSourceId)) {
            const option = target.option, key = target.key || target.chartConfig?.key;
            if (record(option.biQuery).enabled) pauseBiSource(option);
            if (key === 'InputsSelect' && option.filterOptionsFromPage) option.filterOptionsFromPage = false;
            if (key === 'VideoWall' && option.sourceMode === 'industrial') option.sourceMode = 'dataset';
            if (key === 'FloorPlanView' && option.mode === 'point-edit') option.mode = 'view';
        }
        syncProjectDataSources(document, projectDataSources(global));
    }, [id]);
}
