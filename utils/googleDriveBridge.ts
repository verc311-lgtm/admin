import {
    ProjectFileFolder,
    ProjectFileItem,
    compressImageIfNeeded,
    formatFileSize,
    generateVideoThumbnailBlob,
    inferMimeType,
    isImageFile,
    isVideoFile,
    uploadProjectFile,
    uploadThumbnailBlob
} from './mediaStorage';

export const DEFAULT_GOOGLE_DRIVE_BRIDGE_URL =
    'https://script.google.com/macros/s/AKfycby4bt3bE9Pt7gIHIbzIgYkXEecOHmFFw7W2T652UUMkgawkEK5J_WSpzLL95TbBsOQm/exec';

// Files >= 3 MB, all videos, and RAW/HEIC photos upload directly to Google Drive in full original quality via Resumable Upload!
export const DIRECT_DRIVE_THRESHOLD_BYTES = 3 * 1024 * 1024;
// Direct-to-Drive chunk size: 8 MiB (must be a multiple of 256 KiB per Google Drive API v3 spec)
const DIRECT_CHUNK_SIZE = 8 * 1024 * 1024;
// Apps Script relay fallback chunk size: 2 MiB (multiple of 256 KiB, base64 ~2.67 MB << 50 MB GAS limit)
const RELAY_CHUNK_SIZE = 2 * 1024 * 1024;

export interface DriveBridgeFilePayload {
    id?: string;
    index?: number;
    name: string;
    url: string;
    folder: string;
    size?: string;
    mimeType?: string;
}

export interface DriveBridgeListedFile {
    id: string;
    driveFileId: string;
    name: string;
    folder: ProjectFileFolder;
    driveSubfolder?: string;
    mimeType?: string;
    size: string;
    sizeBytes?: number;
    date: string;
    url: string;
    thumbnailUrl?: string;
    previewUrl?: string;
    driveFileUrl: string;
    downloadUrl?: string;
    syncedToDrive: boolean;
}

export interface DriveBridgeResponse {
    ok: boolean;
    version?: string;
    supportsResumableUpload?: boolean;
    action?: string;
    found?: boolean;
    message?: string;
    driveFolderId?: string;
    driveFolderUrl?: string;
    folderName?: string;
    targetFolderId?: string;
    rootFolderName?: string;
    rootFolderUrl?: string;
    uploadUrl?: string;
    fileName?: string;
    name?: string;
    driveApiDisabled?: boolean;
    complete?: boolean;
    status?: number;
    range?: string;
    driveFileId?: string;
    driveFileUrl?: string;
    url?: string;
    thumbnailUrl?: string;
    previewUrl?: string;
    downloadUrl?: string;
    mimeType?: string;
    size?: string;
    sizeBytes?: number;
    date?: string;
    uploadedCount?: number;
    uploadedFiles?: {
        id?: string;
        name: string;
        folder: string;
        driveFileId: string;
        driveFileUrl: string;
    }[];
    fileCount?: number;
    files?: DriveBridgeListedFile[];
    folderCount?: number;
    folders?: { driveFolderId: string; folderName: string; driveFolderUrl: string }[];
    error?: string;
}

export interface DirectDriveUploadProgress {
    fileName: string;
    phase: 'initializing' | 'uploading' | 'finalizing' | 'thumbnail';
    loadedBytes: number;
    totalBytes: number;
    percent: number;
    mode?: 'direct' | 'relay' | 'cloud';
}

export interface SmartMediaUploadMeta {
    projectId: string;
    folder: ProjectFileFolder;
    folderName?: string;
    address?: string;
    customerName?: string;
    driveFolderId?: string;
    driveEndpoint?: string;
    preserveOriginalPhotos?: boolean;
}

export interface SmartMediaUploadResult {
    item: ProjectFileItem;
    driveFolderId?: string;
    driveFolderUrl?: string;
    usedDirectDrive: boolean;
    warning?: string;
}

/**
 * Detects whether a configured URL is a direct Google Apps Script Web App endpoint.
 */
export function isGoogleAppsScriptUrl(url?: string | null): boolean {
    if (!url) return false;
    return /script\.google\.com\/macros\//i.test(url.trim());
}

/**
 * Extracts a Google Drive Folder ID from a URL like https://drive.google.com/drive/folders/<ID>
 */
export function extractDriveFolderId(url?: string | null): string | undefined {
    if (!url) return undefined;
    const match = url.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    return match ? match[1] : undefined;
}

/**
 * Sends a payload to either:
 * - Direct Google Apps Script Web App (uses text/plain to bypass CORS preflight and read JSON response!)
 * - Legacy Make.com / Zapier webhook (uses application/json)
 */
export async function callDriveBridge(
    endpointUrl: string,
    payload: Record<string, any>
): Promise<DriveBridgeResponse> {
    const trimmed = (endpointUrl || '').trim();
    if (!trimmed) {
        return { ok: false, error: 'No Google Drive URL configured' };
    }

    const isAppsScript = isGoogleAppsScriptUrl(trimmed);

    const response = await fetch(trimmed, {
        method: 'POST',
        headers: {
            'Content-Type': isAppsScript
                ? 'text/plain;charset=utf-8'
                : 'application/json'
        },
        redirect: 'follow',
        body: JSON.stringify(payload)
    });

    const text = await response.text();
    if (text && text.trim().startsWith('{')) {
        try {
            const parsed = JSON.parse(text);
            return {
                ok: parsed.ok !== false,
                version: parsed.version,
                supportsResumableUpload: parsed.supportsResumableUpload,
                action: parsed.action,
                found: parsed.found,
                message: parsed.message,
                driveFolderId: parsed.driveFolderId || extractDriveFolderId(parsed.driveFolderUrl || parsed.folderUrl || parsed.webViewLink),
                driveFolderUrl: parsed.driveFolderUrl || parsed.folderUrl || parsed.webViewLink,
                folderName: parsed.folderName,
                targetFolderId: parsed.targetFolderId,
                rootFolderName: parsed.rootFolderName,
                rootFolderUrl: parsed.rootFolderUrl,
                uploadUrl: parsed.uploadUrl,
                fileName: parsed.fileName,
                name: parsed.name,
                driveApiDisabled: parsed.driveApiDisabled,
                complete: parsed.complete,
                status: parsed.status,
                range: parsed.range,
                driveFileId: parsed.driveFileId,
                driveFileUrl: parsed.driveFileUrl,
                url: parsed.url,
                thumbnailUrl: parsed.thumbnailUrl,
                previewUrl: parsed.previewUrl,
                downloadUrl: parsed.downloadUrl,
                mimeType: parsed.mimeType,
                size: parsed.size,
                sizeBytes: parsed.sizeBytes,
                date: parsed.date,
                uploadedCount: parsed.uploadedCount,
                uploadedFiles: parsed.uploadedFiles,
                fileCount: parsed.fileCount,
                files: Array.isArray(parsed.files) ? parsed.files : undefined,
                folderCount: parsed.folderCount,
                folders: Array.isArray(parsed.folders) ? parsed.folders : undefined,
                error: parsed.error
            };
        } catch {
            // Fall through to plain-text handling
        }
    }

    if (!response.ok) {
        return { ok: false, error: `HTTP ${response.status}: ${text.slice(0, 120)}` };
    }

    // Legacy Make.com returns plain text "Accepted"
    return { ok: true };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    const chunk = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunk) {
        const slice = bytes.subarray(i, Math.min(i + chunk, bytes.length));
        binary += String.fromCharCode.apply(null, Array.from(slice));
    }
    return btoa(binary);
}

