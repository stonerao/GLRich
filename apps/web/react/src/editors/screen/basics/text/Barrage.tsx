import { useRef, type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../types';
import { textBarrage } from './defaults';
import { textMotionPeriod, useTextMotion, useTextSize } from './motion';
import { textViewValue } from './data';
import { TextStatus } from './style';
import './styles.css';

export function TextBarrageRenderer(props: ScreenRendererProps) {
    const { component } = props,
        option = { ...textBarrage, ...component.option },
        text = textViewValue(props),
        host = useRef<HTMLDivElement>(null),
        content = useRef<HTMLSpanElement>(null),
        size = useTextSize(host, content, text),
        duration = textMotionPeriod(size.width + size.textWidth, Number(option.animationSpeed)),
        motion = useTextMotion(host, props, text !== '' && duration > 0);
    return (
        <div
            ref={host}
            className="screen-text-barrage"
            data-text-kind="TextBarrage"
            data-text-motion={motion.animate ? 'animate' : 'static'}
            style={{ '--text-play': motion.play } as CSSProperties}
        >
            <span
                ref={content}
                className="screen-text-barrage-content"
                style={{
                    color: String(option.fontColor),
                    fontSize: Number(option.fontSize),
                    fontWeight: String(option.fontWeight),
                    letterSpacing: Number(option.letterSpacing),
                    textShadow: option.showShadow
                        ? `${option.hShadow}px ${option.vShadow}px ${option.blurShadow}px ${option.colorShadow}`
                        : 'none',
                    animationDuration: duration + 's',
                    animationDelay: option.animationTime + 's'
                }}
            >
                {text}
            </span>
            <TextStatus dataState={props.dataState} />
        </div>
    );
}
