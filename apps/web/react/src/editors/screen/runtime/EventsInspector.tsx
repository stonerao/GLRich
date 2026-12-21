import type { ScreenComponent, ScreenSession } from '@w3d/screen-core';
import { BlueprintPanel } from './blueprint/Panel';

export function EventsInspector(props: { component: ScreenComponent; session: ScreenSession; disabled?: boolean }) {
    return <BlueprintPanel {...props} />;
}
