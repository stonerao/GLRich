import { useEffect, useRef, type CSSProperties } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { useAssetFont, useAssetUrl } from '../../../../api/assets/provider';
import type { ScreenRendererProps } from '../../types';
import { textParagraph } from './defaults';
import { useTextEvents } from './data';
import { textMotionPeriod, useTextMotion, useTextSize } from './motion';
import { TextStatus, textFontFamily } from './style';
import './styles.css';

export function TextParagraphRenderer(props: ScreenRendererProps) {
    const { component } = props,
        option: DataRecord = { ...textParagraph, ...component.option },
        { text } = useTextEvents(props),
        host = useRef<HTMLDivElement>(null),
        inner = useRef<HTMLDivElement>(null),
        size = useTextSize(host, inner, text),
        fontError = useAssetFont(String(option.fontId || '')),
        image = useAssetUrl(String(option.backgroundImage || ''));
    const animation = String(option.animationType),
        distance = animation === 'marquee' ? size.textHeight + 20 : size.height + size.textHeight,
        duration = textMotionPeriod(distance, Number(option.animationSpeed)),
        motion = useTextMotion(
            host,
            props,
            text !== '' && option.visible !== false &&
                ['scrollUp', 'scrollDown', 'marquee'].includes(animation) &&
                duration > 0 &&
                !fontError &&
                !image.error
        );
    useEffect(() => {
        if (host.current) host.current.scrollTop = 0;
    }, [animation, text]);
    const style: CSSProperties = {
        fontFamily: textFontFamily(option, '微软雅黑'),
        color: String(option.fontColor),
        fontWeight: String(option.fontWeight),
        fontSize: Number(option.fontSize),
        lineHeight: `${option.lineHeight}px`,
        textAlign: option.textAlign as CSSProperties['textAlign'],
        whiteSpace: option.showEllipsis ? 'nowrap' : 'pre-wrap',
        overflow: option.showEllipsis ? 'hidden' : 'visible',
        textOverflow: option.showEllipsis ? 'ellipsis' : 'clip',
        overflowWrap: 'anywhere'
    };
    return (
        <div
            ref={host}
            className="screen-text-paragraph"
            data-text-kind="TextParagraph"
            data-animation={animation}
            data-text-motion={motion.animate ? 'animate' : 'static'}
            data-scrollbar={option.showScrollbar ? 'show' : 'hide'}
            style={
                {
                    display: option.visible === false ? 'none' : undefined,
                    backgroundColor: String(option.backgroundColor),
                    backgroundImage: image.url ? `url(${JSON.stringify(image.url)})` : undefined,
                    border: `${option.borderWidth}px solid ${option.borderColor}`,
                    overflow:
                        motion.animate || option.showEllipsis || !option.showScrollbar
                            ? 'hidden'
                            : 'auto',
                    '--text-play': motion.play,
                    '--paragraph-duration': duration + 's',
                    '--paragraph-delay': option.animationDelay + 'ms',
                    '--paragraph-start': size.height + 'px',
                    '--paragraph-end': -size.textHeight + 'px',
                    '--paragraph-cycle': -(size.textHeight + 20) + 'px'
                } as CSSProperties
            }
        >
            <div
                className="screen-text-paragraph-content"
                style={{ justifyContent: String(option.verticalAlign) }}
            >
                <div ref={inner} style={style}>
                    {text}
                </div>
                {animation === 'marquee' && motion.animate && (
                    <div style={style} aria-hidden="true">
                        {text}
                    </div>
                )}
            </div>
            {(image.error || fontError) && (
                <span className="screen-basic-warning" role="status">
                    {[image.error ? '背景资源加载失败' : '', fontError ? '字体加载失败' : '']
                        .filter(Boolean)
                        .join('；')}
                </span>
            )}
            <TextStatus dataState={props.dataState} />
        </div>
    );
}
