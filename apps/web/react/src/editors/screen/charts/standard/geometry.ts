export interface CloudWord { name: string; value: number | null; rawValue: unknown; row: Record<string, unknown>; dataIndex: number; x: number; y: number; z: number; fontSize: number; color: unknown; alpha: number }
export function cloudPositions(rows: Omit<CloudWord, 'x' | 'y' | 'z' | 'fontSize' | 'color' | 'alpha'>[], width: number, height: number, mode: string, minimum: number, maximum: number, colors: unknown[]): CloudWord[] {
    const numeric = rows.map(row => row.value).filter((value): value is number => value !== null), low = numeric.length ? Math.min(...numeric) : 0, high = numeric.length ? Math.max(...numeric) : 0, radius = Math.min(width, height) * .35;
    return rows.map((row, index) => {
        const phi = Math.acos(-1 + 2 * (index + .5) / Math.max(1, rows.length)), theta = Math.sqrt(Math.max(1, rows.length) * Math.PI) * phi;
        const spreadX = ((index * .618033988749895 + .17) % 1 - .5) * width * .85, spreadY = ((index * .414213562373095 + .29) % 1 - .5) * height * .85;
        return { ...row, x: mode === 'sphere' ? radius * Math.cos(theta) * Math.sin(phi) : spreadX, y: mode === 'sphere' ? radius * Math.sin(theta) * Math.sin(phi) : spreadY, z: mode === 'sphere' ? radius * Math.cos(phi) : 0,
            fontSize: minimum + (high === low || row.value === null ? 0 : (row.value - low) / (high - low)) * (maximum - minimum), color: colors[index % colors.length] || '#31c7d5', alpha: 1 };
    });
}
export function advanceCloud(words: CloudWord[], mode: string, width: number, height: number, speed: number, elapsed: number, pointer?: { x: number; y: number }) {
    const delta = Math.min(64, Math.max(0, elapsed)) / (1000 / 60), rotation = Math.max(0, (1000 - speed) / 10000), radius = Math.max(1, Math.min(width, height) * .35);
    const angleY = (pointer ? (pointer.x - width / 2) / Math.max(1, width / 2) * rotation : rotation * .5) * delta,
        angleX = (pointer ? (pointer.y - height / 2) / Math.max(1, height / 2) * rotation : rotation * .5) * delta;
    for (const word of words) {
        if (mode === 'sphere') {
            const x = word.x * Math.cos(angleY) - word.z * Math.sin(angleY), z = word.x * Math.sin(angleY) + word.z * Math.cos(angleY);
            const y = word.y * Math.cos(angleX) - z * Math.sin(angleX);
            word.x = x; word.z = word.y * Math.sin(angleX) + z * Math.cos(angleX); word.y = y;
        } else if (mode === 'horizontal') { word.x += rotation * 50 * delta; if (word.x > width / 2 + word.fontSize * word.name.length) word.x = -width / 2 - word.fontSize * word.name.length; }
        else { word.y += rotation * 50 * delta; if (word.y > height / 2 + word.fontSize) word.y = -height / 2 - word.fontSize; }
        word.alpha = Math.min(1, Math.max(.3, (word.z + radius) / (2 * radius) * .7 + .3));
    }
}
export const cloudFontSize = (word: CloudWord) => Math.max(1, word.fontSize * Math.max(.25, (word.z + 300) / 600));
