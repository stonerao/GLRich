import type { DataRecord } from '@w3d/screen-core';
import type { EditOption } from '../charts/Fields';
import { QuerySettings } from '../charts/analysis/query/Settings';

export function RemoteSettings({ option, disabled, edit }: { option: DataRecord; disabled?: boolean; edit: EditOption }) {
    return <details><summary>远程 BI 候选</summary><fieldset disabled={disabled}><QuerySettings kind="InputsSelect" option={option} edit={edit} /></fieldset></details>;
}
