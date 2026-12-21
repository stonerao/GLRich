import { FieldRow, NumericField } from '@w3d/ui';

export function WidthField({ width, commit }: { width: number; commit: (width: number) => void }) {
    return <FieldRow label="宽度" htmlFor="component-width">
        <NumericField id="component-width" aria-label="组件宽度" value={width} min={1} unit="px"
            onValueCommit={next => { if (next !== null) commit(next); }} />
    </FieldRow>;
}
