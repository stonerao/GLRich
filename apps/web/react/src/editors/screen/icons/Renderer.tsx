import { useRef } from 'react';
import { componentText } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../types';
import { useComponentEvent } from '../data/provider';
import { useDepthVisibility } from '../charts/depth/visibility';
import { IconGlyph } from './Glyph';
import { option as defaults } from '../components/Icons/Default/Icon/defaults';

export function IconRenderer({ component, editing, dataState }: ScreenRendererProps) {
    const host = useRef<HTMLDivElement>(null),
        events = useComponentEvent(component),
        visibility = useDepthVisibility(host),
        option = { ...defaults, ...component.option };
    const icon =
        dataState?.remote && (dataState.loading || dataState.error)
            ? ''
            : componentText({ ...component, option });
    return (
        <div ref={host} className="screen-icon-renderer">
            <IconGlyph
                icon={icon}
                color={option.color}
                size={option.size}
                rotate={option.rotate}
                label={component.chartConfig?.title || icon}
                playing={
                    !editing && events.enabled && visibility.visible && !visibility.reducedMotion
                }
            />
        </div>
    );
}
