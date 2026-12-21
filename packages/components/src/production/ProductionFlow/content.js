export function productionContent(frame, data, chapterCount) {
    if (frame.phase === 'overview') return {
        title: '从铝土矿到氧化铝', input: '铝土矿、碱液与辅助物料', output: '氧化铝成品',
        description: `在真实厂区空间中，沿${chapterCount === 9 ? '九' : chapterCount}个章节追踪原料、矿浆、精液与晶体的转化，同时理解母液、晶种回用和赤泥处理。`,
        chemistry: '原矿处理 → 溶出净化 → 分解结晶 → 焙烧成品', note: '根据现有简模和卫星图组织工艺示意，连接线不作为已确认的实际管线。'
    };
    if (frame.phase === 'complete') return {
        title: '氧化铝，全程可见', input: '铝土矿与循环物料', output: 'Al₂O₃ 氧化铝',
        description: '从原矿到成品，生产主线与母液、晶种回用共同形成工艺网络；赤泥支路呈现固体副产物的处理去向。',
        chemistry: 'Al₂O₃ · 来矿、生产、回用与成品出厂', note: '可重新播放，或点击任意章节停下来查看装置与物料关系。'
    };
    return data;
}
