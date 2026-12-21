import { ScreenProjectRoute } from './ProjectRoute';
import { ScreenWorkspace } from './ScreenWorkspace';

export function EditorRoute({ sourceEditor = false }: { sourceEditor?: boolean }) {
    return <ScreenProjectRoute Workspace={ScreenWorkspace} sourceEditor={sourceEditor} />;
}
