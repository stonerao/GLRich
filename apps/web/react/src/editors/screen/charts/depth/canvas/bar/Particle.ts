import { parseSpeedValue, clampWithMargin } from './utils';
import { drawParticleGlyph } from '../particleGlyph';
export interface ParticleConfig {
    size: number;
    color: string;
    style: string;
    minSpeed: number;
    maxSpeed: number;
    speed: number;
}
export class Particle {
    x: number;
    y: number;
    xRatio: number;
    yRatio: number;
    startYRatio: number;
    maxYRatio: number;
    minXRatio: number;
    maxXRatio: number;
    travelDistance: number;
    progress: number;
    size: number;
    opacity: number;
    maxOpacity: number;
    color: string;
    style: string;
    isVertical: boolean;
    barIndex: number;
    baseSpeed: number;
    constructor(xRatio: number, yRatio: number, startYRatio: number, maxYRatio: number, minXRatio: number, maxXRatio: number, config: ParticleConfig, isVertical: boolean, barIndex: number) {
        this.xRatio = xRatio;
        this.yRatio = yRatio;
        this.startYRatio = startYRatio;
        this.maxYRatio = maxYRatio;
        this.minXRatio = minXRatio;
        this.maxXRatio = maxXRatio;
        this.isVertical = isVertical;
        this.barIndex = barIndex;
        this.travelDistance = Math.abs(startYRatio - maxYRatio);
        const position = isVertical ? yRatio : xRatio;
        this.progress = this.travelDistance > 0 ? Math.abs(position - startYRatio) / this.travelDistance : 0;
        this.x = 0;
        this.y = 0;
        this.size = config.size > 0 ? config.size + Math.random() * 2 : 0;
        const minSpeed = config.minSpeed ?? 0.5;
        const maxSpeed = config.maxSpeed ?? 2;
        const speedRange = maxSpeed - minSpeed;
        this.baseSpeed = (minSpeed + Math.random() * speedRange) * 0.0003;
        this.maxOpacity = 0.6 + Math.random() * 0.4;
        this.opacity = 0;
        this.color = config.color;
        this.style = config.style || 'circle';
    }
    update(config: Pick<ParticleConfig, 'speed'>, _rect: unknown, elapsed = 1000 / 60) {
        const speed = Math.max(parseSpeedValue(config.speed ?? 1, 1), 0);
        this.travelDistance = Math.abs(this.startYRatio - this.maxYRatio);
        const increment = this.travelDistance > 0 ? this.baseSpeed * speed * elapsed * 60 / 1000 / this.travelDistance : 0;
        this.progress = (this.progress + increment) % 1;
        const position = this.startYRatio + (this.maxYRatio - this.startYRatio) * this.progress;
        if (this.isVertical) this.yRatio = position;
        else this.xRatio = position;
        const fade = Math.min(this.progress / 0.15, 1, (1 - this.progress) / 0.25);
        this.opacity = this.maxOpacity * Math.max(0, fade);
    }
    updatePosition(_rect: any, padding: any, chartWidth: number, chartHeight: number) {
        const radiusRatioX = chartWidth > 0 ? this.size / chartWidth : 0;
        const radiusRatioY = chartHeight > 0 ? this.size / chartHeight : 0;
        if (this.isVertical) {
            const baseMinX = this.minXRatio;
            const baseMaxX = this.maxXRatio;
            const bufferX = Math.max(radiusRatioX, chartWidth > 0 ? 1 / chartWidth : 0);
            const minX = baseMinX + radiusRatioX + bufferX;
            const maxX = baseMaxX - radiusRatioX - bufferX;
            this.xRatio = clampWithMargin(this.xRatio, minX, maxX, (baseMinX + baseMaxX) / 2);
            const baseMinY = Math.min(this.startYRatio, this.maxYRatio);
            const baseMaxY = Math.max(this.startYRatio, this.maxYRatio);
            const bufferY = Math.max(radiusRatioY, chartHeight > 0 ? 1 / chartHeight : 0);
            const minY = baseMinY + radiusRatioY + bufferY;
            const maxY = baseMaxY - radiusRatioY - bufferY;
            this.yRatio = clampWithMargin(this.yRatio, minY, maxY, (baseMinY + baseMaxY) / 2);
        }
        else {
            const baseMinY = this.minXRatio;
            const baseMaxY = this.maxXRatio;
            const bufferY = Math.max(radiusRatioY, chartHeight > 0 ? 1 / chartHeight : 0);
            const minY = baseMinY + radiusRatioY + bufferY;
            const maxY = baseMaxY - radiusRatioY - bufferY;
            this.yRatio = clampWithMargin(this.yRatio, minY, maxY, (baseMinY + baseMaxY) / 2);
            const baseMinX = Math.min(this.startYRatio, this.maxYRatio);
            const baseMaxX = Math.max(this.startYRatio, this.maxYRatio);
            const bufferX = Math.max(radiusRatioX, chartWidth > 0 ? 1 / chartWidth : 0);
            const minX = baseMinX + radiusRatioX + bufferX;
            const maxX = baseMaxX - radiusRatioX - bufferX;
            this.xRatio = clampWithMargin(this.xRatio, minX, maxX, (baseMinX + baseMaxX) / 2);
        }
        this.x = padding.left + this.xRatio * chartWidth;
        this.y = padding.top + this.yRatio * chartHeight;
    }
    draw(ctx: CanvasRenderingContext2D) {
        drawParticleGlyph(ctx, this);
    }
}
