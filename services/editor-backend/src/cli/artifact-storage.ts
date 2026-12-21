import { join } from 'node:path';
import { getW3DRuntimePaths } from '../config/runtime-paths';

export const cliArtifactRoot = () => join(getW3DRuntimePaths().exportRoot, 'cli-artifacts');
export const cliArtifactPath = (id: string, token: string) => join(cliArtifactRoot(), id + '-' + token);
