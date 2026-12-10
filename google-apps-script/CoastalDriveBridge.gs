/**
 * ============================================================================
 * COASTAL VA — GOOGLE DRIVE DIRECT BRIDGE (Google Apps Script)
 * ============================================================================
 * Reemplaza 100% a Make.com — Gratis ($0/mes), sin límites de operaciones,
 * y sin pedir inicio de sesión de Google en los iPads de tu equipo.
 *
 * INSTALACIÓN EN 2 MINUTOS:
 * 1. Abre https://script.google.com (con la cuenta de Google donde está tu Drive)
 * 2. Haz clic en "New project" (Proyecto nuevo) y ponle de nombre: Coastal VA Drive Bridge
 * 3. Borra todo el código que aparece y pega TODO este archivo.
 * 4. (Opcional) Pega abajo el ID de tu carpeta raíz de proyectos en ROOT_FOLDER_ID.
 *    - Cómo sacar el ID: abre tu carpeta en Google Drive y copia lo que va después de /folders/
 *    - Si lo dejas vacío (""), el script creará/usará automáticamente "Coastal VA Projects" en tu Drive.
 * 5. Haz clic en "Deploy" -> "New deployment"
 *    - Tipo: "Web app"
 *    - Execute as: "Me" (Yo)
 *    - Who has access: "Anyone" (Cualquier persona)
 * 6. Autoriza los permisos de Google Drive cuando te lo pida.
 * 7. Copia la "Web app URL" (termina en /exec) y pégala en la app en:
 *    Schedule -> ⚙️ Google Drive Settings -> Direct Google Drive URL
 * ============================================================================
 */

// OPCIONAL: Pega aquí el ID de tu carpeta raíz en Google Drive (lo que va después de /folders/ en la URL)
// Ejemplo: var ROOT_FOLDER_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz';
var ROOT_FOLDER_ID = '14Jit1twwQItuKfXmKmm7bOvQU8zAix9p';

// Nombre automático si ROOT_FOLDER_ID está vacío:
var DEFAULT_ROOT_FOLDER_NAME = 'Coastal VA Projects';

// Subcarpetas estándar creadas para cada proyecto:
var DEFAULT_SUBFOLDERS = ['Photos & Videos', 'proposal', 'Contract & CO', 'Invoices'];

function doGet(e) {
  return jsonResponse({
    ok: true,
    service: 'Coastal VA Google Drive Bridge',
    status: 'ready',
    timestamp: new Date().toISOString()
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
        action: 'PING',
        rootFolderId: root.getId(),
        rootFolderName: root.getName(),
        rootFolderUrl: root.getUrl()
      });
    }

    if (action === 'DELETE_FILE') {
      var deleted = false;
      if (payload.driveFileId) {
        try {
          DriveApp.getFileById(payload.driveFileId).setTrashed(true);
          deleted = true;
        } catch (err) {
          deleted = false;
        }
      }
      return jsonResponse({ ok: true, action: 'DELETE_FILE', deleted: deleted });
    }

    // CREATE_LEAD or UPLOAD_FILES / UPLOAD_PHOTOS
    var rootFolder = getRootFolder_();
    var folderName = sanitizeFolderName_(payload.folderName || payload.address || payload.customerName || payload.projectId || 'Unnamed Project');
    var projectFolder = findOrCreateProjectFolder_(rootFolder, payload.driveFolderId, folderName);

    // Ensure all standard subfolders exist
    var subfolderMap = {};
    for (var i = 0; i < DEFAULT_SUBFOLDERS.length; i++) {
      var sfName = DEFAULT_SUBFOLDERS[i];
      subfolderMap[sfName] = findOrCreateSubfolder_(projectFolder, sfName);
    }

    // Upload any attached photos / files from their Supabase Storage CDN URLs
    var photos = Array.isArray(payload.photos) ? payload.photos : [];
    var uploadedFiles = [];
    var errors = [];

    for (var p = 0; p < photos.length; p++) {
      var item = photos[p];
      if (!item || !item.url || item.url === '#') continue;

      try {
        var targetFolderName = item.folder || payload.folder || 'Photos & Videos';
        var targetFolder = subfolderMap[targetFolderName] || findOrCreateSubfolder_(projectFolder, targetFolderName);

        var resp = UrlFetchApp.fetch(item.url, {
          muteHttpExceptions: true,
          followRedirects: true
        });
        var code = resp.getResponseCode();
        if (code >= 200 && code < 300) {
          var blob = resp.getBlob();
          var safeFileName = sanitizeFileName_(item.name || ('photo_' + (p + 1) + '.jpg'));
          blob.setName(safeFileName);
          var createdFile = targetFolder.createFile(blob);
          uploadedFiles.push({
            id: item.id || '',
            name: safeFileName,
            folder: targetFolderName,
            driveFileId: createdFile.getId(),
            driveFileUrl: createdFile.getUrl()
          });
        } else {
          errors.push({ name: item.name || '', error: 'HTTP ' + code });
        }
      } catch (fileErr) {
        errors.push({ name: item.name || '', error: String(fileErr) });
      }
    }

    return jsonResponse({
      ok: true,
      action: action,
      driveFolderId: projectFolder.getId(),
      driveFolderUrl: projectFolder.getUrl(),
      folderName: projectFolder.getName(),
      uploadedCount: uploadedFiles.length,
      uploadedFiles: uploadedFiles,
      errors: errors
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: String(err && err.message ? err.message : err)
    });
  }
}

function getRootFolder_() {
  if (ROOT_FOLDER_ID && ROOT_FOLDER_ID.trim() !== '') {
    return DriveApp.getFolderById(ROOT_FOLDER_ID.trim());
  }
  var iter = DriveApp.getFoldersByName(DEFAULT_ROOT_FOLDER_NAME);
  if (iter.hasNext()) {
    return iter.next();
  }
  return DriveApp.createFolder(DEFAULT_ROOT_FOLDER_NAME);
}

function findOrCreateProjectFolder_(rootFolder, existingFolderId, folderName) {
  if (existingFolderId && String(existingFolderId).trim() !== '') {
    try {
      var existing = DriveApp.getFolderById(String(existingFolderId).trim());
      if (existing && !existing.isTrashed()) {
        return existing;
      }
    } catch (e) {
      // Fallback to search by name
    }
  }

  var matches = rootFolder.getFoldersByName(folderName);
  if (matches.hasNext()) {
    return matches.next();
  }
  return rootFolder.createFolder(folderName);
}

function findOrCreateSubfolder_(parentFolder, name) {
  var matches = parentFolder.getFoldersByName(name);
  if (matches.hasNext()) {
    return matches.next();
  }
  return parentFolder.createFolder(name);
}

function sanitizeFolderName_(name) {
  return String(name || 'Project')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'Project';
}

function sanitizeFileName_(name) {
  return String(name || 'file.jpg')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim()
    .slice(0, 120) || 'file.jpg';
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
