import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Dialog, DialogContent, Input, Select } from '@w3d/ui';
import { listMedia, type MediaRecord, type MediaTarget, type MediaType } from '../../api/media';
import { PageAssetProvider } from '../../api/assets/provider';
import { assetIdentityChanged, useAssetOwner } from '../../api/assets/owner';
import { copyText } from '../../shared/clipboard';
import { useResource } from '../data/useResource';
import { mediaFileSize } from './files';
import { MediaManage, type MediaOperation } from './Manage';
import { MediaPreview, MediaThumbnail } from './Preview';
import { ProjectMediaQuota, useProjectMediaQuota } from './Quota';
import './styles.css';

interface PickerBase {
    projectId?: string;
    disabled?: boolean;
    resourceType?: MediaType;
    types?: MediaType[];
    preferredScope?: MediaTarget['scope'];
    label?: string;
}
type MediaPickerProps = PickerBase & { triggerIcon?: ReactNode } &
    (
        | { multiple: true; choose: (resources: MediaRecord[]) => boolean | void }
        | { multiple?: false; choose: (resource: MediaRecord) => boolean | void }
    );
function MediaLibrary({
    projectId,
    disabled,
    resourceType = 'IMAGE',
    types = ['IMAGE', 'VIDEO'],
    preferredScope,
    multiple = false,
    inline = false,
    choose,
    close
}: PickerBase & {
    multiple?: boolean;
    inline?: boolean;
    choose?: (resources: MediaRecord[]) => boolean | void;
    close?: () => void;
}) {
    const [ownerProject] = useState(projectId), current = useRef({ projectId, disabled }), identity = useAssetOwner();
    current.current = { projectId, disabled };
    const projectCurrent = projectId === ownerProject && !disabled;
    useEffect(() => { if (!projectCurrent) close?.(); }, [projectCurrent, close]);
    const guard = () => {
        identity.check();
        if (current.current.projectId !== ownerProject) throw Error('当前项目已变化，请重新打开资源库');
        if (current.current.disabled) throw Error('当前组件不可编辑');
    };
    const [scope, setScope] = useState<MediaTarget['scope']>(
            preferredScope === 'public' || !projectId ? 'public' : 'project'
        ),
        [type, setType] = useState(resourceType),
        [query, setQuery] = useState(''),
        [keyword, setKeyword] = useState(''),
        [page, setPage] = useState(1),
        [size, setSize] = useState(20),
        [selected, setSelected] = useState<MediaRecord[]>([]),
        [operation, setOperation] = useState<MediaOperation | null>(null),
        [preview, setPreview] = useState<MediaRecord | null>(null),
        [notice, setNotice] = useState('');
    const params = {
            projectId: scope === 'project' ? projectId : undefined,
            scope,
            resourceType: type,
            keyword,
            page,
            size
        },
        result = useResource(JSON.stringify(params), async (signal) => {
            guard();
            const value = await listMedia(params, signal);
            guard();
            return value;
        }, projectCurrent && identity.valid);
    const quota = useProjectMediaQuota(scope === 'project' && projectCurrent && identity.valid ? projectId : undefined, guard);
    const writable = scope === 'project' && Boolean(quota.data?.canWrite);
    const reset = () => {
        setPage(1);
        setSelected([]);
        setNotice('');
    };
    const chooseResource = (resource: MediaRecord) =>
        setSelected((previous) =>
            multiple
                ? previous.some((item) => item.id === resource.id)
                    ? previous.filter((item) => item.id !== resource.id)
                    : [...previous, resource]
                : [resource]
        );
    const changed = (resources: MediaRecord[], removed?: string) => {
        if (operation?.kind === 'upload' && !inline) {
            setSelected(previous => multiple ? [...previous, ...resources] : resources);
            setQuery('');
            setKeyword('');
            setPage(1);
        } else {
            setSelected(previous => previous.filter(item => item.id !== removed)
                .map(item => resources.find(resource => resource.id === item.id) || item));
        }
        quota.reload();
        if (removed && result.data?.records.length === 1 && page > 1) setPage(page - 1);
        else result.reload();
    };
    if (!projectCurrent) return null;
    const content = !identity.valid ? <><p role="alert">{assetIdentityChanged}</p>{close && <Button onClick={close}>关闭</Button>}</> : <>
                    <form
                        className="screen-media-picker-tools"
                        onSubmit={(event) => {
                            event.preventDefault();
                            setKeyword(query.trim());
                            reset();
                            result.reload();
                        }}
                    >
                        <Select
                            label="媒体资源范围"
                            value={scope}
                            options={[
                                ...(projectId ? [{ value: 'project', label: '当前项目' }] : []),
                                { value: 'public', label: '公共资源' }
                            ]}
                            onValueChange={(value) => {
                                setScope(value as MediaTarget['scope']);
                                setQuery('');
                                setKeyword('');
                                reset();
                            }}
                        />
                        <Select
                            label="媒体资源类型"
                            value={type}
                            options={types.map((value) => ({
                                value,
                                label: value === 'IMAGE' ? '图片' : '视频'
                            }))}
                            onValueChange={(value) => {
                                setType(value as MediaType);
                                setQuery('');
                                setKeyword('');
                                reset();
                            }}
                        />
                        <Input
                            aria-label="搜索媒体资源"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="搜索名称、标签或描述"
                        />
                        <Button type="submit">搜索</Button>
                        {writable && <Button
                            size={inline ? 'sm' : undefined}
                            variant="primary"
                            onClick={() =>
                                setOperation({
                                    kind: 'upload',
                                    target: {
                                        projectId: scope === 'project' ? projectId : undefined,
                                        scope
                                    },
                                    resourceType: type
                                })
                            }
                        >
                            上传{type === 'IMAGE' ? '图片' : '视频'}
                        </Button>}
                    </form>
                    {scope === 'project' && <ProjectMediaQuota quota={quota} />}
                    {notice && <p role="status">{notice}</p>}
                    {result.error ? (
                        <div role="alert">
                            {result.error}
                            <Button size="sm" onClick={result.reload}>
                                重试
                            </Button>
                        </div>
                    ) : result.loading ? (
                        <p role="status">正在读取媒体资源…</p>
                    ) : (
                        <>
                            <div className="screen-media-picker-grid">
                                {result.data?.records.map((resource) => (
                                    <article key={resource.id} className="screen-media-resource">
                                        <button
                                            type="button"
                                            className="media-resource-choice"
                                            aria-pressed={inline ? undefined : selected.some(item => item.id === resource.id)}
                                            aria-label={(inline ? '预览资源 ' : '选择资源 ') + resource.resourceName}
                                            onClick={() => inline ? setPreview(resource) : chooseResource(resource)}
                                        >
                                            <div className="media-resource-thumbnail">
                                                <MediaThumbnail resource={resource} />
                                            </div>
                                            <strong>
                                                {resource.resourceName || resource.originalName}
                                            </strong>
                                            <small>
                                                {mediaFileSize(resource.fileSize)}
                                                {resource.mediaMeta?.width &&
                                                resource.mediaMeta?.height
                                                    ? ` · ${resource.mediaMeta.width}×${resource.mediaMeta.height}`
                                                    : ''}
                                            </small>
                                        </button>
                                        <div className="media-resource-actions">
                                            {!inline && <Button size="sm" variant="ghost" onClick={() => setPreview(resource)}>预览</Button>}
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                onClick={() => {
                                                    void (async () => {
                                                        try { guard(); await copyText(resource.url); guard(); setNotice('资源链接已复制'); }
                                                        catch (reason) { setNotice(reason instanceof Error ? reason.message : '复制失败，请重试'); }
                                                    })();
                                                }}
                                            >
                                                复制链接
                                            </Button>
                                            {writable && <><Button
                                                size="sm"
                                                variant="ghost"
                                                onClick={() =>
                                                    setOperation({ kind: 'rename', resource })
                                                }
                                            >
                                                重命名
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                onClick={() =>
                                                    setOperation({ kind: 'delete', resource })
                                                }
                                            >
                                                删除
                                            </Button></>}
                                        </div>
                                    </article>
                                ))}
                            </div>
                            {!result.data?.records.length && (
                                <p role="status">
                                    当前范围没有{type === 'IMAGE' ? '图片' : '视频'}资源
                                </p>
                            )}
                        </>
                    )}
                    {(!inline || (result.data?.pages || 0) > 1) && <div className="screen-media-picker-footer">
                        {!inline && <><span>已选择 {selected.length} 项</span>
                        <Select
                            label="每页资源数"
                            value={String(size)}
                            options={[10, 20, 30, 50].map((value) => ({
                                value: String(value),
                                label: value + ' / 页'
                            }))}
                            onValueChange={(value) => {
                                setSize(Number(value));
                                setPage(1);
                            }}
                        /></>}
                        <Button
                            size="sm"
                            disabled={page <= 1 || result.loading}
                            onClick={() => setPage(page - 1)}
                        >
                            上一页资源
                        </Button>
                        <span>
                            {page} / {result.data?.pages || 1} · {result.data?.total || 0} 项
                        </span>
                        <Button
                            size="sm"
                            disabled={!result.data || page >= result.data.pages || result.loading}
                            onClick={() => setPage(page + 1)}
                        >
                            下一页资源
                        </Button>
                        {!inline && <><Button onClick={close}>取消</Button>
                        <Button
                            variant="primary"
                            disabled={!selected.length || result.loading || Boolean(result.error)}
                            onClick={() => {
                                try { guard(); if (choose?.(selected) !== false) close?.(); }
                                catch (reason) { setNotice(reason instanceof Error ? reason.message : '选择资源失败'); }
                            }}
                        >
                            确认媒体资源
                        </Button></>}
                    </div>}
                    {operation && (
                        <MediaManage
                            operation={operation}
                            multiple={multiple || inline}
                            remainingBytes={quota.data?.remainingBytes}
                            close={() => setOperation(null)}
                            changed={changed}
                            guard={guard}
                        />
                    )}
                    {preview && <MediaPreview resource={preview} close={() => setPreview(null)} />}
                    </>;
    return <PageAssetProvider>
        {inline ? <section className="screen-media-library" aria-label="项目资源库">{content}</section> :
            <Dialog open onOpenChange={open => { if (!open && (!operation || !identity.valid)) close?.(); }}>
                <DialogContent title="选择媒体资源" className="screen-media-picker">{content}</DialogContent>
            </Dialog>}
    </PageAssetProvider>;
}

export function ScreenMediaLibrary({ projectId }: { projectId: string }) {
    return <MediaLibrary key={projectId} projectId={projectId} inline />;
}

export function MediaPickerDialog(props: PickerBase & { choose: (resource: MediaRecord) => boolean | void; close: () => void }) {
    return <MediaLibrary {...props} choose={resources => props.choose(resources[0])} />;
}
export function MediaPicker(props: MediaPickerProps) {
    const [open, setOpen] = useState(false),
        selection = useRef<(resources: MediaRecord[]) => boolean | void>(() => {});
    return (
        <>
            <Button
                size="sm"
                disabled={props.disabled}
                aria-haspopup="dialog"
                onClick={() => {
                    selection.current = (resources) =>
                        props.multiple ? props.choose(resources) : props.choose(resources[0]);
                    setOpen(true);
                }}
            >
                {props.triggerIcon}
                {props.label || (props.resourceType === 'VIDEO' ? '选择视频资源' : '选择图片资源')}
            </Button>
            {open && (
                <MediaLibrary
                    {...props}
                    choose={(resources) => selection.current(resources)}
                    close={() => setOpen(false)}
                />
            )}
        </>
    );
}
