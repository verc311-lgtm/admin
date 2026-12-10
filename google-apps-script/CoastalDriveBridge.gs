/**
 * ============================================================================
 * COASTAL VA — GOOGLE DRIVE DIRECT BRIDGE v2 (2-Way Sync: Upload + Read Files)
 * ============================================================================
 * Reemplaza 100% a Make.com — Gratis ($0/mes), sin límites de operaciones,
 * y sin pedir inicio de sesión de Google en los iPads de tu equipo.
 *
 * Funciones soportadas:
 *  - PING         : Prueba conexión y devuelve la carpeta raíz
 *  - CREATE_LEAD  : Crea carpeta del proyecto + subcarpetas + sube fotos iniciales
 *  - UPLOAD_FILES : Sube fotos/PDFs nuevos al proyecto (sin duplicar carpetas)
 *  - LIST_FILES   : Busca la carpeta existente en Drive y trae TODAS las fotos y PDFs a la app
 *  - DELETE_FILE  : Mueve un archivo a la papelera de Drive
 * ============================================================================
 */

var ROOT_FOLDER_ID = '14Jit1twwQItuKfXmKmm7bOvQU8zAix9p';
var DEFAULT_ROOT_FOLDER_NAME = 'Coastal VA Projects';
var DEFAULT_SUBFOLDERS = ['Photos & Videos', 'proposal', 'Contract & CO', 'Invoices'];

