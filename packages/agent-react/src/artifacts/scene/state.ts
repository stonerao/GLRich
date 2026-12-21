import { useSyncExternalStore } from 'react';
import { emptySceneDesign, type SceneDesignController } from './controller';

const subscribeEmpty = () => () => undefined, getEmpty = () => emptySceneDesign;
export function useSceneDesignState(controller?: SceneDesignController) {
    return useSyncExternalStore(controller?.subscribe || subscribeEmpty, controller?.getSnapshot || getEmpty);
}
