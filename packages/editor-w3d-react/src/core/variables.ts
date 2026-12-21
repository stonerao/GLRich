import { availableSceneVariables, upsertAuthorVariable as saveSceneVariable, type VariableRuntime } from '@w3d/variables';
import type { Config, W3DProject } from './types.js';

export { authorVariables, bindingFields, importAuthorVariables, removeAuthorVariable, type AuthorVariable, type AvailableVariable } from '@w3d/variables';

export function availableVariables(project: W3DProject, pageVariables?: VariableRuntime) {
    return availableSceneVariables(project, pageVariables?.list('page'));
}

export function upsertAuthorVariable(project: W3DProject, value: Config, id?: string, pageVariables?: VariableRuntime) {
    return saveSceneVariable(project, value, id, pageVariables?.list('page'));
}
