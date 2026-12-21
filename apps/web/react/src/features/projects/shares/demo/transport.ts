import type { DataRecord } from '@w3d/screen-core';
import {
    createDemoTransport as createTransport,
    type DemoConnection,
    type ShareRemoteIdentity
} from '../../../../editors/screen/remote/transport';

export type { DemoConnection, DemoRole } from '../../../../editors/screen/remote/transport';
export type DemoIdentity = Omit<ShareRemoteIdentity, 'kind'>;

export function createDemoTransport(
    identity: DemoIdentity,
    onStatus: (state: DemoConnection, error?: string) => void,
    onCommand: (command: DataRecord) => void
) {
    return createTransport({ ...identity, kind: 'share' }, onStatus, onCommand);
}
