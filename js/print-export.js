(function (global) {
  'use strict';

  // Módulo de Impresión / PDF / Excel (CSV) para horarios — 100% en el navegador, sin servidor.

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || '#2563eb').replace('#', '');
    if (clean.length !== 6) return `rgba(37, 99, 235, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function slugify(s) {
    return (
      String(s || 'horario')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'horario'
    );
  }

  // Ubica cada bloque del horario dentro de las franjas (rowspan para períodos dobles)
  function computeCellMap(items, slots) {
    const t = global.GoClassTime;
    const map = new Array(slots.length).fill(null);
    const extras = [];
    const sorted = [...items].sort(
      (a, b) => (t.parseHHMM(a.startTime) || 0) - (t.parseHHMM(b.startTime) || 0)
    );

    for (const sc of sorted) {
      const s = t.parseHHMM(sc.startTime);
      const e = t.parseHHMM(sc.endTime);
      if (s === null || e === null) {
        extras.push(sc);
        continue;
      }
      const idxs = [];
      slots.forEach((sl, i) => {
        if (!sl.isRecess && !sl.isActivityRow && sl.startMin < e && sl.endMin > s) idxs.push(i);
      });
      const contiguous = idxs.every((v, k) => k === 0 || v === idxs[k - 1] + 1);
      if (!idxs.length || !contiguous || idxs.some((i) => map[i])) {
        extras.push(sc);
        continue;
      }
      map[idxs[0]] = { type: 'start', sc, span: idxs.length };
      for (let k = 1; k < idxs.length; k++) map[idxs[k]] = { type: 'covered', sc };
    }
    return { map, extras };
  }

  function getPrintDays(db) {
    return global.GoClassTime.getActiveSchoolDays(db.state.settings);
  }

  function teacherName(db, id) {
    const tc = db.state.teachers.find((x) => x.id === id);
    return tc ? tc.fullName : '';
  }

  function sectionHeader(db, grade, section) {
    const gt = db.getGradeTheme(grade);
    const room = db.getSectionRoom(grade, section);
    return `<div style="border-top:4px solid ${gt.color};padding-top:3px;">
      <div style="color:${gt.color};font-weight:800;">${esc(grade)}</div>
      <div>${esc(section)}</div>
      ${room ? `<div class="sub">📍 ${esc(room)}</div>` : ''}
    </div>`;
  }

  function dayColumns(db, dayKey) {
    return db.getAllSections().map((p) => ({
      label: `${p.grade} ${p.section}`,
      headerHtml: sectionHeader(db, p.grade, p.section),
      items: db.state.schedules.filter(
        (sc) => sc.grade === p.grade && sc.section === p.section && (sc.dayOfWeek || 'lunes') === dayKey
      )
    }));
  }

  function sectionWeekColumns(db, grade, section) {
    return getPrintDays(db).map((d) => ({
      label: d.label,
      headerHtml: esc(d.label),
      items: db.state.schedules.filter(
        (sc) => sc.grade === grade && sc.section === section && (sc.dayOfWeek || 'lunes') === d.key
      )
    }));
  }

  function teacherWeekColumns(db, teacherId) {
    return getPrintDays(db).map((d) => ({
      label: d.label,
      headerHtml: esc(d.label),
      items: db.state.schedules.filter(
        (sc) => !sc.isFree && sc.teacherId === teacherId && (sc.dayOfWeek || 'lunes') === d.key
      )
    }));
  }

  function cellHtml(db, sc, opts) {
    if (sc.isFree) {
      return `<div class="pb-inner pb-free-txt"><strong>Libre</strong></div>`;
    }
    const col = db.getSubjectColor(sc.subject);
    const tName = teacherName(db, sc.teacherId);
    const special = db.getSpecialSpaceForSubject(sc.subject);
    let extra = '';
    if (opts.showSection) {
      const gt = db.getGradeTheme(sc.grade);
      const room = db.getResolvedRoom(sc.grade, sc.section, sc.subject, sc.room);
      extra = `<div class="sub" style="color:${gt.color};font-weight:700;">${esc(sc.grade)} · ${esc(sc.section)}</div>${room ? `<div class="sub">📍 ${esc(room)}</div>` : ''}`;
    } else {
      if (tName) extra += `<div class="sub">${esc(tName)}</div>`;
      if (special) extra += `<div class="sub">📍 ${esc(special.name)}</div>`;
    }
    return `<div class="pb-inner">
      <div class="pb-title" style="color:${col};">${esc(sc.subject)}${sc.isDoublePeriod ? ' <span class="dbl">Doble</span>' : ''}</div>
      ${extra}
    </div>`;
  }

  function cellText(db, sc, opts) {
    if (sc.isFree) return 'Libre';
    const extra = opts.showSection ? `${sc.grade} ${sc.section}` : teacherName(db, sc.teacherId);
    return extra ? `${sc.subject} (${extra})` : sc.subject;
  }

  function buildGridTable(db, columns, opts = {}) {
    const slots = opts.dayKey
      ? global.GoClassTime.getDisplayTimeSlots(db.state.settings, opts.dayKey)
      : global.GoClassTime.generateTimeSlots(db.state.settings);
    const maps = columns.map((c) => computeCellMap(c.items, slots));
    const colCount = columns.length;
    const slotCount = slots.length;
    const fontPx = colCount <= 5 && slotCount <= 10 ? 10.5 : colCount <= 8 && slotCount <= 12 ? 9.5 : 8.4;

    let html = `<table class="pt" style="font-size:${fontPx}px;"><thead><tr><th class="time">Hora</th>${columns
      .map((c) => `<th>${c.headerHtml}</th>`)
      .join('')}</tr></thead><tbody>`;

    slots.forEach((sl, i) => {
      const rStart = sl.displayStart || sl.startTime;
      const rEnd = sl.displayEnd || sl.endTime;
      if (sl.isRecess) {
        html += `<tr class="recess"><td class="time">${esc(rStart)}–${esc(rEnd)}</td><td colspan="${columns.length}">☕ Recreo</td></tr>`;
        return;
      }
      if (sl.isActivityRow) {
        html += `<tr><td class="time">${esc(rStart)}–${esc(rEnd)}</td><td colspan="${columns.length}" style="text-align:center;font-weight:700;background:#f0f9ff;">${esc(sl.activityLabel)}</td></tr>`;
        return;
      }
      html += `<tr><td class="time">${esc(rStart)}–${esc(rEnd)}</td>`;
      maps.forEach((m) => {
        const cell = m.map[i];
        if (!cell) {
          html += '<td class="empty"></td>';
        } else if (cell.type === 'start') {
          if (cell.sc.isFree) {
            html += `<td rowspan="${cell.span}" class="pt-cell-free">${cellHtml(db, cell.sc, opts)}</td>`;
          } else {
            const col = db.getSubjectColor(cell.sc.subject);
            html += `<td rowspan="${cell.span}" class="pt-cell-fill" style="background:${hexToRgba(col, 0.16)};box-shadow:inset 4px 0 0 ${col};">${cellHtml(db, cell.sc, opts)}</td>`;
          }
        }
      });
      html += '</tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function buildGridCsv(db, columns, opts = {}) {
    const slots = opts.dayKey
      ? global.GoClassTime.getDisplayTimeSlots(db.state.settings, opts.dayKey)
      : global.GoClassTime.generateTimeSlots(db.state.settings);
    const maps = columns.map((c) => computeCellMap(c.items, slots));
    const rows = [['Hora', ...columns.map((c) => c.label)]];
    slots.forEach((sl, i) => {
      const time = `${sl.displayStart || sl.startTime} - ${sl.displayEnd || sl.endTime}`;
      if (sl.isRecess) {
        rows.push([time, ...columns.map(() => 'Recreo')]);
        return;
      }
      if (sl.isActivityRow) {
        rows.push([time, ...columns.map(() => sl.activityLabel)]);
        return;
      }
      rows.push([
        time,
        ...maps.map((m) => {
          const c = m.map[i];
          return c ? cellText(db, c.sc, opts) : '';
        })
      ]);
    });
    return rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  }

  function downloadFile(filename, content, mime) {
    if (global.__goClassDemoMode) {
      if (typeof global.GoClassToast === 'function') {
        global.GoClassToast('La exportación a Excel está disponible en el Plan Completo.');
      }
      return;
    }
    const isCsv = mime.includes('csv');
    const blob = new Blob([isCsv ? '\ufeff' + content : content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function absoluteUrl(src) {
    try {
      return new URL(src, window.location.href).href;
    } catch (_) {
      return src;
    }
  }

  function openPrintable(db, title, bodyHtml, { pageSize = 'letter landscape', margin = '7mm', extraCss = '', allowOrientationToggle = true } = {}) {
    const b = db.state.branding;
    const s = db.state.settings;
    const hasRooms = (db.state.rooms || []).length > 0;
    const today = new Date().toLocaleDateString('es-GT', { year: 'numeric', month: 'long', day: 'numeric' });
    const logo = absoluteUrl(b.logoDataUrl || './assets/icon.svg');
    const isLegal = pageSize.includes('legal');
    const paperLabel = isLegal ? 'Hoja Oficio Horizontal' : 'Hoja Carta Horizontal';

    const demoTag = global.__goClassDemoMode ? ' · MUESTRA GO CLASS' : '';
    const doc = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${esc(title)}${demoTag} · ${esc(b.schoolName)}</title>
<style id="page-size-style">@page { size: ${pageSize}; margin: ${margin}; }</style>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 12px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  header { display: flex; align-items: center; gap: 10px; border-bottom: 2.5px solid ${b.primaryColor}; padding-bottom: 6px; margin-bottom: 8px; }
  header img { width: 36px; height: 36px; object-fit: contain; }
  h1 { font-size: 15px; margin: 0; }
  h2 { font-size: 12.5px; margin: 4px 0 6px; }
  .meta { font-size: 10px; color: #475569; }
  .sheet-block { page-break-inside: avoid; break-inside: avoid; }
  table.pt { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10px; margin-bottom: 4px; page-break-inside: avoid; break-inside: avoid; }
  .pt th, .pt td { border: 1px solid #cbd5e1; padding: 3px 4px; vertical-align: middle; overflow: hidden; }
  .pt th { background: #f1f5f9; font-size: 0.95em; text-align: left; }
  .pt td.time, .pt th.time { width: 70px; font-weight: 700; white-space: nowrap; background: #f8fafc; font-size: 0.92em; text-align: center; }
  .pt tr.recess td { background: #fef3c7; text-align: center; font-weight: 700; color: #92400e; padding: 4px; }
  .pt-cell-fill { padding: 4px 6px !important; }
  .pt-cell-free { background: #f0f9ff; text-align: center; }
  .pb-inner { display: flex; flex-direction: column; justify-content: center; gap: 1px; line-height: 1.15; }
  .pb-title { font-weight: 800; word-break: break-word; }
  .pb-free-txt { color: #0369a1; }
  .sub { font-size: 0.88em; color: #334155; line-height: 1.15; }
  .dbl { font-size: 0.78em; background: #fef3c7; color: #92400e; padding: 0 3px; border-radius: 4px; font-weight: 700; }
  .page-break { page-break-after: always; break-after: page; }
  .toolbar { margin-bottom: 10px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .toolbar button { padding: 7px 12px; font-size: 13px; cursor: pointer; border-radius: 8px; border: 1px solid #cbd5e1; background: ${b.primaryColor}; color: #fff; font-weight: 600; }
  .toolbar button.sec-btn { background: #f8fafc; color: #0f172a; }
  .paper-tag { font-size: 12px; color: #475569; font-weight: 700; background: #f1f5f9; padding: 5px 10px; border-radius: 999px; }
  ${extraCss}
  @media print { .no-print { display: none !important; } body { margin: 0; } }
</style>
</head>
<body>
  <div class="toolbar no-print">
    <button type="button" class="sec-btn" onclick="goBackFromPrint()">← Volver</button>
    <button onclick="window.print()">🖨️ Imprimir / Guardar como PDF</button>
    ${allowOrientationToggle ? `<button type="button" class="sec-btn" id="toggle-orient-btn" onclick="toggleOrient()">🔄 Cambiar a Carta Vertical</button>` : ''}
    <span class="paper-tag" id="paper-tag">📄 ${esc(paperLabel)}</span>
  </div>
  <header>
    <img src="${esc(logo)}" alt="Logo" />
    <div>
      <h1>${esc(b.schoolName)}</h1>
      <div class="meta">${esc(title)} · Jornada ${esc(s.schoolStartTime)}–${esc(s.schoolEndTime)}${hasRooms ? ` · ${esc(db.getUnitLabel())}` : ''} · Generado el ${esc(today)}</div>
    </div>
  </header>
  ${bodyHtml}
  <script>
    function goBackFromPrint() {
      try { window.close(); } catch (_) {}
      setTimeout(function() {
        if (window.history.length > 1) window.history.back();
        else if (window.opener) window.opener.focus();
      }, 150);
    }
    (function() {
      var sx = 0, sy = 0, tracking = false;
      document.addEventListener('touchstart', function(e) {
        var t = e.touches && e.touches[0];
        if (!t) return;
        tracking = t.clientX < 36;
        sx = t.clientX;
        sy = t.clientY;
      }, { passive: true });
      document.addEventListener('touchend', function(e) {
        if (!tracking) return;
        tracking = false;
        var t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        var dx = t.clientX - sx;
        var dy = Math.abs(t.clientY - sy);
        if (dx > 75 && dx > dy * 1.4) goBackFromPrint();
      }, { passive: true });
    })();
  </script>
  ${allowOrientationToggle ? `<script>
    var isPortrait = false;
    function toggleOrient() {
      isPortrait = !isPortrait;
      document.getElementById('page-size-style').textContent = '@page { size: ' + (isPortrait ? 'letter portrait' : 'letter landscape') + '; margin: ${margin}; }';
      document.getElementById('toggle-orient-btn').textContent = isPortrait ? '🔄 Cambiar a Carta Horizontal' : '🔄 Cambiar a Carta Vertical';
      document.getElementById('paper-tag').textContent = isPortrait ? '📄 Hoja Carta Vertical' : '📄 Hoja Carta Horizontal';
    }
  </script>` : ''}
</body>
</html>`;

    const w = window.open('', '_blank');
    if (!w) {
      // Si el navegador bloquea ventanas emergentes, se descarga el archivo listo para imprimir
      downloadFile(`${slugify(title)}.html`, doc, 'text/html');
      return false;
    }
    w.document.open();
    w.document.write(doc);
    w.document.close();
    setTimeout(() => {
      try {
        w.focus();
        w.print();
      } catch (_) {}
    }, 500);
    return true;
  }

  function shortGradeLabel(grade) {
    return String(grade || '')
      .replace(/Bachillerato/gi, 'Bach.')
      .replace(/Básico/gi, 'Bás.')
      .replace(/Primaria/gi, 'Prim.')
      .replace(/Perito\s+Contador/gi, 'Perito')
      .replace(/Secretariado/gi, 'Secr.')
      .trim();
  }

  function shortSectionLabel(section) {
    return String(section || '').replace(/^Secci[oó]n\s+/i, '').trim() || section;
  }

  function shortTeacherLabel(fullName) {
    const clean = String(fullName || '')
      .replace(/^(Prof\.?|Profa\.?|Lic\.?|Licda\.?|Ing\.?|Maestr[oa]\.?|Sr\.?|Sra\.?)\s+/i, '')
      .trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return clean;
    return parts[1];
  }

  function shortSubjectLabel(name) {
    const raw = String(name || '').trim();
    if (!raw) return '';
    // Conservar sufijo numérico o romano (ej. I, II, III, 1, 2)
    const suffixMatch = raw.match(/\s+(I{1,3}|IV|V|\d+)$/i);
    const suffix = suffixMatch ? ` ${suffixMatch[1].toUpperCase()}` : '';
    const base = suffixMatch ? raw.slice(0, suffixMatch.index).trim() : raw;
    const norm = base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

    const rules = [
      [/^programacion/, 'Progra.'],
      [/^matematic/, 'Mate.'],
      [/^estadistic/, 'Estad.'],
      [/^computacion|^informatic/, 'Compu.'],
      [/^comunicacion/, 'Comuni.'],
      [/^lenguaje/, 'Leng.'],
      [/^literatura/, 'Lit.'],
      [/^etica/, 'Ética'],
      [/^educacion\s+fisic/, 'Edu. Fís.'],
      [/^educacion\s+en\s+la\s+fe|^formacion\s+cristian|^religion/, 'Edu. Fe'],
      [/^ciencias\s+sociales|^estudios\s+sociales|^sociales/, 'Sociales'],
      [/^ciencias\s+naturales|^naturales/, 'Naturales'],
      [/^fisica\s+fundamental/, 'Fís. Fund.'],
      [/^fisica/, 'Física'],
      [/^contabilidad/, 'Conta.'],
      [/^administracion/, 'Admin.'],
      [/^biologia/, 'Biol.'],
      [/^quimica/, 'Quím.'],
      [/^filosofia/, 'Filos.'],
      [/^psicologia/, 'Psicol.'],
      [/^economia/, 'Econ.'],
      [/^expresion\s+artist/, 'Exp. Art.'],
      [/^productividad/, 'Prod. Des.'],
      [/^emprendimiento/, 'Emprend.'],
      [/^ingles/, 'Inglés'],
      [/^seminario/, 'Semin.'],
      [/^practica\s+supervis/, 'Práct.'],
      [/^tecnologia|^tics?/, 'Tecnol.'],
      [/^derecho/, 'Derecho'],
      [/^auditoria/, 'Audit.'],
      [/^mercadotecnia|^marketing/, 'Merca.'],
      [/^geografia/, 'Geog.'],
      [/^historia/, 'Hist.'],
      [/^dibujo/, 'Dibujo'],
      [/^musica/, 'Música'],
      [/^ortografia|^caligrafia/, 'Ortog.'],
      [/^lectura/, 'Lectura'],
      [/^kaqchikel|^k'?iche|^idioma\s+maya/, 'Id. Maya']
    ];
    for (const [re, abbr] of rules) {
      if (re.test(norm)) return `${abbr}${suffix}`;
    }

    if (base.length <= 9) return `${base}${suffix}`;
    const stop = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'en', 'a', 'para', 'con', 'por', 'al']);
    const words = base.split(/\s+/).filter((w) => w && !stop.has(w.toLowerCase()));
    if (words.length === 1) {
      return `${words[0].slice(0, 6)}.${suffix}`;
    }
    const abbrWords = words.slice(0, 2).map((w) => (w.length <= 4 ? w : `${w.slice(0, 4)}.`));
    return `${abbrWords.join(' ')}${suffix}`;
  }

  const TEACHER_LEGEND_PALETTE = [
    '#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2',
    '#db2777', '#4f46e5', '#0d9488', '#b45309', '#be123c', '#15803d',
    '#7c3aed', '#0284c7', '#c2410c', '#a21caf', '#059669', '#1d4ed8',
    '#b91c1c', '#4338ca', '#0f766e', '#a16207', '#9f1239', '#6d28d9',
    '#0369a1', '#9a3412', '#86198f', '#047857', '#3730a3', '#115e59',
    '#854d0e', '#881337'
  ];

  function getTeacherColorMap(db) {
    const teachers = [...(db.state.teachers || [])].sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
    const map = new Map();
    teachers.forEach((tc, idx) => {
      map.set(tc.id, TEACHER_LEGEND_PALETTE[idx % TEACHER_LEGEND_PALETTE.length]);
    });
    return map;
  }

  // Sábana semanal compacta: Columnas = Día > Grado > Sección (ideal para hoja Oficio Horizontal)
  function buildWeekMasterTable(db, { forPrint = false } = {}) {
    const days = getPrintDays(db);
    const sections = db.getAllSections();
    const slots = global.GoClassTime.generateTimeSlots(db.state.settings);
    if (!sections.length || !days.length) {
      return '<div style="padding:12px;text-align:center;color:#64748b;">Sin secciones registradas.</div>';
    }

    const teacherColorMap = getTeacherColorMap(db);
    const usedTeacherIds = new Set();

    const gradeGroups = [];
    for (const p of sections) {
      let g = gradeGroups.find((x) => x.grade === p.grade);
      if (!g) {
        g = { grade: p.grade, sections: [], theme: db.getGradeTheme(p.grade) };
        gradeGroups.push(g);
      }
      g.sections.push(p);
    }

    const flatCols = [];
    const dayReducedSummary = new Map();
    days.forEach((d, di) => {
      const isRed = global.GoClassTime.isReducedActiveForDay(db.state.settings, d.key);
      let maxEffEnd = '';
      let maxEffEndMin = 0;
      gradeGroups.forEach((grp, gi) => {
        grp.sections.forEach((p, si) => {
          const items = db.state.schedules.filter(
            (sc) => sc.grade === p.grade && sc.section === p.section && (sc.dayOfWeek || 'lunes') === d.key
          );
          const effMap = new Map();
          if (isRed) {
            const effList = global.GoClassTime.resolveEffectiveSchedule(items, db.state.settings, d.key);
            effList.forEach((ef) => {
              effMap.set(ef.id, ef);
              if (ef.effectiveEndMin > maxEffEndMin) {
                maxEffEndMin = ef.effectiveEndMin;
                maxEffEnd = ef.effectiveEnd;
              }
            });
          }
          items.forEach((sc) => {
            if (!sc.isFree && sc.teacherId) usedTeacherIds.add(sc.teacherId);
          });
          flatCols.push({
            day: d,
            isReduced: isRed,
            effMap,
            grade: grp.grade,
            section: p.section,
            isDayStart: gi === 0 && si === 0 && di > 0,
            isGradeStart: si === 0 && gi > 0,
            cellMap: computeCellMap(items, slots)
          });
        });
      });
      if (isRed && maxEffEnd) {
        dayReducedSummary.set(d.key, `${db.state.settings.schoolStartTime}–${maxEffEnd}`);
      }
    });

    const totalCols = flatCols.length;
    const fontPx = forPrint
      ? (totalCols <= 20 ? 10 : totalCols <= 35 ? 9 : 8)
      : (totalCols <= 25 ? 11.5 : 10.5);

    let html = `<table class="wm-table" style="font-size:${fontPx}px;"><thead>`;
    // Fila 1: Días
    html += `<tr><th rowspan="3" class="wm-time">Hora</th>`;
    days.forEach((d, di) => {
      const isRed = global.GoClassTime.isReducedActiveForDay(db.state.settings, d.key);
      const redRange = dayReducedSummary.get(d.key);
      html += `<th colspan="${sections.length}" class="wm-day ${di > 0 ? 'wm-day-sep' : ''}">${esc(d.label.toUpperCase())}${isRed ? ` · ${db.state.settings.reducedPeriodMinutes}m${redRange ? ` (${esc(redRange)})` : ''}` : ''}</th>`;
    });
    html += '</tr>';

    // Fila 2: Grados dentro de cada día
    html += '<tr>';
    days.forEach((_, di) => {
      gradeGroups.forEach((grp, gi) => {
        const sepCls = gi === 0 && di > 0 ? 'wm-day-sep' : gi > 0 ? 'wm-grade-sep' : '';
        html += `<th colspan="${grp.sections.length}" class="wm-grade ${sepCls}" style="background:${grp.theme.soft};color:${grp.theme.color};border-top:2.5px solid ${grp.theme.color};">${esc(shortGradeLabel(grp.grade))}</th>`;
      });
    });
    html += '</tr>';

    // Fila 3: Secciones dentro de cada grado
    html += '<tr>';
    flatCols.forEach((col) => {
      const sepCls = col.isDayStart ? 'wm-day-sep' : col.isGradeStart ? 'wm-grade-sep' : '';
      const gt = db.getGradeTheme(col.grade);
      html += `<th class="wm-sec ${sepCls}" style="color:${gt.color};">${esc(shortSectionLabel(col.section))}</th>`;
    });
    html += '</tr></thead><tbody>';

    slots.forEach((sl, i) => {
      if (sl.isRecess) {
        html += `<tr class="wm-recess"><td class="wm-time">${esc(sl.startTime)}<br>${esc(sl.endTime)}</td><td colspan="${totalCols}">☕ RECREO · ${esc(sl.startTime)} – ${esc(sl.endTime)}</td></tr>`;
        return;
      }
      html += `<tr><td class="wm-time">${esc(sl.startTime)}<br>${esc(sl.endTime)}</td>`;
      flatCols.forEach((col) => {
        const cell = col.cellMap.map[i];
        if (cell && cell.type === 'covered') return;
        const sepCls = col.isDayStart ? 'wm-day-sep' : col.isGradeStart ? 'wm-grade-sep' : '';
        if (!cell) {
          html += `<td class="wm-cell ${sepCls}"></td>`;
          return;
        }
        const sc = cell.sc;
        if (sc.isFree) {
          html += `<td rowspan="${cell.span}" class="wm-cell wm-cell-free ${sepCls}"><span class="wm-vert wm-free-txt">Libre</span></td>`;
          return;
        }
        const cHex = teacherColorMap.get(sc.teacherId) || db.getSubjectColor(sc.subject);
        const tFull = teacherName(db, sc.teacherId);
        const subShort = shortSubjectLabel(sc.subject);
        const eff = col.isReduced ? col.effMap.get(sc.id) : null;
        const timeTag = eff ? `${eff.effectiveStart}–${eff.effectiveEnd}` : '';
        html += `<td rowspan="${cell.span}" class="wm-cell ${sepCls}" style="background:${hexToRgba(cHex, 0.24)};box-shadow:inset 0 3px 0 ${cHex};" title="${esc(sc.subject)}${timeTag ? ` (${esc(timeTag)})` : ''}${tFull ? ` · ${esc(tFull)}` : ''}">
          <span class="wm-vert wm-sub" style="color:${cHex};">${esc(subShort)}${timeTag ? ` · ${esc(timeTag)}` : ''}</span>
        </td>`;
      });
      html += '</tr>';
    });

    html += '</tbody></table>';

    // Leyenda de catedráticos con su color correspondiente
    const legendTeachers = [...(db.state.teachers || [])]
      .filter((tc) => usedTeacherIds.size === 0 || usedTeacherIds.has(tc.id))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));

    if (legendTeachers.length > 0) {
      html += `<div class="wm-legend">
        <span class="wm-legend-title">Catedráticos:</span>
        ${legendTeachers.map((tc) => {
          const cHex = teacherColorMap.get(tc.id) || '#2563eb';
          return `<span class="wm-legend-item" style="border-color:${hexToRgba(cHex, 0.45)};background:${hexToRgba(cHex, 0.1)};">
            <span class="wm-swatch" style="background:${cHex};"></span>
            <span>${esc(tc.fullName)}</span>
          </span>`;
        }).join('')}
      </div>`;
    }

    return html;
  }

  function printWeekMasterLegal(db) {
    const extraCss = `
      header { padding-bottom: 4px; margin-bottom: 6px; }
      header img { width: 32px; height: 32px; }
      h1 { font-size: 14px; }
      .meta { font-size: 9px; }
      table.wm-table { width: 100%; height: 1px; border-collapse: collapse; table-layout: fixed; }
      .wm-table th, .wm-table td { border: 1px solid #cbd5e1; padding: 2px; text-align: center; vertical-align: middle; overflow: hidden; }
      .wm-table tbody td { height: 1px; }
      .wm-time { width: 42px; font-weight: 700; background: #f8fafc; white-space: nowrap; line-height: 1.1; }
      .wm-day { background: #1e293b; color: #ffffff; font-weight: 800; letter-spacing: 0.03em; padding: 3px 2px; }
      .wm-grade { font-weight: 800; padding: 2px; line-height: 1.1; }
      .wm-sec { background: #f8fafc; font-weight: 800; padding: 1px; }
      .wm-day-sep { border-left: 2.5px solid #1e293b !important; }
      .wm-grade-sep { border-left: 1.5px solid #94a3b8 !important; }
      .wm-recess td { background: #fef3c7; color: #92400e; font-weight: 800; padding: 3px; }
      .wm-cell { padding: 3px 1px !important; vertical-align: middle !important; text-align: center !important; height: 50px; }
      .wm-cell-free { background: #f0f9ff; }
      .wm-vert { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; line-height: 1; vertical-align: middle; }
      .wm-free-txt { color: #0369a1; font-weight: 700; }
      .wm-sub { font-weight: 800; }
      .wm-legend { margin-top: 6px; padding-top: 5px; border-top: 1.5px solid #cbd5e1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; font-size: 8.5px; }
      .wm-legend-title { font-weight: 800; color: #0f172a; margin-right: 2px; }
      .wm-legend-item { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 4px; border: 1px solid #cbd5e1; font-weight: 700; color: #0f172a; }
      .wm-swatch { width: 9px; height: 9px; border-radius: 2px; display: inline-block; flex-shrink: 0; }
    `;
    openPrintable(db, 'Horario General Semanal (Oficio Horizontal)', buildWeekMasterTable(db, { forPrint: true }), {
      pageSize: 'legal landscape',
      margin: '6mm',
      extraCss,
      allowOrientationToggle: false
    });
  }

  function downloadWeekMasterCsv(db) {
    const days = getPrintDays(db);
    const sections = db.getAllSections();
    const slots = global.GoClassTime.generateTimeSlots(db.state.settings);
    const cols = [];
    days.forEach((d) => {
      sections.forEach((p) => {
        cols.push({
          label: `${d.label} · ${p.grade} ${p.section}`,
          items: db.state.schedules.filter(
            (sc) => sc.grade === p.grade && sc.section === p.section && (sc.dayOfWeek || 'lunes') === d.key
          )
        });
      });
    });
    downloadFile('horario-general-semanal.csv', buildGridCsv(db, cols), 'text/csv');
  }

  // ===== API pública =====
  function printDayGeneral(db, dayKey) {
    const label = global.GoClassTime.getDayLabel(dayKey);
    openPrintable(db, `Horario General · ${label}`, `<h2>${esc(label)}</h2>${buildGridTable(db, dayColumns(db, dayKey), { dayKey })}`);
  }

  function printWeekGeneral(db) {
    printWeekMasterLegal(db);
  }

  function printWeekGeneralByDay(db) {
    const days = getPrintDays(db);
    const body = days
      .map(
        (d, i) =>
          `<div class="${i < days.length - 1 ? 'page-break' : ''}"><h2>${esc(d.label)}</h2>${buildGridTable(db, dayColumns(db, d.key), { dayKey: d.key })}</div>`
      )
      .join('');
    openPrintable(db, 'Horario General Semanal (por día)', body);
  }

  function printSectionWeek(db, grade, section, subtitle = '') {
    const room = db.getSectionRoom(grade, section);
    openPrintable(
      db,
      `Horario · ${grade} ${section}`,
      `<h2>${esc(grade)} · ${esc(section)}${room ? ` · 📍 ${esc(room)}` : ''}${subtitle ? ` · ${esc(subtitle)}` : ''}</h2>${buildGridTable(db, sectionWeekColumns(db, grade, section))}`
    );
  }

  function printAllSections(db) {
    const sections = db.getAllSections();
    const body = sections
      .map((p, i) => {
        const room = db.getSectionRoom(p.grade, p.section);
        return `<div class="${i < sections.length - 1 ? 'page-break' : ''}"><h2>${esc(p.grade)} · ${esc(p.section)}${room ? ` · 📍 ${esc(room)}` : ''}</h2>${buildGridTable(db, sectionWeekColumns(db, p.grade, p.section))}</div>`;
      })
      .join('');
    openPrintable(db, 'Horarios por Sección', body);
  }

  function printTeacherWeek(db, teacherId) {
    const name = teacherName(db, teacherId) || 'Docente';
    openPrintable(
      db,
      `Horario Docente · ${name}`,
      `<h2>${esc(name)}</h2>${buildGridTable(db, teacherWeekColumns(db, teacherId), { showSection: true })}`
    );
  }

  function printAllTeachers(db) {
    const teachers = db.state.teachers;
    const body = teachers
      .map(
        (tc, i) =>
          `<div class="${i < teachers.length - 1 ? 'page-break' : ''}"><h2>${esc(tc.fullName)}</h2>${buildGridTable(db, teacherWeekColumns(db, tc.id), { showSection: true })}</div>`
      )
      .join('');
    openPrintable(db, 'Horarios por Docente', body);
  }

  function downloadDayGeneralCsv(db, dayKey) {
    const label = global.GoClassTime.getDayLabel(dayKey);
    downloadFile(`horario-general-${slugify(label)}.csv`, buildGridCsv(db, dayColumns(db, dayKey), { dayKey }), 'text/csv');
  }

  function downloadSectionWeekCsv(db, grade, section) {
    downloadFile(
      `horario-${slugify(grade)}-${slugify(section)}.csv`,
      buildGridCsv(db, sectionWeekColumns(db, grade, section)),
      'text/csv'
    );
  }

  function downloadTeacherWeekCsv(db, teacherId) {
    downloadFile(
      `horario-docente-${slugify(teacherName(db, teacherId))}.csv`,
      buildGridCsv(db, teacherWeekColumns(db, teacherId), { showSection: true }),
      'text/csv'
    );
  }

  global.GoClassPrint = {
    computeCellMap,
    buildWeekMasterTable,
    printDayGeneral,
    printWeekGeneral,
    printWeekGeneralByDay,
    printWeekMasterLegal,
    printSectionWeek,
    printAllSections,
    printTeacherWeek,
    printAllTeachers,
    downloadDayGeneralCsv,
    downloadWeekMasterCsv,
    downloadSectionWeekCsv,
    downloadTeacherWeekCsv
  };
})(window);
