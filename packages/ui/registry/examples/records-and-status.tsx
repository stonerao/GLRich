import { useState, type ComponentProps } from 'react';
import { SaveStatus, VectorField, VirtualList } from '@w3d/ui';

export function RecordsAndStatusExample({ records, saveState }: { records: readonly { id: string; name: string }[]; saveState: ComponentProps<typeof SaveStatus>['state'] }) {
    const [position, setPosition] = useState<number[]>([0, 0, 0]);
    return <>
        <SaveStatus state={saveState} />
        <VectorField label="位置" value={position} onValueCommit={setPosition} />
        <div style={{ height: '15rem' }}><VirtualList label="对象列表" items={records} itemHeight={32} itemKey={item => item.id} renderItem={item => item.name} /></div>
    </>;
}
