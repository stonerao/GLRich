export const flowDuration = 120;
export const introductionDuration = 5;
export const chapterDuration = 12;
export const chapterCount = 9;
export const chapterStart = (index) => introductionDuration + index * chapterDuration;

export function sampleFlow(seconds) {
    const time = Math.max(0, Math.min(flowDuration, seconds));
    if (time < introductionDuration) return { time, phase: 'overview', index: -1, local: time / introductionDuration, branch: '' };
    if (time >= chapterStart(chapterCount)) return { time, phase: 'complete', index: chapterCount, local: (time - chapterStart(chapterCount)) / 7, branch: '' };
    const index = Math.floor((time - introductionDuration) / chapterDuration);
    const local = (time - chapterStart(index)) / chapterDuration;
    const branch = local >= 0.6 ? ({ 4: 'redmud', 5: 'seed', 6: 'mother' }[index] || '') : '';
    return { time, phase: 'chapter', index, local, branch };
}