function parseUpperRangeByte(rangeHeader?: string | null): number | null {
    if (!rangeHeader) return null;
    const match = rangeHeader.match(/bytes=\d+-(\d+)/i);
    return match ? Number(match[1]) : null;
}

interface XhrChunkResponse {
    status: number;
    responseText: string;
    rangeHeader: string | null;
    networkError?: boolean;
}

function sendXhrChunk(
    uploadUrl: string,
    chunk: Blob,
    mimeType: string,
    startByte: number,
    endByte: number,
    totalSize: number,
    onChunkProgress: (loadedInChunk: number) => void
): Promise<XhrChunkResponse> {
    return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', uploadUrl, true);
        xhr.setRequestHeader('Content-Type', mimeType);
        xhr.setRequestHeader('Content-Range', `bytes ${startByte}-${endByte}/${totalSize}`);

        xhr.upload.onprogress = (evt) => {
            if (evt.lengthComputable) {
                onChunkProgress(evt.loaded);
            }
        };

        xhr.onload = () => {
            let rangeHeader: string | null = null;
            try {
                rangeHeader = xhr.getResponseHeader('Range');
            } catch {}
            resolve({
                status: xhr.status,
                responseText: xhr.responseText || '',
                rangeHeader
            });
        };

        xhr.onerror = () => {
            resolve({ status: 0, responseText: '', rangeHeader: null, networkError: true });
        };
        xhr.onabort = () => {
            resolve({ status: 0, responseText: '', rangeHeader: null, networkError: true });
        };

        xhr.send(chunk);
    });
}

function queryResumableUploadOffset(uploadUrl: string, totalSize: number): Promise<{ offset: number | null; completeFileId?: string }> {
    return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', uploadUrl, true);
        xhr.setRequestHeader('Content-Range', `bytes */${totalSize}`);
        xhr.onload = () => {
            if (xhr.status === 200 || xhr.status === 201) {
                try {
                    const parsed = JSON.parse(xhr.responseText || '{}');
                    if (parsed?.id) {
                        resolve({ offset: totalSize, completeFileId: parsed.id });
                        return;
                    }
                } catch {}
            }
            if (xhr.status === 308) {
                let rangeHeader: string | null = null;
                try {
                    rangeHeader = xhr.getResponseHeader('Range');
                } catch {}
                const upper = parseUpperRangeByte(rangeHeader);
                resolve({ offset: upper !== null ? upper + 1 : 0 });
                return;
            }
            resolve({ offset: null });
        };
        xhr.onerror = () => resolve({ offset: null });
        xhr.send();
    });
}

async function uploadChunksViaAppsScriptRelay(
    endpointUrl: string,
    uploadUrl: string,
    file: File,
    mimeType: string,
    startOffset: number,
    onProgress?: (progress: DirectDriveUploadProgress) => void
): Promise<{ ok: boolean; driveFileId?: string; error?: string }> {
    const totalSize = file.size;
    let offset = startOffset;

    while (offset < totalSize) {
        const end = Math.min(offset + RELAY_CHUNK_SIZE, totalSize);
        const slice = file.slice(offset, end);
        const buf = await slice.arrayBuffer();
        const base64 = arrayBufferToBase64(buf);

        onProgress?.({
            fileName: file.name,
            phase: 'uploading',
            loadedBytes: offset,
            totalBytes: totalSize,
            percent: Math.min(98, Math.round((offset / totalSize) * 100)),
            mode: 'relay'
        });

        let attempt = 0;
        let chunkOk = false;
        let lastErr = '';
        let completedId = '';

        while (attempt < 3 && !chunkOk) {
            attempt++;
            const resp = await callDriveBridge(endpointUrl, {
                action: 'UPLOAD_CHUNK',
                uploadUrl,
                chunkBase64: base64,
                startByte: offset,
                endByte: end - 1,
                totalSize,
                mimeType
            });

            if (resp.ok && resp.complete && resp.driveFileId) {
                completedId = resp.driveFileId;
                chunkOk = true;
                break;
            }
            if (resp.ok && resp.status === 308) {
                const upper = parseUpperRangeByte(resp.range);
                offset = upper !== null ? upper + 1 : end;
                chunkOk = true;
                break;
            }
            lastErr = resp.error || `Relay chunk failed (HTTP ${resp.status || 'network'})`;
            if (attempt < 3) {
                await new Promise(r => setTimeout(r, 800 * attempt));
            }
        }

        if (!chunkOk) {
            return { ok: false, error: lastErr || 'Failed to upload chunk via Drive Bridge relay.' };
        }

        onProgress?.({
            fileName: file.name,
            phase: 'uploading',
            loadedBytes: completedId ? totalSize : offset,
            totalBytes: totalSize,
            percent: completedId ? 99 : Math.min(98, Math.round((offset / totalSize) * 100)),
            mode: 'relay'
        });

        if (completedId) {
            return { ok: true, driveFileId: completedId };
        }
    }

    return { ok: false, error: 'Upload finished without receiving a Google Drive file ID.' };
}

/**
 * Uploads any large file (videos 50 MB – 2 GB+, heavy original photos, large PDFs)
 * directly to Google Drive using Google Drive API v3 Resumable Uploads orchestrated by CoastalDriveBridge v3.
 * Zero OAuth tokens are exposed to the browser, and zero Supabase storage is consumed for the heavy file!
 */
