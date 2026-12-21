import { useState } from 'react';
import { useHref, useParams } from 'react-router-dom';
import { Button } from '@w3d/ui';
import { fetchProject, type Project, type ProjectPage } from '../../../api/projects';
import { useAuth } from '../../../app/auth';
import { copyText } from '../../../shared/clipboard';
import { useAction, useResource } from '../../data/useResource';
import { ResourceProjectPicker } from '../../media/ProjectPicker';
import { assertActor } from '../../organization/authority';
import { projectEditorUrl } from '../../projects/routes';
import type { Distribution } from './Distribution';

export interface CliProjectTarget {
    project: Pick<Project, 'id' | 'projectName' | 'projectType'>;
    page?: Pick<ProjectPage, 'pageUid' | 'pageName'>;
}

function connectionGuide({ project, page }: CliProjectTarget, address: URL, username: string, release: Distribution | null) {
    const origin = address.origin;
    const target = project.projectType === '3d' ? '三维' : '二维';
    return [
        `请使用 glrich Skill，通过 GLRich CLI 连接以下${target}工程。`,
        `CLI 实例地址：${origin}`,
        `工程地址：${address.href}`,
        `工程名称：${JSON.stringify(project.projectName)}，工程 ID：${project.id}`,
        ...(page ? [`目标页面：${JSON.stringify(page.pageName)}，页面 UID：${page.pageUid}`] : []),
        '',
        ...(release ? [
            `本机缺少 CLI 或 Skill 时，从本实例下载 GLRich CLI ${release.version}（含 glrich Skill）：${origin}${release.downloadPath}`,
            `确认 Node.js ${release.node}、校验 ZIP 的 SHA-256 为 ${release.sha256} 后解压，运行 node install.mjs --skill-root "<Agent 的 Skill 目录>"。`,
        ] : []),
        '运行 glrich profile list --json，优先复用实例地址匹配的配置及登录凭据。将下列 <profile> 替换为实际配置名。',
        `如需新建配置，选一个未使用的名称，运行 glrich profile add <profile> --base-url ${origin}。需要登录时运行 glrich auth login --profile <profile>，在终端输入 CLI Key。`,
        ...(username ? [`核对当前登录账号为 ${JSON.stringify(username)}。`] : []),
        'glrich auth whoami --profile <profile> --json',
        `glrich project get ${project.id} --profile <profile> --json`,
        ...(page ? [`glrich page inspect --project ${project.id} --page ${page.pageUid} --profile <profile> --json`]
            : project.projectType === '3d' ? [`glrich scene inspect --project ${project.id} --profile <profile> --json`]
            : [`glrich page list --project ${project.id} --profile <profile> --json`]),
        '先回报连接到的工程及当前草稿版本。后续工程操作使用 CLI，每次修改前读取目标的最新 draftRevision。',
    ].join('\n');
}

function ConnectionDetails({ target, release, guard }: { target: CliProjectTarget; release: Distribution | null; guard: () => void }) {
    const { project, page } = target;
    const { user } = useAuth();
    const href = useHref(projectEditorUrl(project, page?.pageUid));
    const address = new URL(href, window.location.origin);
    const guide = connectionGuide(target, address, user?.username || '', release);
    const copy = useAction();
    const [copied, setCopied] = useState(''), [manual, setManual] = useState('');
    const write = (value: string, label: string) => {
        setCopied(''); setManual('');
        void copy.run(async () => {
            guard();
            try { await copyText(value); }
            catch { setManual(value); throw Error('请选择下方文本手动复制。'); }
        }, () => setCopied('已复制' + label));
    };
    return <>
        <strong className="cli-target-name">{project.projectName}{page && ' / ' + page.pageName}</strong>
        <dl className="cli-connection-fields">
            <dt>工程地址</dt><dd>{address.href}</dd>
            <dt>CLI 实例地址</dt><dd>{address.origin}</dd>
            <dt>连接 Skill</dt><dd><code>glrich</code></dd>
        </dl>
        <div className="account-cli-inline">
            <Button size="sm" variant="primary" disabled={copy.busy} onClick={() => write(guide, '接入指令')}>复制给 Agent</Button>
            <Button size="sm" disabled={copy.busy} onClick={() => write(address.href, '工程地址')}>复制工程地址</Button>
            <span role="status">{copied}</span>
        </div>
        {copy.error && <p role="alert" className="form-error">{copy.error}</p>}
        {manual && <textarea aria-label="手动复制内容" readOnly rows={4} value={manual} onFocus={event => event.currentTarget.select()} />}
        <details><summary>连接详情</summary><dl className="cli-connection-fields">
            <dt>工程 ID</dt><dd><code>{project.id}</code></dd>
            {page && <><dt>页面 UID</dt><dd><code>{page.pageUid}</code></dd></>}
        </dl></details>
    </>;
}

export function CliProjectConnection({ current, actor, release }: { current?: CliProjectTarget; actor: string; release: Distribution | null }) {
    const { projectId } = useParams();
    const [picking, setPicking] = useState(false), [selected, setSelected] = useState<Project | null>(null);
    const [pageUid, setPageUid] = useState('');
    const guard = () => assertActor(actor, true);
    const lookupId = current ? '' : projectId || selected?.id || '';
    const detail = useResource(lookupId, async signal => {
        guard();
        const project = await fetchProject(lookupId, signal);
        guard();
        return project;
    }, Boolean(lookupId) && (Boolean(projectId) || selected?.projectType !== '3d'));
    const project = detail.data || (!projectId && selected?.projectType === '3d' ? selected : null);
    const pages = project?.projectType === '3d' ? [] : project?.pages || [];
    const page = pages.find(item => item.pageUid === pageUid) || pages.find(item => Number(item.isHome) === 1) || pages[0];
    const target = current || (project ? { project, page } : null);

    return <section className="account-cli-connection" aria-labelledby="cli-connection-title">
        <div className="cli-connection-heading"><h3 id="cli-connection-title">连接当前工程</h3>
            {!current && !projectId && <Button size="sm" onClick={() => setPicking(true)}>{selected ? '切换工程' : '选择工程'}</Button>}
        </div>
        {!current && !lookupId && <p className="muted">选择工程后可复制该工程的 CLI 接入指令。</p>}
        {detail.loading && <p role="status">正在读取工程…</p>}
        {detail.error && <p role="alert">{detail.error} <Button size="sm" onClick={detail.reload}>重试</Button></p>}
        {!current && pages.length > 1 && <label className="account-cli-inline">目标页面
            <select value={page?.pageUid} onChange={event => setPageUid(event.target.value)}>
                {pages.map(item => <option key={item.pageUid} value={item.pageUid}>{item.pageName}</option>)}
            </select>
        </label>}
        {target && <ConnectionDetails key={JSON.stringify([target.project.id, target.page?.pageUid])} target={target} guard={guard} release={release} />}
        {picking && <ResourceProjectPicker description="选择要通过 CLI 连接的工程。" guard={guard} close={() => setPicking(false)}
            choose={value => { setSelected(value); setPageUid(''); setPicking(false); }} />}
    </section>;
}
