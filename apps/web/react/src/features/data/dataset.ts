import type { AccessDefinition } from '../../api/data-access';
import type { SavedModel } from '../../api/models';

export type Dataset = { kind: 'access'; value: AccessDefinition } | { kind: 'model'; value: SavedModel };

export function datasetName(item: Dataset) {
    return item.kind === 'model' ? item.value.modelName : item.value.accessName || item.value.accessCode;
}
