import type { W3DProject } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { CameraPayloadEditor } from './Editor.js';
import { cameraArgumentParameters, updateCameraArguments } from './data.js';

export function CameraArgumentsEditor({ method, args, project, runtime, disabled, onChange }: {
    method: string;
    args: unknown[];
    project: W3DProject;
    runtime: W3DRuntime | null;
    disabled?: boolean;
    onChange(args: unknown[]): void;
}) {
    return <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} aria-label="三维相机方法参数">
        <CameraPayloadEditor method={method} parameters={cameraArgumentParameters(args)} project={project} runtime={runtime} onChange={parameters => onChange(updateCameraArguments(args, parameters))} />
    </fieldset>;
}
