import { record, type DataRecord } from '@w3d/screen-core';
import { CommitTextField, FieldRow } from '@w3d/ui';
import { PollingFields } from './Fields';
import { RequestParameterTable } from './parameters/Table';
import type { RequestVariable } from './RequestVariables';

export function GlobalRequestFields({ config, change, variables }: { config: DataRecord; change: (patch: DataRecord) => void; variables: RequestVariable[] }) {
    return <section className="screen-request-section"><h3>默认请求</h3>
        <FieldRow label="接口前缀"><CommitTextField label="全局接口前缀" value={config.requestOriginUrl} onValueCommit={requestOriginUrl => change({ requestOriginUrl })} /></FieldRow>
        <PollingFields global value={config} change={change} />
        <RequestParameterTable label="全局请求头" value={record(config.requestParams).Header} variables={variables} change={Header => change({ requestParams: { ...record(config.requestParams), Header } })} />
    </section>;
}
