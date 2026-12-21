import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import type { Request, Response } from 'express';
import { unzipSync } from 'zlib';

const TIANDITU_HOST = 'tianditu.gov.cn';
const WMTS_LAYER_SETS = new Map([
  ['vec_c', { layer: 'vec', matrixSet: 'c' }],
  ['vec_w', { layer: 'vec', matrixSet: 'w' }],
  ['cva_c', { layer: 'cva', matrixSet: 'c' }],
  ['cva_w', { layer: 'cva', matrixSet: 'w' }],
  ['img_c', { layer: 'img', matrixSet: 'c' }],
  ['img_w', { layer: 'img', matrixSet: 'w' }],
  ['cia_c', { layer: 'cia', matrixSet: 'c' }],
  ['cia_w', { layer: 'cia', matrixSet: 'w' }],
  ['ter_c', { layer: 'ter', matrixSet: 'c' }],
  ['ter_w', { layer: 'ter', matrixSet: 'w' }],
  ['cta_c', { layer: 'cta', matrixSet: 'c' }],
  ['cta_w', { layer: 'cta', matrixSet: 'w' }],
  ['ibo_c', { layer: 'ibo', matrixSet: 'c' }],
  ['ibo_w', { layer: 'ibo', matrixSet: 'w' }],
]);

function getTiandituKey() {
  const key = String(process.env.MAP_API_KEY || process.env.TIANDITU_MAP_API_KEY || '').trim();
  if (!key) {
    throw new HttpException('MAP_API_KEY is not configured', HttpStatus.SERVICE_UNAVAILABLE);
  }
  return key;
}

function pickSubdomain(...parts: Array<string | number | undefined>) {
  const text = parts.map((item) => String(item ?? '')).join(':');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash + text.charCodeAt(i) * (i + 1)) % 8;
  }
  return hash;
}

function getErrorStatus(error: unknown) {
  const status = (error as AxiosError)?.response?.status;
  if (Number.isFinite(status)) return Number(status);
  return HttpStatus.BAD_GATEWAY;
}

function forwardArrayBuffer(res: Response, upstream: { status: number; headers: Record<string, unknown>; data: unknown }) {
  const contentType = upstream.headers?.['content-type'];
  if (contentType) res.setHeader('content-type', String(contentType));
  res.setHeader('cache-control', 'public, max-age=604800, immutable');
  res.setHeader('x-map-proxy', 'tianditu');
  return res.status(upstream.status).send(Buffer.from(upstream.data as ArrayBuffer));
}

function getBrowserLikeHeaders(req?: Request) {
  const headers: Record<string, string> = {
    Accept: '*/*',
    'User-Agent': String(req?.headers?.['user-agent'] || 'Mozilla/5.0 TiandituMapProxy/1.0'),
  };
  const referer = req?.headers?.referer || req?.headers?.origin;
  if (referer) {
    headers.Referer = String(referer);
  }
  const origin = req?.headers?.origin;
  if (origin) {
    headers.Origin = String(origin);
  }
  return headers;
}

function buildTerrainAvailability(maxZoom: number) {
  return Array.from({ length: maxZoom + 1 }, (_, level) => [
    {
      startX: 0,
      startY: 0,
      endX: 2 ** (level + 1) - 1,
      endY: 2 ** level - 1,
    },
  ]);
}

function inflateTerrainBuffer(buffer: Buffer) {
  if (!buffer.length) return buffer;
  try {
    return unzipSync(buffer);
  } catch {
    return buffer;
  }
}

function assertTerrainPayload(buffer: Buffer) {
  if (!buffer.length) {
    throw new HttpException('Empty Tianditu terrain payload', HttpStatus.BAD_GATEWAY);
  }

  const validIntHeightmap = buffer.length === 150 * 150 * 2;
  const validFloatHeightmap = buffer.length === 150 * 150 * 4;
  if (!validIntHeightmap && !validFloatHeightmap) {
    throw new HttpException('Invalid Tianditu terrain payload', HttpStatus.BAD_GATEWAY);
  }
}

