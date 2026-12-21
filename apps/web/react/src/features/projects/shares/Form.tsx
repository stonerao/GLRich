import { useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Select, Spinner } from '@w3d/ui';
import type { W3DRelease } from '@w3d/editor-w3d-react';
import { createProjectShare, updateProjectShare, type ManagedProjectShare } from '../../../api/shares';
import { cloneShareRouteNavConfig } from './routeNavConfig';
import { ShareNavigationFields } from './Navigation';
import { shareDateInput } from './format';
import { useShareMutation } from './useMutation';

export function ShareForm({
    projectId,
    share,
    releases,
    close,
    changed
}: {
    projectId: string;
    share?: ManagedProjectShare;
    releases: W3DRelease[];
    close(): void;
    changed(id?: string): void;
}) {
    const action = useShareMutation();
    const [releaseId, setReleaseId] = useState(share?.releaseId || releases[0]?.id || ''),
        [name, setName] = useState(share?.shareName || ''),
        [code, setCode] = useState('');
    const [password, setPassword] = useState(''),
        [passwordMode, setPasswordMode] = useState('keep'),
        [expire, setExpire] = useState(shareDateInput(share?.expireTime)),
        [limit, setLimit] = useState(share?.maxVisitCount == null ? '' : String(share.maxVisitCount));
    const [navigation, setNavigation] = useState(() => cloneShareRouteNavConfig(share?.routeNavConfig));
    const disabled = action.disabled;
    const shareName = name.trim(), expireTime = expire ? new Date(expire).getTime() : null, maxVisitCount = limit ? Number(limit) : null;
    const changes = share ? {
        ...(releaseId !== share.releaseId ? { releaseId } : {}),
        ...(shareName !== (share.shareName || '') ? { shareName } : {}),
        ...(passwordMode === 'set' ? { password } : passwordMode === 'clear' ? { password: '' } : {}),
        ...(expire !== shareDateInput(share.expireTime) ? { expireTime } : {}),
        ...(maxVisitCount !== (share.maxVisitCount ?? null) ? { maxVisitCount } : {}),
        ...(JSON.stringify(navigation) !== JSON.stringify(cloneShareRouteNavConfig(share.routeNavConfig)) ? { routeNavConfig: navigation } : {}),
    } : {};
    const canSubmit = !disabled && Boolean(releaseId) && (!share || (Object.keys(changes).length > 0 && (passwordMode !== 'set' || password.length > 0)));
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!canSubmit) return;
        void action.run(
            () => share ? updateProjectShare({ ...changes, projectId, id: share.id, expectedReleaseId: share.releaseId })
                : createProjectShare({ projectId, releaseId, shareName, password, expireTime, maxVisitCount, routeNavConfig: navigation, shareCode: code.trim() || undefined }),
            (value) => {
                changed(value.id);
                close();
            }
        );
    };
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open && !action.busy) close();
            }}
        >
            <DialogContent
                title={share ? '编辑分享' : '新建分享'}
                description="分享固定绑定到发布版本，访问内容来自该版本快照。"
                className="project-share-form"
            >
                <form onSubmit={submit}>
                    {!share?.sourceProjectDeleted && (
                        <FormField label="发布版本">
                            {(props) => (
                                <Select
                                    {...props}
                                    label="发布版本"
                                    disabled={disabled || Boolean(share && !releases.length)}
                                    value={releaseId}
                                    onValueChange={setReleaseId}
                                    options={[
                                        ...(share?.releaseId && !releases.some(release => release.id === share.releaseId)
                                            ? [{ value: share.releaseId, label: `当前版本${share.releaseVersionNo ? ` v${share.releaseVersionNo}` : ''}` }]
                                            : []),
                                        ...releases.map((release) => ({
                                            value: release.id,
                                            label: release.versionName + (Number(release.isCurrentPublished) === 1 ? ' · 当前线上' : '')
                                        }))
                                    ]}
                                />
                            )}
                        </FormField>
                    )}
                    {share && releaseId !== share.releaseId && <p className="muted">保存后现有分享链接将使用所选版本，已登录访客需要重新进入；已有页面短链的目标页面须在新版本中存在。</p>}
                    <div className="share-form-grid">
                        <FormField label="分享名称">
                            {(props) => (
                                <Input
                                    {...props}
                                    autoFocus
                                    disabled={disabled}
                                    maxLength={255}
                                    value={name}
                                    onChange={(event) => setName(event.target.value)}
                                />
                            )}
                        </FormField>
                        {!share && (
                            <FormField label="分享码">
                                {(props) => (
                                    <Input
                                        {...props}
                                        disabled={disabled}
                                        maxLength={64}
                                        pattern="[A-Za-z0-9][A-Za-z0-9_-]{3,63}"
                                        value={code}
                                        placeholder="留空自动生成"
                                        onChange={(event) => setCode(event.target.value)}
                                    />
                                )}
                            </FormField>
                        )}
                        {share && <FormField label="密码设置">
                            {(props) => <Select {...props} label="访问密码设置" disabled={disabled} value={passwordMode} onValueChange={setPasswordMode}
                                options={[{ value: 'keep', label: share.hasPassword ? '保留现有密码' : '保持公开访问' }, { value: 'set', label: '设置新密码' },
                                    ...(share.hasPassword ? [{ value: 'clear', label: '改为公开访问' }] : [])]} />}
                        </FormField>}
                        {(!share || passwordMode === 'set') && <FormField label="访问密码">
                            {(props) => (
                                <Input
                                    {...props}
                                    disabled={disabled}
                                    type="password"
                                    autoComplete="new-password"
                                    maxLength={255}
                                    required={Boolean(share)}
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    placeholder={share ? '输入新密码' : '留空使用公开访问'}
                                />
                            )}
                        </FormField>}
                        <FormField label="过期时间">
                            {(props) => (
                                <Input
                                    {...props}
                                    disabled={disabled}
                                    type="datetime-local"
                                    value={expire}
                                    onChange={(event) => setExpire(event.target.value)}
                                />
                            )}
                        </FormField>
                        <FormField label="访问上限">
                            {(props) => (
                                <Input
                                    {...props}
                                    disabled={disabled}
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={limit}
                                    onChange={(event) => setLimit(event.target.value)}
                                    placeholder="留空不限次数"
                                />
                            )}
                        </FormField>
                    </div>
                    <ShareNavigationFields value={navigation} change={setNavigation} disabled={disabled} />
                    {action.error && (
                        <p role="alert" className="form-error">
                            {action.error}
                        </p>
                    )}
                    {action.uncertain && <p role="status">请求结果尚未确认，请先刷新分享列表核对。</p>}
                    <div className="dialog-actions">
                        <Button disabled={action.busy} onClick={close}>
                            取消
                        </Button>
                        {action.uncertain ? (
                            <Button
                                onClick={() => {
                                    changed(share?.id);
                                    close();
                                }}
                            >
                                核对分享列表
                            </Button>
                        ) : (
                            <Button type="submit" variant="primary" disabled={!canSubmit}>
                                {action.busy && <Spinner />}
                                {share ? '保存分享' : '创建分享'}
                            </Button>
                        )}
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
