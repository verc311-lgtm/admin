import { ProjectFileItem } from './mediaStorage';

export const DEFAULT_GOOGLE_DRIVE_BRIDGE_URL =
    'https://script.google.com/macros/s/AKfycby4bt3bE9Pt7gIHIbzIgYkXEecOHmFFw7W2T652UUMkgawkEK5J_WSpzLL95TbBsOQm/exec';

export interface DriveBridgeFilePayload {
    id?: string;
    index?: number;
    name: string;
    url: string;
    folder: string;
    size?: string;
    mimeType?: string;
}

export interface DriveBridgeResponse {
    ok: boolean;
    driveFolderId?: string;
    driveFolderUrl?: string;
    folderName?: string;
    rootFolderName?: string;
    rootFolderUrl?: string;
    uploadedCount?: number;
    uploadedFiles?: {
        id?: string;
        name: string;
        folder: string;
        driveFileId: string;
        driveFileUrl: string;
    }[];
    error?: string;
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
                driveFolderId: parsed.driveFolderId || extractDriveFolderId(parsed.driveFolderUrl || parsed.folderUrl || parsed.webViewLink),
                driveFolderUrl: parsed.driveFolderUrl || parsed.folderUrl || parsed.webViewLink,
                folderName: parsed.folderName,
                rootFolderName: parsed.rootFolderName,
                rootFolderUrl: parsed.rootFolderUrl,
                uploadedCount: parsed.uploadedCount,
                uploadedFiles: parsed.uploadedFiles,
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
        if (u.name) uploadedByName.set(u.name, { driveFileId: u.driveFileId, driveFileUrl: u.driveFileUrl });
    });

    const targetIds = new Set(uploadedItems.map(i => i.id));
    return files.map((f) => {
        if (!targetIds.has(f.id)) return f;
        const match = uploadedById.get(f.id) || uploadedByName.get(f.name);
        return {
            ...f,
            syncedToDrive: true,
            ...(match ? { driveFileId: match.driveFileId, driveFileUrl: match.driveFileUrl } : {})
        };
    });
}

/**
 * Ready-to-copy Google Apps Script source so the user can copy it with 1 click right inside Settings.
 */
export const GOOGLE_APPS_SCRIPT_SOURCE = `// COASTAL VA — GOOGLE DRIVE DIRECT BRIDGE (Gratis, sin Make.com)
// Opcional: pega el ID de tu carpeta raíz de Google Drive (lo que va después de /folders/ en la URL).
// Si lo dejas vacío "", se creará/usará automáticamente "Coastal VA Projects" en tu Drive.
var ROOT_FOLDER_ID = '14Jit1twwQItuKfXmKmm7bOvQU8zAix9p';
var DEFAULT_ROOT_FOLDER_NAME = 'Coastal VA Projects';
var DEFAULT_SUBFOLDERS = ['Photos & Videos', 'proposal', 'Contract & CO', 'Invoices'];

function doGet() {
  return jsonResponse({ ok: true, service: 'Coastal VA Google Drive Bridge' });
}

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    var action = String(payload.action || 'CREATE_LEAD').toUpperCase();

    if (action === 'PING') {
      var root = getRootFolder_();
      return jsonResponse({ ok: true, rootFolderId: root.getId(), rootFolderName: root.getName(), rootFolderUrl: root.getUrl() });
    }

    if (action === 'DELETE_FILE') {
      var deleted = false;
      if (payload.driveFileId) {
        try { DriveApp.getFileById(payload.driveFileId).setTrashed(true); deleted = true; } catch (err) {}
      }
      return jsonResponse({ ok: true, deleted: deleted });
    }

    var rootFolder = getRootFolder_();
    var folderName = sanitizeName_(payload.folderName || payload.address || payload.customerName || payload.projectId || 'Project');
    var projectFolder = findOrCreateProjectFolder_(rootFolder, payload.driveFolderId, folderName);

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
          uploadedFiles.push({ id: item.id || '', name: safeFile, folder: targetName, driveFileId: created.getId(), driveFileUrl: created.getUrl() });
        }
      } catch (err) {}
    }

    return jsonResponse({
      ok: true,
      driveFolderId: projectFolder.getId(),
      driveFolderUrl: projectFolder.getUrl(),
      folderName: projectFolder.getName(),
      uploadedCount: uploadedFiles.length,
      uploadedFiles: uploadedFiles
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function getRootFolder_() {
  if (ROOT_FOLDER_ID && ROOT_FOLDER_ID.trim() !== '') return DriveApp.getFolderById(ROOT_FOLDER_ID.trim());
  var it = DriveApp.getFoldersByName(DEFAULT_ROOT_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(DEFAULT_ROOT_FOLDER_NAME);
}

function findOrCreateProjectFolder_(root, existingId, name) {
  if (existingId) {
    try { var f = DriveApp.getFolderById(String(existingId).trim()); if (f && !f.isTrashed()) return f; } catch (e) {}
  }
  var it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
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
