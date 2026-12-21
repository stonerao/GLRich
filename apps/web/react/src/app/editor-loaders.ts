import type { LoaderFunctionArgs, ShouldRevalidateFunction } from 'react-router-dom';
import { SUBROUTE_PARAMETER_PREFIX } from '@w3d/screen-core/blueprint';
import { readToken } from '../api/client';
import { fetchEditorProject, fetchProjectDirectory } from '../api/projects';
import { fetchW3DProject } from '../api/w3d';
import { pageReference } from '../editors/screen/controls/navigation/model';
import { isOverview } from '../editors/screen/overview/route';
import { previewPageUid, previewSubrouteUid } from '../editors/screen/subroutes/model';

export interface EditorProjectLoad<T> {
    actor: string;
    project: Promise<T>;
}

function startProjectLoad<T>({ params, request }: LoaderFunctionArgs, fetch: (id: string, signal: AbortSignal) => Promise<T>): EditorProjectLoad<T> | null {
    const actor = readToken();
    if (!actor || !params.projectId) return null;
    const project = fetch(params.projectId, request.signal);
    // 编辑器代码仍在加载时，请求也可能先失败。由编辑器消费原 Promise 并显示可重试的错误。
    void project.catch(() => undefined);
    return { actor, project };
}

type ProjectRequest = ReturnType<typeof fetchEditorProject>;
type PageNavigation = (project: ProjectRequest, actor: string, signal: AbortSignal) => void;
let pendingPage: { id: string; pageUid: string; actor: string; project: ProjectRequest; controller: AbortController; onNavigate?: PageNavigation } | undefined;
let openingPage: AbortController | undefined;

// 在双击重命名的判定窗口内只读预取。仅紧接着的同一目标导航可以接管请求。
export function prefetchEditorPage(id: string, pageUid: string, onNavigate?: PageNavigation) {
    const controller = new AbortController();
    const pending = { id, pageUid, actor: readToken(), controller, project: fetchEditorProject(id, controller.signal), onNavigate };
    pendingPage = pending;
    void pending.project.catch(() => { if (pendingPage === pending) pendingPage = undefined; });
    return () => {
        if (pendingPage !== pending) return;
        pendingPage = undefined;
        controller.abort();
    };
}

export function loadScreenProject(args: LoaderFunctionArgs) {
    // 上一次 loader 可能已经返回，但路由还没提交，此时 request.signal 不一定再触发 abort。
    openingPage?.abort();
    openingPage = undefined;
    const query = new URL(args.request.url).searchParams;
    if (isOverview(query)) return null;
    const pending = pendingPage;
    if (pending && pending.id === args.params.projectId && pending.pageUid === pageReference(query) && pending.actor === readToken()) {
        pendingPage = undefined;
        const { signal } = args.request, { controller } = pending;
        if (signal.aborted) controller.abort();
        else signal.addEventListener('abort', () => controller.abort(), { once: true });
        controller.signal.throwIfAborted();
        openingPage = controller;
        pending.onNavigate?.(pending.project, pending.actor, controller.signal);
        return { actor: pending.actor, project: pending.project };
    }
    return startProjectLoad(args, fetchEditorProject);
}

export const loadScreenPreview = (args: LoaderFunctionArgs) =>
    startProjectLoad(args, new URL(args.request.url).searchParams.get('releaseId') ? fetchProjectDirectory : fetchEditorProject);

function parentSearch(url: URL) {
    const search = new URLSearchParams(url.search);
    for (const key of [...search.keys()]) {
        if (key === 'subPageUid' || key.startsWith(SUBROUTE_PARAMETER_PREFIX)) search.delete(key);
    }
    return search.toString();
}

export const shouldLoadScreenPreview: ShouldRevalidateFunction = ({ currentParams, nextParams, currentUrl, nextUrl, formMethod, defaultShouldRevalidate }) => {
    if (!defaultShouldRevalidate) return false;
    if (formMethod || currentParams.projectId !== nextParams.projectId || currentUrl.href === nextUrl.href) return true;
    const currentPath = currentParams['*'], nextPath = nextParams['*'];
    const currentChild = previewSubrouteUid(currentUrl.searchParams, currentPath), nextChild = previewSubrouteUid(nextUrl.searchParams, nextPath);
    const parent = previewPageUid(currentUrl.searchParams, currentPath);
    // 子页路由与 sub.* 参数由子视口消费，母页和版本参数保持不变时沿用现有快照。
    return (!currentChild && !nextChild) || !parent || parent !== previewPageUid(nextUrl.searchParams, nextPath) ||
        parentSearch(currentUrl) !== parentSearch(nextUrl);
};

export const shouldLoadScreenProject: ShouldRevalidateFunction = ({ currentParams, nextParams, currentUrl, nextUrl, defaultShouldRevalidate }) =>
    defaultShouldRevalidate && (currentParams.projectId !== nextParams.projectId ||
        isOverview(currentUrl.searchParams) !== isOverview(nextUrl.searchParams) ||
        pageReference(currentUrl.searchParams) !== pageReference(nextUrl.searchParams));

export const loadSceneProject = (args: LoaderFunctionArgs) => startProjectLoad(args, fetchW3DProject);
