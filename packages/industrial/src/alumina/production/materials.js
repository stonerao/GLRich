export const flowMaterials = {
    ore: { name: '铝土矿', form: '不规则矿石簇', color: '#c69a62', shape: 'rock' },
    slurry: { name: '原矿浆', form: '含矿颗粒浆液', color: '#d3a85c', shape: 'slurry' },
    digestion: { name: '溶出浆液', form: '加热后的含铝浆液', color: '#e7b77b', shape: 'slurry' },
    liquor: { name: '铝酸钠精液', form: '澄清含铝溶液', color: '#63dbdb', shape: 'liquid' },
    crystal: { name: '氢氧化铝晶体浆液', form: '晶体与液相混合物', color: '#e4f7ee', shape: 'crystal' },
    hydrate: { name: '氢氧化铝', form: '洗涤后的白色晶体', color: '#f1f5ed', shape: 'crystal' },
    alumina: { name: '氧化铝', form: '白色粉体 · Al₂O₃', color: '#fff4da', shape: 'powder' },
    mother: { name: '循环母液', form: '回用碱液', color: '#f3c774', shape: 'liquid' },
    seed: { name: '回用晶种', form: '细粒氢氧化铝晶种', color: '#8fe4bb', shape: 'crystal' },
    redmud: { name: '赤泥', form: '红褐色副产物浆料', color: '#d28668', shape: 'slurry' },
    lime: { name: '石灰', form: '辅助粉料', color: '#d4dbce', shape: 'powder' },
    heat: { name: '循环热媒', form: '供热示意', color: '#f6aa68', shape: 'liquid' },
    water: { name: '工艺供水', form: '辅助用水', color: '#90c9e8', shape: 'liquid' }
};

export const linkMaterials = {
    'ore-mill': 'ore', 'mill-desilicon': 'slurry', 'desilicon-digestion': 'slurry',
    'digestion-settling': 'digestion', 'settling-clarification': 'liquor',
    'clarification-precipitation': 'liquor', 'precipitation-filtration': 'crystal',
    'filtration-hydrate': 'hydrate', 'hydrate-calcination': 'hydrate', 'calcination-product': 'alumina',
    'filtration-evaporation': 'mother', 'evaporation-mill': 'mother',
    'filtration-precipitation': 'seed', 'settling-redmud': 'redmud',
    'lime-mill': 'lime', 'heat-digestion': 'heat', 'water-mill': 'water'
};
