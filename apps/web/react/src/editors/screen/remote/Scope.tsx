import {
    createContext,
    useContext,
    useEffect,
    useLayoutEffect,
    useState,
    type ReactNode
} from 'react';
import { createPortal } from 'react-dom';
import type { Project, ProjectPage } from '../../../api/projects';
import { readToken } from '../../../api/client';
import { createProjectRemote } from './project';
import type { RemotePageSession } from './session';
import { RemotePageBridge } from './Bridge';
import { RemoteStatus } from './Status';

type PreviewProject = Pick<Project, 'id' | 'pages'>;
type Navigation = { project: PreviewProject; pageUid: string; navigate: (uid: string) => void };

function createScope(apiBaseUrl: string | undefined) {
    let session: RemotePageSession | null = null,
        navigation: Navigation | undefined;
    return {
        session(project: PreviewProject) {
            const token = readToken();
            if (!apiBaseUrl || !token) return null;
            session ||= createProjectRemote({
                projectId: project.id,
                token,
                apiBaseUrl,
                pages: () =>
                    (navigation?.project.pages || project.pages || []).filter(
                        (page) => page.pageRole !== 'control'
                    ),
                currentPage: () => navigation?.pageUid || '',
                navigate: (uid) => navigation?.navigate(uid)
            });
            return session;
        },
        bind(next: Navigation) {
            navigation = next;
        },
        stop() {
            session?.stop();
        },
        dispose() {
            session?.dispose();
            navigation = undefined;
        }
    };
}

const RemoteScopeContext = createContext<ReturnType<typeof createScope> | null>(null);

export function ProjectRemoteScope({
    apiBaseUrl,
    children
}: {
    apiBaseUrl: string | undefined;
    children: ReactNode;
}) {
    const [scope] = useState(() => createScope(apiBaseUrl));
    useEffect(() => () => scope.dispose(), [scope]);
    return <RemoteScopeContext value={scope}>{children}</RemoteScopeContext>;
}

export function useProjectRemoteScope() {
    const scope = useContext(RemoteScopeContext);
    if (!scope) throw Error('预览远控缺少工程上下文');
    return scope;
}

export function ProjectRemoteOverlay({
    project,
    page,
    navigate,
    statusContainer
}: {
    project: PreviewProject;
    page: ProjectPage;
    navigate: (uid: string) => void;
    statusContainer: HTMLElement | null;
}) {
    const scope = useProjectRemoteScope(),
        demo = scope.session(project);
    useLayoutEffect(() => {
        scope.bind({ project, pageUid: page.pageUid, navigate });
    }, [scope, project, page.pageUid, navigate]);
    if (!demo) return null;
    return (
        <>
            <RemotePageBridge
                demo={demo}
                pageUid={page.pageUid}
                role={page.pageRole === 'control' ? 'control' : 'display'}
            />
            {statusContainer && createPortal(<RemoteStatus demo={demo} preview />, statusContainer)}
        </>
    );
}
