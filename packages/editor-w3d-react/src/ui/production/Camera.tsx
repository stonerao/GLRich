import { asRecord } from '../../core/index.js';
import { records, type DraftPath } from './data.js';
import { DraftChoice, DraftJson, DraftNumber, DraftText, type DraftFields } from './Fields.js';

export function ProcessCamera({ fields }: { fields: DraftFields }) {
    const camera = asRecord(fields.draft.component.camera), dispatch = asRecord(fields.draft.component.dispatch), views: { key: string; path: DraftPath }[] = [{ key: 'opening', path: ['camera', 'opening'] }, { key: 'closing', path: ['camera', 'closing'] }, ...Object.keys(asRecord(camera.productShots)).map(key => ({ key, path: ['camera', 'productShots', key] }))], roads = records(fields.draft.business.routes).filter(row => asRecord(row.source).type === 'robot').map(row => ({ value: String(row.ref), label: String(row.name) }));
    return <section className="w3dr-production-rows" aria-label="相机及发运"><div className="w3dr-production-grid"><DraftNumber {...fields} label="视场角" domain="component" path={['camera', 'fov']} min={1} max={120} /><DraftNumber {...fields} label="近裁面" domain="component" path={['camera', 'near']} min={0.01} /><DraftNumber {...fields} label="曝光系数" domain="component" path={['camera', 'exposureFactor']} min={0.01} step={0.01} /></div>
        {views.map(view => <article className="w3dr-production-row" key={view.key}><h3>{view.key}</h3><div className="w3dr-production-grid"><DraftJson {...fields} label={'镜头位置 ' + view.key} domain="component" path={[...view.path, 'position']} /><DraftJson {...fields} label={'镜头目标 ' + view.key} domain="component" path={[...view.path, 'target']} /></div></article>)}
        <article className="w3dr-production-row"><h3>包装与发运</h3><DraftText {...fields} label="车辆模型节点" domain="component" path={['dispatch', 'vehicleNode']} /><DraftChoice label="发运道路" value={dispatch.roadRef} options={roads} disabled={fields.disabled} onChange={value => fields.change('component', ['dispatch', 'roadRef'], value)} /><DraftJson {...fields} label="道路经过点索引" domain="component" path={['dispatch', 'waypointIndices']} />
            <div className="w3dr-production-grid">{[{ key: 'loadingZ', label: '装车位置 Z' }, { key: 'groundY', label: '地面高度', step: 0.01 }, { key: 'radius', label: '道路圆角', min: 0 }, { key: 'period', label: '周期（秒）', min: 1 }, { key: 'phaseOffset', label: '相位偏移' }, { key: 'loadSeconds', label: '装载（秒）', min: 0.1 }, { key: 'travelSeconds', label: '运输（秒）', min: 0.1 }].map(field => <DraftNumber {...fields} label={field.label} key={field.key} domain="component" path={['dispatch', field.key]} min={field.min} step={field.step} />)}</div>
        </article>
    </section>;
}
