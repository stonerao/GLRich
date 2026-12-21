import type { ReactNode } from 'react';
import type { AnalysisRow } from '@w3d/screen-core';
import { useComponentEvent } from '../../data/provider';
import type { ScreenRendererProps } from '../../types';
import { PresentationCell } from './PresentationCell';
import { basicColumnPresentation, formatBasicPresentation } from './presentation';

export function useRecordActivation({ component, editing }: Pick<ScreenRendererProps, 'component' | 'editing'>) {
    const events = useComponentEvent(component);
    if (editing || !events.enabled) return undefined;
    return (row: AnalysisRow, index: number) => { void events.emit('rowClick', { rowData: row, rowIndex: index }); };
}

export function RecordRow({ activate, children }: { activate?: () => void; children: ReactNode }) {
    return <tr tabIndex={activate ? 0 : undefined} onClick={activate && (event => {
        if (event.defaultPrevented || !(event.target instanceof Element) || event.target.closest('button,a,input,select,textarea,details,[data-runtime-control]')) return;
        activate();
    })} onKeyDown={activate && (event => {
        if (event.target === event.currentTarget && !event.defaultPrevented && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            activate();
        }
    })}>{children}</tr>;
}

export function RecordCell({ field, settings, value, text, tooltip, interactive, activate }: {
    field: string; settings: unknown; value: unknown; text: string; tooltip?: string; interactive: boolean; activate?: () => void;
}) {
    const presentation = basicColumnPresentation(settings, field);
    return <td title={tooltip === undefined || !presentation ? tooltip : formatBasicPresentation(value, presentation, tooltip)}>
        {presentation ? <PresentationCell value={value} presentation={presentation} fallbackText={text} interactive={interactive} activate={activate} /> : text}
    </td>;
}
