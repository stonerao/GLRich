import { useMemo, useState, type CSSProperties } from 'react';
import { Button } from '@w3d/ui';
import { useAssetUrl } from '../../../../api/assets/provider';
import type { ScreenRendererProps } from '../../types';
import { useComponentEvent } from '../../data/provider';
import { LayoutImage } from '../../layout/support';
import { IconGlyph } from '../../icons/Glyph';
import { useRenderStatus } from '../../runtime/health';
import { tableComponent } from '../defaults';
import { TableSourceStatus, useTableSourceDataset } from '../SourceStatus';
import { useTableViewport } from '../playback';
import { useCardPlayback } from './playback';
import { cardStyle } from './style';
import { CardSlot } from './Slot';
import { cardAliases, cardDataset, cardIsModel } from './data';
import type { CardListOption } from './types';
import '../style.css';

export function DataCardListRenderer(input: ScreenRendererProps) {
    const component = tableComponent(input.component), option = component.option as unknown as CardListOption;
    const source = useTableSourceDataset(component, input.dataState);
    const { rows, sourceIndices } = useMemo(() => cardDataset(source.dataset, component), [source.dataset, component.option.dataMode, component.option.tableSourcePaused, component.request]);
    const aliases = cardAliases(component), events = useComponentEvent(component);
    const interactive = !input.editing || Boolean(input.interacting), manual = option.scrollType === 'manual';
    const [hovered, setHovered] = useState(false), viewport = useTableViewport(component.attr.h);
    const count = Math.max(1, option.pageSize), vertical = option.direction === 'vertical';
    const playback = useCardPlayback({
        length: rows.length, count, page: option.scrollType === 'page', loop: option.loop,
        enabled: Boolean(!manual && !input.editing && events.enabled && option.autoScroll && viewport.visible && !(option.pauseOnHover && hovered) && !input.dataState?.error),
        seconds: option.scrollInterval, duration: option.animationDuration, identity: source.identity
    });
    const backgroundAsset = useAssetUrl(option.cardStyle.backgroundImage || '');
    useRenderStatus(backgroundAsset.error);
    const displayedCount = rows.length <= count ? rows.length : count + Math.abs(playback.delta);
    const availableRows = option.loop ? rows.length + count : Math.max(0, rows.length - playback.start);
    const visibleRows = manual ? rows.length : Math.min(displayedCount, availableRows);
    const displayed = Array.from({ length: visibleRows }, (_, position) => {
        const displayIndex = manual ? position : (playback.start + position) % rows.length;
        return { row: rows[displayIndex], displayIndex, originalIndex: sourceIndices[displayIndex], position };
    }), buttons = option.paginationButton, indicator = option.paginationIndicator, pages = Math.ceil(rows.length / count), currentPage = Math.floor(playback.target / count), three = option.activeConfig.enabled && ['scale3d', 'carousel3d'].includes(option.activeConfig.effect);
    const visibleStart = playback.delta < 0 ? -playback.delta : 0;
    const outside = (position: number) => !manual && !three && (position < visibleStart || position >= visibleStart + count);
    const navigation = (next: boolean) => { const enabled = next ? playback.canNext : playback.canPrevious, image = next ? buttons.nextImage : buttons.prevImage, icon = next ? buttons.nextIcon : buttons.prevIcon; return <Button size="sm" variant="ghost" aria-label={next ? '下一组卡片' : '上一组卡片'} disabled={!interactive || !enabled || Boolean(playback.delta)} style={{ color: buttons.color, visibility: !enabled && buttons.disabledStyle === 'hide' ? 'hidden' : undefined, opacity: !enabled && buttons.disabledStyle === 'keep' ? 1 : undefined, margin: buttons.gap / 2 }} onClick={next ? playback.next : playback.previous}>{buttons.type === 'image' && image ? <LayoutImage src={image} alt="" style={{ width: buttons.size, height: buttons.size }} /> : buttons.type === 'icon' && icon ? <IconGlyph icon={icon} size={buttons.size} color={buttons.color} /> : <span style={{ fontSize: buttons.size }}>{vertical ? next ? '▾' : '▴' : next ? '▸' : '◂'}</span>}</Button>; };
    return <div ref={viewport.root} className="screen-card-list" data-direction={option.direction} aria-busy={input.dataState?.loading || undefined} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} style={{ flexDirection: vertical ? 'column' : 'row' }}>
        {!manual && buttons.show && ['both', 'top', 'left'].includes(buttons.position) && navigation(false)}
        {backgroundAsset.error && <p role="status">卡片背景图加载失败 · {backgroundAsset.error}</p>}
        <div ref={viewport.body} className="screen-card-viewport" data-scroll={manual ? option.direction : undefined}
            role={manual ? 'region' : undefined} aria-label={manual ? component.chartConfig?.title || '卡片列表' : undefined}
            tabIndex={manual && interactive ? 0 : undefined} data-runtime-control={manual && interactive ? true : undefined}
            style={{ perspective: three ? option.activeConfig.perspective : undefined, overflow: manual ? undefined : three ? 'visible' : 'hidden' }}>
        <TableSourceStatus className="screen-card-source-status" dataState={input.dataState} mode={component.option.dataMode} hasData={rows.length > 0} interactive={interactive} retained={source.retained} />
        {input.editing && <div className="screen-card-guides" data-direction={option.direction} aria-hidden="true">{Array.from({ length: count }, (_, index) => <span className="screen-card-guide" key={index} />)}</div>}
        <div className="screen-card-track" style={{ flexDirection: vertical ? 'column' : 'row', transform: manual ? undefined : vertical ? `translateY(${playback.shift / count * 100}%)` : `translateX(${playback.shift / count * 100}%)`, transition: !manual && playback.delta && playback.active ? `transform ${option.animationDuration}ms cubic-bezier(.25,.1,.25,1)` : undefined }}>
            {displayed.map(({ row, displayIndex, originalIndex, position }) => <div className="screen-card-position" key={`${originalIndex}:${position}`} inert={outside(position) || undefined} aria-hidden={outside(position) || undefined} style={{ flex: `0 0 ${100 / count}%`, width: vertical ? '100%' : `${100 / count}%`, height: vertical ? `${100 / count}%` : '100%', padding: `${option.cardMarginTop}px ${option.cardMarginRight}px ${option.cardMarginBottom}px ${option.cardMarginLeft}px`, [vertical ? 'paddingBottom' : 'paddingRight']: (vertical ? option.cardMarginBottom : option.cardMarginRight) + option.cardGap / 2 }}><article role="group" aria-label={'数据卡片 ' + (displayIndex + 1)} tabIndex={interactive ? 0 : -1} className="screen-card-item" data-active={option.activeConfig.enabled && position === option.activeConfig.position - 1} style={cardStyle(position, option, backgroundAsset.url)} onClick={() => { if (!input.editing) void events.emit('rowClick', { rowData: { ...row, _originalIndex: originalIndex }, rowIndex: originalIndex }); }} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key) && !input.editing) { event.preventDefault(); void events.emit('rowClick', { rowData: { ...row, _originalIndex: originalIndex }, rowIndex: originalIndex }); } }}>{option.slots.map(slot => <CardSlot key={slot.id} slot={slot} row={row} aliases={aliases} dataset={source.dataset} modelSource={cardIsModel(component)} interactive={interactive} actionsEnabled={events.enabled && !input.editing} onClick={value => { if (!input.editing) void events.emit('slotClick', { slotValue: value, slotField: slot.field, slotType: slot.type, slotId: slot.id, rowData: { ...row, _originalIndex: originalIndex }, rowIndex: originalIndex }); }} />)}</article></div>)}
        </div></div>
        {!manual && buttons.show && ['both', 'bottom', 'right'].includes(buttons.position) && navigation(true)}
        {!manual && indicator.show && pages > 0 && <div className="screen-card-indicators" data-position={indicator.position} style={{ gap: indicator.gap }}>{indicator.type === 'number' ? <><Button size="sm" aria-label="上一页卡片" disabled={!interactive || !indicator.clickable || pages < 2 || !option.loop && currentPage === 0} style={{ color: indicator.color, opacity: !indicator.clickable ? 1 : undefined }} onClick={() => playback.toPage(option.loop ? (currentPage - 1 + pages) % pages : Math.max(0, currentPage - 1))}>‹</Button><span style={{ color: indicator.activeColor }}>{currentPage + 1} / {pages}</span><Button size="sm" aria-label="下一页卡片" disabled={!interactive || !indicator.clickable || pages < 2 || !option.loop && currentPage + 1 >= pages} style={{ color: indicator.color, opacity: !indicator.clickable ? 1 : undefined }} onClick={() => playback.toPage(option.loop ? (currentPage + 1) % pages : Math.min(pages - 1, currentPage + 1))}>›</Button></> : Array.from({ length: pages }, (_, index) => <Button key={index} aria-label={'卡片第 ' + (index + 1) + ' 页'} aria-pressed={index === currentPage} disabled={!interactive || !indicator.clickable} className="screen-card-indicator" style={{ background: index === currentPage ? indicator.activeColor : indicator.color, width: indicator.type === 'line' ? indicator.size * (['left', 'right'].includes(indicator.position) ? .25 : 2) : indicator.size, height: indicator.type === 'line' ? indicator.size * (['left', 'right'].includes(indicator.position) ? 2 : .25) : indicator.size, borderRadius: indicator.type === 'dot' ? '50%' : 0, opacity: !indicator.clickable ? 1 : undefined, cursor: !indicator.clickable ? 'default' : undefined } as CSSProperties} onClick={() => playback.toPage(index)} />)}</div>}
    </div>;
}
