import { IconGlyph } from '../../icons/Glyph';
import type { NumberRule } from './model';
import { NumberSvgImage } from './SvgImage';

export function NumberRuleIcon({ rule, playing }: { rule: NumberRule; playing: boolean }) {
    if (rule.iconType === 'iconify' && rule.iconifyName)
        return (
            <IconGlyph
                icon={rule.iconifyName}
                size={rule.iconSize}
                color={rule.iconColor}
                playing={playing}
            />
        );
    if (rule.iconType === 'upload' && rule.iconUrl)
        return (
            <NumberSvgImage
                source={rule.iconUrl}
                size={rule.iconSize}
                color={rule.iconColor}
                playing={playing}
            />
        );
    if (rule.iconType !== 'default') return null;
    return (
        <svg
            viewBox="0 0 24 24"
            width={rule.iconSize}
            height={rule.iconSize}
            fill={rule.iconColor}
            aria-hidden="true"
        >
            <path d={rule.defaultIcon === 'up' ? 'M7 14l5-5 5 5H7z' : 'M7 10l5 5 5-5H7z'} />
        </svg>
    );
}
