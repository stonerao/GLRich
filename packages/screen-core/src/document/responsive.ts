export type ResponsiveAxisMode = 'scale' | 'start' | 'end' | 'center' | 'stretch';
export interface ResponsiveConfig {
    enabled: boolean;
    xMode: ResponsiveAxisMode;
    yMode: ResponsiveAxisMode;
    keepAspectRatio: boolean;
    minWidth?: number;
    maxWidth?: number;
    minHeight?: number;
    maxHeight?: number;
}
export interface PreviewBoxSize {
    width: number;
    height: number;
}
export interface PreviewRect {
    x: number;
    y: number;
    w: number;
    h: number;
}
type AttrType = PreviewRect;

const clamp = (value: number, min?: number, max?: number) => {
    let nextValue = value;

    if (typeof min === 'number') {
        nextValue = Math.max(min, nextValue);
    }

    if (typeof max === 'number') {
        nextValue = Math.min(max, nextValue);
    }

    return nextValue;
};

const normalizeBoxSize = (box?: Partial<PreviewBoxSize>): PreviewBoxSize => ({
    width: Math.max(1, Number(box?.width || 1)),
    height: Math.max(1, Number(box?.height || 1))
});

const normalizeResponsive = (responsive?: Partial<ResponsiveConfig>): ResponsiveConfig => ({
    enabled: Boolean(responsive?.enabled),
    xMode: responsive?.xMode || 'scale',
    yMode: responsive?.yMode || 'scale',
    keepAspectRatio: Boolean(responsive?.keepAspectRatio),
    minWidth: responsive?.minWidth,
    maxWidth: responsive?.maxWidth,
    minHeight: responsive?.minHeight,
    maxHeight: responsive?.maxHeight
});

const resolveAxisSize = (
    axis: 'x' | 'y',
    attr: AttrType,
    responsive: ResponsiveConfig,
    baseBox: PreviewBoxSize,
    targetBox: PreviewBoxSize
) => {
    const baseSize = axis === 'x' ? attr.w : attr.h;
    const baseOffset = axis === 'x' ? attr.x : attr.y;
    const baseContainer = axis === 'x' ? baseBox.width : baseBox.height;
    const targetContainer = axis === 'x' ? targetBox.width : targetBox.height;
    const scale = targetContainer / baseContainer;
    const mode = axis === 'x' ? responsive.xMode : responsive.yMode;
    const endGap = Math.max(0, baseContainer - baseOffset - baseSize);

    if (!responsive.enabled || mode === 'scale') {
        return {
            size: baseSize * scale,
            offset: baseOffset * scale,
            scale,
            mode
        };
    }

    if (mode === 'stretch') {
        return {
            size: Math.max(1, targetContainer - baseOffset - endGap),
            offset: baseOffset,
            scale: Math.max(
                0.0001,
                (targetContainer - baseOffset - endGap) / Math.max(1, baseSize)
            ),
            mode
        };
    }

    if (mode === 'end') {
        return {
            size: baseSize,
            offset: targetContainer - endGap - baseSize,
            scale: 1,
            mode
        };
    }

    if (mode === 'center') {
        const baseCenterOffset = baseOffset + baseSize / 2 - baseContainer / 2;
        return {
            size: baseSize,
            offset: targetContainer / 2 + baseCenterOffset * scale - baseSize / 2,
            scale,
            mode
        };
    }

    return {
        size: baseSize,
        offset: baseOffset,
        scale: 1,
        mode
    };
};

const resolveUniformScale = (
    widthScale: number,
    heightScale: number,
    responsive: ResponsiveConfig
) => {
    if (!responsive.keepAspectRatio || !responsive.enabled) {
        return undefined;
    }

    if (responsive.xMode === 'stretch' && responsive.yMode !== 'stretch') {
        return widthScale;
    }

    if (responsive.yMode === 'stretch' && responsive.xMode !== 'stretch') {
        return heightScale;
    }

    return Math.min(widthScale, heightScale);
};

export const resolveResponsiveRect = (
    attr: AttrType,
    responsive: Partial<ResponsiveConfig> | undefined,
    baseBox?: Partial<PreviewBoxSize>,
    targetBox?: Partial<PreviewBoxSize>
): PreviewRect => {
    const normalizedBaseBox = normalizeBoxSize(baseBox);
    const normalizedTargetBox = normalizeBoxSize(targetBox);
    const normalizedResponsive = normalizeResponsive(responsive);

    let widthState = resolveAxisSize(
        'x',
        attr,
        normalizedResponsive,
        normalizedBaseBox,
        normalizedTargetBox
    );
    let heightState = resolveAxisSize(
        'y',
        attr,
        normalizedResponsive,
        normalizedBaseBox,
        normalizedTargetBox
    );

    const uniformScale = resolveUniformScale(
        widthState.scale,
        heightState.scale,
        normalizedResponsive
    );
    if (typeof uniformScale === 'number' && Number.isFinite(uniformScale)) {
        widthState = {
            ...widthState,
            size: attr.w * uniformScale,
            scale: uniformScale
        };
        heightState = {
            ...heightState,
            size: attr.h * uniformScale,
            scale: uniformScale
        };
    }

    const width = clamp(
        widthState.size,
        normalizedResponsive.minWidth,
        normalizedResponsive.maxWidth
    );
    const height = clamp(
        heightState.size,
        normalizedResponsive.minHeight,
        normalizedResponsive.maxHeight
    );

    const rightGap = Math.max(0, normalizedBaseBox.width - attr.x - attr.w);
    const bottomGap = Math.max(0, normalizedBaseBox.height - attr.y - attr.h);

    let x = widthState.offset;
    let y = heightState.offset;

    if (normalizedResponsive.enabled) {
        if (normalizedResponsive.xMode === 'end') {
            x = normalizedTargetBox.width - rightGap - width;
        } else if (normalizedResponsive.xMode === 'center') {
            const baseCenterOffset = attr.x + attr.w / 2 - normalizedBaseBox.width / 2;
            x =
                normalizedTargetBox.width / 2 +
                baseCenterOffset * (normalizedTargetBox.width / normalizedBaseBox.width) -
                width / 2;
        } else if (normalizedResponsive.xMode === 'stretch') {
            x = attr.x;
        }

        if (normalizedResponsive.yMode === 'end') {
            y = normalizedTargetBox.height - bottomGap - height;
        } else if (normalizedResponsive.yMode === 'center') {
            const baseCenterOffset = attr.y + attr.h / 2 - normalizedBaseBox.height / 2;
            y =
                normalizedTargetBox.height / 2 +
                baseCenterOffset * (normalizedTargetBox.height / normalizedBaseBox.height) -
                height / 2;
        } else if (normalizedResponsive.yMode === 'stretch') {
            y = attr.y;
        }
    }

    return {
        x,
        y,
        w: Math.max(1, width),
        h: Math.max(1, height)
    };
};
