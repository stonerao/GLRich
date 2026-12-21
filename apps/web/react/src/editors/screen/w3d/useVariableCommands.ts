import { useSceneRuntimeCommands } from './commands';
const emptyProject = {};
export function useSceneVariableCommands(id: string, enabled: boolean) {
    useSceneRuntimeCommands(id, emptyProject, enabled);
}
