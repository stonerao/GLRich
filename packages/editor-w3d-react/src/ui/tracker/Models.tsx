import { FieldRow, Input, NumericField } from '@w3d/ui';
import { asRecord, type Config, type W3DProject } from '../../core/index.js';
import { ComponentReference } from '../references/Select.js';
import { trackerLevel } from './data.js';

export function TrackerModels({ config, project, disabled, update }: { config: Config; project: W3DProject; disabled: boolean; update(patch: Config): void }) {
    return <>{(['vehicle', 'person'] as const).map(type => {
        const model = asRecord(asRecord(config.models)[type]), label = type === 'vehicle' ? '车辆' : '人员', levels = Array.isArray(model.levels) ? model.levels as Config[] : [], change = (patch: Config) => update({ models: { [type]: patch } });
        return <fieldset className="w3dr-tracker-model" key={type}><legend>{label}模型</legend><FieldRow label="模型组件"><ComponentReference label={label + '模型组件'} type="ModelLoader" value={model.modelRef} components={project.components} disabled={disabled} onChange={value => change({ modelRef: value })} /></FieldRow>
            {!model.modelRef && <FieldRow label="资源地址"><Input aria-label={label + '模型资源地址'} value={String(model.url || '')} placeholder="受控模型资源 URL" disabled={disabled} onChange={event => change({ url: event.target.value })} /></FieldRow>}
            <FieldRow label="原模型比例"><NumericField aria-label={label + '原模型比例'} value={Number(model.scale)} min={0.001} step={0.1} disabled={disabled} onValueCommit={value => { if (value !== null) change({ scale: value }); }} /></FieldRow>
            <div className="w3dr-tracker-levels">{levels.map((level, index) => <div className="w3dr-tracker-level" key={index}><FieldRow label={'LOD ' + (index + 1) + ' 节点'}><Input aria-label={label + ' LOD ' + (index + 1) + ' 节点名称'} value={String(level.node || '')} disabled={disabled} onChange={event => change({ levels: trackerLevel(model, index, 'node', event.target.value) })} /></FieldRow><FieldRow label="切换距离"><NumericField aria-label={label + ' LOD ' + (index + 1) + ' 切换距离'} value={Number(level.distance)} min={0} step={1} disabled={disabled} onValueCommit={value => { if (value !== null) change({ levels: trackerLevel(model, index, 'distance', value) }); }} /></FieldRow></div>)}</div>
            <FieldRow label="切换滞后"><NumericField aria-label={label + '切换滞后'} value={Number(model.hysteresis)} min={0} max={0.99} step={0.01} disabled={disabled} onValueCommit={value => { if (value !== null) change({ hysteresis: value }); }} /></FieldRow>
        </fieldset>;
    })}</>;
}
