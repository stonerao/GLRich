import { DATA_DRAFT_MAX_IMAGE_BYTES, DATA_DRAFT_MAX_IMAGES, DATA_DRAFT_MAX_TEXT_LENGTH, dataDraftImageTypes } from '@w3d/contracts/schemas';

export interface DraftAttachment {
    id: string;
    file: File;
    preview?: string;
}

export function pastedDraftFiles(clipboard: DataTransfer): File[] {
    if (clipboard.files.length) return Array.from(clipboard.files);
    return Array.from(clipboard.items).filter(item => item.kind === 'file').flatMap(item => {
        const file = item.getAsFile();
        return file ? [file] : [];
    });
}

export function addDraftAttachments(current: DraftAttachment[], files: File[]) {
    const attachments = [...current];
    const errors = new Set<string>();
    let images = attachments.filter(item => item.preview).length;
    for (const file of files) {
        const image = dataDraftImageTypes.some(type => type === file.type);
        if (attachments.length >= 5) {
            errors.add('最多可粘贴 5 个附件。');
            break;
        }
        if (image) {
            if (images >= DATA_DRAFT_MAX_IMAGES || file.size > DATA_DRAFT_MAX_IMAGE_BYTES) {
                errors.add(`最多可粘贴 ${DATA_DRAFT_MAX_IMAGES} 张图片，每张不超过 ${DATA_DRAFT_MAX_IMAGE_BYTES / 1024 / 1024} MB。`);
                continue;
            }
            images++;
        } else if (!/\.(?:md|markdown|txt|json|ya?ml|sql|csv)$/i.test(file.name)) {
            errors.add('请粘贴文本文件，或 PNG、JPG、WebP 图片。');
            continue;
        } else if (file.size > DATA_DRAFT_MAX_TEXT_LENGTH * 4) {
            errors.add(`「${file.name}」过长，请复制所需段落。`);
            continue;
        }
        attachments.push({ id: crypto.randomUUID(), file, preview: image ? URL.createObjectURL(file) : undefined });
    }
    return { attachments, error: [...errors].join(' ') };
}

function draftImageDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(Error(`无法读取图片「${file.name}」。`));
        reader.readAsDataURL(file);
    });
}

export async function readDraftInput(input: string, attachments: DraftAttachment[]) {
    const documents = await Promise.all(attachments.filter(item => !item.preview).map(async ({ file }) => {
        const text = (await file.text()).trim();
        if (!text) throw Error(`「${file.name}」没有可读取的内容。`);
        return `参考文件：${file.name}\n${text}`;
    }));
    const text = [input.trim(), ...documents].filter(Boolean).join('\n\n');
    if (text.length > DATA_DRAFT_MAX_TEXT_LENGTH) throw Error('输入和附件文字合计超过 60,000 字符，请缩短后重试。');
    const imageDataUrls = await Promise.all(attachments.filter(item => item.preview).map(({ file }) => draftImageDataUrl(file)));
    return { input: text, ...(imageDataUrls.length ? { imageDataUrls } : {}) };
}
