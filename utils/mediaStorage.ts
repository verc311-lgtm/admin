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
    sizeBytes?: number;
    date: string;
    syncedToDrive?: boolean;
    driveFileId?: string;
    driveFileUrl?: string;
    thumbnailUrl?: string;
    previewUrl?: string;
    downloadUrl?: string;
}

export function formatFileSize(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    if (bytes >= 1024 * 1024 * 1024) {
        return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isVideoFileItem(item?: { name?: string; mimeType?: string; url?: string } | null): boolean {
    if (!item) return false;
    if (item.mimeType && item.mimeType.toLowerCase().startsWith('video/')) return true;
    const target = `${item.name || ''} ${item.url || ''}`.toLowerCase();
    return /\.(mp4|mov|m4v|webm|avi|mkv|3gp|3g2|wmv|flv|mpeg|mpg|mts|m2ts|ogv)(\?|$|\s)/i.test(target);
}

export function isImageFileItem(item?: { name?: string; mimeType?: string; url?: string } | null): boolean {
    if (!item) return false;
    if (isVideoFileItem(item)) return false;
    if (item.mimeType && item.mimeType.toLowerCase().startsWith('image/')) return true;
    const target = `${item.name || ''} ${item.url || ''}`.toLowerCase();
    if (target.includes('data:image/') || target.includes('drive.google.com/thumbnail')) return true;
    return /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?|dng|cr2|nef|arw)(\?|$|\s)/i.test(target);
}

export function isVideoFile(file?: File | null): boolean {
    if (!file) return false;
    return isVideoFileItem({ name: file.name, mimeType: file.type });
}

export function isImageFile(file?: File | null): boolean {
    if (!file) return false;
    return isImageFileItem({ name: file.name, mimeType: file.type });
}

export function inferMimeType(file: File): string {
    if (file.type && file.type.trim()) return file.type;
    const lower = (file.name || '').toLowerCase();
    if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
    if (lower.endsWith('.mov')) return 'video/quicktime';
    if (lower.endsWith('.webm')) return 'video/webm';
    if (lower.endsWith('.avi')) return 'video/x-msvideo';
    if (lower.endsWith('.mkv')) return 'video/x-matroska';
    if (lower.endsWith('.3gp')) return 'video/3gpp';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.heic')) return 'image/heic';
    if (lower.endsWith('.heif')) return 'image/heif';
    if (lower.endsWith('.pdf')) return 'application/pdf';
    return 'application/octet-stream';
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
 * Compresses image files client-side (max 1400px, JPEG 0.80) so lightweight thumbnails
 * upload in < 1 second and load crisply in galleries & PDFs.
 * Non-image files (PDFs, videos, docs) are returned untouched.
 */
export async function compressImageIfNeeded(
    file: File,
    maxDim = 1400,
    quality = 0.8
): Promise<{ blob: Blob; fileName: string; mimeType: string; sizeLabel: string; compressed: boolean }> {
    const isImg = file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
    // Don't re-encode GIFs/SVGs, RAW/HEIC, or already tiny images (< 120 KB)
    const isUnsupportedCanvasFmt = /\.(heic|heif|dng|cr2|nef|arw|tiff?)$/i.test(file.name);
    if (!isImg || isUnsupportedCanvasFmt || file.type === 'image/gif' || file.type === 'image/svg+xml' || file.size < 120 * 1024) {
        return {
            blob: file,
            fileName: file.name,
            mimeType: inferMimeType(file),
            sizeLabel: formatFileSize(file.size),
            compressed: false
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

            const baseName = file.name.replace(/\.[^.]+$/, '');
            const finalName = `${baseName || 'photo'}.jpg`;

            return {
                blob,
                fileName: finalName,
                mimeType: 'image/jpeg',
                sizeLabel: formatFileSize(blob.size),
                compressed: true
            };
        } finally {
            URL.revokeObjectURL(objectUrl);
        }
    } catch {
        return {
            blob: file,
            fileName: file.name,
            mimeType: inferMimeType(file),
            sizeLabel: formatFileSize(file.size),
            compressed: false
        };
    }
}

/**
 * Extracts a lightweight JPEG poster frame (~30 KB) from a local video File so the in-app gallery
 * immediately shows a crisp cover image without uploading the video bytes to Supabase.
 * Gracefully returns null if the browser cannot decode the video codec within 3 seconds.
 */
export async function generateVideoThumbnailBlob(file: File, maxDim = 640): Promise<Blob | null> {
    if (typeof document === 'undefined' || !isVideoFile(file)) return null;
    const objectUrl = URL.createObjectURL(file);
    try {
        return await new Promise<Blob | null>((resolve) => {
            const video = document.createElement('video');
            let settled = false;
            const finish = (result: Blob | null) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                video.pause();
                video.removeAttribute('src');
                video.load();
                resolve(result);
            };
            const timer = setTimeout(() => finish(null), 3500);

            video.muted = true;
            video.playsInline = true;
            video.preload = 'metadata';
            video.crossOrigin = 'anonymous';

            video.onloadeddata = () => {
                try {
                    const seekTo = Number.isFinite(video.duration) && video.duration > 0.6 ? 0.5 : 0;
                    if (seekTo > 0) {
                        video.currentTime = seekTo;
                    } else {
                        captureFrame();
                    }
                } catch {
                    captureFrame();
                }
            };

            const captureFrame = () => {
                try {
                    let w = video.videoWidth || 640;
                    let h = video.videoHeight || 360;
                    if (w <= 0 || h <= 0) {
                        finish(null);
                        return;
                    }
                    if (w > maxDim || h > maxDim) {
                        if (w >= h) {
                            h = Math.round((h * maxDim) / w);
                            w = maxDim;
                        } else {
                            w = Math.round((w * maxDim) / h);
                            h = maxDim;
                        }
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) {
                        finish(null);
                        return;
                    }
                    ctx.drawImage(video, 0, 0, w, h);
                    canvas.toBlob((blob) => finish(blob), 'image/jpeg', 0.78);
                } catch {
                    finish(null);
                }
            };

            video.onseeked = captureFrame;
            video.onerror = () => finish(null);
            video.src = objectUrl;
        });
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}

/**
 * Uploads a tiny thumbnail/poster JPEG (~30–150 KB) to Supabase Storage CDN so heavy photos
 * and videos stored directly in Google Drive still have instant, zero-lag previews in the app.
 */
export async function uploadThumbnailBlob(
    projectId: string,
    folder: ProjectFileFolder,
    baseFileName: string,
    blob: Blob
): Promise<{ url: string; storagePath: string } | null> {
    try {
        const safeProject = sanitizeSegment(projectId || 'general', 40);
        const safeFolder = sanitizeSegment(folder, 24).toLowerCase();
        const baseName = sanitizeSegment(baseFileName.replace(/\.[^.]+$/, ''), 48);
        const uniquePrefix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const storagePath = `${safeProject}/${safeFolder}/thumb_${uniquePrefix}_${baseName}.jpg`;

        const { error } = await supabase.storage
            .from(PROJECT_PHOTOS_BUCKET)
            .upload(storagePath, blob, {
                contentType: 'image/jpeg',
                cacheControl: '31536000',
                upsert: false
            });
        if (error) return null;

        const { data } = supabase.storage
            .from(PROJECT_PHOTOS_BUCKET)
            .getPublicUrl(storagePath);
        return { url: data.publicUrl, storagePath };
    } catch {
        return null;
    }
}

/**
 * Uploads a File (photo, PDF, video, etc.) to Supabase Storage CDN (`project-photos` bucket)
 * and returns lightweight metadata + permanent public URL for instant in-app viewing and Drive sync.
 */
export async function uploadProjectFile(
    projectId: string,
    folder: ProjectFileFolder,
    file: File,
    options?: { skipCompression?: boolean; maxDim?: number; quality?: number }
): Promise<ProjectFileItem> {
    const prepared = options?.skipCompression
        ? {
            blob: file,
            fileName: file.name,
            mimeType: inferMimeType(file),
            sizeLabel: formatFileSize(file.size),
            compressed: false
        }
        : await compressImageIfNeeded(file, options?.maxDim ?? 1400, options?.quality ?? 0.8);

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
        sizeBytes: prepared.blob.size,
        date: new Date().toISOString().split('T')[0],
        syncedToDrive: false
    };
}

/**
 * Uploads a base64 dataURL (such as a Fencing CAD Sketch preview) to Supabase Storage
 * so it has a real public URL that Google Drive Bridge can download directly into Google Drive.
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
            value: trimmed
        });
    } catch (err) {
        console.warn('Could not save photos webhook URL to cloud:', err);
    }
}
