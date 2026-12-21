const DEFAULT_MAX_ENTRIES = 16;
const DEFAULT_MAX_BYTES = 256 * 1024 * 1024;

// 估算模板持有的数组和图像。子视图仍持有整个缓冲区，跨几何体、贴图与动画只计一次。
function measureModel(model) {
    const buffers = new Set(), geometries = new Set(), materials = new Set(), sources = new Set();
    let bytes = 0;
    const array = value => {
        if (!value) return;
        const buffer = value.buffer ?? value;
        if (buffers.has(buffer)) return;
        buffers.add(buffer);
        bytes += buffer.byteLength ?? buffer.length * 8;
    };
    const attribute = value => array(value?.array);
    const texture = value => {
        if (!value?.isTexture || sources.has(value.source)) return;
        sources.add(value.source);
        const image = value.image;
        for (const level of value.mipmaps) array(level.data);
        if (value.isCompressedTexture) return;
        if (image?.data) array(image.data);
        else bytes += (image?.width || 0) * (image?.height || 0) * 4;
    };
    for (const clip of model.animations || []) {
        for (const track of clip.tracks) {
            array(track.times);
            array(track.values);
            array(track.settings?.inTangents);
            array(track.settings?.outTangents);
        }
    }
    model.scene?.traverse(node => {
        const geometry = node.geometry;
        if (geometry && !geometries.has(geometry)) {
            geometries.add(geometry);
            attribute(geometry.index);
            Object.values(geometry.attributes).forEach(attribute);
            for (const targets of Object.values(geometry.morphAttributes)) targets.forEach(attribute);
        }
        attribute(node.instanceMatrix);
        attribute(node.instanceColor);
        texture(node.morphTexture);
        const skeleton = node.skeleton;
        if (skeleton) {
            array(skeleton.boneMatrices);
            array(skeleton.previousBoneMatrices);
            for (const inverse of skeleton.boneInverses) array(inverse.elements);
            texture(skeleton.boneTexture);
            texture(skeleton.previousBoneTexture);
        }
        if (Array.isArray(node.material)) node.material.forEach(material => materials.add(material));
        else if (node.material) materials.add(node.material);
    });
    for (const material of materials) Object.values(material).forEach(texture);
    for (const { diffuse, radiance } of model.userData?.embeddedBakedLighting?.values() || []) {
        texture(diffuse);
        texture(radiance);
    }
    return bytes;
}

/** 缓存只保留解析模板，渲染资源的生命周期由使用它的实例决定。 */
export class ParsedModelCache extends Map {
    constructor({ maxEntries = DEFAULT_MAX_ENTRIES, maxBytes = DEFAULT_MAX_BYTES } = {}) {
        super();
        this.maxEntries = maxEntries;
        this.maxBytes = maxBytes;
        this.bytes = 0;
        this.records = new Map();
    }

    get(key) {
        const model = super.get(key);
        if (model) {
            super.delete(key);
            super.set(key, model);
        }
        return model;
    }

    set(key, model) {
        this.delete(key);
        if (this.maxEntries <= 0 || this.maxBytes <= 0) return this;
        const bytes = measureModel(model);
        if (bytes > this.maxBytes) return this;
        while (this.size && (this.size >= this.maxEntries || this.bytes + bytes > this.maxBytes)) {
            this.delete(this.keys().next().value);
        }
        this.bytes += bytes;
        this.records.set(key, { key, bytes, users: 0, evict: false });
        return super.set(key, model);
    }

    retain(key, model) {
        if (super.get(key) !== model) return;
        const record = this.records.get(key);
        record.users++;
        return record;
    }

    release(record, evict) {
        if (!record || this.records.get(record.key) !== record) return;
        record.evict ||= evict;
        if (--record.users === 0 && record.evict) this.delete(record.key);
    }

    delete(key) {
        if (!super.delete(key)) return false;
        this.bytes -= this.records.get(key).bytes;
        this.records.delete(key);
        return true;
    }

    clear() {
        super.clear();
        this.records.clear();
        this.bytes = 0;
    }
}
