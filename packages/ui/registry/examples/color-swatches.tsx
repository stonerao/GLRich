import { useState } from 'react';
import { ColorSwatchList, type ColorSwatch } from '@w3d/ui';

export default function NamedColorsExample() {
    const colors = [{ name: '碧空绿', hex: '#51d6a9', pinyin: 'bikonlv', RGB: [81, 214, 169], CMYK: [62, 0, 21, 16] }, { name: '涧石蓝', hex: '#66a9c9', pinyin: 'jianshilan', RGB: [102, 169, 201], CMYK: [73, 17, 20, 1] }];
    const [selected, setSelected] = useState<ColorSwatch>(colors[0]);
    return <ColorSwatchList label="主题颜色" colors={colors} value={selected.hex} onValueChange={setSelected} />;
}
