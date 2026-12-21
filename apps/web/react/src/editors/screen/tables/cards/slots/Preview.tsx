import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { type Rect, type ScreenComponent } from '@w3d/screen-core';
import { useAssetUrl } from '../../../../../api/assets/provider';
import type { CardListOption, CardSlotConfig } from '../types';
import { CardSlot } from '../Slot';
import { background } from '../../model';
import { slotGestureRect } from './model';
import { cardAliases, cardIsModel, cardRows } from '../data';

export function CardSlotPreview({ component, option, selected, select, disabled, updateRect }: { component: ScreenComponent; option: CardListOption; selected: string | null; select: (id: string) => void; disabled?: boolean; updateRect: (id: string, rect: Rect) => void }) {
    const [preview, setPreview] = useState<{ id: string; rect: Rect } | null>(null);
    const backgroundAsset = useAssetUrl(option.cardStyle.backgroundImage || '');
    const gesture = useRef<{ id: string; pointerId: number; x: number; y: number; rect: Rect; direction: 'move' | 'right' | 'bottom' | 'corner'; current: Rect } | null>(null);
    const width = option.cardWidth === 'auto' || option.cardWidth == null ? 300 : option.cardWidth, height = option.cardHeight || 120, scale = Math.min(1, 280 / width), row = cardRows(option.dataset, component)[0] || {}, aliases = cardAliases(component), style = option.cardStyle;
    useEffect(() => () => { gesture.current = null; }, []);
    const cancel = () => { gesture.current = null; setPreview(null); };
    const begin = (event: PointerEvent, slot: CardSlotConfig, direction: 'move' | 'right' | 'bottom' | 'corner') => {
        if (disabled) return;
        event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId);
        const rect = { x: slot.x, y: slot.y, w: slot.w, h: slot.h };
        gesture.current = { id: slot.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, rect, current: rect, direction };
        select(slot.id);
    };
    const move = (event: PointerEvent) => {
        const current = gesture.current;
        if (!current || current.pointerId !== event.pointerId) return;
        current.current = slotGestureRect(current.rect, (event.clientX - current.x) / scale, (event.clientY - current.y) / scale, width, height, current.direction);
        setPreview({ id: current.id, rect: current.current });
    };
    const finish = (event: PointerEvent) => {
        const current = gesture.current;
        if (!current || current.pointerId !== event.pointerId) return;
        cancel();
        if (JSON.stringify(current.rect) !== JSON.stringify(current.current)) updateRect(current.id, current.current);
    };
    return <><div className="screen-card-editor-preview" aria-label="卡片槽位预览" style={{ width: width * scale, height: height * scale }}>
        <div style={{ width, height, transform: `scale(${scale})`, transformOrigin: '0 0', position: 'relative', background: background(style.backgroundColorEnd ? `linear-gradient(${style.backgroundAngle}deg,${style.backgroundColor},${style.backgroundColorEnd})` : style.backgroundColor, backgroundAsset.url), border: `${style.borderWidth}px ${style.borderStyle} ${style.borderColor}`, borderRadius: style.borderRadius, boxSizing: 'border-box' }}>
            {option.slots.map(item => {
                const rendered = preview?.id === item.id ? { ...item, ...preview.rect } : item;
                return <div key={item.id}><div style={{ pointerEvents: 'none' }}><CardSlot slot={rendered} row={row} aliases={aliases} dataset={option.dataset} modelSource={cardIsModel(component)} interactive={false} actionsEnabled={false} onClick={() => {}} /></div>
                    <button type="button" className="screen-card-slot-handle" aria-label={'移动槽位 ' + item.id} aria-pressed={selected === item.id} disabled={disabled} style={{ left: rendered.x, top: rendered.y, width: rendered.w, height: rendered.h }} onPointerDown={event => begin(event, item, 'move')} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel} onClick={() => select(item.id)} onKeyDown={event => {
                        const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
                        if (direction) { event.preventDefault(); updateRect(item.id, slotGestureRect({ x: item.x, y: item.y, w: item.w, h: item.h }, direction[0], direction[1], width, height, 'move')); }
                    }} />
                    {selected === item.id && (['right', 'bottom', 'corner'] as const).map(direction => <button key={direction} type="button" className={'screen-card-resize-handle screen-card-resize-' + direction} aria-label={(direction === 'right' ? '调整槽位宽度 ' : direction === 'bottom' ? '调整槽位高度 ' : '调整槽位尺寸 ') + item.id} disabled={disabled} style={{ left: rendered.x + (direction === 'bottom' ? rendered.w / 2 - 5 : rendered.w - 5), top: rendered.y + (direction === 'right' ? rendered.h / 2 - 5 : rendered.h - 5) }} onPointerDown={event => begin(event, item, direction)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel} />)}
                </div>;
            })}
        </div>
    </div>{backgroundAsset.error && <p role="status">卡片背景图加载失败 · {backgroundAsset.error}</p>}<p className="muted">拖拽槽位调整位置，拖拽右侧、底边或边角调整大小。方向键逐像素移动。</p></>;
}
