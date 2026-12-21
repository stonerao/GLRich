import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Focus, Home, Minus, Plus } from 'lucide-react';
import { EmptyState, IconButton, Button, Spinner } from '@w3d/ui';
import { record } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import { fetchEditorProject } from '../../../api/projects';
import { useResource } from '../../../features/data/useResource';
import { useOverviewCamera, type OverviewCamera } from './Camera';
import { currentThumbnail, overviewGroups, overviewShapes, type OverviewEntry, type OverviewGroup, type OverviewThumbnail } from './model';
import './style.css';

const OverviewCapture = lazy(() => import('./Thumbnails').then(module => ({ default: memo(module.OverviewCapture) })));

export interface OverviewMemory {
    camera: OverviewCamera | null;
    lastPageUid: string;
    thumbnails: Map<string, OverviewThumbnail>;
}

export function CanvasOverview({ projectId, actor, memory, openPage }: { projectId: string; actor: string; memory: OverviewMemory; openPage: (pageUid: string) => void }) {
    const project = useResource(projectId, async signal => {
        if (readToken() !== actor) throw Error('登录身份已变化，请重新打开项目。');
        const result = await fetchEditorProject(projectId, signal);
        if (readToken() !== actor) throw Error('登录身份已变化，请重新打开项目。');
        return result;
    });
    const groups = useMemo(() => project.data ? overviewGroups(project.data) : [], [project.data]);
    return <main className="screen-overview" aria-label="画布总览">
        <header className="screen-header screen-overview-header">
            <IconButton asChild label="返回项目" variant="ghost"><Link to="/glrich/items"><ArrowLeft size={17} /></Link></IconButton>
            <strong>{project.data?.projectName || '画布总览'}</strong>
            {project.data && <span className="muted">/ 画布总览</span>}
        </header>
        {project.loading ? <div className="app-loading"><Spinner showLabel label="加载画布总览" /></div> : project.error ? <EmptyState title="无法打开总览" description={project.error} action={<Button onClick={project.reload}>重新加载</Button>} /> :
            groups.length ? <OverviewWorkspace key={projectId} groups={groups} actor={actor} memory={memory} openPage={openPage} /> : <EmptyState title="项目还没有页面" />}
    </main>;
}

function OverviewWorkspace({ groups, actor, memory, openPage }: { groups: ReturnType<typeof overviewGroups>; actor: string; memory: OverviewMemory; openPage: (pageUid: string) => void }) {
    const pages = useMemo(() => groups.flatMap(group => group.pages), [groups]);
    const chosen = memory.lastPageUid;
    const columns = Math.min(8, Math.ceil(Math.sqrt(pages.length * 1.1)));
    return <div className="screen-overview-body">
        <nav className="screen-overview-pages" aria-label="项目页面">
            <h2>页面 <small>{pages.length}</small></h2>
            {groups.map(group => <div key={group.key}>
                {group.labels.length > 0 && <h3>{group.labels.join(' / ')}</h3>}
                {group.pages.map(({ page }) => <button className="screen-overview-page-link" type="button" key={page.pageUid} data-current={page.pageUid === chosen || undefined} onClick={() => openPage(page.pageUid)}>
                    {page.isHome === 1 && <Home size={13} aria-hidden="true" />}<span>{page.pageName}</span>
                </button>)}
            </div>)}
        </nav>
        <OverviewStage groups={groups} pages={pages} actor={actor} memory={memory} columns={columns} openPage={openPage} />
    </div>;
}

