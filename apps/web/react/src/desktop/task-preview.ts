import { ApiError } from '../api/client';
import { fetchAgentExecution } from '../api/agent';
import type { AgentRunResponse } from '../api/agent/types';
import { fetchPage } from '../api/projects';
import { assertPreviewRevision } from '../editors/preview-revision';
import { subrouteHref } from '../editors/screen/subroutes/model';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { AgentHost } from '@w3d/agent-react/core/types';
import type { Destination } from './handoff';
import { desktopTabs, workspaceHref } from './tabs';

type Preview = Pick<Destination, 'project' | 'page' | 'parent' | 'title' | 'requestId'> & { runId?: string };

function readPreview(key: string): Preview | undefined {
    const value = localStorage.getItem(key);
    if (!value) return;
    try { return JSON.parse(value); }
    catch { localStorage.removeItem(key); }
}

// 每个编辑页仅保留最后一次预览意图。重开宿主时即使助手面板隐藏，也只需回读原任务。
export function trackTaskPreview(user: string, client: AgentClient, target: AgentHost['pageTarget'], active: () => boolean, signal: AbortSignal) {
    if (!target) return;
    const { projectId, pageUid } = target;
    const key = 'glrich.agent.preview.page:' + JSON.stringify([user, projectId, pageUid]);
    const matches = (run: AgentRunResponse) => run.projectId === projectId && run.pageUid === pageUid && !run.runtimeOnly;
    let pending = readPreview(key), checked: AgentRunResponse | null | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    function remember({ requestId, project, page, parent, title, runId }: Preview) {
        pending = { requestId, project, page, parent, title, runId };
        localStorage.setItem(key, JSON.stringify(pending));
        checked = undefined;
    }
    function forget(requestId: string) {
        if (pending?.requestId !== requestId) return;
        pending = undefined;
        if (readPreview(key)?.requestId === requestId) localStorage.removeItem(key);
    }
    async function verify(task: Preview, runId: string, attempt = 0) {
        const origin = checked;
        const current = () => active() && pending === task && checked === origin && origin === client.getSnapshot().run &&
            readPreview(key)?.requestId === task.requestId;
        if (!current()) return;
        try {
            const detail = client.getSnapshot().execution;
            const { run, steps } = detail?.run.id === runId && detail.run.status === 'SUCCEEDED'
                ? detail : await fetchAgentExecution(runId, signal);
            if (!current()) return;
            if (run.id !== runId || run.clientRequestId !== task.requestId || !matches(run)) {
                throw new Error('预览回执与原任务不符，请在原页面核对结果');
            }
            if (run.status === 'FAILED' || run.status === 'CANCELLED') return forget(task.requestId);
            if (run.status !== 'SUCCEEDED') return;
            const receipt = [...steps].reverse().find(step => step.status === 'SUCCEEDED' && step.result?.committed === true)?.result;
            const revision = receipt?.draftRevision;
            if (!Number.isSafeInteger(revision) || (receipt?.pageUid && receipt.pageUid !== pageUid) || (receipt?.projectId && receipt.projectId !== projectId)) {
                throw new Error('尚未核实目标页保存版本，未自动打开预览。请在原页面核对结果');
            }
            const saved = await fetchPage(projectId, pageUid, signal);
            if (!current()) return;
            if (saved?.pageUid !== pageUid || (saved.parentPageUid || undefined) !== task.parent) {
                throw new Error('目标页或所属父页已变化，未自动打开预览');
            }
            // 预览必须严格等于写入回执版本，不能像编辑器同步一样采纳更高的版本。
            assertPreviewRevision(String(revision), saved.draftRevision);
            const base = new URL(workspaceHref('/glrich/chart/preview/' + encodeURIComponent(projectId)), location.href);
            const url = subrouteHref(base.href, task.parent || pageUid, task.parent ? pageUid : '');
            url.searchParams.set('expectedRevision', String(revision));
            if (desktopTabs()?.open(url.href, task.title + ' · 预览')) forget(task.requestId);
        } catch (error) {
            if (!current()) return;
            if (error instanceof ApiError && [0, 408, 429, 500, 502, 503, 504].includes(error.status)) {
                if (attempt < 2) {
                    retry = setTimeout(() => { void verify(task, runId, attempt + 1); }, 500 * 2 ** attempt);
                    return;
                }
                client.reportError(new Error('暂时无法核实预览，请刷新任务状态重试。已保存的操作不会重发'));
                return;
            }
            forget(task.requestId);
            client.reportError(error);
        }
    }
    function observe() {
        const { run, execution, executionError, loadingExecution, restoring, executing, submitting, approving } = client.getSnapshot();
        if (!active() || checked === run || (run && !matches(run)) || (!run && checked !== undefined)) return;
        if (run && !pending) {
            checked = run;
            const legacyKey = 'glrich.agent.preview:' + user + ':' + run.clientRequestId;
            const legacy = readPreview(legacyKey);
            if (legacy?.project === projectId && legacy.page === pageUid) {
                remember({ ...legacy, requestId: run.clientRequestId, runId: run.id });
                localStorage.removeItem(legacyKey);
            }
        }
        if (!pending || pending.project !== projectId || pending.page !== pageUid) return;
        if (run) {
            if (pending.requestId !== run.clientRequestId || (pending.runId && pending.runId !== run.id)) return;
            if (!pending.runId) remember({ ...pending, runId: run.id });
            if (run.status === 'FAILED' || run.status === 'CANCELLED') return forget(pending.requestId);
            if (run.status !== 'SUCCEEDED') return;
            // 在线任务由客户端统一加载执行明细，仅在恢复或该次查询失败时单独回读。
            if (!executionError && execution?.run.status !== 'SUCCEEDED') return;
        }
        if (!pending.runId || loadingExecution || restoring || executing || submitting || approving) return;
        checked = run;
        clearTimeout(retry);
        void verify(pending, pending.runId);
    }
    const unsubscribe = client.subscribe(observe);
    signal.addEventListener('abort', () => { clearTimeout(retry); unsubscribe(); }, { once: true });
    observe();
    return { remember, forget };
}
