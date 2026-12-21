import { record } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { textGradient } from './defaults';
import { TextStatus, textColor } from './style';
import { textViewValue } from './data';
import './styles.css';

export function TextGradientRenderer(props: ScreenRendererProps) {
    const { component } = props;
    const option = { ...textGradient, ...component.option },
        gradient = { ...textGradient.gradient, ...record(component.option.gradient) };
    return (
        <div className="screen-text-gradient" data-text-kind="TextGradient">
            <span
                style={{
                    ...textColor(gradient.from, gradient.to, gradient.deg),
                    fontSize: Number(option.size)
                }}
            >
                {textViewValue(props)}
            </span>
            <TextStatus dataState={props.dataState} />
        </div>
    );
}
