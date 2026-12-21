import { MeshStandardMaterial } from 'three';
function finish(name, color, roughness, metalness = 0, emissive) {
    return new MeshStandardMaterial({ name, color, roughness, metalness,
        ...(emissive ? { emissive, emissiveIntensity: 0.65 } : {}) });
}
export const palette = {
    aluminium: finish('白灰铝板', '#b8bdc2', 0.39, 0.48, '#383b3c'),
    clerestory: finish('高窗浅灰蓝玻璃', '#a2b8c6', 0.31, 0.14, '#819fb3'),
    stainless: finish('拉丝不锈钢', '#aeb8c0', 0.29, 0.67),
    graphite: finish('石墨黑', '#272e36', 0.52),
    black: finish('吊顶深色内衬', '#26313a', 0.85, 0, '#0f1112'),
    cream: finish('暖白烤漆', '#e6e1d8', 0.31, 0.05),
    amber: finish('琥珀色闸翼', '#7c4230', 0.3),
    warning: finish('站台黄色警示带', '#d99d35', 0.75),
    wayfinding: finish('地面绿色导向', '#237769', 0.69),
    green: finish('闸机绿色指示灯', '#31e384', 0.39, 0, '#31e384'),
    whiteLight: finish('吊顶暖白灯芯', '#fff9e9', 0.4, 0, '#fff2d5'),
    soil: finish('花池深色基质', '#514134', 0.93),
};
