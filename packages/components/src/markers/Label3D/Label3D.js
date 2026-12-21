import { Component } from '@w3d/core';
import * as THREE from 'three';
import { createLabelPresentationConfig, labelStyleDefaults, labelTemplatePresets, validateLabelPresentation } from '../../catalog/defaults/Label3D.js';
import { LabelLayout } from './layout.js';
import { createTemplateCanvas, labelPresentation } from './templates/index.js';

const LABEL_LIST_KEYS = [
    'labels',
    'data',
    'rawData',
    'list',
    'rows',
    'items',
    'records',
    'result',
    'source',
    'points'
];

const toFiniteNumber = (value, fallback = 0) => {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : fallback;
};

const isObjectRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);

const isLikelyLabelRecord = (value) => (
    isObjectRecord(value) &&
    (
        Object.prototype.hasOwnProperty.call(value, 'id') ||
        Object.prototype.hasOwnProperty.call(value, 'label') ||
        Object.prototype.hasOwnProperty.call(value, 'text') ||
        Object.prototype.hasOwnProperty.call(value, 'name') ||
        Object.prototype.hasOwnProperty.call(value, 'position') ||
        Object.prototype.hasOwnProperty.call(value, 'point') ||
        Object.prototype.hasOwnProperty.call(value, 'x') ||
        Object.prototype.hasOwnProperty.call(value, 'z')
    )
);

const normalizeLabelPosition = (value = {}) => {
    if (Array.isArray(value)) {
        return {
            x: toFiniteNumber(value[0]),
            y: toFiniteNumber(value[1]),
            z: toFiniteNumber(value[2])
        };
    }

    const record = isObjectRecord(value) ? value : {};
    return {
        x: toFiniteNumber(record.x ?? record.lng ?? record.lon ?? record.longitude),
        y: toFiniteNumber(record.y ?? record.alt ?? record.height ?? record.elevation),
        z: toFiniteNumber(record.z ?? record.lat ?? record.latitude)
    };
};

const extractLabelRows = (payload) => {
    if (Array.isArray(payload)) return payload;
    if (!isObjectRecord(payload)) return [];

    for (const key of LABEL_LIST_KEYS) {
        const value = payload[key];
        if (Array.isArray(value)) return value;
    }

    for (const key of LABEL_LIST_KEYS) {
        const value = payload[key];
        if (isObjectRecord(value)) {
            const nestedRows = extractLabelRows(value);
            if (nestedRows.length > 0) return nestedRows;
        }
    }

    return isLikelyLabelRecord(payload) ? [payload] : [];
};

const normalizeLabelRows = (rows = []) => rows
    .filter((item) => item && typeof item === 'object')
    .map((item, index) => {
        const rawId = item.id ?? item.labelId ?? item.code ?? item.name ?? `label_${index + 1}`;
        const id = String(rawId === '' ? `label_${index + 1}` : rawId);
        const labelValue = item.label ?? item.text ?? item.name ?? item.title ?? rawId ?? `标签 ${index + 1}`;
        return {
            ...item,
            id,
            label: String(labelValue || id),
            position: normalizeLabelPosition(item.position ?? item.point ?? item.coordinates ?? item.coord ?? item),
            config: { ...(item.config || {}) }
        };
    });

/**
 * Label3D 三维标签组件
 *
 * @class Label3D
 * @extends Component
 * @description 使用 Canvas 生成文字纹理，通过 Sprite 渲染到三维场景中
 */
export class Label3D extends Component {
    static defaultConfig = {
        ...createLabelPresentationConfig(),
        labels: [], // 标签数据数组
        globalConfig: {
            ...labelStyleDefaults,
            // 全局默认配置
            renderMode: 'sprite', // sprite | plane
            fontSize: 32,
            fontFamily: 'Arial, sans-serif',
            fontWeight: 'normal',
            textColor: '#ffffff',
            backgroundColor: 'rgba(0, 0, 0, 0.7)',
            borderColor: '#ffffff',
            borderWidth: 2,
            padding: 10,
            borderRadius: 5,
            backgroundImage: null, // 背景图片 URL
            billboard: true, // 是否始终面向相机
            scale: 1, // 整体缩放
            size: 1, // 标签基础尺寸
            width: 2, // 标签宽度（plane 或 sprite 非自适应时）
            height: 1, // 标签高度（plane 或 sprite 非自适应时）
            autoSize: true, // sprite 默认按文本宽高比自适应
            center: { x: 0.5, y: 0 }, // 仅 sprite：锚点中心
            depthTest: true, // 是否进行深度测试
            sizeAttenuation: true, // 是否随距离缩放
            parent: null, // 父对象（THREE.Object3D），如果指定则挂载到父对象而非组件自身
            useLocalPosition: false, // 是否使用父对象的局部坐标系
            autoConvertToLocal: false // 是否自动将世界坐标转换为局部坐标
        }
    };

