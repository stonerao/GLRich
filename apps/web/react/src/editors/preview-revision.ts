export function assertPreviewRevision(expected: string, observed: number | undefined) {
    if (!/^[1-9]\d{0,9}$/.test(expected) || Number(expected) > 4294967295) throw Error('草稿预览版本无效');
    if (observed !== Number(expected)) throw Error('工程草稿版本已变化，请重新获取预览链接');
}
