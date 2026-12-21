import { useRef } from 'react';
import { useComponentEvent } from '../../data/provider';
import { useDepthVisibility } from '../../charts/depth/visibility';
import type { ScreenRendererProps } from '../../types';
import { timeCommon } from './defaults';
import { formatTime } from './format';
import { useWallTick } from './tick';
import './styles.css';

export function TimeRenderer({ component, editing }: ScreenRendererProps) {
    const host = useRef<HTMLDivElement>(null), visibility = useDepthVisibility(host), events = useComponentEvent(component), option = { ...timeCommon, ...component.option };
    const now = useWallTick(!editing && events.enabled && visibility.visible, 1000), date = new Date(now);
    const stacked = option.dateFormat === 'timeAboveDate', label = formatTime(date, option);
    const [clock, calendar] = stacked ? label.split('\n') : [];
    return <div ref={host} className={stacked ? 'screen-time screen-time--stacked' : 'screen-time'} style={{ color: option.timeColor, fontSize: option.timeSize, lineHeight: `${option.timeLineHeight}px`, letterSpacing: option.timeTextIndent, fontWeight: option.fontWeight,
        textShadow: option.showShadow ? `${option.hShadow}px ${option.vShadow}px ${option.blurShadow}px ${option.colorShadow}` : 'none' }}>
        <time dateTime={date.toISOString()}>{stacked ? <><span className="screen-time__clock">{clock}</span><span className="screen-time__calendar">{calendar}</span></> : label}</time>
    </div>;
}
