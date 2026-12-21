import { useId, useRef, type CSSProperties } from 'react';
import type { ComponentType } from 'react';
import type { ScreenRendererProps } from '../types';
import { useComponentEvent } from '../data/provider';
import type { ShapeProps } from './types';
import { useDecorMotion } from './motion';
import { FlowShape, PipelineShape } from './Flow';
import { BorderCommonShape } from './vectors/BorderCommon';
import { Decorates01Shape } from './vectors/Decorates01';
import { Decorates02Shape } from './vectors/Decorates02';
import { Decorates03Shape } from './vectors/Decorates03';
import { Decorates04Shape } from './vectors/Decorates04';
import { Decorates05Shape } from './vectors/Decorates05';
import { Decorates06Shape } from './vectors/Decorates06';
import { CirclePointShape } from './vectors/CirclePoint';
import './styles.css';

const shapes: Record<string, ComponentType<ShapeProps>> = {
    BorderCommon: BorderCommonShape,
    Decorates01: Decorates01Shape,
    Decorates02: Decorates02Shape,
    Decorates03: Decorates03Shape,
    Decorates04: Decorates04Shape,
    Decorates05: Decorates05Shape,
    Decorates06: Decorates06Shape,
    CirclePoint: CirclePointShape,
    PipelineH: PipelineShape,
    PipelineV: PipelineShape,
    FlowChartLine: FlowShape
};
export function DecorRenderer({ component, editing, dataState }: ScreenRendererProps) {
    const host = useRef<HTMLDivElement>(null),
        id = useId(),
        events = useComponentEvent(component),
        key = component.key || component.chartConfig?.key || '';
    const signature = JSON.stringify([key, component.option, component.attr.w, component.attr.h]);
    const active = useDecorMotion(
            host,
            !editing && events.enabled && !dataState?.loading && !dataState?.error,
            signature,
            Number(component.option.dur ?? 3) / 2
        ),
        Shape = shapes[key];
    return (
        <div
            ref={host}
            className="screen-decor"
            data-decor-kind={key}
            role="img"
            aria-label={component.chartConfig?.title || key}
            style={{ '--decor-play': active ? 'running' : 'paused' } as CSSProperties}
        >
            <Shape
                component={component}
                prefix={
                    'decor-' +
                    component.id.replace(/[^a-zA-Z0-9_-]/g, '') +
                    '-' +
                    id.replace(/[^a-zA-Z0-9_-]/g, '')
                }
            />
        </div>
    );
}
