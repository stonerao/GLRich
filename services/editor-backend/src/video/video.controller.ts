import { Controller, Get, Headers, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { VideoService } from './video.service';

@Public()
@Controller()
export class VideoController {
  constructor(private readonly videoService: VideoService) {}

  @Get(['api/video/sources', 'w3d-api/video/sources'])
  listSources() {
    const videos = this.videoService.listVideos();

    return {
      success: true,
      items: videos,
      defaultVideo: videos.find((video) => video.name === 'test.mp4') || null,
    };
  }

  @Get(['api/video/test', 'w3d-api/video/test'])
  getTestVideo() {
    return {
      success: true,
      data: this.videoService.getVideoMetadata('test.mp4'),
    };
  }

  @Get(['api/video/stream/:filename', 'w3d-api/video/stream/:filename'])
  streamVideo(
    @Param('filename') filename: string,
    @Headers('range') rangeHeader: string | undefined,
    @Res() res: Response,
  ) {
    const metadata = this.videoService.getVideoMetadata(filename);
    const range = this.videoService.parseRange(rangeHeader, metadata.size);

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Content-Type', metadata.contentType);

    if (rangeHeader && !range) {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${metadata.size}`);
      return res.end();
    }

    if (range) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${metadata.size}`);
      res.setHeader('Content-Length', String(range.contentLength));
      return this.videoService
        .createReadStream(filename, { start: range.start, end: range.end })
        .pipe(res);
    }

    res.status(200);
    res.setHeader('Content-Length', String(metadata.size));
    return this.videoService.createReadStream(filename).pipe(res);
  }
}
