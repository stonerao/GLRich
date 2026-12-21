import { Controller, Get, Query } from '@nestjs/common';

type WeatherPreset = 'clear' | 'rainLight' | 'rainHeavy' | 'snow' | 'fog' | 'cloudy';
type TimePreset = 'dawn' | 'noon' | 'dusk' | 'night';

function clamp01(n: number) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function inferTimePreset(date: Date): TimePreset {
  const h = date.getHours();
  if (h >= 0 && h <= 5) return 'night';
  if (h >= 6 && h <= 8) return 'dawn';
  if (h >= 9 && h <= 15) return 'noon';
  if (h >= 16 && h <= 19) return 'dusk';
  return 'night';
}

function inferWeatherPreset(date: Date): WeatherPreset {
  // 简单可预测：按分钟轮换（仅用于编辑器联调）
  const m = date.getMinutes();
  if (m < 12) return 'clear';
  if (m < 24) return 'rainLight';
  if (m < 36) return 'rainHeavy';
  if (m < 48) return 'snow';
  if (m < 54) return 'cloudy';
  return 'fog';
}

function toWeatherMeta(preset: WeatherPreset) {
  switch (preset) {
    case 'clear':
      return { precipitationType: 'none', precipitationIntensity: 0, cloudCover: 0.1, visibility: 1 };
    case 'rainLight':
      return { precipitationType: 'rain', precipitationIntensity: 0.35, cloudCover: 0.6, visibility: 0.8 };
    case 'rainHeavy':
      return { precipitationType: 'rain', precipitationIntensity: 0.85, cloudCover: 0.9, visibility: 0.5 };
    case 'snow':
      return { precipitationType: 'snow', precipitationIntensity: 0.6, cloudCover: 0.7, visibility: 0.7 };
    case 'cloudy':
      return { precipitationType: 'none', precipitationIntensity: 0, cloudCover: 0.85, visibility: 0.9 };
    case 'fog':
      return { precipitationType: 'none', precipitationIntensity: 0, cloudCover: 0.4, visibility: 0.3 };
    default:
      return { precipitationType: 'none', precipitationIntensity: 0, cloudCover: 0.2, visibility: 1 };
  }
}

@Controller('w3d-api/weather')
export class WeatherController {
  @Get('current')
  getCurrent(
    @Query('lat') latRaw?: string,
    @Query('lon') lonRaw?: string,
    @Query('preset') presetRaw?: WeatherPreset,
    @Query('timePreset') timePresetRaw?: TimePreset,
  ) {
    // 兼容更“语义化”的路径，逻辑与 mock 一致
    return this.getMock(latRaw, lonRaw, presetRaw, timePresetRaw);
  }

  @Get('mock')
  getMock(
    @Query('lat') latRaw?: string,
    @Query('lon') lonRaw?: string,
    @Query('preset') presetRaw?: WeatherPreset,
    @Query('timePreset') timePresetRaw?: TimePreset,
  ) {
    const now = new Date();

    const lat = Number(latRaw);
    const lon = Number(lonRaw);

    const preset: WeatherPreset = presetRaw || inferWeatherPreset(now);
    const timePreset: TimePreset = timePresetRaw || inferTimePreset(now);

    const meta = toWeatherMeta(preset);

    return {
      provider: 'mock',
      updatedAt: now.toISOString(),
      location: {
        lat: Number.isFinite(lat) ? lat : null,
        lon: Number.isFinite(lon) ? lon : null,
      },
      weather: {
        preset,
        precipitationType: meta.precipitationType,
        precipitationIntensity: clamp01(meta.precipitationIntensity),
        cloudCover: clamp01(meta.cloudCover),
        visibility: clamp01(meta.visibility),
      },
      lighting: {
        timePreset,
        // 仅供前端辅助展示/联调
        isNight: timePreset === 'night',
      },
    };
  }
}
