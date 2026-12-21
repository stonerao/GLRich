import type { ScreenRendererProps } from '../../../../types';
import type { SceneControl } from '../../../../w3d/controls/scene';
import { useSceneControl } from '../../../../w3d/controls/ui/useSceneControl';

export function useSceneLegend(props: ScreenRendererProps) {
    const { component } = props;
    const retired = component.option.targetKind === 'map';
    const scene = useSceneControl({ ...props, component: { ...component, option: { ...component.option, dataMode: retired ? 'pending' : 'bound' } } }, true);
    return {
        legends: retired ? [] : scene.snapshot?.legends ?? null,
        busy: scene.busy,
        interactive: !retired && scene.interactive,
        message: retired ? 'GIS 图例来源已下线，请重新选择三维场景。' : scene.message,
        refresh: () => { if (!retired) scene.refresh(); },
        execute: async (control: SceneControl) => !retired && scene.execute(control, { value: 'categoryRef' in control ? control.categoryRef : null, data: control })
    };
}
