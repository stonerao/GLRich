import { record } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../types';
import * as tree from '../components/Basics/Monitor/EntityTree/defaults';
import * as matrix from '../components/Basics/Monitor/StatusMatrix/defaults';
import * as feed from '../components/Basics/Monitor/EventFeed/defaults';
import * as indicator from '../components/Basics/Monitor/StatusIndicator/defaults';

export const monitorDefaults = { EntityTree: tree, StatusMatrix: matrix, EventFeed: feed, StatusIndicator: indicator };
export function monitorProps(props: ScreenRendererProps): ScreenRendererProps {
    const key = String(props.component.key || props.component.chartConfig?.key || '') as keyof typeof monitorDefaults, defaults = monitorDefaults[key].option, raw = props.component.option;
    const dataset = Object.hasOwn(raw, 'dataset') ? raw.dataset : raw.dataMode === 'bound' || raw.dataMode === 'pending' ? null : defaults.dataset;
    return { ...props, component: { ...props.component, option: { ...defaults, ...raw, dataset, fields: { ...record('fields' in defaults ? defaults.fields : undefined), ...record(raw.fields) } } } };
}