export async function uploadFileDirectToDriveResumable(
    endpointUrl: string,
    file: File,
    meta: {
        projectId?: string;
        folderName?: string;
        address?: string;
        customerName?: string;
        driveFolderId?: string;
        folder: ProjectFileFolder;
    },
    onProgress?: (progress: DirectDriveUploadProgress) => void
): Promise<{
    ok: boolean;
    needsScriptUpgrade?: boolean;
    driveApiDisabled?: boolean;
    driveFolderId?: string;
    driveFolderUrl?: string;
    driveFileId?: string;
    driveFileUrl?: string;
    url?: string;
    thumbnailUrl?: string;
    previewUrl?: string;
    downloadUrl?: string;
    name?: string;
    mimeType?: string;
    size?: string;
    sizeBytes?: number;
    date?: string;
    error?: string;
}> {
    if (!isGoogleAppsScriptUrl(endpointUrl)) {
        return { ok: false, error: 'Se requiere una URL de Google Apps Script (/exec) para subir archivos pesados directo a Google Drive.' };
    }
    if (!file || file.size <= 0) {
        return { ok: false, error: 'El archivo seleccionado está vacío (0 bytes).' };
    }

    const mimeType = inferMimeType(file);
    const totalSize = file.size;

    onProgress?.({
        fileName: file.name,
        phase: 'initializing',
        loadedBytes: 0,
        totalBytes: totalSize,
        percent: 1,
        mode: 'direct'
    });

    const initResp = await callDriveBridge(endpointUrl, {
        action: 'INIT_RESUMABLE_UPLOAD',
        projectId: meta.projectId || '',
        folderName: meta.folderName || meta.address || meta.customerName || meta.projectId || 'Project',
        address: meta.address || '',
        customerName: meta.customerName || '',
        driveFolderId: meta.driveFolderId || '',
        folder: meta.folder,
        fileName: file.name,
        mimeType,
        fileSize: totalSize,
        origin: typeof window !== 'undefined' ? window.location.origin : ''
    });

    if (!initResp.ok || !initResp.uploadUrl) {
        // Older v2 script didn't recognize INIT_RESUMABLE_UPLOAD (it returned ok:true with no uploadUrl & no action:'INIT_RESUMABLE_UPLOAD')
        const looksLikeOldScript = initResp.ok && !initResp.uploadUrl && initResp.action !== 'INIT_RESUMABLE_UPLOAD';
        return {
            ok: false,
            needsScriptUpgrade: looksLikeOldScript,
            driveApiDisabled: Boolean(initResp.driveApiDisabled),
            driveFolderId: initResp.driveFolderId,
            driveFolderUrl: initResp.driveFolderUrl,
            error: looksLikeOldScript
                ? 'Tu Google Apps Script sigue en versión v2. Actualízalo a v3 en ⚙️ Google Drive para subir videos y fotos pesadas directo a Drive.'
                : (initResp.error || 'No se pudo iniciar la sesión de subida directa a Google Drive.')
        };
    }

    const uploadUrl = initResp.uploadUrl;
    let driveFileId = '';
    let offset = 0;
    let usedRelay = false;

    while (offset < totalSize) {
        const end = Math.min(offset + DIRECT_CHUNK_SIZE, totalSize);
        const chunk = file.slice(offset, end);

        let attempt = 0;
        let chunkHandled = false;
        let fatalError = '';

        while (attempt < 3 && !chunkHandled) {
            attempt++;
            const res = await sendXhrChunk(
                uploadUrl,
                chunk,
                mimeType,
                offset,
                end - 1,
                totalSize,
                (loadedInChunk) => {
                    const loadedBytes = Math.min(totalSize, offset + loadedInChunk);
                    onProgress?.({
                        fileName: file.name,
                        phase: 'uploading',
                        loadedBytes,
                        totalBytes: totalSize,
                        percent: Math.min(98, Math.round((loadedBytes / totalSize) * 100)),
                        mode: 'direct'
                    });
                }
            );

            if (res.status === 200 || res.status === 201) {
                try {
                    const parsed = JSON.parse(res.responseText || '{}');
                    if (parsed?.id) {
                        driveFileId = parsed.id;
                        offset = totalSize;
                        chunkHandled = true;
                        break;
                    }
                } catch {}
                fatalError = 'Google Drive completó la subida pero no devolvió el ID del archivo.';
                break;
            }

            if (res.status === 308) {
                const upper = parseUpperRangeByte(res.rangeHeader);
                offset = upper !== null ? upper + 1 : end;
                chunkHandled = true;
                break;
            }

            // If direct browser PUT was blocked by CORS/network on the very first chunk, seamlessly fall back to Apps Script chunk relay!
            if (res.networkError && offset === 0 && attempt === 1) {
                usedRelay = true;
                const relayRes = await uploadChunksViaAppsScriptRelay(
                    endpointUrl,
                    uploadUrl,
                    file,
                    mimeType,
                    0,
                    onProgress
                );
                if (!relayRes.ok || !relayRes.driveFileId) {
                    return {
                        ok: false,
                        driveFolderId: initResp.driveFolderId,
                        driveFolderUrl: initResp.driveFolderUrl,
                        error: relayRes.error || 'Error subiendo archivo por bloques a Google Drive.'
                    };
                }
                driveFileId = relayRes.driveFileId;
                offset = totalSize;
                chunkHandled = true;
                break;
            }

            // Transient server/network error -> query Drive for exact resumed byte offset before retrying
            if (res.status >= 500 || res.status === 429 || res.networkError) {
                await new Promise(r => setTimeout(r, 900 * attempt));
                const statusCheck = await queryResumableUploadOffset(uploadUrl, totalSize);
                if (statusCheck.completeFileId) {
                    driveFileId = statusCheck.completeFileId;
                    offset = totalSize;
                    chunkHandled = true;
                    break;
                }
                if (statusCheck.offset !== null && statusCheck.offset > offset) {
                    offset = statusCheck.offset;
                    chunkHandled = true;
                    break;
                }
                continue;
            }

            fatalError = `Google Drive respondió HTTP ${res.status}: ${res.responseText.slice(0, 180)}`;
            break;
        }

        if (!chunkHandled) {
            return {
                ok: false,
                driveFolderId: initResp.driveFolderId,
                driveFolderUrl: initResp.driveFolderUrl,
                error: fatalError || 'Se interrumpió la conexión durante la subida a Google Drive. Intenta nuevamente.'
            };
        }
    }

    if (!driveFileId) {
        return {
            ok: false,
            driveFolderId: initResp.driveFolderId,
            driveFolderUrl: initResp.driveFolderUrl,
            error: 'No se recibió confirmación del archivo en Google Drive.'
        };
    }

    onProgress?.({
        fileName: file.name,
        phase: 'finalizing',
        loadedBytes: totalSize,
        totalBytes: totalSize,
        percent: 99,
        mode: usedRelay ? 'relay' : 'direct'
    });

    const finResp = await callDriveBridge(endpointUrl, {
        action: 'FINALIZE_UPLOAD',
        driveFileId,
        mimeType,
        fileSize: totalSize
    });

    const isImg = isImageFile(file);
    const isVid = isVideoFile(file);
    const fallbackUrl = isImg
        ? `https://drive.google.com/thumbnail?id=${driveFileId}&sz=w1600`
        : isVid
            ? `https://drive.google.com/file/d/${driveFileId}/preview`
            : `https://drive.google.com/file/d/${driveFileId}/view`;

    return {
        ok: true,
        driveFolderId: initResp.driveFolderId,
        driveFolderUrl: initResp.driveFolderUrl,
        driveFileId,
        driveFileUrl: finResp.driveFileUrl || `https://drive.google.com/file/d/${driveFileId}/view`,
        url: finResp.url || fallbackUrl,
        thumbnailUrl: finResp.thumbnailUrl || ((isImg || isVid) ? `https://drive.google.com/thumbnail?id=${driveFileId}&sz=${isImg ? 'w1600' : 'w800'}` : undefined),
        previewUrl: finResp.previewUrl || `https://drive.google.com/file/d/${driveFileId}/preview`,
        downloadUrl: finResp.downloadUrl || `https://drive.google.com/uc?export=download&id=${driveFileId}`,
        name: finResp.name || initResp.fileName || file.name,
        mimeType: finResp.mimeType || mimeType,
        size: finResp.size || formatFileSize(totalSize),
        sizeBytes: finResp.sizeBytes || totalSize,
        date: finResp.date || new Date().toISOString().split('T')[0]
    };
}

/**
 * Unified smart media uploader:
 * - Videos (any size) & Heavy Photos (>= 3 MB or RAW/HEIC or Original Quality) & Heavy Docs (>= 3 MB):
 *   Uploads ORIGINAL FULL-QUALITY file directly to Google Drive via Resumable Upload (supports GB-scale videos!)
 *   and creates a tiny ~40–120 KB preview thumbnail/poster in Supabase CDN for 0-ms gallery loading.
 * - Lightweight photos (< 3 MB) & small docs:
 *   Fast upload to Supabase CDN + existing Drive Bridge sync.
 * - Graceful fallback if Google Apps Script hasn't been upgraded to v3 yet.
 */
