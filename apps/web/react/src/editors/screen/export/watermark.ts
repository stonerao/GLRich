const watermarkText = 'GLRich 可视化平台';
const tileWidth = 500, tileHeight = 150;

export function applyExportWatermark(canvas: HTMLCanvasElement) {
    const tile = document.createElement('canvas');
    tile.width = tileWidth; tile.height = tileHeight;
    const patternContext = tile.getContext('2d'), context = canvas.getContext('2d');
    if (!patternContext || !context) throw new Error('浏览器无法生成水印');
    patternContext.rotate(-15 * Math.PI / 180);
    patternContext.font = 'normal 400 16px v-sans, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    patternContext.fillStyle = 'rgba(128, 128, 128, .3)';
    patternContext.fillText(watermarkText, 12, 96);
    const pattern = context.createPattern(tile, 'repeat');
    if (!pattern) throw new Error('浏览器无法生成水印');
    context.save();
    context.fillStyle = pattern;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.translate(tileWidth / 2, tileHeight / 2);
    context.fillRect(-tileWidth / 2, -tileHeight / 2, canvas.width, canvas.height);
    context.restore();
}
