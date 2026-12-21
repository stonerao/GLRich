import { availableW3DComponentName, copyW3DComponent } from '@w3d/contracts';
import type { W3DComponent } from './types.js';

export { availableW3DComponentName as availableComponentName, remapW3DComponentEvents as remapComponentEvents } from '@w3d/contracts';

export function duplicateDocumentComponent(source: W3DComponent, components: W3DComponent[]): W3DComponent {
    return copyW3DComponent(source, availableW3DComponentName(source.name + '_copy', components));
}
