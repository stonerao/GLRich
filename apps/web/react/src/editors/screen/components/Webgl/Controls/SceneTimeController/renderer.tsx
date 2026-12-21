import type { ScreenRendererProps } from '../../../../types';
import { HistoryTimeView } from './history/View';
import { IndustrialTimeView } from './industrial/View';
import './style.css';

export function SceneTimeControllerRenderer(props: ScreenRendererProps) {
    return props.component.option.runtimeMode === 'industrial' ? <IndustrialTimeView {...props} /> : <HistoryTimeView {...props} />;
}
