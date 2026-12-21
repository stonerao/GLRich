import type { ModelField, ModelRelation } from '../../../../api/models';
import type { ModelDraft } from '../draft';

export const relationSource = (relation: ModelRelation, factTable?: string) => relation.factTable || relation.sourceTable || factTable || '';
export function fieldSourceName(field: ModelField, factTable?: string) {
    const name = field.sourceField || field.fieldName, table = field.sourceTable || factTable;
    return table ? name.replace(table + '.', '') : name;
}

export function planRelationRemoval(model: ModelDraft, table: string) {
    const removed = new Set([table]);
    let changed = true;
    while (changed) {
        changed = false;
        for (const relation of model.dimensionTables) if (removed.has(relationSource(relation, model.factTable)) && !removed.has(relation.dimensionTable)) {
            removed.add(relation.dimensionTable);
            changed = true;
        }
    }
    const relations = model.dimensionTables.filter(relation => !removed.has(relation.dimensionTable));
    const isCalculated = (field: ModelField) => Boolean(field.isCalculated) || field.fieldType === 'CALCULATED';
    const removedFields = model.fields.filter(field => !isCalculated(field) && removed.has(field.sourceTable || model.factTable || ''));
    return { tables: model.dimensionTables.filter(relation => removed.has(relation.dimensionTable)).map(relation => relation.dimensionTable), relations,
        fields: model.fields.filter(field => !removedFields.includes(field)), removedFields, calculatedFields: model.fields.filter(isCalculated) };
}
