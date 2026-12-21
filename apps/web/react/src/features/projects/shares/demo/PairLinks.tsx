import { useState } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, NumericField, Select } from '@w3d/ui';
import type { ManagedProjectShare } from '../../../../api/shares';
import { useAction } from '../../../data/useResource';
import { demoPairLinks, demoPairText } from './links';

export function ShareDemoLinks({ share }: { share: ManagedProjectShare }) {
    const pages = share.pageShares || [],
        displayPages = pages.filter((page) => page.pageRole !== 'control' && page.demoModeEnabled),
        controlPages = pages.filter((page) => page.pageRole === 'control');
    const [open, setOpen] = useState(false),
        [sessionId, setSessionId] = useState(() => crypto.randomUUID());
    const [displayPageUid, setDisplayPageUid] = useState(
        (displayPages.find((page) => page.isHome) || displayPages[0])?.pageUid || ''
    );
    const [controlPageUid, setControlPageUid] = useState(controlPages[0]?.pageUid || ''),
        [idleMinutes, setIdleMinutes] = useState(60),
        [notice, setNotice] = useState('');
    const action = useAction();
    const unavailable =
        share.status !== 1
            ? '分享已停用，请先启用分享。'
            : share.expireTime && new Date(share.expireTime).getTime() <= Date.now()
              ? '分享已过期，请先调整有效期。'
              : !controlPages.length
                ? '当前发布版本没有操作页，请在编辑器新建操作页后保存并重新发布。'
                : !displayPages.length
                  ? '当前发布版本没有开启演示模式的展示页，请在画布设置中开启、保存并重新发布。'
                  : '';
    const valid =
        !unavailable &&
        displayPages.some((page) => page.pageUid === displayPageUid) &&
        controlPages.some((page) => page.pageUid === controlPageUid);
    const pair = valid
        ? demoPairLinks(share, { displayPageUid, controlPageUid, sessionId, idleMinutes })
        : null;
    const copy = (text: string) => {
        void action.run(
            () => navigator.clipboard.writeText(text),
            () => setNotice('演示链接已复制')
        );
    };
    return (
        <section className="share-demo-links" aria-label="演示配对链接">
            <div className="section-heading">
                <h2>演示配对</h2>
                <Button size="sm" disabled={Boolean(unavailable)} onClick={() => setOpen(true)}>
                    演示配对链接
                </Button>
            </div>
            <p className="muted">
                {unavailable ||
                    '同一会话的展示端与操作端配对，沿用此分享固定版本的密码和访问规则。'}
            </p>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent
                    title="打开演示链接"
                    description="两个地址使用同一个演示会话。分别在演示电脑和操作手机或平板打开。"
                    className="share-demo-dialog"
                >
                    <div className="share-form-grid">
                        <FormField label="展示页面">
                            {(props) => <Select
                                {...props}
                                label="展示页面"
                                value={displayPageUid}
                                disabled={action.busy}
                                options={displayPages.map((page) => ({
                                    value: page.pageUid,
                                    label: page.pageName + (page.isHome ? ' · 首页' : '')
                                }))}
                                onValueChange={(value) => {
                                    setDisplayPageUid(value);
                                    setNotice('');
                                }}
                            />}
                        </FormField>
                        <FormField label="操作页面">
                            {(props) => <Select
                                {...props}
                                label="操作页面"
                                value={controlPageUid}
                                disabled={action.busy}
                                options={controlPages.map((page) => ({
                                    value: page.pageUid,
                                    label: page.pageName
                                }))}
                                onValueChange={(value) => {
                                    setControlPageUid(value);
                                    setNotice('');
                                }}
                            />}
                        </FormField>
                        <FormField label="空闲释放时长">
                            {(props) => <NumericField
                                {...props}
                                aria-label="空闲释放时长"
                                value={idleMinutes}
                                min={1}
                                max={1440}
                                disabled={action.busy}
                                unit="分钟"
                                onValueCommit={(value) => {
                                    if (value !== null) {
                                        setIdleMinutes(value);
                                        setNotice('');
                                    }
                                }}
                            />}
                        </FormField>
                    </div>
                    {pair && (
                        <>
                            <FormField label="演示端链接">
                                {(props) => <Input {...props} aria-label="演示端链接" value={pair.displayUrl} readOnly />}
                            </FormField>
                            <div className="project-filters">
                                <Button asChild>
                                    <a
                                        href={pair.displayUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        打开演示端
                                    </a>
                                </Button>
                                <Button
                                    disabled={action.busy}
                                    onClick={() => copy(pair.displayUrl)}
                                >
                                    复制演示端
                                </Button>
                            </div>
                            <FormField label="操作端链接">
                                {(props) => <Input {...props} aria-label="操作端链接" value={pair.controlUrl} readOnly />}
                            </FormField>
                            <div className="project-filters">
                                <Button asChild>
                                    <a
                                        href={pair.controlUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        打开操作端
                                    </a>
                                </Button>
                                <Button
                                    disabled={action.busy}
                                    onClick={() => copy(pair.controlUrl)}
                                >
                                    复制操作端
                                </Button>
                            </div>
                            <p className="muted">
                                双端空闲超过 {pair.idleMinutes}{' '}
                                分钟后释放会话。每个新浏览器会话都受分享访问上限限制。
                            </p>
                        </>
                    )}
                    {unavailable && (
                        <p role="alert" className="form-error">
                            {unavailable}
                        </p>
                    )}
                    {action.error && (
                        <p role="alert" className="form-error">
                            {action.error}
                        </p>
                    )}
                    {notice && <p role="status">{notice}</p>}
                    <div className="dialog-actions">
                        <Button
                            disabled={action.busy}
                            onClick={() => {
                                setSessionId(crypto.randomUUID());
                                setNotice('已生成新的配对会话，使用新链接打开双端');
                            }}
                        >
                            重新生成会话
                        </Button>
                        <Button
                            variant="primary"
                            disabled={!pair || action.busy}
                            onClick={() => {
                                if (pair) copy(demoPairText(pair));
                            }}
                        >
                            复制配对链接
                        </Button>
                        <Button onClick={() => setOpen(false)}>关闭</Button>
                    </div>
                </DialogContent>
            </Dialog>
        </section>
    );
}
