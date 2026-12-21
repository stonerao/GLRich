import { Button, FieldRow, Select, Textarea } from '@w3d/ui';
import { createComponentMetadata } from '@w3d/components/catalog';
import { type Config, type W3DProject } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { EventTargets } from './Targets.js';
import { EventMaterial } from './Material.js';
import { EventParameters } from './Parameters.js';
import { hasLegacyParameters } from './references.js';
import { addPickedEventTarget } from './targetTree.js';
import { currentMethodTarget, defaultMethodParameters, findMethodDefinition, methodParameters, readMethodObject, setMethodParameter } from './methodValues.js';
import { CameraPayloadEditor } from './camera/Editor.js';
import { defaultCameraPayload } from './camera/data.js';

export type PickEventTarget = (componentId?: string, onPick?: (target: { meshName: string; nodePath: string }) => void) => void;

export function EventMethod({ data, project, runtime, update, pickTarget }: { data: Config; project: W3DProject; runtime: W3DRuntime | null; update(patch: Config): void; pickTarget: PickEventTarget }) {
    const component = project.components.find(item => item.id === data.targetComponentId);
    const methods = createComponentMetadata(component?.type || '')?.methods || [];
    const method = findMethodDefinition(methods, data.methodName), parameters = methodParameters(data.parameters);
    const specialized = component?.type === 'ModelLoader' && !hasLegacyParameters(parameters);
    const targets = specialized && method?.params?.some(param => param.name === 'targets');
    const normalizedMethod = String(data.methodName || '').trim().toLowerCase();
    const material = specialized && ['setmeshesmaterial', 'updatemeshesmaterial'].includes(normalizedMethod);
    const camera = component?.type === 'CameraJump' && !hasLegacyParameters(parameters) && ['jumptopoint', 'jumptomesh'].includes(normalizedMethod);
    const target = readMethodObject(parameters, 'targets');
    const setParameters = (parameters: Config[]) => update({ parameters });
    const hidden = new Set([...(targets ? ['targets'] : []), ...(material ? ['materialProps'] : []), ...(camera ? ['payload'] : [])]);
    const others = parameters.filter(parameter => !hidden.has(String(parameter.key || '').trim()));
    const methodOptions = methods.map(method => ({ value: method.name, label: method.title && method.title !== method.name ? `${method.title} (${method.name})` : method.name }));
    if (data.methodName && !methodOptions.some(option => option.value === data.methodName)) methodOptions.push({ value: String(data.methodName), label: String(data.methodName) });
    return <>
        <FieldRow label="目标组件"><Select label="目标组件" value={String(data.targetComponentId || '')} options={project.components.map(item => ({ value: item.id, label: item.name }))} onValueChange={targetComponentId => update({ targetComponentId, methodName: '', parameters: [] })} /></FieldRow>
        <FieldRow label="组件方法"><Select label="组件方法" value={String(data.methodName || '')} options={methodOptions} onValueChange={methodName => update({ methodName, parameters: component?.type === 'CameraJump' && ['jumptopoint', 'jumptomesh'].includes(methodName.toLowerCase()) ? [{ key: 'payload', value: JSON.stringify(defaultCameraPayload(methodName, project)) }] : defaultMethodParameters(methods.find(method => method.name === methodName)) })} /></FieldRow>
        {method?.description && <p>{method.description}</p>}
        {targets && component && <section aria-label="方法作用目标">
            <Button size="sm" onClick={() => setParameters(setMethodParameter(parameters, 'targets', currentMethodTarget))}>使用当前命中对象</Button>
            {target.value ? <EventTargets key={component.id + ':' + String(data.methodName)} component={component} runtime={runtime} value={target.value} onChange={value => setParameters(setMethodParameter(parameters, 'targets', value))} onPick={() => pickTarget(component.id, picked => setParameters(setMethodParameter(parameters, 'targets', addPickedEventTarget(target.value, picked))))} />
                : <><FieldRow label="目标表达式"><Textarea spellCheck={false} aria-label="目标表达式" value={target.expression} onChange={event => setParameters(setMethodParameter(parameters, 'targets', event.target.value))} /></FieldRow><Button onClick={() => setParameters(setMethodParameter(parameters, 'targets', { mode: 'target', meshNames: [], nodePaths: [], includeChildren: true }))}>选择固定目标</Button></>}
        </section>}
        {material && <EventMaterial parameters={parameters} onChange={setParameters} />}
        {camera && <CameraPayloadEditor key={String(data.targetComponentId) + ':' + String(data.methodName)} method={normalizedMethod} parameters={parameters} project={project} runtime={runtime} onChange={setParameters} pickTarget={pickTarget} />}
        <EventParameters value={others} definitions={(method?.params || []).filter(parameter => !hidden.has(parameter.name))} onChange={rows => setParameters([...parameters.filter(parameter => hidden.has(String(parameter.key || '').trim())), ...rows])} />
    </>;
}
