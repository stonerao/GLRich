import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { readComponentValue } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { useComponentEvent } from '../../data/provider';
import { useDepthVisibility } from '../../charts/depth/visibility';
import { option as defaults } from '../../components/Decorates/Mores/FlipperNumber/defaults';
import './styles.css';

export function flipperCharacters(value: unknown, length: number) {
    const count = Math.max(1, Math.floor(length)),
        raw =
            typeof value === 'string' ||
            typeof value === 'boolean' ||
            (typeof value === 'number' && Number.isFinite(value))
                ? String(value)
                : null;
    return {
        raw,
        text: raw === null ? '—'.repeat(count) : raw.padStart(count, '0').slice(-count),
        overflow: raw !== null && raw.length > count
    };
}
function Digit({
    value,
    animate,
    direction
}: {
    value: string;
    animate: boolean;
    direction: string;
}) {
    const [state, setState] = useState({ from: value, to: value, moving: false, serial: 0 });
    useLayoutEffect(() => {
        setState((previous) =>
            previous.to === value && (animate || !previous.moving)
                ? previous
                : {
                      from: animate ? previous.to : value,
                      to: value,
                      moving: animate && previous.to !== value,
                      serial: previous.serial + 1
                  }
        );
    }, [value, animate]);
    return (
        <span
            className={'screen-flip-digit ' + direction + (state.moving ? ' go' : '')}
            aria-hidden="true"
            onAnimationEnd={(event) => {
                if (event.animationName.startsWith('screen-flip-'))
                    setState((previous) => ({ ...previous, from: previous.to, moving: false }));
            }}
        >
            <span key={'front-' + state.serial} className="digital front" data-front={state.from} />
            <span key={'back-' + state.serial} className="digital back" data-back={state.to} />
        </span>
    );
}
export { Digit as FlipperDigit };
export function FlipperRenderer({ component, editing, dataState }: ScreenRendererProps) {
    const host = useRef<HTMLDivElement>(null),
        visibility = useDepthVisibility(host),
        events = useComponentEvent(component),
        option = { ...defaults, ...component.option };
    const raw =
            dataState?.remote && (dataState.loading || dataState.error)
                ? null
                : readComponentValue({ ...component, option }, 'value'),
        data = flipperCharacters(raw, option.flipperLength);
    const animate =
        !editing &&
        events.enabled &&
        !visibility.reducedMotion &&
        option.flipperSpeed > 0 &&
        data.raw !== null;
    return (
        <div
            ref={host}
            className="screen-flipper"
            data-indicator-kind="FlipperNumber"
            role="img"
            aria-label={data.raw === null ? '暂无数据' : data.raw}
            title={data.raw ?? '暂无数据'}
            style={
                {
                    '--flip-front': option.flipperTextColor,
                    '--flip-back': option.flipperBgColor,
                    '--flip-radius': option.flipperRadius + 'px',
                    '--flip-width': option.flipperWidth + 'px',
                    '--flip-height': option.flipperHeight + 'px',
                    '--flip-perspective': option.flipperHeight * 2 + 'px',
                    '--flip-border': option.flipperBorderWidth * 2 + 'px',
                    '--flip-speed': option.flipperSpeed / 1000 + 's',
                    '--indicator-play': animate && visibility.visible ? 'running' : 'paused'
                } as CSSProperties
            }
        >
            <div className="screen-flipper-row" style={{ gap: option.flipperGap }}>
                {data.text.split('').map((value, index) => (
                    <Digit
                        key={index}
                        value={value}
                        animate={animate}
                        direction={option.flipperType}
                    />
                ))}
            </div>
            {data.overflow && (
                <small role="status">
                    显示末 {Math.max(1, Math.floor(option.flipperLength))} 位 · 完整值：{data.raw}
                </small>
            )}
        </div>
    );
}
