import { FieldRow, ValueField, type ValueFieldDefinition } from '@w3d/ui';

const fields: (ValueFieldDefinition & { name: string })[] = [
    { name: 'fontSize', label: '字号', kind: 'number', min: 1, unit: 'px' },
    { name: 'fontColor', label: '文字颜色', kind: 'color' },
    { name: 'visible', label: '显示内容', kind: 'boolean' }
];
export function ComponentFields({ values, onCommit }: { values: Record<string, unknown>; onCommit: (field: string, value: unknown) => void }) {
    return <>{fields.map(field => <FieldRow key={field.name} label={field.label}>
        <ValueField definition={field} value={values[field.name]} onValueCommit={value => onCommit(field.name, value)} />
    </FieldRow>)}</>;
}
