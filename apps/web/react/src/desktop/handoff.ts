import { readToken } from '../api/client';
import { fetchProject, fetchProjects } from '../api/projects';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { AgentHost } from '@w3d/agent-react/core/types';
import { desktopTabs, workspaceHref } from './tabs';
import { trackTaskPreview } from './task-preview';

export interface Destination {
    user: string; project: string; page?: string; parent?: string; title: string; requestId: string;
    modelId?: string; skill?: string; input: string; preview: boolean;
}
declare global {
    interface Window { glrichReceiveTask?: (task: Destination) => Promise<string> | undefined }
}
const unquote = (text: string) => text.trim().replace(/^[「“《"]|[」”》"]$/g, '').trim();

export async function handoff(input: string, user: string, signal: AbortSignal, modelId?: string, skill?: string) {
    const match = /^(?:(?:请|帮我|请帮我)\s*)?打开\s*(?:项目\s*([^，,。；;\n]+)|([^，,。；;\n]+?)项目)\s*[,，。；;\n]\s*(.+)$/s.exec(input.trim());
    if (!match) return null;
    const name = unquote(match[1] || match[2]), actor = readToken();
    if (!name || !actor) throw new Error('请登录后提供项目名称');
    const result = await fetchProjects({ pageNum: 1, pageSize: 100, projectName: name }, signal);
    const exact = result.records.filter(project => project.projectName === name);
    const projects = exact.length ? exact : result.records.filter(project => project.projectName.includes(name));
    if (!projects.length) throw new Error('未找到可访问的项目「' + name + '」');
    if (projects.length !== 1 || result.total > result.records.length) throw new Error('请指定唯一的项目名称，候选有 ' + projects.slice(0, 5).map(p => p.projectName).join('、'));
    const project = projects[0], scene = project.projectType === '3d';
    let instruction = match[3].trim(), page: string | undefined, parent: string | undefined;
    let title = project.projectName;
    if (!scene) {
        const selector = /^(?:请|为|在|给|进入|切换到|打开)*\s*(?:页面\s*[「“《"]([^」”》"]+)[」”》"]|([^，,。；;\n]+?)页面)(?:上|中|里)?[，,\s]*/.exec(instruction);
        const detail = await fetchProject(project.id, signal), pages = detail.pages || [];
        const pageName = selector ? unquote(selector[1] || selector[2]) : '';
        const found = pageName ? pages.filter(item => item.pageName === pageName) : pages.length === 1 ? pages : [];
        if (found.length !== 1) throw new Error('请指定唯一的页面名称。项目页面有 ' + pages.map(item => item.pageName).slice(0, 12).join('、'));
        page = found[0].pageUid; parent = found[0].parentPageUid || undefined;
        title += ' / ' + found[0].pageName;
        if (selector) instruction = instruction.slice(selector[0].length);
    }
    const preview = !scene && /(?:保存.*预览|并预览|然后预览)[。！!\s]*$/.test(instruction);
    if (preview) instruction = instruction.replace(/[，,\s]*(?:并|然后|再)?(?:保存[，,\s]*(?:并|然后|再)?)?预览[。！!\s]*$/, '').trim();
    if (!instruction) throw new Error('请说明要在「' + title + '」里执行的操作');
    signal.throwIfAborted();
    if (actor !== readToken()) throw new Error('登录已变化，已停止交接');
    const url = new URL(workspaceHref((scene ? '/glrich/w3d-editor/' : '/glrich/chart/home/') + encodeURIComponent(project.id)), location.href);
    if (page) url.searchParams.set('pageUid', page);
    const target = desktopTabs()?.open(url.href, title);
    if (!target) throw new Error('桌面工作台不可用');
    const task = { project: project.id, page, parent, title, user, input: instruction, requestId: crypto.randomUUID(), modelId, skill, preview };
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
        signal.throwIfAborted();
        if (target.closed || actor !== readToken()) throw new Error('标签页已关闭或登录已变化，未发送任务');
        const receipt = target.glrichReceiveTask?.(task);
        if (receipt) return await receipt;
        await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error('「' + title + '」尚未就绪，未发送编辑指令。请检查目标页面的权限和加载状态');
}

export function registerReceiver(user: string, client: AgentClient, host: () => AgentHost, prepare: (task: Destination) => 'wait' | 'edit' | 'blender') {
    const actor = readToken(), lifetime = new AbortController();
    const { key, pageTarget } = host();
    const active = () => {
        const current = host(), target = current.pageTarget;
        return !lifetime.signal.aborted && Boolean(actor) && readToken() === actor && !current.runtimeOnly &&
            current.key === key && target?.projectId === pageTarget?.projectId && target?.pageUid === pageTarget?.pageUid &&
            target?.editorInstanceId === pageTarget?.editorInstanceId;
    };
    const preview = trackTaskPreview(user, client, pageTarget, active, lifetime.signal);
    let delivery: { requestId: string; receipt: Promise<string> } | undefined;
    const receiver = (task: Destination) => {
        const current = host(), target = current.pageTarget, state = client.getSnapshot();
        if (!active() || task.user !== user || (current.projectId || target?.projectId) !== task.project ||
            task.page !== target?.pageUid || !task.page && !current.modeling || state.restoring ||
            current.availability && current.availability.getSnapshot().phase !== 'ready') return;
        if (delivery?.requestId === task.requestId) return delivery.receipt;
        if (state.pending?.clientRequestId === task.requestId || state.run?.clientRequestId === task.requestId) {
            return Promise.resolve('目标页签已接收该请求，请查看原任务。');
        }
        // 先等原会话与附件恢复完毕，避免在标签页重新打开时覆盖未发送的内容。
        if (!state.visible) { client.open(); return; }
        if (!client.canStartConversation() || state.pending || state.pendingContinuation || state.draftText.trim() ||
            state.archivedAt || state.componentReference || state.selectedData || state.uncertain) throw new Error('目标会话中有未完成的任务或草稿，请先处理或新建会话');
        const action = prepare(task);
        if (action === 'wait') return;
        const receipt = (async () => {
            if (action === 'blender') return '已在「' + task.title + '」准备 Blender 建模草稿。请核对模型和技能，启用插件后发送。';
            if (task.preview) preview?.remember(task);
            const accepted = await client.send(task.input, task.modelId, [], false, undefined, { desktopSkillId: task.skill, requestId: task.requestId });
            const result = client.getSnapshot();
            if (!accepted) {
                if (active() && !result.pending && result.run?.clientRequestId !== task.requestId) preview?.forget(task.requestId);
                throw new Error(result.error || '请到目标页签查看任务状态');
            }
            return '已在「' + task.title + '」接收任务。' + (result.run?.status === 'AWAITING_CONFIRMATION' ? '请在目标页签确认修改。' : '执行记录见该页签。');
        })();
        delivery = { requestId: task.requestId, receipt };
        return receipt;
    };
    window.glrichReceiveTask = receiver;
    return () => {
        lifetime.abort();
        if (window.glrichReceiveTask === receiver) delete window.glrichReceiveTask;
    };
}