function OverviewStage({ groups, pages, actor, memory, columns, openPage }: {
    groups: OverviewGroup[]; pages: OverviewEntry[]; actor: string; memory: OverviewMemory; columns: number; openPage: (uid: string) => void;
}) {
    const view = useOverviewCamera(memory), chosen = memory.lastPageUid;
    const [visible, setVisible] = useState<ReadonlySet<string>>(() => new Set());
    const [capture, setCapture] = useState<OverviewEntry | null>(null);
    const [thumbnails, setThumbnails] = useState(() => new Map(pages.flatMap(entry => {
        const uid = entry.page.pageUid, thumbnail = currentThumbnail(entry, memory.thumbnails.get(uid));
        return thumbnail ? [[uid, thumbnail] as const] : [];
    })));
    useEffect(() => { memory.thumbnails = thumbnails; }, [memory, thumbnails]);
    const attempted = useRef(new Set<string>());
    const { viewport, world, moving } = view;
    useEffect(() => {
        const observer = new IntersectionObserver(entries => {
            setVisible(previous => {
                const next = new Set(previous);
                for (const entry of entries) {
                    const uid = (entry.target as HTMLElement).dataset.pageUid!;
                    if (entry.isIntersecting) next.add(uid);
                    else next.delete(uid);
                }
                return next;
            });
        }, { root: viewport.current });
        world.current!.querySelectorAll('[data-page-uid]').forEach(board => observer.observe(board));
        return () => observer.disconnect();
    }, [viewport, world, pages]);

    useEffect(() => {
        if (moving || capture) return;
        const ready = (entry: OverviewEntry) => {
            const uid = entry.page.pageUid;
            return visible.has(uid) && !attempted.current.has(uid) && !thumbnails.has(uid) && entry.resolve().capture;
        };
        const next = pages.find(entry => entry.page.pageUid === chosen && ready(entry)) ?? pages.find(ready);
        if (next) setCapture(next);
    }, [moving, capture, pages, chosen, visible, thumbnails]);
    const complete = useCallback((image?: Blob) => {
        if (!capture) return;
        const { page, width, height } = capture.resolve();
        if (image) setThumbnails(previous => {
            const next = new Map(previous);
            next.set(page.pageUid, { content: page.contentJson || '', sourceWidth: capture.width, sourceHeight: capture.height, width, height, image });
            return next;
        });
        attempted.current.add(page.pageUid);
        setCapture(null);
    }, [capture]);
    const boards = useMemo(() => groups.map(group => <section key={group.key}>
        {group.labels.length > 0 && <h2>{group.labels.join(' / ')}</h2>}
        <div className="screen-overview-boards" style={{ gridTemplateColumns: `repeat(${Math.min(columns, group.pages.length)}, 296px)` }}>
            {group.pages.map(entry => {
                const uid = entry.page.pageUid;
                return <Artboard key={uid} entry={entry} current={uid === chosen} open={openPage}
                    visible={visible.has(uid)} thumbnail={thumbnails.get(uid)} />;
            })}
        </div>
    </section>), [groups, columns, chosen, openPage, visible, thumbnails]);

    return <section className="screen-overview-stage" aria-label="总览画布">
            <div className="screen-overview-viewport" ref={view.viewport} data-panning={view.panning || undefined} onPointerDown={view.startPan} onPointerMove={view.pan} onPointerUp={view.stopPan} onLostPointerCapture={view.stopPan}>
                <div className="screen-overview-world" ref={view.world} style={{ transform: `translate(${view.camera.x}px, ${view.camera.y}px) scale(${view.camera.scale})` }}>
                    {boards}
                </div>
            </div>
            <div className="screen-overview-tools" role="toolbar" aria-label="总览画布工具">
                <IconButton size="sm" variant="ghost" label="缩小" onClick={() => view.zoom(1 / 1.25)}><Minus size={16} /></IconButton>
                <span>{Math.max(1, Math.round(view.camera.scale * 100))}%</span>
                <IconButton size="sm" variant="ghost" label="放大" onClick={() => view.zoom(1.25)}><Plus size={16} /></IconButton>
                <IconButton size="sm" variant="ghost" label="适应全部" onClick={view.fit}><Focus size={16} /></IconButton>
            </div>
            {capture && <Suspense fallback={null}><OverviewCapture key={capture.page.pageUid} entry={capture.resolve()} actor={actor} complete={complete} /></Suspense>}
        </section>;
}

const Artboard = memo(function Artboard({ entry, current, visible, thumbnail, open }: {
    entry: OverviewEntry; current: boolean; visible: boolean; thumbnail?: OverviewThumbnail; open: (uid: string) => void;
}) {
    const { page } = entry;
    const preview = visible && !thumbnail ? entry.resolve() : undefined;
    const { width, height } = thumbnail ?? preview ?? entry;
    const shapes = useMemo(() => preview ? overviewShapes(preview.document) : [], [preview]);
    const size = Math.min(296 / width, 184 / height);
    const background = preview?.document.editCanvasConfig.background;
    return <button type="button" className="screen-overview-board" data-page-uid={page.pageUid} data-current={current || undefined} aria-label={'打开画布 ' + page.pageName} onClick={() => open(page.pageUid)}>
        <span className="screen-overview-board-name" title={page.pageName}>{page.isHome === 1 && <Home size={14} aria-hidden="true" />}<span>{page.pageName}</span></span>
        <span className="screen-overview-preview" aria-hidden="true" style={{ width: width * size, height: height * size, backgroundColor: typeof background === 'string' ? background : undefined }}>
            {visible && thumbnail ? <Thumbnail image={thumbnail.image} /> : shapes.map(({ component, world: rect }, index) => {
                const color = record(component.option).backgroundColor;
                return <span key={component.id || index} className="screen-overview-shape" style={{ left: `${rect.x / width * 100}%`, top: `${rect.y / height * 100}%`, width: `${rect.w / width * 100}%`, height: `${rect.h / height * 100}%`, backgroundColor: typeof color === 'string' && color !== 'transparent' ? color : undefined }} />;
            })}
        </span>
    </button>;
});

function Thumbnail({ image }: { image: Blob }) {
    const element = useRef<HTMLImageElement>(null);
    useLayoutEffect(() => {
        const url = URL.createObjectURL(image);
        element.current!.src = url;
        return () => URL.revokeObjectURL(url);
    }, [image]);
    return <img ref={element} alt="" draggable={false} />;
}
