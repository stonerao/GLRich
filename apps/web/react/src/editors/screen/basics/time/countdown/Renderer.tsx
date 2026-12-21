import { Fragment, useRef, type CSSProperties } from 'react';
import { useComponentEvent } from '../../../data/provider';
import { useDepthVisibility } from '../../../charts/depth/visibility';
import { FlipperDigit } from '../../../indicators/flipper/Renderer';
import type { ScreenRendererProps } from '../../../types';
import { countDown } from '../defaults';
import { countdownParts, useCountdown } from './model';
import '../styles.css';

export function CountDownRenderer({ component, editing, dataState }: ScreenRendererProps) {
    const host = useRef<HTMLDivElement>(null), visibility = useDepthVisibility(host), events = useComponentEvent(component), option = { ...countDown, ...component.option };
    const source = option.useEndDate === true ? undefined : dataState;
    const available = !source?.remote || !source.loading && !source.error, canRun = !editing && events.enabled;
    const seconds = useCountdown({ ...component, option }, available, canRun, visibility.visible, source?.requestIdentity), parts = seconds === null ? [] : countdownParts(seconds, option.showDay);
    const animate = canRun && available && visibility.visible && !visibility.reducedMotion && option.flipperSpeed > 0;
    const label = parts.map(part => part.text + (option.style === '时分秒' ? part.unit : '')).join(option.style === '时分秒' ? '' : ':');
    return <div ref={host} className="screen-countdown" role="timer" aria-live="off" aria-label={seconds === null ? '暂无计时数据' : label} data-countdown-seconds={seconds ?? undefined} style={{ gap: option.flipperGap,
        '--flip-front': option.flipperTextColor, '--flip-back': option.flipperBgColor, '--flip-radius': option.flipperRadius + 'px', '--flip-width': option.flipperWidth + 'px', '--flip-height': option.flipperHeight + 'px',
        '--flip-perspective': option.flipperHeight * 2 + 'px', '--flip-border': '4px', '--flip-speed': option.flipperSpeed / 1000 + 's', '--countdown-play': animate ? 'running' : 'paused' } as CSSProperties}>
        {seconds === null ? <span role="status">{source?.error ? '计时来源不可用：' + source.error : source?.loading ? '正在加载计时数据…' : '--'}</span> : parts.map((part, index) => <Fragment key={part.unit}>
            {part.text.split('').map((value, index) => <FlipperDigit key={index} value={value} animate={animate} direction={option.flipperType} />)}
            {option.style === '时分秒' ? <span aria-hidden="true">{part.unit}</span> : index < parts.length - 1 ? <span aria-hidden="true">:</span> : null}
        </Fragment>)}
    </div>;
}