export async function uploadProjectMediaSmart(
    file: File,
    meta: SmartMediaUploadMeta,
    onProgress?: (progress: DirectDriveUploadProgress) => void
): Promise<SmartMediaUploadResult> {
    const isVid = isVideoFile(file);
    const isImg = isImageFile(file);
    const isRawOrHeic = /\.(heic|heif|dng|cr2|nef|arw|tiff?)$/i.test(file.name);
    const hasAppsScript = isGoogleAppsScriptUrl(meta.driveEndpoint);
    const shouldGoDirectToDrive =
        hasAppsScript &&
        (isVid || file.size >= DIRECT_DRIVE_THRESHOLD_BYTES || isRawOrHeic || Boolean(meta.preserveOriginalPhotos && isImg));

    if (shouldGoDirectToDrive && meta.driveEndpoint) {
        const directRes = await uploadFileDirectToDriveResumable(
            meta.driveEndpoint,
            file,
            {
                projectId: meta.projectId,
                folderName: meta.folderName,
                address: meta.address,
                customerName: meta.customerName,
                driveFolderId: meta.driveFolderId,
                folder: meta.folder
            },
            onProgress
        );

        if (directRes.ok && directRes.driveFileId) {
            let fastThumbUrl: string | undefined;
            let fastThumbStoragePath: string | undefined;

            // Optional tiny thumbnail/poster for instant gallery & PDF viewing (non-blocking if unsupported)
            if (isImg || isVid) {
                onProgress?.({
                    fileName: file.name,
                    phase: 'thumbnail',
                    loadedBytes: file.size,
                    totalBytes: file.size,
                    percent: 99,
                    mode: 'direct'
                });
                try {
                    let thumbBlob: Blob | null = null;
                    if (isImg && !isRawOrHeic) {
                        const compressed = await compressImageIfNeeded(file, 1400, 0.8);
                        if (compressed.blob.size <= 1.5 * 1024 * 1024) {
                            thumbBlob = compressed.blob;
                        }
                    } else if (isVid) {
                        thumbBlob = await generateVideoThumbnailBlob(file, 640);
                    }
                    if (thumbBlob) {
                        const uploadedThumb = await uploadThumbnailBlob(meta.projectId, meta.folder, file.name, thumbBlob);
                        if (uploadedThumb) {
                            fastThumbUrl = uploadedThumb.url;
                            fastThumbStoragePath = uploadedThumb.storagePath;
                        }
                    }
                } catch {}
            }

            onProgress?.({
                fileName: file.name,
                phase: 'finalizing',
                loadedBytes: file.size,
                totalBytes: file.size,
                percent: 100,
                mode: 'direct'
            });

            const item: ProjectFileItem = {
                id: `gdrive_${directRes.driveFileId}`,
                name: directRes.name || file.name,
                folder: meta.folder,
                // For images: use instant Supabase thumbnail CDN if generated (works in gallery + jsPDF without CORS), while driveFileUrl holds the full original!
                // For videos: url points to Drive preview player, thumbnailUrl holds crisp cover frame!
                url: isImg ? (fastThumbUrl || directRes.url || '') : (directRes.previewUrl || directRes.url || directRes.driveFileUrl || ''),
                storagePath: fastThumbStoragePath,
                mimeType: directRes.mimeType || inferMimeType(file),
                size: directRes.size || formatFileSize(file.size),
                sizeBytes: directRes.sizeBytes || file.size,
                date: directRes.date || new Date().toISOString().split('T')[0],
                syncedToDrive: true,
                driveFileId: directRes.driveFileId,
                driveFileUrl: directRes.driveFileUrl,
                thumbnailUrl: fastThumbUrl || directRes.thumbnailUrl,
                previewUrl: directRes.previewUrl,
                downloadUrl: directRes.downloadUrl
            };

            return {
                item,
                driveFolderId: directRes.driveFolderId,
                driveFolderUrl: directRes.driveFolderUrl,
                usedDirectDrive: true
            };
        }

        // If Apps Script is still v2 or Drive API service isn't enabled yet:
        if (directRes.needsScriptUpgrade || directRes.driveApiDisabled) {
            const maxFallbackBytes = 48 * 1024 * 1024; // Supabase Free + GAS v2 UrlFetch limit (~50 MB)
            if (file.size > maxFallbackBytes) {
                throw new Error(
                    `"${file.name}" pesa ${formatFileSize(file.size)}. ${directRes.error || 'Actualiza tu Google Apps Script a v3 (y activa Services -> Drive API) en ⚙️ Google Drive para subir videos y archivos mayores a 50 MB directo a Google Drive.'}`
                );
            }
            // Fall back to Supabase Storage + v2 sync for files <= 48 MB, returning a helpful upgrade warning!
            onProgress?.({
                fileName: file.name,
                phase: 'uploading',
                loadedBytes: 0,
                totalBytes: file.size,
                percent: 35,
                mode: 'cloud'
            });
            const fallbackItem = await uploadProjectFile(meta.projectId, meta.folder, file, {
                skipCompression: isVid || isRawOrHeic
            });
            onProgress?.({
                fileName: file.name,
                phase: 'finalizing',
                loadedBytes: file.size,
                totalBytes: file.size,
                percent: 100,
                mode: 'cloud'
            });
            return {
                item: fallbackItem,
                driveFolderId: directRes.driveFolderId,
                driveFolderUrl: directRes.driveFolderUrl,
                usedDirectDrive: false,
                warning: directRes.error
            };
        }

        // Other direct upload failure -> throw descriptive error
        throw new Error(directRes.error || `Error subiendo "${file.name}" a Google Drive.`);
    }

    // Standard lightweight file (< 3 MB) or no Apps Script configured: upload to Supabase Storage CDN
    const maxCloudBytes = 50 * 1024 * 1024;
    if (!hasAppsScript && file.size > maxCloudBytes) {
        throw new Error(
            `"${file.name}" pesa ${formatFileSize(file.size)}. Conecta tu Google Apps Script v3 en ⚙️ Google Drive para subir videos y fotos pesadas mayores a 50 MB.`
        );
    }

    onProgress?.({
        fileName: file.name,
        phase: 'uploading',
        loadedBytes: 0,
        totalBytes: file.size,
        percent: 40,
        mode: 'cloud'
    });
    const uploaded = await uploadProjectFile(meta.projectId, meta.folder, file, {
        skipCompression: isVid || isRawOrHeic
    });
    onProgress?.({
        fileName: file.name,
        phase: 'finalizing',
        loadedBytes: file.size,
        totalBytes: file.size,
        percent: 100,
        mode: 'cloud'
    });
    return {
        item: uploaded,
        usedDirectDrive: false
    };
}

/**
 * Tests a Google Apps Script Direct Drive Bridge URL with a non-destructive PING.
 */
export async function testDriveBridgeConnection(endpointUrl: string): Promise<DriveBridgeResponse> {
    if (!isGoogleAppsScriptUrl(endpointUrl)) {
        return {
            ok: false,
            error: 'La URL debe ser de Google Apps Script (https://script.google.com/macros/s/.../exec).'
        };
    }
    return callDriveBridge(endpointUrl, { action: 'PING' });
}

/**
 * Pulls all existing files, photos & videos from the matching Google Drive project folder.
 */
