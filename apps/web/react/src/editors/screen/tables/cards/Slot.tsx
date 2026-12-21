import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { LayoutImage } from '../../layout/support';
import { IconGlyph } from '../../icons/Glyph';
import { CardDownload } from './Download';
import { formatCardNumber } from './number';
import { cardField } from './data';
import type { CardSlotConfig } from './types';
import type { AnalysisRow, DataRecord } from '@w3d/screen-core';

export function CardSlot({ slot, row, aliases, dataset, modelSource, interactive, actionsEnabled, onClick }: { slot: CardSlotConfig; row: AnalysisRow; aliases: DataRecord; dataset: unknown; modelSource: boolean; interactive: boolean; actionsEnabled: boolean; onClick: (value: unknown) => void }) {
    const raw = cardField(row, slot.field, aliases, dataset, modelSource), value = raw ?? '', text = useRef<HTMLSpanElement>(null), [overflow, setOverflow] = useState(0), style: CSSProperties = { position: 'absolute', left: slot.x, top: slot.y, width: slot.w, height: slot.h, padding: 0, border: 0, background: 'transparent', textAlign: 'left' }, number = slot.numberConfig, font = slot.type === 'number' ? number : slot.textConfig;
    useLayoutEffect(() => { if (slot.type !== 'text' || slot.textConfig?.overflow !== 'scroll' || !text.current) return; const element = text.current, measure = () => setOverflow(Math.max(0, element.scrollWidth - slot.w)), observer = new ResizeObserver(measure); observer.observe(element); measure(); return () => observer.disconnect(); }, [slot.type, slot.textConfig?.overflow, slot.textConfig?.fontSize, slot.textConfig?.fontWeight, slot.textConfig?.prefix, slot.textConfig?.suffix, slot.w, value]);
    const fontStyle: CSSProperties = { fontSize: font?.fontSize, fontWeight: font?.fontWeight, color: font?.color, ...(font?.colorEnd ? { background: `linear-gradient(90deg,${font.color},${font.colorEnd})`, WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' } : {}) };
    const click = (event: MouseEvent) => { event.stopPropagation(); if (interactive) onClick(value); };
    let content;
    if (slot.type === 'text' || slot.type === 'number') {
        const formatted = slot.type === 'number' ? formatCardNumber(raw, number) : String(value);
        content = <span ref={text} className={slot.type === 'text' && slot.textConfig?.overflow === 'scroll' && overflow > 0 ? 'screen-card-marquee' : undefined} style={{ ...fontStyle, whiteSpace: 'nowrap', display: 'block', textAlign: slot.type === 'text' ? slot.textConfig?.textAlign : undefined, overflow: slot.type === 'text' && slot.textConfig?.overflow === 'ellipsis' ? 'hidden' : undefined, textOverflow: slot.type === 'text' && slot.textConfig?.overflow === 'ellipsis' ? 'ellipsis' : undefined, '--card-text-overflow': -overflow + 'px' } as CSSProperties}>{font?.prefix}{formatted}{font?.suffix}</span>;
    } else if (slot.type === 'image') content = <LayoutImage src={String(value)} alt="" style={{ width: '100%', height: '100%', objectFit: slot.imageConfig?.fit || 'contain', borderRadius: slot.imageConfig?.radius }} />;
    else if (slot.type === 'icon') content = slot.iconConfig?.iconName ? <IconGlyph icon={slot.iconConfig.iconName} size={slot.iconConfig.size} color={slot.iconConfig.color} label={slot.iconConfig.iconName} /> : null;
    else if (slot.type === 'progress') {
        const cfg = slot.progressConfig, number = parseFloat(String(value)), known = Number.isFinite(number), percent = known ? Math.min(100, Math.max(0, Math.round(number / (cfg?.max || 100) * 1000) / 10)) : undefined, stroke = cfg?.strokeWidth || 8, radius = 50 - stroke / 2, circumference = radius * 2 * Math.PI, label = percent === undefined ? '—' : percent + '%';
        content = cfg?.type === 'circle' ? <span className="screen-card-progress-circle" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={slot.field}><svg width={slot.h} height={slot.h} viewBox="0 0 100 100"><circle cx="50" cy="50" r={radius} fill="none" stroke={cfg.trackColor || 'rgba(255,255,255,.2)'} strokeWidth={stroke} /><circle cx="50" cy="50" r={radius} fill="none" stroke={cfg.color} strokeWidth={stroke} strokeDasharray={circumference} strokeDashoffset={circumference * (1 - (percent || 0) / 100)} strokeLinecap="round" transform="rotate(-90 50 50)" /></svg>{cfg.showText && <span style={{ color: cfg.textColor || cfg.color, fontSize: cfg.textSize || Math.max(12, slot.h / 4) }}>{label}</span>}</span> : <span className="screen-card-progress-line" role="progressbar" aria-label={slot.field} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><span style={{ height: stroke, background: cfg?.trackColor }}><i style={{ width: (percent || 0) + '%', background: cfg?.color }} /></span>{cfg?.showText && <small style={{ color: cfg.textColor || cfg.color }}>{label}</small>}</span>;
    } else if (slot.type === 'button') {
        return <CardDownload slot={slot} downloadValue={slot.buttonConfig?.downloadUrlField ? cardField(row, slot.buttonConfig.downloadUrlField, aliases, dataset, modelSource) : undefined} value={value} style={style} interactive={interactive} actionsEnabled={actionsEnabled} onClick={onClick} />;
    }
    return <button type="button" className="screen-card-slot" data-slot-id={slot.id} aria-label={`${slot.field}：${String(value)}`} disabled={!interactive} style={{ ...style, overflow: slot.type === 'text' && slot.textConfig?.overflow !== 'none' ? 'hidden' : 'visible' }} onClick={click}>{content}</button>;
}
