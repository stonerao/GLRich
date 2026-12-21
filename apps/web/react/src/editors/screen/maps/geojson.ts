export async function readGeoJson(code: string, signal?: AbortSignal) {
    const url = import.meta.env.BASE_URL + 'geojson_datav/' + encodeURIComponent(code) + '.json';
    const response = await fetch(url, { signal });
    if (!response.ok || response.headers.get('Content-Type')?.includes('text/html')) throw Error('请提供地图数据文件 ' + url);
    return response.json();
}
