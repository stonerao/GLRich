import { useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Select, Spinner } from '@w3d/ui';
import { createShareLink, updateShareLink, type ManagedProjectShare, type ShareLinkVO } from '../../../api/shares';
import { shareDateInput } from './format';
import { useShareMutation } from './useMutation';

export function ShareLinkForm({
    share,
    link,
    close,
    changed
}: {
    share: ManagedProjectShare;
    link?: ShareLinkVO;
    close(): void;
    changed(): void;
}) {
    const action = useShareMutation(),
        [type, setType] = useState(link?.linkType || 'PROJECT'),
        [pageUid, setPageUid] = useState(link?.targetPageUid || '');
    const [code, setCode] = useState(''),
        [expire, setExpire] = useState(shareDateInput(link?.expireTime)),
        [limit, setLimit] = useState(link?.maxVisitCount == null ? '' : String(link.maxVisitCount));
    const submit = (event: FormEvent) => {
        event.preventDefault();
        void action.run(
            () => {
                const values = {
                    linkType: type,
                    targetPageUid: type === 'PAGE' ? pageUid : undefined,
                    expireTime: expire ? new Date(expire).getTime() : null,
                    maxVisitCount: limit ? Number(limit) : null
                };
                return link
                    ? updateShareLink({ ...values, id: link.id })
                    : createShareLink({ ...values, shareId: share.id, code: code.trim() || undefined });
            },
            () => {
                changed();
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
            <DialogContent title={link ? '编辑短链' : '新建短链'} description="短链继承所属分享的密码、发布快照和访问限制。">
                <form onSubmit={submit}>
                    <FormField label="短链类型">
                        {(props) => (
                            <Select
                                {...props}
                                label="短链类型"
                                disabled={action.disabled}
                                value={type}
                                onValueChange={(value) => setType(value as typeof type)}
                                options={[
                                    { value: 'PROJECT', label: '项目短链' },
                                    { value: 'PAGE', label: '页面短链' }
                                ]}
                            />
                        )}
                    </FormField>
                    {type === 'PAGE' && (
                        <FormField label="目标页面">
                            {(props) => (
                                <Select
                                    {...props}
                                    label="目标页面"
                                    disabled={action.disabled}
                                    value={pageUid}
                                    onValueChange={setPageUid}
                                    options={(share.pageShares || []).map((page) => ({ value: page.pageUid, label: page.pageName }))}
                                />
                            )}
                        </FormField>
                    )}
                    {!link && (
                        <FormField label="短链码">
                            {(props) => (
                                <Input
                                    {...props}
                                    disabled={action.disabled}
                                    maxLength={64}
                                    pattern="[A-Za-z0-9][A-Za-z0-9_-]{3,63}"
                                    value={code}
                                    onChange={(event) => setCode(event.target.value)}
                                    placeholder="留空自动生成"
                                />
                            )}
                        </FormField>
                    )}
                    <FormField label="过期时间">
                        {(props) => (
                            <Input
                                {...props}
                                disabled={action.disabled}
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
                                disabled={action.disabled}
                                type="number"
                                min={1}
                                step={1}
                                value={limit}
                                onChange={(event) => setLimit(event.target.value)}
                                placeholder="留空不限次数"
                            />
                        )}
                    </FormField>
                    {action.error && (
                        <p role="alert" className="form-error">
                            {action.error}
                        </p>
                    )}
                    {action.uncertain && <p role="status">结果尚未确认，请先核对短链列表。</p>}
                    <div className="dialog-actions">
                        <Button disabled={action.busy} onClick={close}>
                            取消
                        </Button>
                        {action.uncertain ? (
                            <Button
                                onClick={() => {
                                    changed();
                                    close();
                                }}
                            >
                                核对短链列表
                            </Button>
                        ) : (
                            <Button type="submit" variant="primary" disabled={action.busy || (type === 'PAGE' && !pageUid)}>
                                {action.busy && <Spinner />}
                                {link ? '保存短链' : '创建短链'}
                            </Button>
                        )}
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
