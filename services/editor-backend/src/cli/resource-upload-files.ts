import type { cliResourceTypeSchema } from '@w3d/contracts/schemas';
import { extname, posix } from 'node:path';
import type { z } from 'zod';
import { MEDIA_UPLOAD_LIMITS } from '../asset-cleanup/project-quota';
import { decodeUploadFilename } from '../common/upload-filename';
import { cliError } from './protocol';

type ResourceType = z.infer<typeof cliResourceTypeSchema>;
type Format = { mimeType: string; matches: (bytes: Buffer) => boolean };
const MiB = 1024 * 1024;
export const CLI_RESOURCE_MAX_BYTES = 100 * MiB;
const THUMBNAIL_MAX_BYTES = 5 * MiB;
const binary = 'application/octet-stream';

const magic = (mimeType: string, hex: string, offset = 0): Format => {
  const signature = Buffer.from(hex, 'hex');
  return { mimeType, matches: (bytes) => bytes.subarray(offset, offset + signature.length).equals(signature) };
};
const jpeg = magic('image/jpeg', 'ffd8ff');
const png = magic('image/png', '89504e470d0a1a0a');
const webp: Format = {
  mimeType: 'image/webp',
  matches: (bytes) => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
};
const texture = { jpg: jpeg, jpeg, png, webp, bmp: magic('image/bmp', '424d') };
const image = { ...texture, gif: magic('image/gif', '47494638') };
const thumbnailFormats = { jpg: jpeg, jpeg, png, webp };
const isoVideo = (format: 'mp4' | 'mov'): Format => ({
  mimeType: format === 'mp4' ? 'video/mp4' : 'video/quicktime',
  matches: (bytes) => {
    if (bytes.length < 16) return false;
    const tag = bytes.toString('ascii', 4, 8);
    const size = bytes.readUInt32BE(0);
    return size >= 8 && size <= bytes.length &&
      (tag === 'ftyp' || (format === 'mov' && ['moov', 'mdat', 'wide', 'free'].includes(tag)));
  },
});
const geometryTypes = new Set(['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon']);
const geoJson: Format = {
  mimeType: 'application/geo+json',
  matches: (bytes) => {
    try {
      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
      if (data.type === 'FeatureCollection') return Array.isArray(data.features);
      if (data.type === 'Feature') return Object.hasOwn(data, 'geometry');
      if (data.type === 'GeometryCollection') return Array.isArray(data.geometries);
      return geometryTypes.has(data.type) && Array.isArray(data.coordinates);
    } catch {
      return false;
    }
  },
};

const formats: Record<ResourceType, Record<string, Format>> = {
  image,
  video: { mp4: isoVideo('mp4'), mov: isoVideo('mov'), webm: magic('video/webm', '1a45dfa3') },
  texture: { ...texture, ktx2: magic('image/ktx2', 'ab4b5458203230bb0d0a1a0a'), dds: magic('image/vnd-ms.dds', '44445320') },
  hdr: {
    hdr: { mimeType: 'image/vnd.radiance', matches: (bytes) => /^#\?(?:RADIANCE|RGBE)\r?\n/.test(bytes.toString('ascii', 0, 16)) },
    exr: magic('image/x-exr', '762f3101'),
  },
  geojson: { geojson: geoJson, json: geoJson },
  splat: {
    ply: { mimeType: binary, matches: (bytes) => /^ply\r?\nformat (?:ascii|binary_(?:little|big)_endian) 1\.0\r?\n/.test(bytes.toString('ascii', 0, 64)) },
    splat: { mimeType: binary, matches: (bytes) => bytes.length >= 32 && bytes.length % 32 === 0 },
    ksplat: { mimeType: binary, matches: (bytes) => bytes.length >= 5120 && bytes[0] === 0 && bytes[1] >= 1 &&
      bytes.readUInt32LE(4) > 0 && 4096 + bytes.readUInt32LE(4) * 1024 <= bytes.length },
    spz: { mimeType: binary, matches: (bytes) => bytes.toString('hex', 0, 3) === '1f8b08' || bytes.toString('ascii', 0, 4) === 'NGSP' },
  },
  font: {
    ttf: magic('font/ttf', '00010000'), otf: magic('font/otf', '4f54544f'),
    woff: magic('font/woff', '774f4646'), woff2: magic('font/woff2', '774f4632'),
  },
};

function checkFile(file: Express.Multer.File, choices: Record<string, Format>, maxBytes: number, label: string) {
  if (!file?.buffer?.length) throw cliError(400, 'INVALID_ARGUMENT', label + '不能为空');
  if (file.buffer.length > maxBytes) throw cliError(413, 'INPUT_TOO_LARGE', label + '超过大小限制', { maxBytes });
  const originalName = posix.basename(decodeUploadFilename(file.originalname).replace(/\\/g, '/'));
  if (!originalName || originalName.length > 255 || /[\u0000-\u001f\u007f]/.test(originalName)) {
    throw cliError(400, 'INVALID_ARGUMENT', label + '名称无效');
  }
  const extension = extname(originalName).slice(1).toLowerCase();
  const format = Object.hasOwn(choices, extension) ? choices[extension] : undefined;
  if (!format?.matches(file.buffer)) throw cliError(400, 'RESOURCE_FILE_FORMAT', label + '的文件扩展名或内容与资源类型不符', {
    extensions: Object.keys(choices),
  });
  // Multer 把原文件名作为 Latin-1 保存。校验解码后的名字，后续由资源服务解码一次。
  return { ...file, mimetype: format.mimeType, originalname: posix.basename(file.originalname.replace(/\\/g, '/')), extension };
}

export function validateResourceFiles(type: ResourceType, file: Express.Multer.File, thumbnail?: Express.Multer.File) {
  const maximum = type === 'image' || type === 'video' ? MEDIA_UPLOAD_LIMITS[type] : CLI_RESOURCE_MAX_BYTES;
  return {
    file: checkFile(file, formats[type], maximum, '资源文件'),
    thumbnail: thumbnail && checkFile(thumbnail, thumbnailFormats, THUMBNAIL_MAX_BYTES, '缩略图'),
  };
}
