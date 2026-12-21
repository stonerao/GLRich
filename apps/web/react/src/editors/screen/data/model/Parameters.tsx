import { record, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow } from '@w3d/ui';
import { ParameterValue } from '../../../../features/data/models/Parameters';
import { MapFields } from '../parameters/Map';

export function ModelParameters({ config, definitions, change }: { config: DataRecord; definitions: DataRecord[]; change: (value: DataRecord) => void }) {
    const values = record(config.parameters), names = new Set(definitions.map(item => String(item.name)));
    const extra = Object.fromEntries(Object.entries(values).filter(([name]) => !names.has(name)));
    return <section className="screen-request-section"><h3>模型参数</h3>
        {definitions.map((parameter, index) => {
            const name = String(parameter.name), modified = Object.hasOwn(values, name), defaultValue = parameter.defaultValue ?? parameter.value ?? null;
            return <FieldRow key={index} label={name + (parameter.required ? ' *' : '')} hint={String(parameter.description || '')}>
                <ParameterValue label={name + '模型参数值'} type={String(parameter.type || 'STRING')} value={modified ? values[name] : defaultValue} change={value => change({ ...config, parameters: { ...values, [name]: value } })} />
                <Button size="sm" variant="ghost" disabled={!modified} onClick={() => { const parameters = { ...values }; delete parameters[name]; change({ ...config, parameters }); }}>恢复 {name} 默认值</Button>
            </FieldRow>;
        })}
        <MapFields label={definitions.length ? '附加模型参数' : '模型参数'} value={extra} change={parameters => change({ ...config, parameters: { ...Object.fromEntries(Object.entries(values).filter(([name]) => names.has(name))), ...parameters } })} />
    </section>;
}
