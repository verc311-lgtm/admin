import { ProjectFileFolder, ProjectFileItem } from './mediaStorage';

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

export interface DriveBridgeListedFile {
    id: string;
    driveFileId: string;
    name: string;
    folder: ProjectFileFolder;
    driveSubfolder?: string;
    mimeType?: string;
    size: string;
    date: string;
    url: string;
    driveFileUrl: string;
    downloadUrl?: string;
    syncedToDrive: boolean;
}

export interface DriveBridgeResponse {
    ok: boolean;
    version?: string;
    found?: boolean;
    message?: string;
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
    fileCount?: number;
    files?: DriveBridgeListedFile[];
    folderCount?: number;
    folders?: { driveFolderId: string; folderName: string; driveFolderUrl: string }[];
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
                version: parsed.version,
                found: parsed.found,
                message: parsed.message,
                driveFolderId: parsed.driveFolderId || extractDriveFolderId(parsed.driveFolderUrl || parsed.folderUrl || parsed.webViewLink),
                driveFolderUrl: parsed.driveFolderUrl || parsed.folderUrl || parsed.webViewLink,
                folderName: parsed.folderName,
                rootFolderName: parsed.rootFolderName,
                rootFolderUrl: parsed.rootFolderUrl,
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
 * Pulls all existing files & photos from the matching Google Drive project folder.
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
            ...(match ? { driveFileId: match.driveFileId, driveFileUrl: match.driveFileUrl } : {})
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
            // Keep existing item (prefer faster Supabase CDN url if it has storagePath, otherwise refresh Drive url)
            const idx = merged.findIndex(m => m.driveFileId === df.driveFileId);
            if (idx !== -1 && !merged[idx].storagePath) {
                merged[idx] = {
                    ...merged[idx],
                    url: df.url,
                    driveFileUrl: df.driveFileUrl,
                    syncedToDrive: true
                };
            }
            continue;
        }

        if (existingByNameKey.has(nameKey)) {
            // Link driveFileId onto existing app item without duplicating
            const idx = merged.findIndex(m => `${(m.folder || '').toLowerCase()}::${(m.name || '').trim().toLowerCase()}` === nameKey);
            if (idx !== -1 && !merged[idx].driveFileId) {
                merged[idx] = {
                    ...merged[idx],
                    driveFileId: df.driveFileId,
                    driveFileUrl: df.driveFileUrl,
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
            date: df.date || new Date().toISOString().split('T')[0],
            syncedToDrive: true,
            driveFileId: df.driveFileId,
            driveFileUrl: df.driveFileUrl
        });
        existingByDriveId.add(df.driveFileId);
        existingByNameKey.add(nameKey);
        addedCount++;
    }

    return { merged, addedCount };
}

/**
 * Ready-to-copy Google Apps Script v2 source (supports 2-way sync: Upload + Read existing Drive files!)
 */
export const GOOGLE_APPS_SCRIPT_SOURCE = `// COASTAL VA — GOOGLE DRIVE DIRECT BRIDGE v2 (2-Way Sync: Sube y Lee Archivos de Drive)
var ROOT_FOLDER_ID = '14Jit1twwQItuKfXmKmm7bOvQU8zAix9p';
var DEFAULT_ROOT_FOLDER_NAME = 'Coastal VA Projects';
var DEFAULT_SUBFOLDERS = ['Photos & Videos', 'proposal', 'Contract & CO', 'Invoices'];

function doGet() {
  return jsonResponse({ ok: true, version: '2.0', service: 'Coastal VA Google Drive Bridge (2-Way)', folderId: ROOT_FOLDER_ID });
}

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    var action = String(payload.action || 'CREATE_LEAD').toUpperCase();

    if (action === 'PING') {
      var root = getRootFolder_();
      return jsonResponse({ ok: true, version: '2.0', rootFolderId: root.getId(), rootFolderName: root.getName(), rootFolderUrl: root.getUrl() });
    }

    if (action === 'DELETE_FILE') {
      var deleted = false;
      if (payload.driveFileId) {
        try { DriveApp.getFileById(payload.driveFileId).setTrashed(true); deleted = true; } catch (err) {}
      }
      return jsonResponse({ ok: true, deleted: deleted });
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
      return jsonResponse({ ok: true, version: '2.1', action: 'LIST_ALL_FOLDERS', rootFolderName: rootIndex.getName(), folderCount: folderList.length, folders: folderList });
    }

    if (action === 'LIST_FILES') {
      var rootForList = getRootFolder_();
      var foundFolder = findExistingProjectFolder_(rootForList, payload);
      if (!foundFolder) {
        return jsonResponse({ ok: true, action: 'LIST_FILES', found: false, files: [], message: 'No matching folder found in Google Drive.' });
      }
      var collected = [];
      collectFolderFilesRecursive_(foundFolder, '', 0, collected, 150);
      return jsonResponse({
        ok: true,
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
      driveFolderId: projectFolder.getId(),
      driveFolderUrl: projectFolder.getUrl(),
      folderName: projectFolder.getName(),
      uploadedCount: uploadedFiles.length,
      uploadedFiles: uploadedFiles
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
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
    var isImg = mime.indexOf('image/') === 0 || /\\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(fileName);
    try {
      var acc = file.getSharingAccess();
      if (acc !== DriveApp.Access.ANYONE_WITH_LINK && acc !== DriveApp.Access.ANYONE) {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      }
    } catch (se) {}
    var appFolder = mapSubfolderToAppFolder_(subPath, fileName, mime, isImg);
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
      size: formatBytes_(sizeBytes),
      date: dateStr,
      url: isImg ? ('https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1600') : file.getUrl(),
      driveFileUrl: file.getUrl(),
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

function mapSubfolderToAppFolder_(subPath, fileName, mime, isImg) {
  var sp = String(subPath || '').toLowerCase(), fn = String(fileName || '').toLowerCase();
  if (sp.indexOf('invoice') !== -1 || sp.indexOf('bill') !== -1 || sp.indexOf('receipt') !== -1) return 'Invoices';
  if (sp.indexOf('contract') !== -1 || sp.indexOf('change') !== -1) return 'Contract & CO';
  if (sp.indexOf('proposal') !== -1 || sp.indexOf('quote') !== -1 || sp.indexOf('estimate') !== -1) return 'proposal';
  if (sp.indexOf('photo') !== -1 || sp.indexOf('video') !== -1 || sp.indexOf('pic') !== -1 || sp.indexOf('site') !== -1) return 'Photos & Videos';
  if (isImg || (mime && mime.indexOf('video/') === 0)) return 'Photos & Videos';
  if (fn.indexOf('invoice') !== -1) return 'Invoices';
  if (fn.indexOf('contract') !== -1) return 'Contract & CO';
  return 'proposal';
}

function formatBytes_(b) {
  if (!b || b <= 0) return 'Drive File';
  return b < 1048576 ? (Math.max(1, Math.round(b / 1024)) + ' KB') : ((b / 1048576).toFixed(2) + ' MB');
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
