import { supabase } from '../src/supabaseClient';

export const PROJECT_PHOTOS_BUCKET = 'project-photos';

export type ProjectFileFolder = 'Photos & Videos' | 'proposal' | 'Contract & CO' | 'Invoices';

export interface ProjectFileItem {
    id: string;
    name: string;
    folder: ProjectFileFolder;
    url: string;
    storagePath?: string;
    mimeType?: string;
    size: string;
    date: string;
    syncedToDrive?: boolean;
    driveFileId?: string;
    driveFileUrl?: string;
}

export function formatFileSize(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isImageFileItem(item?: { name?: string; mimeType?: string; url?: string } | null): boolean {
    if (!item) return false;
    if (item.mimeType && item.mimeType.toLowerCase().startsWith('image/')) return true;
    const target = `${item.name || ''} ${item.url || ''}`.toLowerCase();
    if (target.includes('data:image/')) return true;
    return /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)(\?|$|\s)/i.test(target);
}

function sanitizeSegment(str: string, maxLen = 60): string {
    return (str || 'file')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9._-]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, maxLen) || 'file';
}

/**
 * Compresses image files client-side (max 1400px, JPEG 0.80) so uploads from iPad/phone
 * take < 1 second, stay sharp on screen & in Google Drive, and use ~150 KB instead of 6 MB.
 * Non-image files (PDFs, videos, docs) are returned untouched.
 */
export async function compressImageIfNeeded(
    file: File,
    maxDim = 1400,
    quality = 0.8
): Promise<{ blob: Blob; fileName: string; mimeType: string; sizeLabel: string }> {
    const isImg = file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
    // Don't re-encode GIFs/SVGs or already tiny images (< 120 KB)
    if (!isImg || file.type === 'image/gif' || file.type === 'image/svg+xml' || file.size < 120 * 1024) {
        return {
            blob: file,
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            sizeLabel: formatFileSize(file.size)
        };
    }

    try {
        const objectUrl = URL.createObjectURL(file);
        try {
            const img = await new Promise<HTMLImageElement>((resolve, reject) => {
                const el = new Image();
                el.onload = () => resolve(el);
                el.onerror = (err) => reject(err);
                el.src = objectUrl;
            });

            let width = img.naturalWidth || img.width;
            let height = img.naturalHeight || img.height;
            if (width > maxDim || height > maxDim) {
                if (width >= height) {
                    height = Math.round((height * maxDim) / width);
                    width = maxDim;
                } else {
                    width = Math.round((width * maxDim) / height);
                    height = maxDim;
                }
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas 2D context unavailable');

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);

            const blob = await new Promise<Blob | null>((resolve) =>
                canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
            );
            if (!blob) throw new Error('JPEG encoding failed');

            // Ensure extension is .jpg when converted to JPEG
            const baseName = file.name.replace(/\.[^.]+$/, '');
            const finalName = `${baseName || 'photo'}.jpg`;

            return {
                blob,
                fileName: finalName,
                mimeType: 'image/jpeg',
                sizeLabel: formatFileSize(blob.size)
            };
        } finally {
            URL.revokeObjectURL(objectUrl);
        }
    } catch {
        return {
            blob: file,
            fileName: file.name,
            mimeType: file.type || 'image/jpeg',
            sizeLabel: formatFileSize(file.size)
        };
    }
}

/**
 * Uploads a File (photo, PDF, video, etc.) to Supabase Storage CDN (`project-photos` bucket)
 * and returns lightweight metadata + permanent public URL for instant in-app viewing and Make.com Drive sync.
 */
export async function uploadProjectFile(
    projectId: string,
    folder: ProjectFileFolder,
    file: File
): Promise<ProjectFileItem> {
    const prepared = await compressImageIfNeeded(file);
    const safeProject = sanitizeSegment(projectId || 'general', 40);
    const safeFolder = sanitizeSegment(folder, 24).toLowerCase();
    const safeName = sanitizeSegment(prepared.fileName, 60);
    const uniquePrefix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const storagePath = `${safeProject}/${safeFolder}/${uniquePrefix}_${safeName}`;

    const { error: uploadError } = await supabase.storage
        .from(PROJECT_PHOTOS_BUCKET)
        .upload(storagePath, prepared.blob, {
            contentType: prepared.mimeType,
            cacheControl: '31536000',
            upsert: false
        });

    if (uploadError) {
        throw new Error(uploadError.message || 'Storage upload failed');
    }

    const { data: urlData } = supabase.storage
        .from(PROJECT_PHOTOS_BUCKET)
        .getPublicUrl(storagePath);

    return {
        id: Math.random().toString(36).substring(2, 10),
        name: prepared.fileName,
        folder,
        url: urlData.publicUrl,
        storagePath,
        mimeType: prepared.mimeType,
        size: prepared.sizeLabel,
        date: new Date().toISOString().split('T')[0],
        syncedToDrive: false
    };
}

/**
 * Uploads a base64 dataURL (such as a Fencing CAD Sketch preview) to Supabase Storage
 * so it has a real public URL that Make.com can download directly into Google Drive.
 */
export async function uploadDataUrlToStorage(
    projectId: string,
    folder: ProjectFileFolder,
    fileName: string,
    dataUrl: string
): Promise<ProjectFileItem | null> {
    try {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const file = new File([blob], fileName, { type: blob.type || 'image/png' });
        return await uploadProjectFile(projectId, folder, file);
    } catch (err) {
        console.warn('Could not upload dataURL to Supabase Storage:', err);
        return null;
    }
}

/**
 * Removes a file from Supabase Storage when deleted from a project.
 */
export async function deleteProjectFileFromStorage(storagePath?: string): Promise<void> {
    if (!storagePath) return;
    try {
        await supabase.storage.from(PROJECT_PHOTOS_BUCKET).remove([storagePath]);
    } catch (err) {
        console.warn('Storage delete warning:', err);
    }
}

const PHOTOS_WEBHOOK_KEY = 'make_photos_webhook_url';

export function getCachedPhotosWebhookUrl(): string {
    try {
        return localStorage.getItem(PHOTOS_WEBHOOK_KEY) || '';
    } catch {
        return '';
    }
}

export async function loadPhotosWebhookUrlFromCloud(): Promise<string> {
    try {
        const { data, error } = await supabase
            .from('cva_settings')
            .select('value')
            .eq('key', PHOTOS_WEBHOOK_KEY)
            .maybeSingle();
        if (!error && data && typeof data.value === 'string') {
            try {
                localStorage.setItem(PHOTOS_WEBHOOK_KEY, data.value);
            } catch {}
            return data.value;
        }
    } catch {}
    return getCachedPhotosWebhookUrl();
}

export async function savePhotosWebhookUrlToCloud(url: string): Promise<void> {
    const trimmed = url.trim();
    try {
        if (trimmed) {
            localStorage.setItem(PHOTOS_WEBHOOK_KEY, trimmed);
        } else {
            localStorage.removeItem(PHOTOS_WEBHOOK_KEY);
        }
    } catch {}
    try {
        await supabase.from('cva_settings').upsert({
            key: PHOTOS_WEBHOOK_KEY,
            value: trimmed,
            updated_at: new Date().toISOString()
        });
    } catch (err) {
        console.warn('Could not save photos webhook URL to cloud:', err);
    }
}
