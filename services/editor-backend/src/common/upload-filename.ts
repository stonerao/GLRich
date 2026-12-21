export function decodeUploadFilename(filename: string): string {
  if (!/^[\u0000-\u00ff]*$/.test(filename)) return filename;
  const bytes = Buffer.from(filename, 'latin1');
  const decoded = bytes.toString('utf8');
  return Buffer.from(decoded, 'utf8').equals(bytes) ? decoded : filename;
}
