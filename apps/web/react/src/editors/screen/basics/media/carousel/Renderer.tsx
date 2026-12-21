import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '@w3d/ui';
import { type DataRecord } from '@w3d/screen-core';
import { useAssetUrls } from '../../../../../api/assets/provider';
import { useComponentEvent } from '../../../data/provider';
import { useDepthVisibility } from '../../../charts/depth/visibility';
import type { ScreenRendererProps } from '../../../types';
import { imageCarousel } from '../defaults';
import { carouselSources, mediaSourceReady } from '../data';
import { MediaPicture } from '../Picture';
import { cardOffset, carouselIndex, carouselLayout } from './model';
import '../../styles.css';
import './styles.css';

export function ImageCarouselRenderer({ component, editing, interacting, dataState }: ScreenRendererProps) {
    const option: DataRecord = { ...imageCarousel, ...component.option }, available = mediaSourceReady(dataState), sources = available ? carouselSources(component) : [];
    const sourceKey = JSON.stringify(sources), count = sources.length, { effect, centered, perView, views, looped } = carouselLayout(option, count);
    const [index, setIndex] = useState(0), [skipTransition, setSkipTransition] = useState(false), [hovered, setHovered] = useState(false), [focused, setFocused] = useState(false), [revision, retry] = useState(0);
    const { urls, error } = useAssetUrls(sources, 'object', revision), host = useRef<HTMLDivElement>(null), visibility = useDepthVisibility(host), events = useComponentEvent(component);
    const interactive = available && events.enabled && (!editing || interacting === true), transitions = events.enabled && !editing && visibility.visible && !visibility.reducedMotion && !skipTransition;
    const vertical = option.direction === 'vertical', current = carouselIndex(index, views), pointer = useRef<{ id: number; position: number } | null>(null), dragged = useRef(false);
    const move = (delta: number) => setIndex(value => looped ? carouselIndex(value, views) + delta : carouselIndex(value + delta, views));
    const settle = () => { if (looped && (index < 0 || index >= views)) { setSkipTransition(true); setIndex(current); } };
    useEffect(() => { setIndex(0); setSkipTransition(true); pointer.current = null; }, [component.id, sourceKey, effect, perView, centered]);
    useEffect(() => {
        if (!skipTransition) return;
        const frame = requestAnimationFrame(() => setSkipTransition(false));
        return () => cancelAnimationFrame(frame);
    }, [skipTransition]);
    useEffect(() => {
        if (!transitions && looped && (index < 0 || index >= views)) setIndex(current);
    }, [transitions, looped, index, views, current]);
    useEffect(() => {
        if (!available || editing || !events.enabled || !visibility.visible || visibility.reducedMotion || !option.autoplay || hovered || focused || views <= 1 || Number(option.interval) <= 0) return;
        const timer = window.setInterval(() => setIndex(value => looped ? carouselIndex(value, views) + 1 : carouselIndex(value + 1, views)), Number(option.interval));
        return () => clearInterval(timer);
    }, [available, editing, events.enabled, visibility.visible, visibility.reducedMotion, option.autoplay, option.interval, hovered, focused, views, looped, sourceKey]);
    const travel = looped ? index + 1 : Math.min(current, centered ? count - 1 : count - perView);
    const track: CSSProperties = effect === 'slide' ? { flexDirection: vertical ? 'column' : 'row', transform: `${vertical ? 'translateY' : 'translateX'}(${-(travel - (centered ? (perView - 1) / 2 : 0)) * 100 / perView}%)` } : {};
    const slides = looped ? [{ index: count - 1, duplicate: 'before' }, ...sources.map((_, index) => ({ index, duplicate: '' })), { index: 0, duplicate: 'after' }] : sources.map((_, index) => ({ index, duplicate: '' }));
    return <div ref={host} className="screen-carousel" role="region" aria-roledescription="图片轮播" aria-label={String(component.chartConfig?.title || '图片轮播')} tabIndex={interactive ? 0 : -1} data-runtime-control={interactive || undefined}
        data-effect={effect} data-direction={vertical ? 'vertical' : 'horizontal'} data-dots={String(option.dotPlacement)} data-index={current} data-view-count={views} data-transition={transitions ? 'on' : 'off'}
        onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setFocused(false); }}
        onKeyDown={event => {
            if (!interactive || event.target !== event.currentTarget) return;
            const previous = vertical ? 'ArrowUp' : 'ArrowLeft', next = vertical ? 'ArrowDown' : 'ArrowRight';
            if ([previous, next, 'Home', 'End'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); if (event.key === 'Home') setIndex(0); else if (event.key === 'End') setIndex(Math.max(0, views - 1)); else move(event.key === next ? 1 : -1); }
        }}
        onPointerDown={event => {
            if (!interactive || !option.draggable || event.button !== 0 || event.target instanceof Element && event.target.closest('button')) return;
            dragged.current = false; pointer.current = { id: event.pointerId, position: vertical ? event.clientY : event.clientX }; event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={event => {
            const start = pointer.current; pointer.current = null;
            if (start?.id !== event.pointerId) return;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
            const delta = (vertical ? event.clientY : event.clientX) - start.position;
            if (interactive && Math.abs(delta) > 24) { dragged.current = true; move(delta < 0 ? 1 : -1); }
        }} onPointerCancel={() => { pointer.current = null; }} onLostPointerCapture={() => { pointer.current = null; }}
        onClickCapture={event => { if (dragged.current) { dragged.current = false; event.preventDefault(); event.stopPropagation(); } }}>
        <div className="screen-carousel-track" style={track} onTransitionEnd={event => { if (event.target === event.currentTarget && event.propertyName === 'transform') settle(); }}>
            {slides.map(({ index: slideIndex, duplicate }) => {
                const offset = cardOffset(slideIndex, current, count), active = slideIndex === current;
                const shown = effect === 'slide' ? slideIndex >= current && slideIndex < current + Math.ceil(perView) : effect === 'card' ? Math.abs(offset) <= 1 : active;
                const size = `${100 / perView}%`, style: CSSProperties = effect === 'slide' ? { flexBasis: size, width: vertical ? '100%' : size, height: vertical ? size : '100%' } :
                    { width: vertical ? '100%' : size, height: vertical ? size : '100%', ...(effect === 'card' ? { transform: `translate(-50%, -50%) translate${vertical ? 'Y' : 'X'}(${offset * 50}%) translateZ(${-Math.min(Math.abs(offset), 2) * 200}px)`, zIndex: count - Math.abs(offset) } : {}) };
                return <div key={duplicate || String(slideIndex)} className="screen-carousel-slide" aria-hidden={Boolean(duplicate) || !shown} data-active={active || undefined} data-shown={shown || undefined} data-slide-index={slideIndex} data-duplicate={duplicate || undefined} style={style}
                    onClick={() => { if (interactive && effect === 'card' && Math.abs(offset) === 1) setIndex(slideIndex); }}>
                    {sources[slideIndex] ? <MediaPicture key={String(urls[slideIndex]) + ':' + revision} url={urls[slideIndex] || ''} alt={String(component.chartConfig?.title || '图片轮播') + ' ' + (slideIndex + 1)} fit={String(option.fit)} message={!urls[slideIndex] ? error : ''} onRetry={() => retry(value => value + 1)} /> : <div className="screen-basic-placeholder" role="status">此项尚未配置图片地址</div>}
                </div>;
            })}
        </div>
        {option.showArrow === true && views > 1 && <div className="screen-carousel-arrows"><IconButton label="上一张图片" variant="ghost" disabled={!interactive} onClick={() => move(-1)}><ChevronLeft size={18} /></IconButton><IconButton label="下一张图片" variant="ghost" disabled={!interactive} onClick={() => move(1)}><ChevronRight size={18} /></IconButton></div>}
        {option.showDots === true && views > 1 && <div className="screen-carousel-dots" data-type={String(option.dotType)}>{Array.from({ length: views }, (_, index) => <button key={index} type="button" aria-label={'切换到图片 ' + (index + 1)} aria-current={current === index ? 'true' : undefined} disabled={!interactive} onClick={() => setIndex(index)} />)}</div>}
        {!count && <div className="screen-basic-placeholder" role="status">{dataState?.error ? '轮播来源不可用：' + dataState.error : dataState?.loading ? '正在加载轮播数据…' : '请添加轮播图片'}</div>}
    </div>;
}
