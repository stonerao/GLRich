import { useEffect, useState } from 'react';
import { Button, FormField, Input } from '@w3d/ui';

export function referenceError(existing: File[], added: File[]) {
    const next = [...existing, ...added];
    if (next.length > 3) return '最多上传 3 张参考图片';
    if (added.some(file => !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))) return '请使用 PNG、JPEG 或 WebP 图片';
    if (next.some(file => file.size > 10 * 1024 * 1024) || next.reduce((sum, file) => sum + file.size, 0) > 15 * 1024 * 1024) return '单张图片不超过 10MB，合计不超过 15MB';
    return '';
}

export function ModelingReferences({ files, disabled, add, remove }: { files: File[]; disabled: boolean; add(files: File[]): void; remove(index: number): void }) {
    const [urls, setUrls] = useState<string[]>([]);
    useEffect(() => {
        const next = files.map(file => URL.createObjectURL(file)); setUrls(next);
        return () => next.forEach(url => URL.revokeObjectURL(url));
    }, [files]);
    return <div className="modeling-references" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (!disabled) add(Array.from(event.dataTransfer.files)); }} onPaste={event => {
        const incoming = Array.from(event.clipboardData.files); if (incoming.length && !disabled) { event.preventDefault(); add(incoming); }
    }}>
        <FormField label="参考图片">{props => <Input {...props} type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={disabled} onChange={event => { add(Array.from(event.target.files || [])); event.target.value = ''; }} />}</FormField>
        <p className="muted">支持拖入或粘贴，最多 3 张，单张不超过 10MB、合计不超过 15MB。</p>
        {files.length > 0 && <ul className="modeling-reference-list">{files.map((file, index) => <li key={index}>
            {urls[index] && <img src={urls[index]} alt={'参考图 ' + (index + 1)} />}<span title={file.name}>{file.name}</span>
            <Button size="sm" disabled={disabled} aria-label={'移除参考图 ' + (index + 1)} onClick={() => remove(index)}>移除</Button>
        </li>)}</ul>}
    </div>;
}