@Controller('api/map/tianditu')
export class TiandituController {
  @Get('wmts/:layerSet')
  async proxyWmts(
    @Param('layerSet') layerSetRaw: string,
    @Query() query: Record<string, string>,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const layerSet = String(layerSetRaw || '').toLowerCase();
    const layerInfo = WMTS_LAYER_SETS.get(layerSet);
    if (!layerInfo) {
      throw new HttpException(`Unsupported Tianditu layer: ${layerSetRaw}`, HttpStatus.BAD_REQUEST);
    }

    const request = String(query.REQUEST || query.request || 'GetTile');
    const tileMatrix = String(query.TILEMATRIX || query.TileMatrix || query.tileMatrix || '');
    const tileRow = String(query.TILEROW || query.TileRow || query.tileRow || '');
    const tileCol = String(query.TILECOL || query.TileCol || query.tileCol || '');
    const subdomain = pickSubdomain(layerSet, tileMatrix, tileRow, tileCol);
    const tk = getTiandituKey();
    const params = {
      SERVICE: 'WMTS',
      REQUEST: request,
      VERSION: String(query.VERSION || query.version || '1.0.0'),
      LAYER: layerInfo.layer,
      STYLE: String(query.STYLE || query.style || 'default'),
      TILEMATRIXSET: layerInfo.matrixSet,
      FORMAT: String(query.FORMAT || query.format || 'tiles'),
      TILEMATRIX: tileMatrix,
      TILEROW: tileRow,
      TILECOL: tileCol,
      tk,
    };

    try {
      const upstream = await axios.get(`https://t${subdomain}.${TIANDITU_HOST}/${layerSet}/wmts`, {
        params,
        headers: getBrowserLikeHeaders(req),
        responseType: 'arraybuffer',
        timeout: 15000,
        validateStatus: () => true,
      });
      return forwardArrayBuffer(res, upstream);
    } catch (error) {
      throw new HttpException('Tianditu WMTS request failed', getErrorStatus(error));
    }
  }

  @Get('terrain/layer.json')
  getTerrainLayerJson() {
    const maxZoom = Math.max(1, Math.min(18, Number(process.env.TIANDITU_TERRAIN_MAX_ZOOM || 11)));
    const topLevel = Math.max(0, Math.min(maxZoom, Number(process.env.TIANDITU_TERRAIN_TOP_LEVEL || 5)));
    return {
      tilejson: '2.1.0',
      name: 'Tianditu Terrain',
      description: 'Tianditu swdx heightmap tiles proxied by editor-backend',
      version: '1.0.0',
      format: 'tianditu-heightmap-150',
      projection: 'EPSG:4326',
      scheme: 'tms',
      topLevel,
      maxzoom: maxZoom,
      available: buildTerrainAvailability(maxZoom),
      tiles: [
        '/api/map/tianditu/terrain/{z}/{x}/{y}.heightmap?version={version}',
      ],
      attribution: 'Tianditu',
    };
  }

  @Get('terrain/:z/:x/:file')
  async proxyTerrainTile(
    @Param('z') zRaw: string,
    @Param('x') xRaw: string,
    @Param('file') fileRaw: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const yRaw = String(fileRaw || '').replace(/\.(terrain|heightmap)$/i, '');
    const z = Number(zRaw);
    const x = Number(xRaw);
    const y = Number(yRaw);
    if (![z, x, y].every(Number.isFinite)) {
      throw new HttpException('Invalid terrain tile coordinate', HttpStatus.BAD_REQUEST);
    }

    const subdomain = pickSubdomain('terrain', z, x, y);
    const tk = getTiandituKey();
    const terrainLevel = z + 1;
    try {
      const upstream = await axios.get(`https://t${subdomain}.${TIANDITU_HOST}/mapservice/swdx`, {
        params: {
          T: 'elv_c',
          tk,
          x,
          y,
          l: terrainLevel,
        },
        responseType: 'arraybuffer',
        timeout: 15000,
        headers: {
          ...getBrowserLikeHeaders(req),
          Accept: 'application/octet-stream,*/*;q=0.9',
        },
        validateStatus: () => true,
      });
      if (upstream.status < 200 || upstream.status >= 300) {
        throw new HttpException('Tianditu terrain upstream rejected request', getErrorStatus({ response: upstream }));
      }

      const terrainBuffer = inflateTerrainBuffer(Buffer.from(upstream.data as ArrayBuffer));
      assertTerrainPayload(terrainBuffer);
      res.setHeader('content-type', 'application/octet-stream');
      res.setHeader('cache-control', 'public, max-age=604800, immutable');
      res.setHeader('x-map-proxy', 'tianditu');
      res.setHeader('x-terrain-format', terrainBuffer.length === 150 * 150 * 4 ? 'float32-heightmap' : 'uint16-heightmap');
      res.setHeader('x-terrain-level', String(terrainLevel));
      return res.status(HttpStatus.OK).send(terrainBuffer);
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException('Tianditu terrain request failed', getErrorStatus(error));
    }
  }
}
