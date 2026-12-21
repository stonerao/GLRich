const URI_TAG = /^\s*#EXT-X-(?:KEY|SESSION-KEY|MAP|MEDIA|I-FRAME-STREAM-INF|SESSION-DATA|PART):/i;

// 只替换播放列表中的 URI，避免短文件名误改标签或其它文本。
export function mapHlsReferences(text: string, map: (value: string, kind: string) => string) {
  let variant = false;
  return text.split(/(\r\n|\n|\r)/).map((line, index) => {
    if (index % 2 || !line.trim()) return line;
    if (line.trimStart().startsWith('#')) {
      if (/^\s*#EXT-X-STREAM-INF:/i.test(line)) variant = true;
      if (!URI_TAG.test(line)) return line;
      const kind = line.trimStart().match(/^#EXT-X-([A-Z0-9-]+):/i)![1].toUpperCase();
      return line.replace(/((?:^|[:,])[ \t]*URI[ \t]*=[ \t]*")([^"\r\n]+)(")/gi,
        (_match, prefix: string, value: string, suffix: string) => prefix + map(value, kind) + suffix);
    }
    const kind = variant ? 'STREAM-INF' : 'SEGMENT';
    variant = false;
    return line.replace(/^([ \t]*)(.*?)([ \t]*)$/, (_match, prefix: string, value: string, suffix: string) => prefix + map(value, kind) + suffix);
  }).join('');
}

export function isHlsPlaylist(fileName: string, contentType?: string | null) {
  return /\.m3u8$/i.test(fileName) || /^(?:application\/(?:vnd\.apple\.mpegurl|x-mpegurl)|audio\/(?:mpegurl|x-mpegurl))(?:\s*;|$)/i.test(contentType || '');
}
