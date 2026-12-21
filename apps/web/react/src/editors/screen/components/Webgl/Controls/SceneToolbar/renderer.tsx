import type { ScreenRendererProps } from '../../../../types';
import { WorkspaceRenderer } from '../../../../industrial/workspace/Workspace';
import { WorkspacePanelRenderer } from '../../../../industrial/workspace/Panels';
import { IndustrialControlsRenderer } from '../../../../industrial/workspace/Controls';
import { GenericSceneToolbar } from '../../../../industrial/workspace/Generic';

export function SceneToolbarRenderer(props: ScreenRendererProps) {
    const option = props.component.option;
    if (option.runtimeMode !== 'industrial') return <GenericSceneToolbar {...props} />;
    if (option.variant === 'workspace') return <WorkspaceRenderer {...props} />;
    if (option.variant === 'trend-panel' || option.variant === 'workspace-panel') return <WorkspacePanelRenderer {...props} />;
    return <IndustrialControlsRenderer {...props} />;
}
