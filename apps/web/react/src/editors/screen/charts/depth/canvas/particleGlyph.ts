export interface ParticleGlyph { x: number; y: number; size: number; opacity: number; color: string; style: string }

export function drawParticleGlyph(ctx: CanvasRenderingContext2D, particle: ParticleGlyph) {
    const { x, y, size, opacity, color, style } = particle;
    ctx.save(); ctx.globalAlpha = opacity; ctx.fillStyle = color; ctx.beginPath();
    if (style === 'rect') ctx.rect(x - size, y - size, size * 2, size * 2);
    else if (style === 'star') {
        const step = Math.PI / 5;
        ctx.moveTo(x, y - size);
        for (let point = 0; point < 10; point++) {
            const angle = -Math.PI / 2 + point * step, radius = point % 2 === 0 ? size : size * 0.5;
            ctx.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
        }
        ctx.closePath();
    }
    else ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill(); ctx.restore();
}