function doGet() {
  return jsonResponse({
    ok: true,
    version: '2.0',
    service: 'Coastal VA Google Drive Bridge (2-Way)',
    folderId: ROOT_FOLDER_ID
  });
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var action = String(payload.action || 'CREATE_LEAD').toUpperCase();

    if (action === 'PING') {
      var root = getRootFolder_();
      return jsonResponse({
        ok: true,
        version: '2.0',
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
      return jsonResponse({ ok: true, action: 'DELETE_FILE', deleted: deleted });
    }

    // ── LIST_ALL_FOLDERS: Fast 1-call index of all existing project folders in Drive ──
    if (action === 'LIST_ALL_FOLDERS') {
      var rootIndex = getRootFolder_();
      var folderList = [];
      var itAll = rootIndex.getFolders();
      while (itAll.hasNext() && folderList.length < 500) {
        var fld = itAll.next();
        if (fld.isTrashed()) continue;
        folderList.push({
          driveFolderId: fld.getId(),
          folderName: fld.getName(),
          driveFolderUrl: fld.getUrl()
        });
      }
      return jsonResponse({
        ok: true,
        version: '2.1',
        action: 'LIST_ALL_FOLDERS',
        rootFolderName: rootIndex.getName(),
        folderCount: folderList.length,
        folders: folderList
      });
    }

    // ── LIST_FILES: Pull existing files & photos from Google Drive into the App ──
    if (action === 'LIST_FILES') {
      var rootForList = getRootFolder_();
      var foundFolder = findExistingProjectFolder_(rootForList, payload);
      if (!foundFolder) {
        return jsonResponse({
          ok: true,
          action: 'LIST_FILES',
          found: false,
          files: [],
          message: 'No matching folder found yet in Google Drive.'
        });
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

    // ── CREATE_LEAD or UPLOAD_FILES / UPLOAD_PHOTOS ──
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
          try { created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (shareErr) {}
          uploadedFiles.push({
            id: item.id || '',
            name: safeFile,
            folder: targetName,
            driveFileId: created.getId(),
            driveFileUrl: created.getUrl()
          });
        }
      } catch (err) {}
    }

    return jsonResponse({
      ok: true,
      action: action,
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
    try {
      return DriveApp.getFolderById(ROOT_FOLDER_ID.trim());
    } catch (e) {
      throw new Error('No se pudo abrir la carpeta ' + ROOT_FOLDER_ID + ' con la cuenta ' + Session.getEffectiveUser().getEmail());
    }
  }
  var it = DriveApp.getFoldersByName(DEFAULT_ROOT_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(DEFAULT_ROOT_FOLDER_NAME);
}

/**
 * Smart fuzzy folder lookup so existing folders created manually or via Make.com
 * match by Drive ID, exact name, street address, client name, or project ID.
 */
function findExistingProjectFolder_(rootFolder, payload) {
  // 1. Direct Drive Folder ID
  if (payload && payload.driveFolderId) {
    try {
      var byId = DriveApp.getFolderById(String(payload.driveFolderId).trim());
      if (byId && !byId.isTrashed()) return byId;
    } catch (e) {}
  }

  // 2. Exact name candidates
  var rawCandidates = [
    payload && payload.folderName,
    payload && payload.address,
    payload && payload.customerName,
    (payload && payload.projectId && payload.customerName) ? (payload.projectId + ' - ' + payload.customerName) : '',
    payload && payload.projectId
  ];
  for (var c = 0; c < rawCandidates.length; c++) {
    var cand = rawCandidates[c] ? String(rawCandidates[c]).trim() : '';
    if (!cand) continue;
    var exact = rootFolder.getFoldersByName(cand);
    if (exact.hasNext()) return exact.next();
  }

  // 3. Normalized fuzzy search across folders inside ROOT_FOLDER_ID
  var normAddress = normalizeMatch_(payload && payload.address);
  var normStreet = normalizeMatch_(payload && payload.address ? String(payload.address).split(',')[0] : '');
  var normFolder = normalizeMatch_(payload && payload.folderName);
  var normClient = normalizeMatch_(payload && payload.customerName);
  var normProjectId = normalizeMatch_(payload && payload.projectId);

  // Extract street number + first street word (e.g. "12548 ward")
  var streetTokens = normStreet ? normStreet.split(' ').filter(function (t) { return t.length > 0; }) : [];
  var streetKey = streetTokens.length >= 2 ? (streetTokens[0] + ' ' + streetTokens[1]) : normStreet;

  var bestFolder = null;
  var bestScore = 0;

  var folders = rootFolder.getFolders();
  while (folders.hasNext()) {
    var f = folders.next();
    if (f.isTrashed()) continue;
    var fn = normalizeMatch_(f.getName());
    if (!fn) continue;

    var score = 0;
    if (normFolder && fn === normFolder) score = 100;
    else if (normAddress && fn === normAddress) score = 98;
    else if (normStreet && normStreet.length >= 5 && (fn === normStreet || fn.indexOf(normStreet) !== -1 || normStreet.indexOf(fn) !== -1)) score = 90;
    else if (normProjectId && normProjectId.length >= 6 && fn.indexOf(normProjectId) !== -1) score = 88;
    else if (streetKey && streetKey.length >= 5 && /^\d+/.test(streetKey) && fn.indexOf(streetKey) !== -1) score = 82;
    else if (normClient && normClient.length >= 4 && (fn === normClient || fn.indexOf(normClient) !== -1)) score = 75;

    if (score > bestScore) {
      bestScore = score;
      bestFolder = f;
    }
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
    // Skip Google Workspace shortcuts
    if (mime === 'application/vnd.google-apps.shortcut') continue;

    var fileId = file.getId();
    var fileName = file.getName();
    var isImg = mime.indexOf('image/') === 0 || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(fileName);

    // Ensure viewable link so iPad/browser can render crisp image thumbnails without Google login!
    try {
      var access = file.getSharingAccess();
      if (access !== DriveApp.Access.ANYONE_WITH_LINK && access !== DriveApp.Access.ANYONE) {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      }
    } catch (shareErr) {}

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
      sizeBytes: sizeBytes,
      size: formatBytes_(sizeBytes),
      date: dateStr,
      url: isImg ? ('https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1600') : file.getUrl(),
      driveFileUrl: file.getUrl(),
      downloadUrl: 'https://drive.google.com/uc?export=download&id=' + fileId,
      syncedToDrive: true
    });
  }

  var subs = folder.getFolders();
  while (subs.hasNext() && outList.length < maxFiles) {
    var sub = subs.next();
    if (sub.isTrashed()) continue;
    var nextPath = subPath ? (subPath + '/' + sub.getName()) : sub.getName();
    collectFolderFilesRecursive_(sub, nextPath, depth + 1, outList, maxFiles);
  }
}

function mapSubfolderToAppFolder_(subPath, fileName, mime, isImg) {
  var sp = String(subPath || '').toLowerCase();
  var fn = String(fileName || '').toLowerCase();

  if (sp.indexOf('invoice') !== -1 || sp.indexOf('bill') !== -1 || sp.indexOf('receipt') !== -1) return 'Invoices';
  if (sp.indexOf('contract') !== -1 || sp.indexOf('change') !== -1 || sp.indexOf('co') === 0) return 'Contract & CO';
  if (sp.indexOf('proposal') !== -1 || sp.indexOf('quote') !== -1 || sp.indexOf('estimate') !== -1) return 'proposal';
  if (sp.indexOf('photo') !== -1 || sp.indexOf('video') !== -1 || sp.indexOf('pic') !== -1 || sp.indexOf('media') !== -1 || sp.indexOf('site') !== -1) return 'Photos & Videos';

  if (isImg || (mime && mime.indexOf('video/') === 0)) return 'Photos & Videos';
  if (fn.indexOf('invoice') !== -1 || fn.indexOf('cva-1') !== -1) return 'Invoices';
  if (fn.indexOf('contract') !== -1 || fn.indexOf('change order') !== -1) return 'Contract & CO';
  return 'proposal';
}

function formatBytes_(bytes) {
  if (!bytes || bytes <= 0) return 'Drive File';
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function normalizeMatch_(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(rd|road|st|street|ave|avenue|dr|drive|ln|lane|ct|court|blvd|va|virginia)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findOrCreateSubfolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function sanitizeName_(s) {
  return String(s || 'file').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || 'file';
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
