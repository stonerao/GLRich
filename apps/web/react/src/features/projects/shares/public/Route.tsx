import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, FormField, Input, Spinner } from '@w3d/ui';
import { ApiError } from '../../../../api/client';
import { checkPublicShare, fetchPublicShare, issueShareToken, preparePublicShareToken, resolveShortShare } from '../../../../api/public-shares';
import { useAction, useResource } from '../../../data/useResource';
import { SharedPages } from './Screen';
import { shareAccessMessage } from '../format';
import './styles.css';

const SharedScene = lazy(() => import('./Scene').then(module => ({ default: module.SharedScene })));

export function PublicShareRoute() {
    const { shareCode = '' } = useParams();
    return <ShareAccess key={shareCode} code={shareCode} />;
}

function ShareAccess({ code }: { code: string }) {
    const storageKey = 'mogl.share.token:' + code;
    const [token, setToken] = useState(() => sessionStorage.getItem(storageKey) || '');
    const check = useResource(code + ':' + token, (signal) => checkPublicShare(code, token, signal));
    const unlock = (value: string) => {
        sessionStorage.setItem(storageKey, value);
        setToken(value);
    };
    const recheck = () => {
        setToken(sessionStorage.getItem(storageKey) || '');
        check.reload();
    };
    const reject = (credential: string) => {
        if (sessionStorage.getItem(storageKey) === credential) sessionStorage.removeItem(storageKey);
        recheck();
    };
    if (check.loading)
        return (
            <main className="public-share-access">
                <Spinner label="检查分享状态" />
            </main>
        );
    if (check.data?.reasonCode === 'SHARE_NOT_FOUND') return <ShortShareAccess key={code} code={code} shareFallback />;
    if (check.error || !check.data?.valid)
        return (
            <main className="public-share-access">
                <EmptyState
                    title="分享暂不可访问"
                    description={shareAccessMessage(check.error || check.data?.message)}
                    action={<Button onClick={check.reload}>重新检查</Button>}
                />
            </main>
        );
    if (check.data.hasPassword && !token) return <SharePassword code={code} unlock={unlock} />;
    return <SharedProject key={token} code={code} token={token} recheck={recheck} reject={reject} />;
}

function SharePassword({ code, unlock }: { code: string; unlock(value: string): void }) {
    const action = useAction(),
        [password, setPassword] = useState('');
    const submit = (event: FormEvent) => {
        event.preventDefault();
        void action.run(
            () => issueShareToken(code, password),
            (value) => unlock(value.shareToken)
        );
    };
    return (
        <main className="public-share-access">
            <form className="public-share-password" onSubmit={submit}>
                <h1>此分享需要访问密码</h1>
                <p className="muted">验证后查看固定发布版本。</p>
                <FormField label="访问密码">
                    {(props) => (
                        <Input
                            {...props}
                            autoFocus
                            required
                            type="password"
                            autoComplete="current-password"
                            disabled={action.busy}
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                        />
                    )}
                </FormField>
                {action.error && (
                    <p role="alert" className="form-error">
                        {shareAccessMessage(action.error)}
                    </p>
                )}
                <Button type="submit" variant="primary" disabled={action.busy || !password}>
                    {action.busy && <Spinner />}打开分享
                </Button>
            </form>
        </main>
    );
}

function SharedProject({ code, token, recheck, reject }: {
    code: string;
    token: string;
    recheck(): void;
    reject(credential: string): void;
}) {
    const [search] = useSearchParams();
    const project = useResource(code + ':' + token, async (signal) => {
        const storageKey = 'mogl.share.token:' + code;
        const credential = token || await preparePublicShareToken(code);
        signal.throwIfAborted();
        try {
            const result = await fetchPublicShare(code, credential, signal);
            if (!signal.aborted) sessionStorage.setItem(storageKey, result.shareToken);
            return result;
        } catch (reason) {
            if (!signal.aborted && reason instanceof ApiError && reason.status === 401) reject(credential);
            throw reason;
        }
    });
    if (project.loading)
        return (
            <main className="public-share-access">
                <Spinner label="读取发布快照" />
            </main>
        );
    if (project.error || !project.data)
        return (
            <main className="public-share-access">
                <EmptyState title="发布快照读取失败" description={shareAccessMessage(project.error)} action={<Button onClick={recheck}>重新检查分享</Button>} />
            </main>
        );
    const requestedPage = ['pageUid', 'pageId', 'page', 'demoSessionId'].some(key => search.get(key));
    if (project.data.sceneData && (!project.data.pages.length || !requestedPage)) {
        return <Suspense fallback={<main className="public-share-access"><Spinner label="加载三维场景" /></main>}>
            <SharedScene key={project.data.releaseId} project={project.data} sceneData={project.data.sceneData} />
        </Suspense>;
    }
    return <SharedPages key={project.data.releaseId} project={project.data} recheck={recheck} reject={reject} />;
}

export function ShortShareRoute() {
    const { code = '' } = useParams();
    return <ShortShareAccess key={code} code={code} />;
}

function ShortShareAccess({ code, shareFallback = false }: { code: string; shareFallback?: boolean }) {
    const { hash } = useLocation(),
        [search] = useSearchParams(),
        resource = useResource(code, async (signal) => {
            try { return await resolveShortShare(code, signal); }
            catch (error) {
                if (shareFallback && error instanceof ApiError && error.status === 404) return null;
                throw error;
            }
        });
    if (resource.loading)
        return (
            <main className="public-share-access">
                <Spinner label="解析短链" />
            </main>
        );
    if (resource.error || !resource.data)
        return (
            <main className="public-share-access">
                <EmptyState title={shareFallback && !resource.error ? '找不到此分享' : '短链暂不可访问'} description={shareAccessMessage(resource.error)} action={<Button onClick={resource.reload}>重试</Button>} />
            </main>
        );
    const params = new URLSearchParams(search);
    if (resource.data.targetPageUid) params.set('pageUid', resource.data.targetPageUid);
    return <Navigate replace to={{ pathname: '/glrich/share/' + encodeURIComponent(resource.data.shareCode), search: params.toString(), hash }} />;
}
