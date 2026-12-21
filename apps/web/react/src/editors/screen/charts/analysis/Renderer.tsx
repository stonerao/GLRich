import type { ScreenRendererProps } from '../../types';
import type { AnalysisKind } from './types';
import { RawAnalysisView } from './RawView';
import { QueryAnalysisView } from './query/View';
import { biChartKindSchema } from '@w3d/contracts/schemas';
import { ParetoView } from './ParetoView';
import { usePageControlContext } from '../../data/provider';

export function AnalysisRenderer({ kind, ...props }: ScreenRendererProps & { kind: AnalysisKind }) {
    const savedDataMode = usePageControlContext()?.savedDataMode;
    const interactive = !props.editing || Boolean(props.selected);
    const chartInteractive = !props.editing || Boolean(props.interacting);
    const queryKind = biChartKindSchema.safeParse(kind);
    return !savedDataMode && props.component.option.dataMode !== 'sample' && props.component.option.biQuery && (props.component.option.biQuery as { enabled?: boolean }).enabled && queryKind.success
        ? <QueryAnalysisView component={props.component} kind={queryKind.data} canvas={props.canvas} interactive={interactive} emitEvents={!props.editing} chartInteractive={chartInteractive} />
        : kind === 'Pareto' ? <ParetoView component={props.component} dataState={props.dataState} canvas={props.canvas} interactive={interactive} emitEvents={!props.editing} chartInteractive={chartInteractive} /> : <RawAnalysisView component={props.component} dataState={props.dataState} kind={kind} canvas={props.canvas} interactive={interactive} emitEvents={!props.editing} chartInteractive={chartInteractive} />;
}
