import { useRef, type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../types';
import { useComponentEvent } from '../../data/provider';
import { useDepthVisibility } from '../../charts/depth/visibility';
import { scalarValue } from '../../charts/standard/data';
import { option as defaults } from '../../components/Decorates/Mores/Number/defaults';
import { formatNumber, numberRule, numberTextStyle } from './model';
import { useNumberTween } from './tween';
import { NumberRuleIcon } from './RuleIcon';
import './styles.css';

export function NumberRenderer({ component, editing, dataState }: ScreenRendererProps) {
    const host = useRef<HTMLDivElement>(null),
        visibility = useDepthVisibility(host),
        events = useComponentEvent(component),
        option = { ...defaults, ...component.option };
    const target =
        dataState?.remote && (dataState.loading || dataState.error)
            ? null
            : scalarValue({ ...component, option });
    const animate = !editing && events.enabled && !visibility.reducedMotion,
        active = animate && visibility.visible;
    const value = useNumberTween(target, option.from, option.dur * 1000, animate, active),
        rule = numberRule(target, option.conditionalRender);
    const textStyle = (side: 'prefix' | 'suffix' | 'number'): CSSProperties => ({
        ...numberTextStyle(
            rule?.textColorEnabled ? rule.textColor : option[`${side}Color`],
            rule?.textColorEnabled ? rule.textColorEnd : option[`${side}ColorEnd`],
            option[`${side}ColorAngle`]
        ),
        fontSize: option[`${side}Size`],
        fontWeight: option[`${side}Bold`] ? 'bold' : 'normal',
        fontStyle: option[`${side}Italic`] ? 'italic' : 'normal',
        ...(side === 'prefix'
            ? { marginRight: option.prefixGap }
            : side === 'suffix'
              ? { marginLeft: option.suffixGap }
              : {})
    });
    const icon = (position: string) =>
        rule?.iconEnabled && rule.iconPosition === position ? (
            <span
                className="screen-number-icon"
                style={{
                    transform: `translateY(${rule.iconOffsetY}px)`,
                    ...(position === 'prefix'
                        ? { marginRight: rule.iconGap }
                        : position === 'suffix'
                          ? { marginLeft: rule.iconGap }
                          : position === 'top'
                            ? { marginBottom: rule.iconGap }
                            : { marginTop: rule.iconGap })
                }}
            >
                <NumberRuleIcon rule={rule} playing={active} />
            </span>
        ) : null;
    const style: CSSProperties = {
        justifyContent:
            option.textAlign === 'left'
                ? 'flex-start'
                : option.textAlign === 'right'
                  ? 'flex-end'
                  : 'center',
        ...(rule?.bgColorEnabled
            ? {
                  background:
                      rule.bgColorEnd && rule.bgColorEnd !== rule.bgColor
                          ? `linear-gradient(${rule.bgColorAngle}deg,${rule.bgColor},${rule.bgColorEnd})`
                          : rule.bgColor,
                  padding: rule.bgPadding,
                  borderRadius: rule.bgRadius
              }
            : {})
    };
    return (
        <div
            ref={host}
            className={
                'screen-number' +
                (rule?.iconPosition === 'top' || rule?.iconPosition === 'bottom'
                    ? ' screen-number-vertical'
                    : '')
            }
            style={style}
            data-indicator-kind="Number"
        >
            {icon('top')}
            <div className="screen-number-row">
                {icon('prefix')}
                <span style={textStyle('prefix')}>{option.prefixText}</span>
                <span className="screen-number-value" style={textStyle('number')}>
                    {formatNumber(value, option.precision, option.showSeparator)}
                </span>
                <span style={textStyle('suffix')}>{option.suffixText}</span>
                {icon('suffix')}
            </div>
            {icon('bottom')}
        </div>
    );
}
