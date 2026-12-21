import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { extname } from 'node:path';
import { getModelUploadLimits } from './limits';

type GltfDocument = {
  asset?: { version?: string };
  buffers?: Array<{ uri?: string }>;
  images?: Array<{ uri?: string }>;
  meshes?: unknown[];
};

export function validateGlb(buffer: Buffer) {
  if (
    buffer.length < 20 ||
    buffer.readUInt32LE(0) !== 0x46546c67 ||
    buffer.readUInt32LE(4) !== 2 ||
    buffer.readUInt32LE(8) !== buffer.length
  ) {
    throw new BadRequestException('不是有效的 GLB 2.0 文件');
  }
  let offset = 12;
  let document: GltfDocument | undefined;
  let hasBinary = false;
  while (offset < buffer.length) {
    if (offset + 8 > buffer.length)
      throw new BadRequestException('GLB 分块头不完整');
    const length = buffer.readUInt32LE(offset);
    const type = buffer.readUInt32LE(offset + 4);
    const end = offset + 8 + length;
    if (length % 4 || end > buffer.length)
      throw new BadRequestException('GLB 分块长度无效');
    if (offset === 12 && type !== 0x4e4f534a)
      throw new BadRequestException('GLB 缺少 JSON 分块');
    if (type === 0x4e4f534a) {
      if (document) throw new BadRequestException('GLB JSON 分块重复');
      try {
        document = JSON.parse(
          buffer.subarray(offset + 8, end).toString('utf8'),
        ) as GltfDocument;
      } catch {
        throw new BadRequestException('GLB JSON 无法解析');
      }
    } else if (type === 0x004e4942) {
      if (hasBinary) throw new BadRequestException('GLB BIN 分块重复');
      hasBinary = true;
    }
    offset = end;
  }
  if (
    document?.asset?.version !== '2.0' ||
    !Array.isArray(document.meshes) ||
    !document.meshes.length
  ) {
    throw new BadRequestException('GLB 缺少可用的模型几何');
  }
  if (
    (document.buffers && !Array.isArray(document.buffers)) ||
    (document.images && !Array.isArray(document.images))
  ) {
    throw new BadRequestException('GLB 资源声明无效');
  }
  for (const entry of [
    ...(document.buffers || []),
    ...(document.images || []),
  ]) {
    if (
      !entry ||
      (entry.uri !== undefined &&
        (typeof entry.uri !== 'string' || !entry.uri.startsWith('data:')))
    )
      throw new BadRequestException('GLB 必须内嵌贴图和缓冲数据');
  }
}

export function validateModelFile(
  file: Express.Multer.File,
  requireGlb = false,
) {
  if (!file) throw new BadRequestException('请选择模型文件');
  const { maxFileSize } = getModelUploadLimits();
  if (file.buffer.length > maxFileSize)
    throw new PayloadTooLargeException(
      `模型文件不能超过 ${maxFileSize / (1024 * 1024)} MiB`,
    );
  const extension = extname(file.originalname).toLowerCase();
  if (
    !['.glb', '.gltf', '.fbx'].includes(extension) ||
    (requireGlb && extension !== '.glb')
  ) {
    throw new BadRequestException(
      requireGlb ? 'Blender 上传只接受 GLB' : '只支持 GLB、GLTF 和 FBX',
    );
  }
  if (extension === '.glb') validateGlb(file.buffer);
  return extension;
}

export function thumbnailExtension(file?: Express.Multer.File) {
  if (!file) return null;
  if (file.buffer.length > getModelUploadLimits().maxThumbnailSize)
    throw new PayloadTooLargeException('缩略图不能超过 5 MiB');
  if (
    file.buffer
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return '.png';
  if (
    file.buffer[0] === 255 &&
    file.buffer[1] === 216 &&
    file.buffer[2] === 255
  )
    return '.jpg';
  throw new BadRequestException('缩略图只支持 PNG 和 JPEG');
}
