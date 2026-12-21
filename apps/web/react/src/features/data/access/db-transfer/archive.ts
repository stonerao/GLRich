import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const entry = 'database-sources.json';
const maxEntryBytes = 20 * 1024 * 1024;

export async function readDatabaseSourceArchive(file: File): Promise<unknown> {
    if (file.size > maxEntryBytes) throw Error('请选择 20 MB 以内的数据库来源 ZIP');
    let found = false;
    const data = new Uint8Array(await file.arrayBuffer());
    const entries = unzipSync(data, { filter: item => {
        if (item.name !== entry) return false;
        if (found || item.originalSize > maxEntryBytes) throw Error('数据库来源 ZIP 的配置条目重复或超过大小限制');
        found = true;
        return true;
    } });
    if (!entries[entry]) throw Error('ZIP 内缺少 database-sources.json，请选择当前平台导出的来源包');
    return JSON.parse(strFromU8(entries[entry]).replace(/^\uFEFF/u, '')) as unknown;
}

export function downloadDatabaseSourceArchive(packageData: unknown) {
    const data = strToU8(JSON.stringify(packageData));
    if (data.byteLength > maxEntryBytes) throw Error('来源配置超过 20 MB，请分批导出');
    const zip = zipSync({ [entry]: data });
    const url = URL.createObjectURL(new Blob([Uint8Array.from(zip).buffer], { type: 'application/zip' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'database-sources.zip';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
