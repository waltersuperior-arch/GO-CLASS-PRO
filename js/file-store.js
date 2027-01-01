(function (global) {
  'use strict';

  // Almacenamiento híbrido de archivos (IndexedDB local + sincronización en la nube Supabase Storage) + límite 5 MB + visor Word (.docx)
  const DB_NAME = 'goclass_files_v06';
  const STORE_NAME = 'blobs';
  const CLOUD_BUCKET = 'goclass-files';
  const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB máximo por archivo

  function sanitizeSegment(value) {
    return String(value || '').trim().replace(/[^a-zA-Z0-9._-]/g, '_') || 'default';
  }

  function getCloudConfig(opts = {}) {
    try {
      const db = global.GoClassDB;
      const url = String(db?.meta?.supabaseUrl || '').trim().replace(/\/+$/, '');
      const anonKey = String(db?.meta?.supabaseAnonKey || '').trim();
      if (!url || !anonKey) return null;
      let authToken = '';
      try {
        authToken = localStorage.getItem('goclass_supabase_access_token_v1') || '';
      } catch (_) {}
      const tenantId = opts.tenantId || db?.state?.tenantId || db?.meta?.activeTenantId || 'colegio-principal';
      return { url, anonKey, authToken, tenantId };
    } catch (_) {
      return null;
    }
  }

  function buildObjectPath(cfg, id) {
    return `${sanitizeSegment(cfg.tenantId)}/${sanitizeSegment(id)}`;
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function putLocalBlob(id, blob) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, id);
      tx.oncomplete = () => resolve(id);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getLocalBlob(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteLocalBlob(id) {
    try {
      const db = await openDb();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {}
  }

  async function saveBlob(id, file, opts = {}) {
    if (!file) throw new Error('Selecciona un archivo.');
    if (file.size > MAX_FILE_BYTES) {
      throw new Error('El archivo supera el límite de 5 MB. Sube un archivo más liviano o pega su enlace de Google Drive.');
    }
    await putLocalBlob(id, file);

    let cloudSynced = false;
    if (!global.__goClassTesterMode && !global.__goClassDemoMode && global.GoClassDB?.ensureFreshAuthToken) {
      await global.GoClassDB.ensureFreshAuthToken().catch(() => false);
    }
    const cfg = (global.__goClassTesterMode || global.__goClassDemoMode) ? null : getCloudConfig(opts);
    if (cfg && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      const objectPath = buildObjectPath(cfg, id);
      const doUpload = (token) => fetch(`${cfg.url}/storage/v1/object/${CLOUD_BUCKET}/${objectPath}`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${token || cfg.anonKey}`,
          'x-upsert': 'true',
          'Content-Type': file.type || 'application/octet-stream'
        },
        body: file
      });
      try {
        let res = await doUpload(cfg.authToken);
        if ((res.status === 401 || res.status === 403) && global.GoClassDB?.ensureFreshAuthToken) {
          const refreshed = await global.GoClassDB.ensureFreshAuthToken(true).catch(() => false);
          if (refreshed) {
            const freshCfg = getCloudConfig(opts);
            res = await doUpload(freshCfg?.authToken || cfg.authToken);
          }
        }
        if (res.ok) {
          cloudSynced = true;
        } else {
          console.warn('GoClassFiles: cloud upload failed', res.status);
        }
      } catch (err) {
        console.warn('GoClassFiles: cloud upload error', err);
      }
    }
    return { id, cloudSynced };
  }

  async function getBlob(id, opts = {}) {
    try {
      const local = await getLocalBlob(id);
      if (local) return local;
    } catch (_) {}

    const cfg = getCloudConfig(opts);
    if (cfg && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      const objectPath = buildObjectPath(cfg, id);
      try {
        let res = await fetch(`${cfg.url}/storage/v1/object/public/${CLOUD_BUCKET}/${objectPath}`);
        if (!res.ok && cfg.authToken) {
          res = await fetch(`${cfg.url}/storage/v1/object/authenticated/${CLOUD_BUCKET}/${objectPath}`, {
            headers: {
              apikey: cfg.anonKey,
              Authorization: `Bearer ${cfg.authToken}`
            }
          });
        }
        if (res.ok) {
          const blob = await res.blob();
          putLocalBlob(id, blob).catch(() => {});
          return blob;
        }
      } catch (err) {
        console.warn('GoClassFiles: cloud download error', err);
      }
    }
    return null;
  }

  async function deleteBlob(id, opts = {}) {
    await deleteLocalBlob(id);
    if (global.__goClassTesterMode || global.__goClassDemoMode) return;
    const cfg = getCloudConfig(opts);
    if (cfg && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      const objectPath = buildObjectPath(cfg, id);
      try {
        await fetch(`${cfg.url}/storage/v1/object/${CLOUD_BUCKET}/${objectPath}`, {
          method: 'DELETE',
          headers: {
            apikey: cfg.anonKey,
            Authorization: `Bearer ${cfg.authToken || cfg.anonKey}`
          }
        });
      } catch (_) {}
    }
  }

  // Convierte enlaces de Google Drive / Docs a modo vista previa embebible
  function toEmbedUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    const driveFile = raw.match(/drive\.google\.com\/file\/d\/([^/]+)/i);
    if (driveFile) return `https://drive.google.com/file/d/${driveFile[1]}/preview`;
    const docsFile = raw.match(/docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([^/]+)/i);
    if (docsFile) return `https://docs.google.com/${docsFile[1]}/d/${docsFile[2]}/preview`;
    return raw;
  }

  // Lector puro de Word (.docx) en el navegador usando DecompressionStream (sin librerías externas)
  async function extractDocxHtml(blob) {
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);

    // Buscar End of Central Directory (PK\x05\x06)
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd === -1) throw new Error('Archivo Word inválido.');

    const cdSize = view.getUint32(eocd + 12, true);
    const cdOffset = view.getUint32(eocd + 16, true);
    const dec = new TextDecoder('utf-8');

    let pos = cdOffset;
    let xmlBytes = null;
    while (pos < cdOffset + cdSize) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      const compMethod = view.getUint16(pos + 10, true);
      const compSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOffset = view.getUint32(pos + 42, true);
      const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));

      if (name === 'word/document.xml') {
        const lNameLen = view.getUint16(localOffset + 26, true);
        const lExtraLen = view.getUint16(localOffset + 28, true);
        const dataStart = localOffset + 30 + lNameLen + lExtraLen;
        const compressed = bytes.subarray(dataStart, dataStart + compSize);
        if (compMethod === 0) {
          xmlBytes = compressed;
        } else if (compMethod === 8 && typeof DecompressionStream !== 'undefined') {
          const ds = new DecompressionStream('deflate-raw');
          const writer = ds.writable.getWriter();
          writer.write(compressed);
          writer.close();
          const outBuf = await new Response(ds.readable).arrayBuffer();
          xmlBytes = new Uint8Array(outBuf);
        }
        break;
      }
      pos += 46 + nameLen + extraLen + commentLen;
    }

    if (!xmlBytes) throw new Error('No se pudo leer el contenido del documento Word.');
    const xmlText = dec.decode(xmlBytes);
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const paragraphs = Array.from(doc.getElementsByTagName('w:p'));
    const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const htmlParts = [];
    for (const p of paragraphs) {
      const texts = Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent || '').join('');
      const clean = texts.trim();
      if (!clean) continue;
      const pStyle = p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') || '';
      const isHeading = /Heading|T[ií]tulo/i.test(pStyle);
      const isBold = Boolean(p.getElementsByTagName('w:b').length);
      if (isHeading) {
        htmlParts.push(`<h4 style="margin:0.85rem 0 0.35rem;color:#1e293b;">${esc(clean)}</h4>`);
      } else {
        htmlParts.push(`<p style="margin:0 0 0.5rem;line-height:1.55;${isBold ? 'font-weight:700;' : ''}">${esc(clean)}</p>`);
      }
    }

    return htmlParts.length
      ? htmlParts.join('')
      : '<p style="color:#64748b;">El documento no contiene texto visible.</p>';
  }

  // Extrae bloques estructurados (título / párrafo) desde un .docx
  async function extractDocxBlocks(blob) {
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd === -1) throw new Error('Archivo Word inválido.');
    const cdSize = view.getUint32(eocd + 12, true);
    const cdOffset = view.getUint32(eocd + 16, true);
    const dec = new TextDecoder('utf-8');
    let pos = cdOffset;
    let xmlBytes = null;
    while (pos < cdOffset + cdSize) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      const compMethod = view.getUint16(pos + 10, true);
      const compSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOffset = view.getUint32(pos + 42, true);
      const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      if (name === 'word/document.xml') {
        const lNameLen = view.getUint16(localOffset + 26, true);
        const lExtraLen = view.getUint16(localOffset + 28, true);
        const dataStart = localOffset + 30 + lNameLen + lExtraLen;
        const compressed = bytes.subarray(dataStart, dataStart + compSize);
        if (compMethod === 0) xmlBytes = compressed;
        else if (compMethod === 8 && typeof DecompressionStream !== 'undefined') {
          const ds = new DecompressionStream('deflate-raw');
          const writer = ds.writable.getWriter();
          writer.write(compressed);
          writer.close();
          xmlBytes = new Uint8Array(await new Response(ds.readable).arrayBuffer());
        }
        break;
      }
      pos += 46 + nameLen + extraLen + commentLen;
    }
    if (!xmlBytes) throw new Error('No se pudo leer el archivo Word.');
    const doc = new DOMParser().parseFromString(dec.decode(xmlBytes), 'application/xml');
    const blocks = [];
    for (const p of Array.from(doc.getElementsByTagName('w:p'))) {
      const text = Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent || '').join('').trim();
      if (!text) continue;
      const pStyle = p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') || '';
      const isHeading = /Heading|T[ií]tulo/i.test(pStyle);
      const isBold = isHeading || Boolean(p.getElementsByTagName('w:b').length);
      blocks.push({ text, isHeading, isBold });
    }
    return blocks.length ? blocks : [{ text: 'Documento sin texto visible.', isHeading: false, isBold: false }];
  }

  // Convierte texto UTF-8 a bytes WinAnsiEncoding (soporta tildes y ñ en PDF)
  function pdfEncodeWinAnsi(str) {
    let out = '';
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code === 0x28 || code === 0x29 || code === 0x5c) {
        out += '\\' + str[i];
      } else if (code >= 32 && code <= 126) {
        out += str[i];
      } else if (code >= 160 && code <= 255) {
        out += '\\' + code.toString(8).padStart(3, '0');
      } else if (code === 0x2013 || code === 0x2014) {
        out += '-';
      } else if (code === 0x201c || code === 0x201d) {
        out += '"';
      } else if (code === 0x2018 || code === 0x2019) {
        out += "'";
      } else if (code === 0x2022) {
        out += '-';
      } else {
        out += ' ';
      }
    }
    return out;
  }

  function wrapLine(text, maxChars) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= maxChars) cur += ' ' + w;
      else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }

  // Convierte automáticamente un Word (.docx) en un archivo PDF multipágina tamaño Carta (100% en navegador)
  async function convertDocxToPdfBlob(docxFile, docTitle = '') {
    const blocks = await extractDocxBlocks(docxFile);
    const pages = [];
    let currentOps = [];
    let y = 735;

    const pushPage = () => {
      pages.push(currentOps.join('\n'));
      currentOps = [];
      y = 735;
    };

    if (docTitle) {
      currentOps.push(`BT /F2 15 Tf 54 ${y} Td (${pdfEncodeWinAnsi(docTitle)}) Tj ET`);
      y -= 24;
    }

    for (const blk of blocks) {
      const font = blk.isBold ? '/F2' : '/F1';
      const size = blk.isHeading ? 13 : 10.5;
      const lineH = blk.isHeading ? 18 : 14.5;
      const maxChars = blk.isHeading ? 68 : 86;
      const lines = wrapLine(blk.text, maxChars);

      if (y - lines.length * lineH < 56) {
        pushPage();
      }
      for (const ln of lines) {
        if (y < 56) pushPage();
        currentOps.push(`BT ${font} ${size} Tf 54 ${y.toFixed(1)} Td (${pdfEncodeWinAnsi(ln)}) Tj ET`);
        y -= lineH;
      }
      y -= blk.isHeading ? 5 : 6;
    }
    if (currentOps.length || pages.length === 0) pushPage();

    // Armar estructura PDF 1.4 válida con fuentes Helvetica + Helvetica-Bold (WinAnsiEncoding)
    const objects = [];
    const addObj = (body) => { objects.push(body); return objects.length; };

    const f1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const pageIds = [];
    const pagesParentId = objects.length + pages.length * 2 + 1;

    for (let pi = 0; pi < pages.length; pi++) {
      const footer = `BT /F1 8.5 Tf 515 28 Td (Pag. ${pi + 1}/${pages.length}) Tj ET`;
      const streamData = `${pages[pi]}\n${footer}`;
      const contentId = addObj(`<< /Length ${streamData.length} >>\nstream\n${streamData}\nendstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesParentId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }

    const pagesId = addObj(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
    const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let i = 0; i < objects.length; i++) {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

    const bytesOut = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) bytesOut[i] = pdf.charCodeAt(i) & 0xff;
    return new Blob([bytesOut], { type: 'application/pdf' });
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  }

  global.GoClassFiles = {
    CLOUD_BUCKET,
    MAX_FILE_BYTES,
    saveBlob,
    getBlob,
    deleteBlob,
    toEmbedUrl,
    extractDocxHtml,
    convertDocxToPdfBlob,
    formatBytes
  };
})(window);
