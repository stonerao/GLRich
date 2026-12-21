import type { CSSProperties } from 'react';
import { useAssetFont } from '../../../../api/assets/provider';
import { useActivePageStyle } from '../../controls/navigation/Context';
import { useComponentRuntime } from '../../data/provider';
import type { ScreenRendererProps } from '../../types';
import { textCommon } from './defaults';
import { useTextEvents } from './data';
import { Affix, TextStatus, textColor, textFontFamily } from './style';
import './styles.css';

export function TextCommonRenderer(props: ScreenRendererProps) {
    const { component } = props;
    const { current, style: overrides } = useActivePageStyle(component.option.activePageStyle);
    const liveColor = useComponentRuntime()?.scope.overlays.value(component.id, 'option', 'fontColor')?.value;
    const option = { ...textCommon, ...component.option, ...overrides },
        { text, enabled } = useTextEvents(props, true),
        fontError = useAssetFont(String(option.fontId || ''));
    const style: CSSProperties = {
            ...textColor(liveColor ?? option.fontColor, liveColor ? null : option.fontColorEnd, option.fontColorAngle),
            fontStyle: option.fontStyle === 'italic' ? 'italic' : 'normal'
        },
        href = option.link ? String(option.linkHead || '') + String(option.link) : '';
    return (
        <div
            className="screen-text-common"
            data-text-kind="TextCommon"
            aria-current={current ? 'page' : undefined}
            style={{
                justifyContent: ['left', 'start'].includes(String(option.textAlign))
                    ? 'flex-start'
                    : ['right', 'end'].includes(String(option.textAlign))
                      ? 'flex-end'
                      : 'center'
            }}
        >
            <div
                className="screen-text-common-content"
                style={{
                    padding: `${option.paddingY}px ${option.paddingX}px`,
                    fontFamily: textFontFamily(option),
                    fontSize: Number(option.fontSize),
                    letterSpacing: Number(option.letterSpacing),
                    fontWeight: String(option.fontWeight),
                    writingMode: option.writingMode as CSSProperties['writingMode'],
                    border: `${option.borderWidth}px solid ${option.borderColor}`,
                    borderRadius: Number(option.borderRadius),
                    backgroundColor: String(option.backgroundColor)
                }}
            >
                <Affix option={option} side="prefix" />
                {href && enabled ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" style={style}>
                        {text}
                    </a>
                ) : (
                    <span style={style}>{text}</span>
                )}
                <Affix option={option} side="suffix" />
            </div>
            {fontError && (
                <span className="screen-basic-warning" role="status">
                    字体加载失败
                </span>
            )}
            <TextStatus dataState={props.dataState} />
        </div>
    );
}
