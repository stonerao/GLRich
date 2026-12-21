import { DataTexture, EquirectangularReflectionMapping, HalfFloatType, LinearSRGBColorSpace, RGBAFormat } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';

/** 私有资源稳定地址没有扩展名，按文件签名选择解码器。 */
export function parseEnvironment(buffer: ArrayBuffer): DataTexture {
    const magic = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
    const exr = magic.length === 4 && magic[0] === 0x76 && magic[1] === 0x2f && magic[2] === 0x31 && magic[3] === 0x01;
    const parsed = exr ? new EXRLoader().setDataType(HalfFloatType).parse(buffer) : new HDRLoader().parse(buffer);
    if (!parsed) throw new Error('HDR / EXR 文件无法解析');
    const texture = new DataTexture(parsed.data, parsed.width, parsed.height, 'format' in parsed ? parsed.format : RGBAFormat, parsed.type ?? HalfFloatType);
    const colorSpace = 'colorSpace' in parsed ? parsed.colorSpace : undefined;
    texture.colorSpace = colorSpace ?? LinearSRGBColorSpace;
    texture.flipY = true; texture.mapping = EquirectangularReflectionMapping; texture.needsUpdate = true;
    return texture;
}