    static templatePresets = labelTemplatePresets;

    constructor(scene, config = {}) {
        super(scene, config);

        // 标签对象映射表 (id -> sprite)
        this.labelSprites = new Map();

        // 标签数据映射表 (id -> labelData)
        this.labelDataMap = new Map();

        // 父对象映射表 (id -> parent)
        this.parentMap = new Map();
        this.alarmHighlightConfigMap = new Map();

        // Canvas 缓存
        this.canvasCache = new Map();

        // 图片加载缓存
        this.imageCache = new Map();

        // 复用文字测量 Canvas，减少频繁创建临时对象
        this._measureCanvas = document.createElement('canvas');
        this._measureCtx = this._measureCanvas.getContext('2d');

        // Plane billboard 优化：仅当相机位置变化时刷新朝向
        this._lastBillboardCameraPos = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);
        this._billboardEpsilon = 1e-6;
        const presentation = createLabelPresentationConfig();
        this.config.layout = { ...presentation.layout, ...this.config.layout };
        this.config.aggregation = { ...presentation.aggregation, ...this.config.aggregation };
        this.config.selectedId ||= ''; this.config.expandedArea ||= '';
        this.presentation = new LabelLayout(this);
        this.labelVersions = new Map();
    }

    /**
     * 组件挂载完成
     */
    async onMounted() {
        // 合并全局配置
        this.globalConfig = {
            ...this.constructor.defaultConfig.globalConfig,
            ...this.config.globalConfig
        };
        validateLabelPresentation({ ...this.config, globalConfig: this.globalConfig });

        // 创建所有标签
        if (this.config.labels && this.config.labels.length > 0) {
            this.config.labels = normalizeLabelRows(Array.isArray(this.config.labels) ? this.config.labels : []);
            await this.createLabels(this.config.labels);
        }
        this.watchFonts();
        this.presentation.update();
    }

    /**
     * 创建标签
     * @param {Array} labels - 标签数据数组
     */
    async createLabels(labels = []) {
        for (const labelData of labels) {
            await this.createLabel(labelData);
        }
        await this.presentation.aggregate();
    }

    /**
     * 创建单个标签
     * @param {Object} labelData - 标签数据
     * @param {{ signal?: AbortSignal }} [options]
     */
    async createLabel(labelData, options = {}) {
        options.signal?.throwIfAborted();
        const { id, label, position, userData, config, parent } = labelData;

        if (this.labelSprites.has(id) && this.labelDataMap.has(id)) return this.updateLabel(id, labelData, options);

        if (!id || !label) {
            console.warn('Label3D: id and label are required');
            return;
        }
        this.validateConfig({ labels: [labelData] });
        const version = (this.labelVersions.get(id) || 0) + 1;
        this.labelVersions.set(id, version);

        // 合并配置
        const labelConfig = {
            ...this.globalConfig,
            ...config
        };

        // 确定父对象（优先使用标签自己的 parent，其次使用全局 parent）
        const parentObject = parent || labelConfig.parent;

        // 加载背景图片（如果有）
        let backgroundImage = null;
        if (labelConfig.backgroundImage) {
            backgroundImage = await this.loadImage(labelConfig.backgroundImage);
        }
        options.signal?.throwIfAborted();
        if (this.presentation.disposed || this.labelVersions.get(id) !== version) return;

        // 创建 Canvas 纹理
        const { canvas, width, height } = this.createCanvasTexture(
            label,
            labelConfig,
            backgroundImage,
            labelData
        );

        // 创建 Sprite 材质
        const texture = new THREE.CanvasTexture(canvas);
        this.configureTexture(texture, labelConfig);
        texture.needsUpdate = true;

        // 创建渲染对象（Sprite / Plane）
        const labelObject = this.createLabelObject(texture, labelConfig, width, height);

        // 设置位置
        if (position) {
            const pos = new THREE.Vector3(position.x || 0, position.y || 0, position.z || 0);

            // 如果有父对象且需要转换坐标系
            if (parentObject && labelConfig.autoConvertToLocal) {
                // 将世界坐标转换为父对象的局部坐标
                const localPos = parentObject.worldToLocal(pos.clone());
                labelObject.position.copy(localPos);
            } else if (parentObject && labelConfig.useLocalPosition) {
                // 直接使用局部坐标
                labelObject.position.copy(pos);
            } else {
                // 使用世界坐标
                labelObject.position.copy(pos);
            }
        }

        // 设置缩放（根据 Canvas 实际尺寸）
        this.applyLabelScale(labelObject, labelConfig, width, height);

        // 设置 userData
        labelObject.userData = {
            labelId: id,
            labelText: label,
            customData: userData,
            eventEmitter: this.eventEmitter,
            isLabel3D: true,
            renderMode: this.getRenderMode(labelConfig)
        };

        // 添加到场景或父对象
        if (parentObject) {
            parentObject.add(labelObject);
            this.parentMap.set(id, parentObject);
        } else {
            this.add(labelObject);
        }

        // 保存到映射表
        this.labelSprites.set(id, labelObject);
        this.labelDataMap.set(id, {
            ...labelData,
            config: { ...(labelData.config || {}) }
        });
        this.applyPresentation(labelObject, labelData, labelConfig);
        this._fontDirty = true;
        this.invalidateLabels();
    }

    configureTexture(texture, config) {
        const enhanced = config.template !== 'text' || config.sizeMode === 'screen';
        texture.colorSpace = enhanced ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        texture.minFilter = enhanced ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = !enhanced;
    }

    applyPresentation(object, data, config) {
        const previousLeader = object.userData.presentation?.leader;
        if (!config.leader) this.disposeLeader(object);
        const presentation = labelPresentation(data, config, this.config.selectedId);
        presentation.config = { ...config };
        presentation.width ||= object.material.map.image.width;
        presentation.height ||= object.material.map.image.height;
        presentation.anchorOffset ||= 0;
        object.position.y += presentation.anchorOffset;
        presentation.anchor = object.position.clone();
        if (presentation.worldWidth && config.sizeMode === 'world' && config.autoSize !== false) object.scale.set(presentation.worldWidth, presentation.worldWidth * presentation.height / presentation.width, 1);
        object.material.depthTest = config.depthTest;
        if (object.isSprite) object.material.sizeAttenuation = config.sizeMode === 'screen' ? false : config.sizeAttenuation;
        if (config.depthWrite !== undefined) object.material.depthWrite = config.depthWrite;
        if (config.toneMapped !== undefined) object.material.toneMapped = config.toneMapped;
        object.material.needsUpdate = true;
        object.frustumCulled = config.sizeMode !== 'screen';
        object.renderOrder = config.renderOrder ?? (config.template === 'operations' ? presentation.selected ? 32 : 30 : config.template.startsWith('production') ? 20 : 0);
        object.userData.presentation = presentation;
        object.userData.labelText = data.label;
        object.userData.entityId = data.content?.entity?.id || data.id;
        object.userData.clusterArea = data.userData?.clusterArea || null;
        if (config.leader) {
            const start = object.position.clone(); start.y += (config.leaderStartOffset ?? 3) - presentation.anchorOffset;
            // 状态卡持续更新时保留材质，避免释放仍在 GPU 编译中的引线 program。
            const leader = previousLeader || new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false }));
            leader.geometry.setFromPoints([start, object.position]);
            leader.material.color.set(presentation.selected ? '#63b3ed' : '#92c8e9');
            leader.material.depthTest = config.depthTest;
            leader.frustumCulled = false; leader.renderOrder = 29;
            if (leader.parent !== object.parent) object.parent.add(leader);
            presentation.leader = leader;
        }
    }

    disposeLeader(object) {
        const leader = object.userData.presentation?.leader;
        if (leader) { object.userData.presentation.leader = null; leader.removeFromParent(); leader.geometry.dispose(); leader.material.dispose(); }
    }

    invalidateLabels() { this.scene.getRuntimeService?.('render')?.invalidate('labels'); }

    watchFonts() {
        const fonts = document.fonts;
        if (!fonts) { this.presentation.fontState = 'ready'; return; }
        const requests = new Set();
        for (const data of [null, ...this.labelDataMap.values()]) {
            const style = { ...this.globalConfig, ...data?.config };
            requests.add(`${style.fontWeight} ${style.fontSize}px ${style.fontFamily}`);
            if (style.template !== 'text') { requests.add('32px "Microsoft YaHei"'); requests.add('46px youshebiaoti'); }
        }
        const signature = JSON.stringify([...requests].sort()); this._fontDirty = false;
        if (signature === this.fontSignature) return;
        this.fontSignature = signature;
        this.presentation.fontState = 'loading'; this.presentation.error = null;
        const version = this.fontVersion = (this.fontVersion || 0) + 1;
        fonts.removeEventListener?.('loadingdone', this.presentation.fontListener);
        const refresh = async () => {
            if (this.presentation.disposed || version !== this.fontVersion) return;
            this.presentation.fontState = 'loading';
            try {
                await fonts.ready;
                if (this.presentation.disposed || version !== this.fontVersion) return;
                if (this.globalConfig.redrawOnFontsReady) await this.redrawLabels();
                this.presentation.fontState = 'ready'; this.presentation.error = null;
                this.emit('fontsReady', this.getLayoutState()); this.invalidateLabels();
            } catch (error) {
                if (this.presentation.disposed || version !== this.fontVersion) return;
                this.presentation.fontState = 'error'; this.presentation.error = error.message; this.emit('labelError', { error: error.message });
            }
        };
        this.presentation.fontListener = refresh;
        fonts.addEventListener?.('loadingdone', refresh);
        this.fontsReady = Promise.all([...requests].map(font => Promise.resolve().then(() => fonts.load?.(font)))).then(refresh).catch(error => {
            if (this.presentation.disposed || version !== this.fontVersion) return;
            this.presentation.fontState = 'error'; this.presentation.error = error.message; this.emit('labelError', { error: error.message });
        });
    }

    /** @param {{ signal?: AbortSignal }} [options] */
    async redrawLabels(options = {}) {
        options.signal?.throwIfAborted();
        const previous = this.redrawPending ? this.redrawPending.catch(() => undefined) : Promise.resolve();
        this.redrawPending = previous.then(async () => {
            options.signal?.throwIfAborted();
            if (this.presentation.disposed) return this.getLayoutState();
            for (const [id, data] of [...this.labelDataMap]) await this.updateLabel(id, { config: { ...data.config } }, options);
            options.signal?.throwIfAborted();
            if (this.presentation.disposed) return this.getLayoutState();
            await this.presentation.aggregate();
            options.signal?.throwIfAborted();
            if (this.presentation.disposed) return this.getLayoutState();
            this.presentation.update(); this.invalidateLabels();
            return this.getLayoutState();
        });
        return this.redrawPending;
    }

    async selectLabel(id = '') {
        if (id && !this.labelDataMap.has(id)) throw new Error(`标签不存在: ${id}`);
        this.config.selectedId = id; await this.redrawLabels();
        this.emit('selectionChanged', this.getLayoutState()); return this.getLayoutState();
    }

    async expandArea(area = '') {
        const key = this.config.aggregation.key;
        const members = [...this.labelDataMap.values()].filter(row => String(row[key] ?? row.content?.entity?.[key] ?? '') === area);
        if (area && !members.length) throw new Error(`标签区域不存在: ${area}`);
        this.config.expandedArea = area; await this.presentation.aggregate(); this.presentation.update();
        const center = members.length ? members.reduce((sum, row) => sum.map((value, index) => value + row.position[['x', 'y', 'z'][index]] / members.length), [0, 0, 0]) : null;
        this.emit('areaExpanded', { area, center, size: [120, 120], memberIds: members.map(row => row.id), ...this.getLayoutState() });
        return this.getLayoutState();
    }

    async resetLayout() { this.config.selectedId = ''; this.config.expandedArea = ''; await this.redrawLabels(); return this.getLayoutState(); }
    async setLayoutBounds(bounds) { await this.updateConfig({ layout: { bounds } }); return this.getLayoutState(); }
    getLayoutState() { return this.presentation.status(); }
    validateConfig(patch = {}) {
        return validateLabelPresentation({ ...this.config, ...patch, layout: { ...this.config.layout, ...patch.layout }, aggregation: { ...this.config.aggregation, ...patch.aggregation }, globalConfig: { ...this.globalConfig, ...patch.globalConfig } });
    }

    getRenderMode(config = {}) {
        return config?.renderMode === 'plane' ? 'plane' : 'sprite';
    }

    createLabelObject(texture, labelConfig, width, height) {
        const renderMode = this.getRenderMode(labelConfig);

        if (renderMode === 'plane') {
            const geometry = new THREE.PlaneGeometry(1, 1);
            const material = new THREE.MeshBasicMaterial({
                map: texture,
                transparent: true,
                depthTest: labelConfig.depthTest,
                ...(labelConfig.depthWrite === undefined ? {} : { depthWrite: labelConfig.depthWrite }),
                ...(labelConfig.toneMapped === undefined ? {} : { toneMapped: labelConfig.toneMapped }),
                side: THREE.DoubleSide
            });

            const plane = new THREE.Mesh(geometry, material);
            this.applyLabelScale(plane, labelConfig, width, height);
            return plane;
        }

        const spriteMaterial = new THREE.SpriteMaterial({
            map: texture,
            transparent: true,
            depthTest: labelConfig.depthTest,
            sizeAttenuation: labelConfig.sizeMode === 'screen' ? false : labelConfig.sizeAttenuation,
            ...(labelConfig.depthWrite === undefined ? {} : { depthWrite: labelConfig.depthWrite }),
            ...(labelConfig.toneMapped === undefined ? {} : { toneMapped: labelConfig.toneMapped })
        });

        const sprite = new THREE.Sprite(spriteMaterial);
        this.applyLabelCenter(sprite, labelConfig);
        this.applyLabelScale(sprite, labelConfig, width, height);
        return sprite;
    }

    applyLabelCenter(labelObject, labelConfig) {
        if (!labelObject?.isSprite) return;
        const centerX = Number(labelConfig?.center?.x ?? 0.5);
        const centerY = Number(labelConfig?.center?.y ?? 0);
        labelObject.center.set(
            Number.isFinite(centerX) ? centerX : 0.5,
            Number.isFinite(centerY) ? centerY : 0
        );
    }

    applyLabelScale(labelObject, labelConfig, width, height) {
        if (!labelObject) return;

        const safeWidth = Number(width) > 0 ? Number(width) : 1;
        const safeHeight = Number(height) > 0 ? Number(height) : 1;
        const aspect = safeWidth / safeHeight;
        const renderMode = this.getRenderMode(labelConfig);

        if (renderMode === 'plane') {
            const baseHeight = Number(labelConfig.height ?? labelConfig.size ?? labelConfig.scale ?? 1) || 1;
            const autoSize = labelConfig.autoSize !== false;
            const planeWidth = autoSize
                ? Number(labelConfig.width ?? baseHeight * aspect) || baseHeight * aspect
                : Number(labelConfig.width ?? baseHeight) || baseHeight;
            const planeHeight = Number(labelConfig.height ?? baseHeight) || baseHeight;
            labelObject.scale.set(planeWidth, planeHeight, 1);
            return;
        }

        const spriteSize = Number(labelConfig.size ?? labelConfig.scale ?? 1) || 1;
        const autoSize = labelConfig.autoSize !== false;

        if (autoSize) {
            labelObject.scale.set(aspect * spriteSize, spriteSize, 1);
            return;
        }

        const spriteWidth = Number(labelConfig.width ?? spriteSize) || spriteSize;
        const spriteHeight = Number(labelConfig.height ?? spriteSize) || spriteSize;
        labelObject.scale.set(spriteWidth, spriteHeight, 1);
    }

    /**
     * 创建 Canvas 纹理
     * @param {string} text - 文字内容
     * @param {Object} config - 配置
     * @param {Image} backgroundImage - 背景图片
     * @returns {Object} { canvas, width, height }
     */
    createCanvasTexture(text, config, backgroundImage = null, data = { label: text }) {
        const template = createTemplateCanvas(data, config, labelPresentation(data, config, this.config.selectedId));
        if (template) return template;
        const {
            fontSize,
            fontFamily,
            fontWeight,
            textColor,
            backgroundColor,
            borderColor,
            borderWidth,
            padding,
            borderRadius
        } = config;

        // 复用测量上下文，减少临时 Canvas 分配
        const measureCtx = this._measureCtx;
        measureCtx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
        const metrics = measureCtx.measureText(text);
        const textWidth = metrics.width;
        const textHeight = fontSize;

        // 计算 Canvas 尺寸（包含 padding 和 border）
        const canvasWidth = Math.ceil(textWidth + padding * 2 + borderWidth * 2);
        const canvasHeight = Math.ceil(textHeight + padding * 2 + borderWidth * 2);

        // 创建实际 Canvas
        const canvas = document.createElement('canvas');
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
        const ctx = canvas.getContext('2d');

        // 绘制背景图片
        if (backgroundImage) {
            ctx.drawImage(backgroundImage, 0, 0, canvasWidth, canvasHeight);
        } else {
            // 绘制背景
            ctx.fillStyle = backgroundColor;
            if (borderRadius > 0) {
                this.drawRoundedRect(
                    ctx,
                    borderWidth / 2,
                    borderWidth / 2,
                    canvasWidth - borderWidth,
                    canvasHeight - borderWidth,
                    borderRadius
                );
                ctx.fill();
            } else {
                ctx.fillRect(0, 0, canvasWidth, canvasHeight);
            }
        }

        // 绘制边框
        if (borderWidth > 0) {
            ctx.strokeStyle = borderColor;
            ctx.lineWidth = borderWidth;
            if (borderRadius > 0) {
                this.drawRoundedRect(
                    ctx,
                    borderWidth / 2,
                    borderWidth / 2,
                    canvasWidth - borderWidth,
                    canvasHeight - borderWidth,
                    borderRadius
                );
                ctx.stroke();
            } else {
                ctx.strokeRect(
                    borderWidth / 2,
                    borderWidth / 2,
                    canvasWidth - borderWidth,
                    canvasHeight - borderWidth
                );
            }
        }

        // 绘制文字
        ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, canvasWidth / 2, canvasHeight / 2);

        return { canvas, width: canvasWidth, height: canvasHeight };
    }

    /**
     * 绘制圆角矩形路径
     */
    drawRoundedRect(ctx, x, y, width, height, radius) {
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + width - radius, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
        ctx.lineTo(x + width, y + height - radius);
        ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        ctx.lineTo(x + radius, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
    }

    /**
     * 加载图片
     * @param {string} url - 图片 URL
     * @returns {Promise<Image>}
     */
    loadImage(url) {
        // 检查缓存
        if (this.imageCache.has(url)) {
            return Promise.resolve(this.imageCache.get(url));
        }

        return new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                this.imageCache.set(url, img);
                resolve(img);
            };
            img.onerror = () => {
                console.warn(`Label3D: Failed to load image: ${url}`);
                resolve(null);
            };
            img.src = url;
        });
    }

    /**
     * 更新标签
     * @param {string} id - 标签 ID
     * @param {Object} updates - 更新数据
     * @param {{ signal?: AbortSignal }} [options]
     */
    async updateLabel(id, updates, options = {}) {
        options.signal?.throwIfAborted();
        const labelObject = this.labelSprites.get(id);
        const labelData = this.labelDataMap.get(id);

        if (!labelObject || !labelData) {
            console.warn(`Label3D: Label with id "${id}" not found`);
            return;
        }
        this.validateConfig({ labels: [{ ...labelData, ...updates }] });
        const version = (this.labelVersions.get(id) || 0) + 1;
        this.labelVersions.set(id, version);
        const previousPresentation = labelObject.userData.presentation;
        if (previousPresentation) labelObject.position.copy(previousPresentation.anchor).add(new THREE.Vector3(0, -previousPresentation.anchorOffset, 0));

        // 更新标签数据
        Object.assign(labelData, updates);

        const mergedConfig = {
            ...this.globalConfig,
            ...labelData.config
        };
        const targetRenderMode = this.getRenderMode(mergedConfig);
        const currentRenderMode = labelObject?.userData?.renderMode || this.getRenderMode(this.globalConfig);

        if (targetRenderMode !== currentRenderMode) {
            const snapshot = {
                ...labelData,
                config: { ...(labelData.config || {}) }
            };
            this.removeLabel(id);
            await this.createLabel(snapshot, options);
            return;
        }

        // 如果更新了文字或配置，重新创建纹理
        if (updates.label || updates.config || updates.content) {
            const labelConfig = mergedConfig;

            let backgroundImage = null;
            if (labelConfig.backgroundImage) {
                backgroundImage = await this.loadImage(labelConfig.backgroundImage);
            }
            options.signal?.throwIfAborted();
            if (this.presentation.disposed || this.labelVersions.get(id) !== version || this.labelSprites.get(id) !== labelObject) return;

            const { canvas, width, height } = this.createCanvasTexture(
                labelData.label,
                labelConfig,
                backgroundImage,
                labelData
            );

            // 优先复用现有纹理，避免频繁创建/销毁 GPU 资源
            if (labelObject.material?.map && labelObject.material.map.image.width === canvas.width && labelObject.material.map.image.height === canvas.height) {
                labelObject.material.map.image = canvas;
                labelObject.material.map.needsUpdate = true;
            } else {
                labelObject.material.map?.dispose();
                const newTexture = new THREE.CanvasTexture(canvas);
                this.configureTexture(newTexture, labelConfig);
                newTexture.needsUpdate = true;
                labelObject.material.map = newTexture;
            }
            labelObject.material.needsUpdate = true;
            this.configureTexture(labelObject.material.map, labelConfig);

            this.applyLabelScale(labelObject, labelConfig, width, height);
            this.applyLabelCenter(labelObject, labelConfig);
            labelObject.userData.renderMode = targetRenderMode;
        }

        // 如果更新了位置
        if (updates.position) {
            const labelConfig = {
                ...this.globalConfig,
                ...labelData.config
            };
            const parentObject = this.parentMap.get(id) || labelConfig.parent;
            const pos = new THREE.Vector3(
                updates.position.x ?? labelObject.position.x,
                updates.position.y ?? labelObject.position.y,
                updates.position.z ?? labelObject.position.z
            );

            // 如果有父对象且需要转换坐标系
            if (parentObject && labelConfig.autoConvertToLocal) {
                const localPos = parentObject.worldToLocal(pos.clone());
                labelObject.position.copy(localPos);
            } else if (parentObject && labelConfig.useLocalPosition) {
                labelObject.position.copy(pos);
            } else {
                labelObject.position.copy(pos);
            }
        }

        // 如果更新了父对象
        if (updates.parent !== undefined) {
            const oldParent = this.parentMap.get(id);
            const newParent = updates.parent;

            // 从旧父对象移除
            if (oldParent) {
                oldParent.remove(labelObject);
            } else {
                this.remove(labelObject);
            }

            // 添加到新父对象
            if (newParent) {
                newParent.add(labelObject);
                this.parentMap.set(id, newParent);
            } else {
                this.add(labelObject);
                this.parentMap.delete(id);
            }
        }

        // 如果更新了 userData
        if (updates.userData) {
            labelObject.userData.customData = updates.userData;
        }
        this.applyPresentation(labelObject, labelData, mergedConfig);
        this._fontDirty = true;
        this.invalidateLabels();
    }

    /**
     * 移除标签
     * @param {string} id - 标签 ID
     */
    removeLabel(id) {
        this.labelVersions.set(id, (this.labelVersions.get(id) || 0) + 1);
        const labelObject = this.labelSprites.get(id);

        if (!labelObject) {
            console.warn(`Label3D: Label with id "${id}" not found`);
            return;
        }
        this.disposeLeader(labelObject);

        // 清理资源
        if (labelObject.material?.map) {
            labelObject.material.map.dispose();
        }
        if (labelObject.material) {
            labelObject.material.dispose();
        }
        if (labelObject.geometry) {
            labelObject.geometry.dispose();
        }

        // 从场景或父对象移除
        const parentObject = this.parentMap.get(id);
        if (parentObject) {
            parentObject.remove(labelObject);
            this.parentMap.delete(id);
        } else {
            this.remove(labelObject);
        }

        // 从映射表移除
        this.labelSprites.delete(id);
        this.labelDataMap.delete(id);
        this.presentation.hidden.delete(id);
        this.invalidateLabels();
    }

    /**
     * 获取标签
     * @param {string} id - 标签 ID
     * @returns {Object} 标签数据
     */
    getLabel(id) {
        return this.labelDataMap.get(id);
    }

    /**
     * 获取所有标签
     * @returns {Array} 标签数据数组
     */
    getAllLabels() {
        return Array.from(this.labelDataMap.values());
    }

    async highlightLabel(id, options = {}) {
        const labelData = this.labelDataMap.get(id);
        if (!labelData) return;

        if (!this.alarmHighlightConfigMap.has(id)) {
            this.alarmHighlightConfigMap.set(id, {
                ...(labelData.config || {})
            });
        }

        const nextConfig = {
            ...(labelData.config || {}),
            textColor: options.color || '#ffffff',
            backgroundColor: options.backgroundColor || 'rgba(239, 68, 68, 0.82)',
            borderColor: options.borderColor || '#fecaca',
            borderWidth: Math.max(2, Number(options.borderWidth ?? labelData.config?.borderWidth ?? 2)),
            fontWeight: options.fontWeight || 'bold'
        };

        await this.updateLabel(id, { config: nextConfig });
        const labelObject = this.labelSprites.get(id);
        if (labelObject) {
            labelObject.userData.alarmBlink = {
                enabled: Boolean(options.blink),
                startedAt: performance.now()
            };
        }
    }

    async unhighlightLabel(id) {
        const originalConfig = this.alarmHighlightConfigMap.get(id);
        if (!originalConfig) return;

        const labelObject = this.labelSprites.get(id);
        if (labelObject?.material) {
            labelObject.material.opacity = 1;
        }
        if (labelObject?.userData) {
            delete labelObject.userData.alarmBlink;
        }

        this.alarmHighlightConfigMap.delete(id);
        await this.updateLabel(id, { config: { ...originalConfig } });
    }

    async clearAllHighlightedLabels() {
        for (const id of Array.from(this.alarmHighlightConfigMap.keys())) {
            await this.unhighlightLabel(id);
        }
    }

    /**
     * 清除所有标签
     */
    clearLabels() {
        const ids = Array.from(this.labelSprites.keys());
        for (const id of ids) {
            this.removeLabel(id);
        }
        this.presentation.clusters.clear(); this.presentation.allowed = null;
    }

    /**
     * 显示标签
     * @param {string} id - 标签 ID
     */
    showLabel(id) {
        this.presentation.hidden.delete(id);
        const sprite = this.labelSprites.get(id);
        if (sprite) {
            sprite.visible = true;
        }
    }

    /**
     * 隐藏标签
     * @param {string} id - 标签 ID
     */
    hideLabel(id) {
        this.presentation.hidden.add(id);
        const sprite = this.labelSprites.get(id);
        if (sprite) {
            sprite.visible = false;
        }
    }

    /**
     * 获取可交互对象（用于事件系统）
     * @returns {Array<THREE.Object3D>}
     */
    getInteractiveObjects() {
        return Array.from(this.labelSprites.values()).filter(object => object.visible);
    }

    /**
     * 获取标签的父对象
     * @param {string} id - 标签 ID
     * @returns {THREE.Object3D|null} 父对象
     */
    getLabelParent(id) {
        return this.parentMap.get(id) || null;
    }

    /**
     * 批量设置标签的父对象
     * @param {Array<{id: string, parent: THREE.Object3D}>} parentMappings - 父对象映射数组
     */
    async batchSetParents(parentMappings) {
        for (const { id, parent } of parentMappings) {
            await this.updateLabel(id, { parent });
        }
    }

    /**
     * 更新配置
     * @param {Object} newConfig - 新配置
     */
    async updateConfig(newConfig) {
        const next = { ...this.config, ...newConfig, layout: { ...this.config.layout, ...newConfig.layout }, aggregation: { ...this.config.aggregation, ...newConfig.aggregation }, globalConfig: { ...this.globalConfig, ...newConfig.globalConfig } };
        validateLabelPresentation(next);
        if (newConfig.contextKey !== undefined && newConfig.contextKey !== this.config.contextKey) { next.selectedId = ''; next.expandedArea = ''; }
        if (Array.isArray(newConfig.labels) && next.selectedId && !newConfig.labels.some(row => String(row.id) === next.selectedId)) next.selectedId = '';
        this.config = next;
        for (const id of this.presentation.clusters) this.removeLabel(id);
        this.presentation.clusters.clear();
        // 更新全局配置
        if (newConfig.globalConfig) {
            Object.assign(this.globalConfig, newConfig.globalConfig);
        }

        // 标签列表整体同步：增、删、改
        if (Array.isArray(newConfig.labels)) {
            const nextLabels = normalizeLabelRows(newConfig.labels);

            const nextIdSet = new Set(nextLabels.map((item) => item.id));

            // 删除已不存在的标签
            for (const existingId of Array.from(this.labelDataMap.keys())) {
                if (!nextIdSet.has(existingId)) {
                    this.removeLabel(existingId);
                }
            }

            // 新增/更新标签（并行），避免大列表串行阻塞
            const syncTasks = nextLabels.map((nextLabel) => {
                if (this.labelDataMap.has(nextLabel.id)) {
                    return this.updateLabel(nextLabel.id, nextLabel);
                }
                return this.createLabel(nextLabel);
            });
            await Promise.all(syncTasks);

            this.config.labels = nextLabels;
            await this.presentation.aggregate(); this.presentation.update(); this.invalidateLabels();
            return;
        }

        // 仅全局配置变化时，刷新所有现存标签（并行）
        const refreshTasks = [];
        for (const [id, labelData] of this.labelDataMap) {
            refreshTasks.push(this.updateLabel(id, {
                config: { ...(labelData.config || {}) }
            }));
        }
        await Promise.all(refreshTasks);
        await this.presentation.aggregate(); this.presentation.update(); this.invalidateLabels();
    }

    async updateData(data, options = {}) {
        const patch = options && typeof options === 'object' && options.config && typeof options.config === 'object'
            ? { ...options.config }
            : {};

        patch.labels = normalizeLabelRows(extractLabelRows(data));

        await this.updateConfig(patch);
        return {
            success: true,
            count: Array.isArray(patch.labels) ? patch.labels.length : 0
        };
    }

    /**
     * 每帧更新
     * @param {number} delta - 时间增量
     */
    onUpdate(_delta) {
        if (this._fontDirty) this.watchFonts();
        this.presentation.update();
        // 如果启用了 billboard 效果，让标签始终面向相机
        if (this.globalConfig.billboard && this.scene.camera) {
            const cameraPosition = this.scene?.camera?.position || this.scene?.camera?.instance?.position;
            if (!cameraPosition || typeof cameraPosition.distanceToSquared !== 'function') {
                return;
            }

            if (!this._lastBillboardCameraPos || typeof this._lastBillboardCameraPos.copy !== 'function') {
                this._lastBillboardCameraPos = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);
            }

            // 相机位置未变化时跳过 Plane 朝向计算
            if (cameraPosition.distanceToSquared(this._lastBillboardCameraPos) <= this._billboardEpsilon) {
                return;
            }
            this._lastBillboardCameraPos.copy(cameraPosition);

            this.labelSprites.forEach((labelObject) => {
                if (labelObject?.isMesh && labelObject.userData?.renderMode === 'plane' && labelObject.userData.presentation?.config.sizeMode !== 'screen') {
                    labelObject.lookAt(cameraPosition);
                }

                const blinkMeta = labelObject?.userData?.alarmBlink;
                if (blinkMeta?.enabled && labelObject?.material) {
                    const elapsed = (_delta || 0) + (performance.now() - blinkMeta.startedAt) / 1000;
                    labelObject.material.opacity = 0.45 + ((Math.sin(elapsed * 7) + 1) * 0.25);
                } else if (labelObject?.material) {
                    labelObject.material.opacity = 1;
                }
            });
        }
    }

    /**
     * 组件销毁
     */
    onDispose() {
        this.presentation.dispose();
        // 清除所有标签
        this.clearLabels();

        // 清除缓存
        this.canvasCache.clear();
        this.imageCache.clear();

        this._measureCanvas = null;
        this._measureCtx = null;

        // 清除父对象映射
        this.parentMap.clear();
        this.alarmHighlightConfigMap.clear();
        this.labelVersions.clear();
    }
}

export default Label3D;