export async function listDriveProjectFiles(
    endpointUrl: string,
    params: {
        driveFolderId?: string;
        folderName?: string;
        address?: string;
        customerName?: string;
        projectId?: string;
    }
): Promise<DriveBridgeResponse> {
    if (!isGoogleAppsScriptUrl(endpointUrl)) {
        return { ok: false, error: 'Google Apps Script URL required to read Drive files.' };
    }
    return callDriveBridge(endpointUrl, {
        action: 'LIST_FILES',
        ...params
    });
}

export async function listAllDriveFolders(endpointUrl: string): Promise<DriveBridgeResponse> {
    if (!isGoogleAppsScriptUrl(endpointUrl)) {
        return { ok: false, error: 'Google Apps Script URL required to read Drive folders.' };
    }
    return callDriveBridge(endpointUrl, { action: 'LIST_ALL_FOLDERS' });
}

function normalizeFolderMatch(str?: string): string {
    return String(str || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\b(rd|road|st|street|ave|avenue|dr|drive|ln|lane|ct|court|blvd|va|virginia)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function matchProjectToDriveFolder(
    project: { id: string; client?: string; name?: string; address?: string; driveFolderId?: string },
    folders: { driveFolderId: string; folderName: string; driveFolderUrl: string }[]
): { driveFolderId: string; folderName: string; driveFolderUrl: string } | null {
    if (!folders.length) return null;
    if (project.driveFolderId) {
        const direct = folders.find(f => f.driveFolderId === project.driveFolderId);
        if (direct) return direct;
    }

    const addr = project.address || project.name || '';
    const normAddr = normalizeFolderMatch(addr);
    const normStreet = normalizeFolderMatch(addr.split(',')[0]);
    const normClient = normalizeFolderMatch(project.client);
    const normId = normalizeFolderMatch(project.id);
    const tokens = normStreet ? normStreet.split(' ').filter(Boolean) : [];
    const streetKey = tokens.length >= 2 ? `${tokens[0]} ${tokens[1]}` : normStreet;

    let best: { driveFolderId: string; folderName: string; driveFolderUrl: string } | null = null;
    let bestScore = 0;

    for (const fl of folders) {
        const fn = normalizeFolderMatch(fl.folderName);
        if (!fn) continue;
        let score = 0;
        if (normAddr && fn === normAddr) score = 100;
        else if (normStreet && normStreet.length >= 5 && (fn === normStreet || fn.includes(normStreet) || normStreet.includes(fn))) score = 90;
        else if (normId && normId.length >= 6 && fn.includes(normId)) score = 88;
        else if (streetKey && streetKey.length >= 5 && /^\d+/.test(streetKey) && fn.includes(streetKey)) score = 82;
        else if (normClient && normClient.length >= 4 && (fn === normClient || fn.includes(normClient))) score = 75;

        if (score > bestScore) {
            bestScore = score;
            best = fl;
        }
    }
    return bestScore >= 75 ? best : null;
}

/**
 * Merges Drive sync results (`driveFileId`, `syncedToDrive`) back into ProjectFileItem[].
 */
export function applyDriveSyncResults(
    files: ProjectFileItem[],
    uploadedItems: ProjectFileItem[],
    bridgeResp: DriveBridgeResponse
): ProjectFileItem[] {
    if (!bridgeResp.ok) return files;
    const uploadedById = new Map<string, { driveFileId: string; driveFileUrl: string }>();
    const uploadedByName = new Map<string, { driveFileId: string; driveFileUrl: string }>();
    (bridgeResp.uploadedFiles || []).forEach((u) => {
        if (u.id) uploadedById.set(u.id, { driveFileId: u.driveFileId, driveFileUrl: u.driveFileUrl });
        if (u.name) uploadedByName.set(u.name.toLowerCase(), { driveFileId: u.driveFileId, driveFileUrl: u.driveFileUrl });
    });

    const targetIds = new Set(uploadedItems.map(i => i.id));
    return files.map((f) => {
        if (!targetIds.has(f.id)) return f;
        const match = uploadedById.get(f.id) || uploadedByName.get(f.name.toLowerCase());
        return {
            ...f,
            syncedToDrive: true,
            ...(match
                ? {
                    driveFileId: match.driveFileId,
                    driveFileUrl: match.driveFileUrl,
                    previewUrl: f.previewUrl || `https://drive.google.com/file/d/${match.driveFileId}/preview`,
                    downloadUrl: f.downloadUrl || `https://drive.google.com/uc?export=download&id=${match.driveFileId}`
                }
                : {})
        };
    });
}

/**
 * Merges files imported from Google Drive (`LIST_FILES`) into existing `pm.files` without creating duplicates.
 * Returns { merged, addedCount }.
 */
export function mergeDriveListedFiles(
    existingFiles: ProjectFileItem[],
    driveFiles: DriveBridgeListedFile[]
): { merged: ProjectFileItem[]; addedCount: number } {
    const validFolders: ProjectFileFolder[] = ['Photos & Videos', 'proposal', 'Contract & CO', 'Invoices'];
    const existingByDriveId = new Set<string>();
    const existingByNameKey = new Set<string>();

    existingFiles.forEach((f) => {
        if (f.driveFileId) existingByDriveId.add(f.driveFileId);
        existingByNameKey.add(`${(f.folder || '').toLowerCase()}::${(f.name || '').trim().toLowerCase()}`);
    });

    const merged = [...existingFiles];
    let addedCount = 0;

    for (const df of driveFiles) {
        if (!df || !df.driveFileId || !df.name) continue;
        const safeFolder: ProjectFileFolder = validFolders.includes(df.folder) ? df.folder : 'Photos & Videos';
        const nameKey = `${safeFolder.toLowerCase()}::${df.name.trim().toLowerCase()}`;

        if (existingByDriveId.has(df.driveFileId)) {
            const idx = merged.findIndex(m => m.driveFileId === df.driveFileId);
            if (idx !== -1) {
                merged[idx] = {
                    ...merged[idx],
                    ...(merged[idx].storagePath ? {} : { url: df.url }),
                    thumbnailUrl: merged[idx].thumbnailUrl || df.thumbnailUrl,
                    previewUrl: merged[idx].previewUrl || df.previewUrl || `https://drive.google.com/file/d/${df.driveFileId}/preview`,
                    downloadUrl: merged[idx].downloadUrl || df.downloadUrl || `https://drive.google.com/uc?export=download&id=${df.driveFileId}`,
                    driveFileUrl: df.driveFileUrl,
                    syncedToDrive: true
                };
            }
            continue;
        }

        if (existingByNameKey.has(nameKey)) {
            const idx = merged.findIndex(m => `${(m.folder || '').toLowerCase()}::${(m.name || '').trim().toLowerCase()}` === nameKey);
            if (idx !== -1 && !merged[idx].driveFileId) {
                merged[idx] = {
                    ...merged[idx],
                    driveFileId: df.driveFileId,
                    driveFileUrl: df.driveFileUrl,
                    thumbnailUrl: merged[idx].thumbnailUrl || df.thumbnailUrl,
                    previewUrl: merged[idx].previewUrl || df.previewUrl || `https://drive.google.com/file/d/${df.driveFileId}/preview`,
                    downloadUrl: merged[idx].downloadUrl || df.downloadUrl || `https://drive.google.com/uc?export=download&id=${df.driveFileId}`,
                    syncedToDrive: true
                };
            }
            continue;
        }

        merged.push({
            id: df.id || `gdrive_${df.driveFileId}`,
            name: df.name,
            folder: safeFolder,
            url: df.url,
            mimeType: df.mimeType,
            size: df.size || 'Drive File',
            sizeBytes: df.sizeBytes,
            date: df.date || new Date().toISOString().split('T')[0],
            syncedToDrive: true,
            driveFileId: df.driveFileId,
            driveFileUrl: df.driveFileUrl,
            thumbnailUrl: df.thumbnailUrl,
            previewUrl: df.previewUrl || `https://drive.google.com/file/d/${df.driveFileId}/preview`,
            downloadUrl: df.downloadUrl || `https://drive.google.com/uc?export=download&id=${df.driveFileId}`
        });
        existingByDriveId.add(df.driveFileId);
        existingByNameKey.add(nameKey);
        addedCount++;
    }

    return { merged, addedCount };
}

/**
 * Ready-to-copy Google Apps Script v3 source (Direct Resumable Uploads for Large Videos & Heavy Photos + 2-Way Sync!)
 */
export const GOOGLE_APPS_SCRIPT_SOURCE = `// COASTAL VA — GOOGLE DRIVE DIRECT BRIDGE v3 (Large Videos + Heavy Photos + 2-Way Sync)
// REQUISITO (1 clic en Apps Script): panel izquierdo Services (+) -> Drive API -> Add
var ROOT_FOLDER_ID = '14Jit1twwQItuKfXmKmm7bOvQU8zAix9p';
var DEFAULT_ROOT_FOLDER_NAME = 'Coastal VA Projects';
var DEFAULT_SUBFOLDERS = ['Photos & Videos', 'proposal', 'Contract & CO', 'Invoices'];
var BRIDGE_VERSION = '3.0';

function doGet() {
  return jsonResponse({
    ok: true,
    version: BRIDGE_VERSION,
    supportsResumableUpload: true,
    service: 'Coastal VA Google Drive Bridge v3 (Direct Large Videos & Heavy Photos)',
    folderId: ROOT_FOLDER_ID
  });
}

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    var action = String(payload.action || 'CREATE_LEAD').toUpperCase();

    if (action === 'PING') {
      var root = getRootFolder_();
      return jsonResponse({
        ok: true,
        version: BRIDGE_VERSION,
        supportsResumableUpload: true,
        action: 'PING',
        rootFolderId: root.getId(),
        rootFolderName: root.getName(),
        rootFolderUrl: root.getUrl()
      });
    }

    if (action === 'DELETE_FILE') {
      var deleted = false;
      if (payload.driveFileId) {
        try { DriveApp.getFileById(payload.driveFileId).setTrashed(true); deleted = true; } catch (err) {}
      }
      return jsonResponse({ ok: true, version: BRIDGE_VERSION, action: 'DELETE_FILE', deleted: deleted });
    }

    if (action === 'INIT_RESUMABLE_UPLOAD') {
      var resRoot = getRootFolder_();
      var resFolderName = sanitizeName_(payload.folderName || payload.address || payload.customerName || payload.projectId || 'Project');
      var resProjectFolder = findExistingProjectFolder_(resRoot, payload) || resRoot.createFolder(resFolderName);

      var resSubMap = {};
      for (var s = 0; s < DEFAULT_SUBFOLDERS.length; s++) {
        resSubMap[DEFAULT_SUBFOLDERS[s]] = findOrCreateSubfolder_(resProjectFolder, DEFAULT_SUBFOLDERS[s]);
      }

      var targetSubName = payload.folder || 'Photos & Videos';
      var targetSubFolder = resSubMap[targetSubName] || findOrCreateSubfolder_(resProjectFolder, targetSubName);

      var safeUploadName = sanitizeName_(payload.fileName || ('media_' + Date.now()));
      var uploadMime = String(payload.mimeType || 'application/octet-stream');
      var uploadSize = Number(payload.fileSize || 0);

      var initHeaders = {
        Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
        'X-Upload-Content-Type': uploadMime
      };
      if (uploadSize > 0) {
        initHeaders['X-Upload-Content-Length'] = String(uploadSize);
      }
      if (payload.origin && /^https?:\\/\\//i.test(String(payload.origin))) {
        initHeaders['Origin'] = String(payload.origin).trim();
      }

      var initResp = UrlFetchApp.fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',
        {
          method: 'post',
          contentType: 'application/json; charset=UTF-8',
          headers: initHeaders,
          payload: JSON.stringify({
            name: safeUploadName,
            parents: [targetSubFolder.getId()]
          }),
          muteHttpExceptions: true
        }
      );

      var initCode = initResp.getResponseCode();
      var initRespHeaders = initResp.getAllHeaders ? initResp.getAllHeaders() : initResp.getHeaders();
      var uploadUrl = getHeaderCaseInsensitive_(initRespHeaders, 'location');

      if (initCode >= 200 && initCode < 300 && uploadUrl) {
        return jsonResponse({
          ok: true,
          version: BRIDGE_VERSION,
          action: 'INIT_RESUMABLE_UPLOAD',
          uploadUrl: uploadUrl,
          driveFolderId: resProjectFolder.getId(),
          driveFolderUrl: resProjectFolder.getUrl(),
          folderName: resProjectFolder.getName(),
          targetFolderId: targetSubFolder.getId(),
          fileName: safeUploadName
        });
      }

      var errBody = initResp.getContentText() || ('HTTP ' + initCode);
      var apiDisabled = /accessNotConfigured|has not been used|not enabled|Drive API/i.test(errBody);
      return jsonResponse({
        ok: false,
        version: BRIDGE_VERSION,
        action: 'INIT_RESUMABLE_UPLOAD',
        driveApiDisabled: apiDisabled,
        error: apiDisabled
          ? 'Activa "Drive API" en Google Apps Script: panel izquierdo Services (+) -> Drive API -> Add, luego vuelve a hacer Deploy (New version).'
          : ('No se pudo iniciar la subida directa a Drive (HTTP ' + initCode + '): ' + errBody.slice(0, 220))
      });
    }

    if (action === 'UPLOAD_CHUNK') {
      var chunkUrl = String(payload.uploadUrl || '');
      if (chunkUrl.indexOf('https://www.googleapis.com/upload/drive/v3/files') !== 0) {
        return jsonResponse({ ok: false, action: 'UPLOAD_CHUNK', error: 'Invalid resumable upload URL.' });
      }
      var chunkBytes = Utilities.base64Decode(String(payload.chunkBase64 || ''));
      var startByte = Number(payload.startByte || 0);
      var endByte = Number(payload.endByte || 0);
      var totalSize = Number(payload.totalSize || chunkBytes.length);

      var chunkResp = UrlFetchApp.fetch(chunkUrl, {
        method: 'put',
        contentType: String(payload.mimeType || 'application/octet-stream'),
        headers: {
          'Content-Range': 'bytes ' + startByte + '-' + endByte + '/' + totalSize
        },
        payload: chunkBytes,
        muteHttpExceptions: true
      });

      var chunkCode = chunkResp.getResponseCode();
      if (chunkCode === 200 || chunkCode === 201) {
        var doneObj = {};
        try { doneObj = JSON.parse(chunkResp.getContentText() || '{}'); } catch (pe) {}
        return jsonResponse({
          ok: true,
          version: BRIDGE_VERSION,
          action: 'UPLOAD_CHUNK',
          status: chunkCode,
          complete: true,
          driveFileId: doneObj.id || ''
        });
      }
      if (chunkCode === 308) {
        var chunkRespHeaders = chunkResp.getAllHeaders ? chunkResp.getAllHeaders() : chunkResp.getHeaders();
        return jsonResponse({
          ok: true,
          version: BRIDGE_VERSION,
          action: 'UPLOAD_CHUNK',
          status: 308,
          complete: false,
          range: getHeaderCaseInsensitive_(chunkRespHeaders, 'range') || ''
        });
      }
      return jsonResponse({
        ok: false,
        version: BRIDGE_VERSION,
        action: 'UPLOAD_CHUNK',
        status: chunkCode,
        error: 'Chunk upload HTTP ' + chunkCode + ': ' + (chunkResp.getContentText() || '').slice(0, 200)
      });
    }

    if (action === 'FINALIZE_UPLOAD') {
      var finId = String(payload.driveFileId || '').trim();
      if (!finId) {
        return jsonResponse({ ok: false, action: 'FINALIZE_UPLOAD', error: 'Missing driveFileId.' });
      }
      var finFile = DriveApp.getFileById(finId);
      try {
        var curAccess = finFile.getSharingAccess();
        if (curAccess !== DriveApp.Access.ANYONE_WITH_LINK && curAccess !== DriveApp.Access.ANYONE) {
          finFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        }
      } catch (shareErr) {}

      var finMime = finFile.getMimeType() || String(payload.mimeType || '');
      var finName = finFile.getName();
      var finIsImg = isImageNameOrMime_(finName, finMime);
      var finIsVid = isVideoNameOrMime_(finName, finMime);
      var finSizeBytes = finFile.getSize() || Number(payload.fileSize || 0);
      var finUpdated = finFile.getLastUpdated ? finFile.getLastUpdated() : new Date();
      var finDateStr = Utilities.formatDate(finUpdated, Session.getScriptTimeZone() || 'UTC', 'yyyy-MM-dd');

      return jsonResponse({
        ok: true,
        version: BRIDGE_VERSION,
        action: 'FINALIZE_UPLOAD',
        driveFileId: finId,
        name: finName,
        mimeType: finMime,
        sizeBytes: finSizeBytes,
        size: formatBytes_(finSizeBytes),
        date: finDateStr,
        url: finIsImg
          ? ('https://drive.google.com/thumbnail?id=' + finId + '&sz=w1600')
          : (finIsVid ? ('https://drive.google.com/file/d/' + finId + '/preview') : finFile.getUrl()),
        thumbnailUrl: (finIsImg || finIsVid)
          ? ('https://drive.google.com/thumbnail?id=' + finId + '&sz=' + (finIsImg ? 'w1600' : 'w800'))
          : '',
        previewUrl: 'https://drive.google.com/file/d/' + finId + '/preview',
        driveFileUrl: finFile.getUrl(),
        downloadUrl: 'https://drive.google.com/uc?export=download&id=' + finId
      });
    }

    if (action === 'LIST_ALL_FOLDERS') {
      var rootIndex = getRootFolder_();
      var folderList = [];
      var itAll = rootIndex.getFolders();
      while (itAll.hasNext() && folderList.length < 500) {
        var fld = itAll.next();
        if (fld.isTrashed()) continue;
        folderList.push({ driveFolderId: fld.getId(), folderName: fld.getName(), driveFolderUrl: fld.getUrl() });
      }
      return jsonResponse({ ok: true, version: BRIDGE_VERSION, action: 'LIST_ALL_FOLDERS', rootFolderName: rootIndex.getName(), folderCount: folderList.length, folders: folderList });
    }

    if (action === 'LIST_FILES') {
      var rootForList = getRootFolder_();
      var foundFolder = findExistingProjectFolder_(rootForList, payload);
      if (!foundFolder) {
        return jsonResponse({ ok: true, version: BRIDGE_VERSION, action: 'LIST_FILES', found: false, files: [], message: 'No matching folder found in Google Drive.' });
      }
      var collected = [];
      collectFolderFilesRecursive_(foundFolder, '', 0, collected, 200);
      return jsonResponse({
        ok: true,
        version: BRIDGE_VERSION,
        action: 'LIST_FILES',
        found: true,
        driveFolderId: foundFolder.getId(),
        driveFolderUrl: foundFolder.getUrl(),
        folderName: foundFolder.getName(),
        fileCount: collected.length,
        files: collected
      });
    }

    var rootFolder = getRootFolder_();
    var folderName = sanitizeName_(payload.folderName || payload.address || payload.customerName || payload.projectId || 'Project');
    var projectFolder = findExistingProjectFolder_(rootFolder, payload) || rootFolder.createFolder(folderName);

    var subfolderMap = {};
    for (var i = 0; i < DEFAULT_SUBFOLDERS.length; i++) {
      subfolderMap[DEFAULT_SUBFOLDERS[i]] = findOrCreateSubfolder_(projectFolder, DEFAULT_SUBFOLDERS[i]);
    }

    var photos = Array.isArray(payload.photos) ? payload.photos : [];
    var uploadedFiles = [];
    for (var p = 0; p < photos.length; p++) {
      var item = photos[p];
      if (!item || !item.url || item.url === '#') continue;
      try {
        var targetName = item.folder || payload.folder || 'Photos & Videos';
        var targetFolder = subfolderMap[targetName] || findOrCreateSubfolder_(projectFolder, targetName);
        var resp = UrlFetchApp.fetch(item.url, { muteHttpExceptions: true, followRedirects: true });
        if (resp.getResponseCode() >= 200 && resp.getResponseCode() < 300) {
          var blob = resp.getBlob();
          var safeFile = sanitizeName_(item.name || ('photo_' + (p + 1) + '.jpg'));
          blob.setName(safeFile);
          var created = targetFolder.createFile(blob);
          try { created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (se) {}
          uploadedFiles.push({ id: item.id || '', name: safeFile, folder: targetName, driveFileId: created.getId(), driveFileUrl: created.getUrl() });
        }
      } catch (err) {}
    }

    return jsonResponse({
      ok: true,
      version: BRIDGE_VERSION,
      action: action,
      driveFolderId: projectFolder.getId(),
      driveFolderUrl: projectFolder.getUrl(),
      folderName: projectFolder.getName(),
      uploadedCount: uploadedFiles.length,
      uploadedFiles: uploadedFiles
    });
  } catch (err) {
    return jsonResponse({ ok: false, version: BRIDGE_VERSION, error: String(err && err.message ? err.message : err) });
  }
}

function getHeaderCaseInsensitive_(headersObj, targetName) {
  if (!headersObj) return '';
  var lower = String(targetName || '').toLowerCase();
  for (var k in headersObj) {
    if (Object.prototype.hasOwnProperty.call(headersObj, k) && String(k).toLowerCase() === lower) {
      var val = headersObj[k];
      return Array.isArray(val) ? String(val[0] || '') : String(val || '');
    }
  }
  return '';
}

function isImageNameOrMime_(fileName, mime) {
  var m = String(mime || '').toLowerCase();
  return m.indexOf('image/') === 0 || /\\.(jpe?g|png|webp|gif|bmp|heic|heif|avif|tiff?|dng|cr2|nef|arw)$/i.test(String(fileName || ''));
}

function isVideoNameOrMime_(fileName, mime) {
  var m = String(mime || '').toLowerCase();
  return m.indexOf('video/') === 0 || /\\.(mp4|mov|m4v|webm|avi|mkv|3gp|3g2|wmv|flv|mpeg|mpg|mts|m2ts|ogv)$/i.test(String(fileName || ''));
}

function getRootFolder_() {
  if (ROOT_FOLDER_ID && ROOT_FOLDER_ID.trim() !== '') {
    try { return DriveApp.getFolderById(ROOT_FOLDER_ID.trim()); }
    catch (e) { throw new Error('No se pudo abrir la carpeta ' + ROOT_FOLDER_ID + ' con ' + Session.getEffectiveUser().getEmail()); }
  }
  var it = DriveApp.getFoldersByName(DEFAULT_ROOT_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(DEFAULT_ROOT_FOLDER_NAME);
}

function findExistingProjectFolder_(rootFolder, payload) {
  if (payload && payload.driveFolderId) {
    try { var f = DriveApp.getFolderById(String(payload.driveFolderId).trim()); if (f && !f.isTrashed()) return f; } catch (e) {}
  }
  var raw = [payload && payload.folderName, payload && payload.address, payload && payload.customerName, payload && payload.projectId];
  for (var c = 0; c < raw.length; c++) {
    var cand = raw[c] ? String(raw[c]).trim() : '';
    if (!cand) continue;
    var exact = rootFolder.getFoldersByName(cand);
    if (exact.hasNext()) return exact.next();
  }
  var normAddress = normalizeMatch_(payload && payload.address);
  var normStreet = normalizeMatch_(payload && payload.address ? String(payload.address).split(',')[0] : '');
  var normFolder = normalizeMatch_(payload && payload.folderName);
  var normClient = normalizeMatch_(payload && payload.customerName);
  var normProjectId = normalizeMatch_(payload && payload.projectId);
  var tokens = normStreet ? normStreet.split(' ').filter(function (t) { return t.length > 0; }) : [];
  var streetKey = tokens.length >= 2 ? (tokens[0] + ' ' + tokens[1]) : normStreet;

  var bestFolder = null, bestScore = 0;
  var folders = rootFolder.getFolders();
  while (folders.hasNext()) {
    var fl = folders.next();
    if (fl.isTrashed()) continue;
    var fn = normalizeMatch_(fl.getName());
    if (!fn) continue;
    var score = 0;
    if (normFolder && fn === normFolder) score = 100;
    else if (normAddress && fn === normAddress) score = 98;
    else if (normStreet && normStreet.length >= 5 && (fn === normStreet || fn.indexOf(normStreet) !== -1 || normStreet.indexOf(fn) !== -1)) score = 90;
    else if (normProjectId && normProjectId.length >= 6 && fn.indexOf(normProjectId) !== -1) score = 88;
    else if (streetKey && streetKey.length >= 5 && /^\\d+/.test(streetKey) && fn.indexOf(streetKey) !== -1) score = 82;
    else if (normClient && normClient.length >= 4 && (fn === normClient || fn.indexOf(normClient) !== -1)) score = 75;
    if (score > bestScore) { bestScore = score; bestFolder = fl; }
  }
  return bestScore >= 75 ? bestFolder : null;
}

function collectFolderFilesRecursive_(folder, subPath, depth, outList, maxFiles) {
  if (outList.length >= maxFiles || depth > 2) return;
  var files = folder.getFiles();
  while (files.hasNext() && outList.length < maxFiles) {
    var file = files.next();
    if (file.isTrashed()) continue;
    var mime = file.getMimeType() || '';
    if (mime === 'application/vnd.google-apps.shortcut') continue;
    var fileId = file.getId(), fileName = file.getName();
    var isImg = isImageNameOrMime_(fileName, mime);
    var isVid = isVideoNameOrMime_(fileName, mime);
    try {
      var acc = file.getSharingAccess();
      if (acc !== DriveApp.Access.ANYONE_WITH_LINK && acc !== DriveApp.Access.ANYONE) {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      }
    } catch (se) {}
    var appFolder = mapSubfolderToAppFolder_(subPath, fileName, mime, isImg, isVid);
    var sizeBytes = file.getSize() || 0;
    var updated = file.getLastUpdated ? file.getLastUpdated() : new Date();
    var dateStr = Utilities.formatDate(updated, Session.getScriptTimeZone() || 'UTC', 'yyyy-MM-dd');
    outList.push({
      id: 'gdrive_' + fileId,
      driveFileId: fileId,
      name: fileName,
      folder: appFolder,
      driveSubfolder: subPath || '',
      mimeType: mime,
      sizeBytes: sizeBytes,
      size: formatBytes_(sizeBytes),
      date: dateStr,
      url: isImg
        ? ('https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1600')
        : (isVid ? ('https://drive.google.com/file/d/' + fileId + '/preview') : file.getUrl()),
      thumbnailUrl: (isImg || isVid)
        ? ('https://drive.google.com/thumbnail?id=' + fileId + '&sz=' + (isImg ? 'w1600' : 'w800'))
        : '',
      previewUrl: 'https://drive.google.com/file/d/' + fileId + '/preview',
      driveFileUrl: file.getUrl(),
      downloadUrl: 'https://drive.google.com/uc?export=download&id=' + fileId,
      syncedToDrive: true
    });
  }
  var subs = folder.getFolders();
  while (subs.hasNext() && outList.length < maxFiles) {
    var sub = subs.next();
    if (sub.isTrashed()) continue;
    collectFolderFilesRecursive_(sub, subPath ? (subPath + '/' + sub.getName()) : sub.getName(), depth + 1, outList, maxFiles);
  }
}

function mapSubfolderToAppFolder_(subPath, fileName, mime, isImg, isVid) {
  var sp = String(subPath || '').toLowerCase(), fn = String(fileName || '').toLowerCase();
  if (sp.indexOf('invoice') !== -1 || sp.indexOf('bill') !== -1 || sp.indexOf('receipt') !== -1) return 'Invoices';
  if (sp.indexOf('contract') !== -1 || sp.indexOf('change') !== -1) return 'Contract & CO';
  if (sp.indexOf('proposal') !== -1 || sp.indexOf('quote') !== -1 || sp.indexOf('estimate') !== -1) return 'proposal';
  if (sp.indexOf('photo') !== -1 || sp.indexOf('video') !== -1 || sp.indexOf('pic') !== -1 || sp.indexOf('media') !== -1 || sp.indexOf('site') !== -1) return 'Photos & Videos';
  if (isImg || isVid || (mime && mime.indexOf('video/') === 0)) return 'Photos & Videos';
  if (fn.indexOf('invoice') !== -1) return 'Invoices';
  if (fn.indexOf('contract') !== -1) return 'Contract & CO';
  return 'proposal';
}

function formatBytes_(b) {
  if (!b || b <= 0) return 'Drive File';
  if (b < 1048576) return Math.max(1, Math.round(b / 1024)) + ' KB';
  if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
  return (b / 1048576).toFixed(2) + ' MB';
}

function normalizeMatch_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9\\s]/g, ' ').replace(/\\b(rd|road|st|street|ave|avenue|dr|drive|ln|lane|ct|court|blvd|va|virginia)\\b/g, ' ').replace(/\\s+/g, ' ').trim();
}

function findOrCreateSubfolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function sanitizeName_(s) {
  return String(s || 'file').replace(/[\\\\/:*?"<>|]/g, '-').replace(/\\s+/g, ' ').trim().slice(0, 120) || 'file';
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}`;
