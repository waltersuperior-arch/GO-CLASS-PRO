(function (global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let activeAuditTable = 'students';
  let cloudTenantsLoadedFor = '';

  function csvCell(v) {
    const s = String(v ?? '').replace(/\r?\n/g, ' ');
    return `"${s.replace(/"/g, '""')}"`;
  }

  function parseCsvText(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const rawLines = clean.split(/\r?\n/).filter((l) => l.trim() !== '');
    const lines = rawLines[0] && /^sep=/i.test(rawLines[0].trim()) ? rawLines.slice(1) : rawLines;
    if (lines.length < 2) return { headers: [], rows: [] };
    const first = lines[0];
    const sep = (first.split(';').length > first.split(',').length) ? ';' : ',';
    const parseLine = (line) => {
      const out = [];
      let cur = '';
      let inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === sep && !inQ) {
          out.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      out.push(cur.trim());
      return out;
    };
    const headers = parseLine(lines[0]);
    const rows = lines.slice(1).map((ln) => {
      const vals = parseLine(ln);
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = vals[idx] ?? ''; });
      return obj;
    });
    return { headers, rows };
  }

  function teacherScheduleStats(state, teacherId) {
    const blocks = (state.schedules || []).filter((sc) => !sc.isFree && sc.teacherId === teacherId);
    const periods = blocks.reduce((acc, sc) => acc + (sc.isDoublePeriod ? 2 : 1), 0);
    const classes = Array.from(new Set(blocks.map((sc) => `${sc.subject} (${sc.grade} ${sc.section})`)));
    return { periods, classesText: classes.join(' | ') || 'Sin clases asignadas' };
  }

  function formatAuditSummary(state, tableName, r) {
    if (tableName === 'teachers') {
      const subs = Array.isArray(r.subjects) && r.subjects.length ? r.subjects.join(', ') : 'Sin materias';
      return `<strong>${esc(r.fullName)}</strong><div style="font-size:0.78rem;color:var(--text-muted);">${esc(r.specialty || 'Docente')}${r.email ? ` · ${esc(r.email)}` : ''}</div><div style="font-size:0.75rem;color:var(--text-muted);">Materias: ${esc(subs)}</div>`;
    }
    if (tableName === 'students') {
      return `<strong>${esc(r.fullName)}</strong><div style="font-size:0.78rem;color:var(--text-muted);">${esc(r.grade)} · ${esc(r.section)}${r.email ? ` · ${esc(r.email)}` : ''}${r.guardianPhone ? ` · Tel: ${esc(r.guardianPhone)}` : ''}</div>`;
    }
    if (tableName === 'subjects') {
      return `<strong>${esc(r.name)}</strong> <span class="badge badge-neutral">${esc(r.grade)}</span><div style="font-size:0.78rem;color:var(--text-muted);">${r.weeklyPeriods ? `${r.weeklyPeriods} p/s` : 'Sin períodos fijos'} · Prioridad: ${esc(r.priority || 'normal')}</div>`;
    }
    if (tableName === 'schedules') {
      const tc = (state.teachers || []).find((t) => t.id === r.teacherId);
      return `<strong>${esc(r.subject || 'Libre')}</strong> <span class="badge badge-neutral">${esc(r.grade)} ${esc(r.section)}</span><div style="font-size:0.78rem;color:var(--text-muted);">${esc(r.dayOfWeek)} ${esc(r.startTime)}–${esc(r.endTime)}${tc ? ` · ${esc(tc.fullName)}` : ''}${r.isDoublePeriod ? ' · Doble' : ''}</div>`;
    }
    if (tableName === 'attendance') {
      const st = (state.students || []).find((s) => s.id === r.studentId);
      const statusMap = { present: 'Presente', absent: 'Ausente', late: 'Tarde', late_office: 'Tarde en Dirección', excused: 'Permiso' };
      return `<strong>${esc(st ? st.fullName : r.studentId)}</strong>${st ? ` <span class="badge badge-neutral">${esc(st.grade)} ${esc(st.section)}</span>` : ''}<div style="font-size:0.78rem;color:var(--text-muted);">${esc(r.date)} · ${esc(statusMap[r.status] || r.status)}</div>`;
    }
    if (tableName === 'notices') {
      const acks = Array.isArray(r.ackBy) ? r.ackBy.length : 0;
      return `<strong>${esc(r.title)}</strong><div style="font-size:0.78rem;color:var(--text-muted);">${esc(r.category || 'general')} · Público: ${esc(r.audience || 'all')} · ${acks} enterados</div>`;
    }
    if (tableName === 'logs') {
      return `<strong>${esc(r.title)}</strong><div style="font-size:0.78rem;color:var(--text-muted);">${esc(r.subject)} · ${esc(r.grade)} ${esc(r.section)}${r.dueDate ? ` · Entrega: ${esc(r.dueDate)}` : ''}</div>`;
    }
    const label = r.name || r.title || r.fullName || r.grade || r.id;
    return `<strong>${esc(label)}</strong>`;
  }

  function buildTableExcelCsv(state, tableName) {
    const rows = state[tableName] || [];
    let headers = [];
    let matrix = [];
    if (tableName === 'teachers') {
      headers = ['ID', 'Nombre Completo', 'Correo', 'Especialidad', 'Materias', 'Max Periodos Semanales', 'Periodos Reales Asignados', 'Clases Asignadas'];
      matrix = rows.map((r) => {
        const st = teacherScheduleStats(state, r.id);
        return [r.id, r.fullName, r.email || '', r.specialty || 'General', (r.subjects || []).join('; '), r.maxWeeklyPeriods || '', st.periods, st.classesText];
      });
    } else if (tableName === 'students') {
      headers = ['ID', 'Nombre Completo', 'Grado', 'Seccion', 'Correo', 'Telefono Encargado', 'Salud', 'Codigo QR'];
      matrix = rows.map((r) => [r.id, r.fullName, r.grade, r.section, r.email || '', r.guardianPhone || '', r.healthStatus || '', r.qrPayload || '']);
    } else if (tableName === 'subjects') {
      headers = ['ID', 'Grado', 'Materia', 'Periodos Semana', 'Prioridad', 'Color'];
      matrix = rows.map((r) => [r.id, r.grade, r.name, r.weeklyPeriods || '', r.priority || 'normal', r.color || '']);
    } else if (tableName === 'schedules') {
      headers = ['ID', 'Dia', 'Inicio', 'Fin', 'Grado', 'Seccion', 'Materia', 'Docente', 'Salon', 'Doble'];
      matrix = rows.map((r) => {
        const tc = (state.teachers || []).find((t) => t.id === r.teacherId);
        return [r.id, r.dayOfWeek, r.startTime, r.endTime, r.grade, r.section, r.subject, tc ? tc.fullName : '', r.room || '', r.isDoublePeriod ? 'Si' : 'No'];
      });
    } else if (tableName === 'attendance') {
      const statusMap = { present: 'Presente', absent: 'Ausente', late: 'Tarde', late_office: 'Tarde en Dirección', excused: 'Permiso' };
      const roleMap = { director: 'Dirección', teacher: 'Docente', admin: 'Admin' };
      headers = ['Fecha', 'Hora', 'Estudiante', 'Grado', 'Seccion', 'Estado', 'Registrado por', 'Docente', 'ID'];
      matrix = rows.map((r) => {
        const st = (state.students || []).find((s) => s.id === r.studentId);
        const tc = (state.teachers || []).find((t) => t.id === r.takenByTeacherId);
        let timeStr = '';
        try {
          if (r.updatedAt) timeStr = new Date(r.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch (_) {}
        return [
          r.date || '',
          timeStr,
          st ? st.fullName : (r.studentId || ''),
          st ? st.grade : '',
          st ? st.section : '',
          statusMap[r.status] || r.status || '',
          roleMap[r.sourceRole] || r.sourceRole || '',
          tc ? tc.fullName : '',
          r.id || ''
        ];
      });
    } else if (tableName === 'coverages') {
      headers = ['Fecha', 'Dia', 'Inicio', 'Fin', 'Grado', 'Seccion', 'Materia', 'Titular', 'Suplente', 'ID'];
      matrix = rows.map((r) => {
        const orig = (state.teachers || []).find((t) => t.id === r.originalTeacherId);
        const cov = (state.teachers || []).find((t) => t.id === r.coverTeacherId);
        return [r.date || '', r.dayOfWeek || '', r.startTime || '', r.endTime || '', r.grade || '', r.section || '', r.subject || '', orig ? orig.fullName : '', cov ? cov.fullName : '', r.id || ''];
      });
    } else {
      const keySet = new Set();
      rows.forEach((r) => Object.keys(r || {}).forEach((k) => keySet.add(k)));
      headers = Array.from(keySet);
      matrix = rows.map((r) => headers.map((h) => typeof r[h] === 'object' && r[h] !== null ? JSON.stringify(r[h]) : (r[h] ?? '')));
    }
    const csvLines = [headers.map(csvCell).join(';'), ...matrix.map((row) => row.map(csvCell).join(';'))];
    return {
      fileName: `goclass-${state.tenantId}-${tableName}-${new Date().toISOString().slice(0, 10)}.csv`,
      csvContent: '\uFEFF' + csvLines.join('\r\n')
    };
  }

  function exportTableExcelCsv(state, tableName) {
    const { fileName, csvContent } = buildTableExcelCsv(state, tableName);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function saveToGoogleDriveOrPrompt(db, ctx, { fileName, mimeType, content }) {
    try {
      const saved = await db.saveFileToGoogleDrive({ fileName, mimeType, content });
      if (ctx.sound) ctx.sound.success();
      ctx.toast(`Guardado en Drive (carpeta GO CLASS): ${saved.name || fileName}`);
    } catch (err) {
      if (err && err.code === 'NEED_DRIVE_AUTH') {
        ctx.openModal(`
          <h3 style="margin-top:0;">Conectar Google Drive</h3>
          <p style="font-size:0.86rem;color:var(--text-muted);">
            Para guardar archivos en tu carpeta <strong>GO CLASS</strong> de Google Drive, inicia sesión con Google y acepta el permiso de Drive.
          </p>
          <div style="display:flex;justify-content:flex-end;gap:0.5rem;flex-wrap:wrap;">
            <button type="button" class="btn" data-close-modal>Cancelar</button>
            <button type="button" id="drive-auth-go-btn" class="btn btn-primary">Conectar con Google</button>
          </div>
        `, (modal) => {
          modal.querySelector('#drive-auth-go-btn').addEventListener('click', () => {
            ctx.closeModal();
            const redirectTo = encodeURIComponent(window.location.origin + window.location.pathname);
            const scopes = encodeURIComponent('https://www.googleapis.com/auth/drive.file');
            window.location.href = `${db.meta.supabaseUrl.replace(/\/$/, '')}/auth/v1/authorize?provider=google&scopes=${scopes}&redirect_to=${redirectTo}`;
          });
        });
        return;
      }
      ctx.toast(err.message || 'No se pudo guardar en Google Drive.');
    }
  }

  function renderAdminMasterView(container, ctx) {
    const db = global.GoClassDB;
    const state = db.state;
    const meta = db.meta;

    const tables = [
      { key: 'classSections', label: `Secciones (${(state.classSections || []).length})` },
      { key: 'subjects', label: `Materias (${(state.subjects || []).length})` },
      { key: 'rooms', label: `Salones (${(state.rooms || []).length})` },
      { key: 'specialSpaces', label: `Esp. Especiales (${(state.specialSpaces || []).length})` },
      { key: 'curriculum', label: `Carga Acad. (${(state.curriculum || []).length})` },
      { key: 'coverages', label: `Coberturas (${(state.coverages || []).length})` },
      { key: 'students', label: `Estudiantes (${state.students.length})` },
      { key: 'teachers', label: `Docentes (${state.teachers.length})` },
      { key: 'schedules', label: `Horarios (${state.schedules.length})` },
      { key: 'attendance', label: `Asistencia (${state.attendance.length})` },
      { key: 'logs', label: `Bitácora (${state.logs.length})` },
      { key: 'teacherReminders', label: `Recordatorios (${(state.teacherReminders || []).length})` },
      { key: 'lessonPlans', label: `Temas (${(state.lessonPlans || []).length})` },
      { key: 'gradebookActivities', label: `Cuadros (${(state.gradebookActivities || []).length})` },
      { key: 'notices', label: `Avisos (${(state.notices || []).length})` }
    ];
    const knownGrades = Array.from(new Set([
      ...state.students.map((s) => s.grade),
      ...state.schedules.map((sc) => sc.grade)
    ].filter(Boolean)));

    const rows = state[activeAuditTable] || [];

    container.innerHTML = `
      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">🎨 Identidad Visual</h3>
            <span class="badge badge-primary">Institución</span>
          </div>
          <form id="admin-branding-form">
            <div class="field">
              <label for="brand-school-input">Nombre oficial de la institución</label>
              <input id="brand-school-input" class="input" value="${esc(state.branding.schoolName)}" required />
            </div>
            <div class="field">
              <label for="brand-tagline-input">Subtítulo / Lema</label>
              <input id="brand-tagline-input" class="input" value="${esc(state.branding.tagline)}" />
            </div>
            <div class="grid-2">
              <div class="field">
                <label for="brand-primary-input">Color principal</label>
                <input id="brand-primary-input" type="color" class="input" style="height:44px;padding:0.2rem;" value="${esc(state.branding.primaryColor)}" />
              </div>
              <div class="field">
                <label for="brand-accent-input">Color secundario</label>
                <input id="brand-accent-input" type="color" class="input" style="height:44px;padding:0.2rem;" value="${esc(state.branding.accentColor)}" />
              </div>
            </div>
            <div class="field">
              <label for="brand-domain-input">Dominio Google OAuth (opcional; vacío = cuentas personales @gmail.com)</label>
              <input id="brand-domain-input" class="input" value="${esc(state.settings.oauthDomain || '')}" placeholder="Vacío para @gmail.com" />
            </div>
            <div class="field">
              <label for="brand-fb-input">Página oficial de Facebook del Instituto (visible en Portal Estudiante)</label>
              <input id="brand-fb-input" type="url" class="input" value="${esc(state.branding.facebookPageUrl || '')}" placeholder="https://www.facebook.com/tuinstituto" />
            </div>
            <div class="grid-2">
              <div class="field">
                <label for="brand-grades-url-input">Portal externo de notas (opcional)</label>
                <input id="brand-grades-url-input" type="url" class="input" value="${esc(state.branding.gradesPortalUrl || '')}" placeholder="https://sites.google.com/..." />
              </div>
              <div class="field">
                <label for="brand-grades-label-input">Nombre del botón de notas</label>
                <input id="brand-grades-label-input" class="input" value="${esc(state.branding.gradesPortalLabel || '')}" placeholder="ej. SIRCA-IBC (Notas)" />
              </div>
            </div>
            <div style="border-top:1px solid var(--border);margin:0.8rem 0;padding-top:0.75rem;">
              <strong style="display:block;font-size:0.86rem;margin-bottom:0.5rem;">🕒 Horario Base del Establecimiento</strong>
              <div class="field">
                <label for="admin-edu-level">Nivel educativo</label>
                <select id="admin-edu-level" class="select">
                  <option value="medio" ${(state.settings.educationLevel || 'medio') === 'medio' ? 'selected' : ''}>Nivel Medio (Básico / Diversificado)</option>
                  <option value="primaria" ${state.settings.educationLevel === 'primaria' ? 'selected' : ''}>Nivel Primario</option>
                  <option value="otro" ${state.settings.educationLevel === 'otro' ? 'selected' : ''}>Preprimaria / Otro</option>
                </select>
              </div>
              <div class="field">
                <label>Días de funcionamiento</label>
                <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                  ${global.GoClassTime.SCHOOL_DAYS.map((d) => {
                    const checked = global.GoClassTime.getActiveSchoolDays(state.settings).some((ad) => ad.key === d.key);
                    return `<label style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.78rem;background:var(--surface-muted);padding:0.2rem 0.45rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="admin-school-days" value="${d.key}" ${checked ? 'checked' : ''} /> ${esc(d.label.slice(0, 3))}</label>`;
                  }).join('')}
                </div>
              </div>
              <div class="grid-3">
                <div class="field">
                  <label for="est-start-input">Apertura</label>
                  <input id="est-start-input" type="time" class="input" value="${esc(state.settings.schoolStartTime || '13:00')}" />
                </div>
                <div class="field">
                  <label for="est-end-input">Cierre</label>
                  <input id="est-end-input" type="time" class="input" value="${esc(state.settings.schoolEndTime || '18:00')}" />
                </div>
                <div class="field">
                  <label for="est-period-min">Período base (min)</label>
                  <input id="est-period-min" type="number" min="15" max="90" step="5" class="input" value="${esc(state.settings.defaultPeriodMinutes || 30)}" />
                </div>
              </div>
              <div class="grid-2">
                <div class="field">
                  <label for="est-recess-start">Recreo sugerido inicio</label>
                  <input id="est-recess-start" type="time" class="input" value="${esc(state.settings.recessStartTime || '15:00')}" />
                </div>
                <div class="field">
                  <label for="est-recess-end">Recreo sugerido fin</label>
                  <input id="est-recess-end" type="time" class="input" value="${esc(state.settings.recessEndTime || '15:30')}" />
                </div>
              </div>
            </div>
            <div class="field">
              <label for="brand-logo-file">Subir logo institucional (PNG/JPG/SVG)</label>
              <input id="brand-logo-file" type="file" accept="image/*" class="input" />
            </div>
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
              <button type="submit" class="btn btn-primary">Guardar Identidad</button>
              <button type="button" id="brand-reset-logo" class="btn">Logo por defecto</button>
            </div>
          </form>
          ${knownGrades.length > 0 ? `
            <div style="border-top:1px solid var(--border);margin-top:0.9rem;padding-top:0.8rem;">
              <strong style="display:block;font-size:0.86rem;margin-bottom:0.45rem;">🎨 Colores por Grado</strong>
              <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                ${knownGrades.map((g) => {
                  const gt = db.getGradeTheme(g);
                  return `
                    <label class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};cursor:pointer;">
                      <input type="color" data-admin-grade-color="${esc(g)}" value="${esc(gt.color)}" style="width:22px;height:22px;border:none;padding:0;background:none;cursor:pointer;" />
                      <span>${esc(g)}</span>
                    </label>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">🏢 Instituciones y Nube</h3>
            <span class="badge badge-neutral">${esc(state.tenantId)}</span>
          </div>

          <div class="field">
            <label for="tenant-select">Institución activa</label>
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
              <select id="tenant-select" class="select" style="flex:1;min-width:160px;">
                ${meta.tenants.map((t) => `<option value="${esc(t)}" ${t === state.tenantId ? 'selected' : ''}>${esc(t)}</option>`).join('')}
              </select>
              <button type="button" id="switch-tenant-btn" class="btn">Cambiar</button>
              <button type="button" id="copy-tenant-link-btn" class="btn" title="Copiar enlace directo para esta institución">🔗 Copiar enlace</button>
            </div>
          </div>

          <div class="field">
            <label for="new-tenant-input">🚀 Entregar a nuevo colegio (Alta rápida en 1 minuto)</label>
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
              <input id="new-tenant-input" class="input" style="flex:1;min-width:160px;" placeholder="Nombre del colegio (ej. Colegio San José)" />
              <input id="new-tenant-director-email" type="email" class="input" style="flex:1;min-width:170px;" placeholder="Correo Google del Director" />
              <select id="new-tenant-plan" class="select" style="width:auto;min-width:135px;">
                <option value="pro">Plan Pro (30 días)</option>
                <option value="gratis">Prueba Nube (14 días)</option>
              </select>
              <button type="button" id="create-tenant-btn" class="btn btn-primary">Crear y generar enlace</button>
            </div>
          </div>

          ${(() => {
            const subInfo = db.getSubscriptionInfo ? db.getSubscriptionInfo() : { planTier: 'pro', planExpiresAt: '', expired: false };
            const statusBadge = subInfo.expired
              ? '<span class="badge badge-danger">Vencida</span>'
              : subInfo.planExpiresAt
                ? `<span class="badge badge-success">Activa hasta ${esc(subInfo.planExpiresAt)}</span>`
                : '<span class="badge badge-neutral">Sin vencimiento</span>';
            return `
              <div style="border-top:1px solid var(--border);padding-top:0.8rem;margin-top:0.8rem;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.55rem;">
                  <strong style="font-size:0.88rem;">📅 Suscripción de esta institución</strong>
                  ${statusBadge}
                </div>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
                  <select id="admin-plan-tier" class="select" style="width:auto;min-width:150px;">
                    <option value="pro" ${subInfo.planTier !== 'gratis' ? 'selected' : ''}>Plan Completo</option>
                    <option value="gratis" ${subInfo.planTier === 'gratis' ? 'selected' : ''}>Prueba en Nube</option>
                  </select>
                  <input id="admin-plan-expires" type="date" class="input" style="width:auto;" value="${esc(subInfo.planExpiresAt)}" />
                  <button type="button" class="btn btn-sm" data-plan-add-days="14">+14d</button>
                  <button type="button" class="btn btn-sm" data-plan-add-days="30">+30d</button>
                  <button type="button" class="btn btn-sm" data-plan-add-days="365">+1 año</button>
                  <button type="button" class="btn btn-sm" id="admin-plan-clear-exp">Sin límite</button>
                  <button type="button" class="btn btn-sm btn-primary" id="admin-save-plan-btn">Guardar suscripción</button>
                </div>
              </div>
            `;
          })()}

          <form id="cloud-config-form" style="border-top:1px solid var(--border);padding-top:0.8rem;margin-top:0.8rem;">
            <div class="field">
              <label for="cfg-supabase-url">Dirección de Supabase</label>
              <input id="cfg-supabase-url" class="input" value="${esc(meta.supabaseUrl)}" placeholder="https://xxxx.supabase.co" />
            </div>
            <div class="field">
              <label for="cfg-supabase-key">Clave pública de Supabase</label>
              <input id="cfg-supabase-key" type="password" class="input" value="${esc(meta.supabaseAnonKey)}" placeholder="eyJ..." />
            </div>
            <div class="grid-2">
              <div class="field">
                <label for="cfg-gemini-key">Clave de Google Gemini</label>
                <input id="cfg-gemini-key" type="password" class="input" value="${esc(meta.geminiApiKey)}" placeholder="AIza..." />
              </div>
              <div class="field">
                <label for="cfg-gemini-model">Modelo Gemini</label>
                <select id="cfg-gemini-model" class="select">
                  <option value="gemini-2.5-flash" ${meta.geminiModel === 'gemini-2.5-flash' ? 'selected' : ''}>gemini-2.5-flash</option>
                  <option value="gemini-2.5-flash-lite" ${meta.geminiModel === 'gemini-2.5-flash-lite' ? 'selected' : ''}>gemini-2.5-flash-lite</option>
                </select>
              </div>
            </div>
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
              <button type="submit" class="btn btn-primary">Guardar Conexión</button>
              <button type="button" id="cloud-push-now-btn" class="btn">Subir a la nube</button>
              <button type="button" id="cloud-pull-now-btn" class="btn">Traer de la nube</button>
              <button type="button" id="export-backup-btn" class="btn">Exportar respaldo</button>
              <button type="button" id="backup-drive-btn" class="btn">Respaldo en Drive</button>
              <button type="button" id="import-backup-btn" class="btn">Importar respaldo</button>
              <input type="file" id="import-backup-file" accept=".json,application/json" style="display:none;" />
              <button type="button" id="reset-zero-btn" class="btn btn-danger">Vaciar datos actuales</button>
            </div>
          </form>

          <form id="admin-directors-form" style="border-top:1px solid var(--border);padding-top:0.8rem;margin-top:0.8rem;">
            <div class="field">
              <label for="admin-director-emails">Correos autorizados para Dirección (uno por línea)</label>
              <textarea id="admin-director-emails" class="input" rows="2" placeholder="director@gmail.com">${esc(db.getDirectorEmails().join('\n'))}</textarea>
            </div>
            <div class="field">
              <label for="admin-director-code">Contraseña opcional de acceso directo a Dirección</label>
              <input id="admin-director-code" type="text" class="input" value="${esc(db.getDirectorAccessCode())}" placeholder="Vacío = solo Google" />
            </div>
            <button type="submit" class="btn btn-sm btn-primary">Guardar Directores Autorizados</button>
          </form>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">📋 Registros del sistema</h3>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;">
            ${tables.map((t) => `<button type="button" class="btn btn-sm ${t.key === activeAuditTable ? 'btn-primary' : ''}" data-audit-tab="${t.key}">${esc(t.label)}</button>`).join('')}
            <button type="button" id="audit-export-csv-btn" class="btn btn-sm btn-primary">Descargar Excel</button>
            <button type="button" id="audit-drive-csv-btn" class="btn btn-sm">Guardar en Drive</button>
            ${['students', 'teachers', 'subjects'].includes(activeAuditTable) ? `
              <button type="button" id="audit-import-csv-btn" class="btn btn-sm">Subir Excel</button>
              <input type="file" id="audit-import-csv-file" accept=".csv,text/csv" style="display:none;" />
            ` : ''}
            <button type="button" id="audit-edit-json-btn" class="btn btn-sm">JSON</button>
          </div>
        </div>

        ${rows.length === 0 ? `
          <div class="empty-state">
            <strong>Sin registros en esta sección</strong>
            <p style="margin:0.35rem 0 0;font-size:0.85rem;">Los datos aparecerán aquí cuando Dirección o Docentes los agreguen.</p>
          </div>
        ` : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Resumen de registro</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map((r) => `
                  <tr>
                    <td><code>${esc(r.id)}</code></td>
                    <td>${formatAuditSummary(state, activeAuditTable, r)}</td>
                    <td style="white-space:nowrap;">
                      <button type="button" class="btn btn-sm" data-audit-edit="${esc(r.id)}">Editar</button>
                      <button type="button" class="btn btn-sm btn-danger" data-audit-del="${esc(r.id)}">Borrar</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </section>
    `;

    // Handlers
    if (cloudTenantsLoadedFor !== state.tenantId && db.listCloudTenants) {
      cloudTenantsLoadedFor = state.tenantId;
      db.listCloudTenants().then((list) => {
        const sel = container.querySelector('#tenant-select');
        if (!sel || !list.length) return;
        const current = db.state.tenantId;
        const merged = Array.from(new Set([...db.meta.tenants, ...list.map((x) => x.id)]));
        const nameById = new Map(list.map((x) => [x.id, x.schoolName]));
        sel.innerHTML = merged.map((t) => {
          const label = t === 'colegio-principal' ? 'IBC Quezaltepeque (colegio-principal)' : (nameById.get(t) && nameById.get(t) !== t ? `${nameById.get(t)} (${t})` : t);
          return `<option value="${esc(t)}" ${t === current ? 'selected' : ''}>${esc(label)}</option>`;
        }).join('');
      }).catch(() => {});
    }

    container.querySelector('#admin-branding-form').addEventListener('submit', (e) => {
      e.preventDefault();
      db.updateBranding({
        schoolName: container.querySelector('#brand-school-input').value.trim() || 'GO CLASS',
        tagline: container.querySelector('#brand-tagline-input').value.trim(),
        primaryColor: container.querySelector('#brand-primary-input').value,
        accentColor: container.querySelector('#brand-accent-input').value,
        facebookPageUrl: container.querySelector('#brand-fb-input').value.trim(),
        gradesPortalUrl: container.querySelector('#brand-grades-url-input').value.trim(),
        gradesPortalLabel: container.querySelector('#brand-grades-label-input').value.trim()
      });
      const pickedAdminDays = Array.from(container.querySelectorAll('input[name="admin-school-days"]:checked')).map((i) => i.value);
      db.updateSettings({
        oauthDomain: container.querySelector('#brand-domain-input').value.trim(),
        educationLevel: container.querySelector('#admin-edu-level')?.value || 'medio',
        schoolDays: pickedAdminDays.length ? pickedAdminDays : ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'],
        schoolStartTime: container.querySelector('#est-start-input').value || '13:00',
        schoolEndTime: container.querySelector('#est-end-input').value || '18:00',
        defaultPeriodMinutes: Math.max(15, Number(container.querySelector('#est-period-min').value) || 30),
        recessStartTime: container.querySelector('#est-recess-start').value || '15:00',
        recessEndTime: container.querySelector('#est-recess-end').value || '15:30'
      });
      ctx.applyBranding();
      ctx.toast('Identidad y horario del establecimiento actualizados.');
    });

    container.querySelector('#brand-logo-file').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        db.updateBranding({ logoDataUrl: reader.result });
        ctx.applyBranding();
        ctx.toast('Logo institucional cargado.');
      };
      reader.readAsDataURL(file);
    });

    container.querySelector('#brand-reset-logo').addEventListener('click', () => {
      db.updateBranding({ logoDataUrl: './assets/icon.svg' });
      ctx.applyBranding();
      ctx.toast('Logo restablecido.');
    });

    container.querySelectorAll('[data-admin-grade-color]').forEach((inp) => {
      inp.addEventListener('change', () => {
        db.setGradeColor(inp.dataset.adminGradeColor, inp.value);
        ctx.render();
        ctx.toast(`Color actualizado para ${inp.dataset.adminGradeColor}.`);
      });
    });

    container.querySelector('#switch-tenant-btn').addEventListener('click', () => {
      try {
        const id = container.querySelector('#tenant-select').value;
        db.switchTenant(id);
        ctx.applyBranding();
        ctx.render();
        ctx.toast(`Institución activa: ${id}`);
      } catch (err) {
        ctx.toast(err.message);
      }
    });

    const copyLinkBtn = container.querySelector('#copy-tenant-link-btn');
    if (copyLinkBtn) {
      copyLinkBtn.addEventListener('click', async () => {
        const directUrl = `${window.location.origin}${window.location.pathname}?colegio=${encodeURIComponent(db.state.tenantId)}`;
        try {
          await navigator.clipboard.writeText(directUrl);
          ctx.toast('Enlace copiado al portapapeles.');
        } catch (_) {
          window.prompt('Copia este enlace directo:', directUrl);
        }
      });
    }

    container.querySelector('#create-tenant-btn').addEventListener('click', () => {
      try {
        const rawName = (container.querySelector('#new-tenant-input').value || '').trim();
        const dirEmail = (container.querySelector('#new-tenant-director-email')?.value || '').trim().toLowerCase();
        const planTier = container.querySelector('#new-tenant-plan')?.value || 'pro';
        if (!rawName) return ctx.toast('Escribe el nombre del colegio.');
        db.switchTenant(rawName);
        db.updateBranding({ schoolName: rawName });
        if (dirEmail && dirEmail.includes('@')) {
          db.setDirectorEmails([dirEmail]);
        }
        const expDays = planTier === 'gratis' ? 14 : 30;
        const expD = new Date();
        expD.setDate(expD.getDate() + expDays);
        const expStr = `${expD.getFullYear()}-${String(expD.getMonth() + 1).padStart(2, '0')}-${String(expD.getDate()).padStart(2, '0')}`;
        db.updateSettings({ planTier, planExpiresAt: expStr });
        db.pushCloudNow().catch(() => {});
        ctx.applyBranding();
        ctx.render();

        const baseUrl = `${window.location.origin}${window.location.pathname}`;
        const schoolLink = `${baseUrl}?colegio=${encodeURIComponent(db.state.tenantId)}`;
        const planLabel = planTier === 'pro' ? 'Plan Pro' : 'Muestra Gratis';
        const welcomeMsg = [
          `¡Hola! Ya está listo el acceso de ${rawName} en GO CLASS (${planLabel}).`,
          '',
          '🔗 Enlace oficial de tu establecimiento:',
          schoolLink,
          '',
          '📌 Pasos para iniciar:',
          '1. Abre el enlace y toca "Director / Coordinador".',
          `2. Inicia sesión con tu cuenta de Google${dirEmail ? ` (${dirEmail})` : ''}.`,
          '3. Sigue el asistente guiado para configurar tu horario y compartir el mismo enlace con tus docentes y estudiantes.'
        ].join('\n');

        ctx.openModal(`
          <h3 style="margin-top:0;">🚀 Colegio listo para entregar</h3>
          <p style="font-size:0.86rem;color:var(--text-muted);margin-top:0.2rem;">
            <strong>${esc(rawName)}</strong> · ${esc(planLabel)}${dirEmail ? ` · Director: <strong>${esc(dirEmail)}</strong>` : ''}
          </p>
          <div class="field">
            <label for="onboard-link-out">Enlace único del establecimiento</label>
            <input id="onboard-link-out" class="input" value="${esc(schoolLink)}" readonly />
          </div>
          <div class="field">
            <label for="onboard-msg-out">Mensaje de bienvenida listo para enviar</label>
            <textarea id="onboard-msg-out" class="textarea" rows="8" readonly>${esc(welcomeMsg)}</textarea>
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;justify-content:flex-end;">
            <button type="button" id="onboard-copy-link" class="btn btn-sm">Copiar enlace</button>
            <button type="button" id="onboard-copy-msg" class="btn btn-sm btn-primary">Copiar mensaje</button>
            <a href="https://wa.me/?text=${encodeURIComponent(welcomeMsg)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm" style="background:#16a34a;border-color:#16a34a;color:#fff;text-decoration:none;">Enviar por WhatsApp</a>
            <button type="button" class="btn btn-sm" data-close-modal>Cerrar</button>
          </div>
        `, (modal) => {
          modal.querySelector('#onboard-copy-link').addEventListener('click', () => {
            navigator.clipboard?.writeText(schoolLink).catch(() => {});
            ctx.toast('Enlace copiado.');
          });
          modal.querySelector('#onboard-copy-msg').addEventListener('click', () => {
            navigator.clipboard?.writeText(welcomeMsg).catch(() => {});
            ctx.toast('Mensaje de bienvenida copiado.');
          });
        });
      } catch (err) {
        ctx.toast(err.message);
      }
    });

    const planTierSel = container.querySelector('#admin-plan-tier');
    const planExpInp = container.querySelector('#admin-plan-expires');
    container.querySelectorAll('[data-plan-add-days]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const days = Number(btn.dataset.planAddDays) || 30;
        const base = new Date();
        base.setDate(base.getDate() + days);
        if (planExpInp) {
          planExpInp.value = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
        }
      });
    });
    const clearExpBtn = container.querySelector('#admin-plan-clear-exp');
    if (clearExpBtn && planExpInp) {
      clearExpBtn.addEventListener('click', () => { planExpInp.value = ''; });
    }
    const savePlanBtn = container.querySelector('#admin-save-plan-btn');
    if (savePlanBtn) {
      savePlanBtn.addEventListener('click', () => {
        db.updateSettings({
          planTier: planTierSel?.value || 'pro',
          planExpiresAt: (planExpInp?.value || '').trim()
        });
        db.pushCloudNow().catch(() => {});
        ctx.render();
        ctx.toast('Suscripción actualizada.');
      });
    }

    container.querySelector('#cloud-config-form').addEventListener('submit', (e) => {
      e.preventDefault();
      db.updateCloudConfig({
        supabaseUrl: container.querySelector('#cfg-supabase-url').value.trim(),
        supabaseAnonKey: container.querySelector('#cfg-supabase-key').value.trim(),
        geminiApiKey: container.querySelector('#cfg-gemini-key').value.trim(),
        geminiModel: container.querySelector('#cfg-gemini-model').value
      });
      ctx.toast('Conexión guardada.');
    });

    const pushBtn = container.querySelector('#cloud-push-now-btn');
    if (pushBtn) {
      pushBtn.addEventListener('click', async () => {
        pushBtn.disabled = true;
        try {
          db.updateCloudConfig({
            supabaseUrl: container.querySelector('#cfg-supabase-url').value.trim(),
            supabaseAnonKey: container.querySelector('#cfg-supabase-key').value.trim()
          });
          await db.pushCloudNow();
          ctx.toast('Datos subidos a la nube.');
        } catch (err) {
          ctx.toast(err.message || 'No se pudo subir a la nube.');
        } finally {
          pushBtn.disabled = false;
        }
      });
    }

    const pullBtn = container.querySelector('#cloud-pull-now-btn');
    if (pullBtn) {
      pullBtn.addEventListener('click', async () => {
        pullBtn.disabled = true;
        try {
          db.updateCloudConfig({
            supabaseUrl: container.querySelector('#cfg-supabase-url').value.trim(),
            supabaseAnonKey: container.querySelector('#cfg-supabase-key').value.trim()
          });
          const found = await db.pullCloudNow();
          ctx.applyBranding();
          ctx.render();
          ctx.toast(found ? 'Datos descargados de la nube.' : 'Aún no hay datos guardados en la nube.');
        } catch (err) {
          ctx.toast(err.message || 'No se pudo descargar de la nube.');
        } finally {
          pullBtn.disabled = false;
        }
      });
    }

    const dirEmailsForm = container.querySelector('#admin-directors-form');
    if (dirEmailsForm) {
      dirEmailsForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const saved = db.setDirectorEmails(container.querySelector('#admin-director-emails').value);
        const codeInp = container.querySelector('#admin-director-code');
        if (codeInp) db.setDirectorAccessCode(codeInp.value);
        ctx.toast(`Directores autorizados actualizados (${saved.length}).`);
        ctx.render();
      });
    }

    const expBackupBtn = container.querySelector('#export-backup-btn');
    if (expBackupBtn) {
      expBackupBtn.addEventListener('click', () => {
        const snapshot = JSON.stringify(db.state, null, 2);
        const blob = new Blob([snapshot], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const dateTag = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = `goclass-respaldo-${db.state.tenantId}-${dateTag}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        ctx.toast('Respaldo JSON descargado.');
      });
    }

    const backupDriveBtn = container.querySelector('#backup-drive-btn');
    if (backupDriveBtn) {
      backupDriveBtn.addEventListener('click', async () => {
        backupDriveBtn.disabled = true;
        try {
          const dateTag = new Date().toISOString().slice(0, 10);
          await saveToGoogleDriveOrPrompt(db, ctx, {
            fileName: `goclass-respaldo-${db.state.tenantId}-${dateTag}.json`,
            mimeType: 'application/json;charset=utf-8',
            content: JSON.stringify(db.state, null, 2)
          });
        } finally {
          backupDriveBtn.disabled = false;
        }
      });
    }

    const impBackupBtn = container.querySelector('#import-backup-btn');
    const impBackupFile = container.querySelector('#import-backup-file');
    if (impBackupBtn && impBackupFile) {
      impBackupBtn.addEventListener('click', () => impBackupFile.click());
      impBackupFile.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || '{}'));
            if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.students)) {
              throw new Error('El archivo no es un respaldo válido de GO CLASS.');
            }
            db.state = { ...db.state, ...parsed, tenantId: db.state.tenantId };
            db._persist('import-backup');
            ctx.applyBranding();
            ctx.render();
            ctx.toast('Respaldo restaurado correctamente.');
          } catch (err) {
            ctx.toast(err.message || 'No se pudo leer el respaldo.');
          }
        };
        reader.readAsText(file);
        impBackupFile.value = '';
      });
    }

    container.querySelector('#reset-zero-btn').addEventListener('click', () => {
      ctx.confirmHold({
        title: `Reiniciar "${state.tenantId}" a 0`,
        message: 'Se borrarán TODOS los estudiantes, docentes, materias, secciones, salones, horarios y asistencias de esta institución. Esta acción no se puede deshacer.',
        holdLabel: 'Sostener para reiniciar a 0',
        holdMs: 1800,
        onConfirm: () => {
          db.resetTenantToZero();
          ctx.render();
          ctx.toast('Tenant reiniciado a 0 registros.');
        }
      });
    });

    const csvExportBtn = container.querySelector('#audit-export-csv-btn');
    if (csvExportBtn) {
      csvExportBtn.addEventListener('click', () => {
        exportTableExcelCsv(state, activeAuditTable);
        ctx.toast(`Excel (${activeAuditTable}) descargado.`);
      });
    }

    const csvDriveBtn = container.querySelector('#audit-drive-csv-btn');
    if (csvDriveBtn) {
      csvDriveBtn.addEventListener('click', async () => {
        csvDriveBtn.disabled = true;
        try {
          const { fileName, csvContent } = buildTableExcelCsv(state, activeAuditTable);
          await saveToGoogleDriveOrPrompt(db, ctx, {
            fileName,
            mimeType: 'text/csv;charset=utf-8',
            content: csvContent
          });
        } finally {
          csvDriveBtn.disabled = false;
        }
      });
    }

    const csvImportBtn = container.querySelector('#audit-import-csv-btn');
    const csvImportFile = container.querySelector('#audit-import-csv-file');
    if (csvImportBtn && csvImportFile) {
      csvImportBtn.addEventListener('click', () => csvImportFile.click());
      csvImportFile.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const { rows: csvRows } = parseCsvText(reader.result);
          if (!csvRows.length) {
            ctx.toast('El archivo CSV está vacío o no tiene filas.');
            return;
          }
          const current = state[activeAuditTable] || [];
          const byId = new Map(current.map((x) => [x.id, x]));
          const seenIds = new Set();
          const toAdd = [];
          const toUpdate = [];
          let unchangedCount = 0;

          const normRow = (raw) => {
            if (activeAuditTable === 'students') {
              return {
                id: (raw['ID'] || '').trim(),
                fullName: (raw['Nombre Completo'] || raw['Nombre'] || '').trim(),
                grade: (raw['Grado'] || '').trim(),
                section: (raw['Seccion'] || raw['Sección'] || '').trim() || 'Sección A',
                email: (raw['Correo'] || '').trim(),
                guardianPhone: (raw['Telefono Encargado'] || raw['Teléfono'] || '').trim(),
                healthStatus: (raw['Salud'] || '').trim()
              };
            }
            if (activeAuditTable === 'teachers') {
              const subsRaw = (raw['Materias'] || '').trim();
              const maxP = Number(raw['Max Periodos Semanales'] || 0);
              return {
                id: (raw['ID'] || '').trim(),
                fullName: (raw['Nombre Completo'] || raw['Nombre'] || '').trim(),
                email: (raw['Correo'] || '').trim(),
                specialty: (raw['Especialidad'] || 'General').trim(),
                subjects: subsRaw ? subsRaw.split(/[;,|]+/).map((s) => s.trim()).filter(Boolean) : [],
                maxWeeklyPeriods: maxP > 0 ? maxP : null
              };
            }
            return {
              id: (raw['ID'] || '').trim(),
              grade: (raw['Grado'] || '').trim(),
              name: (raw['Materia'] || '').trim(),
              weeklyPeriods: Number(raw['Periodos Semana'] || 0) || null,
              priority: (raw['Prioridad'] || 'normal').trim() || 'normal',
              color: (raw['Color'] || '').trim()
            };
          };

          csvRows.forEach((raw) => {
            const nr = normRow(raw);
            if ((activeAuditTable === 'subjects' && !nr.name) || (activeAuditTable !== 'subjects' && !nr.fullName)) return;
            const existing = nr.id && byId.get(nr.id);
            if (existing) {
              seenIds.add(existing.id);
              const changes = [];
              if (activeAuditTable === 'students') {
                if (existing.fullName !== nr.fullName) changes.push('Nombre');
                if (existing.grade !== nr.grade) changes.push('Grado');
                if (existing.section !== nr.section) changes.push('Sección');
                if ((existing.email || '') !== nr.email) changes.push('Correo');
                if ((existing.guardianPhone || '') !== nr.guardianPhone) changes.push('Teléfono');
                if ((existing.healthStatus || '') !== nr.healthStatus) changes.push('Salud');
              } else if (activeAuditTable === 'teachers') {
                if (existing.fullName !== nr.fullName) changes.push('Nombre');
                if ((existing.email || '') !== nr.email) changes.push('Correo');
                if ((existing.specialty || 'General') !== nr.specialty) changes.push('Especialidad');
                if ((existing.subjects || []).join('; ') !== nr.subjects.join('; ')) changes.push('Materias');
                if ((existing.maxWeeklyPeriods || null) !== nr.maxWeeklyPeriods) changes.push('Tope');
              } else if (tableName === 'attendance') {
      const statusMap = { present: 'Presente', absent: 'Ausente', late: 'Tarde', late_office: 'Tarde en Dirección', excused: 'Permiso' };
      const roleMap = { director: 'Dirección', teacher: 'Docente', admin: 'Admin' };
      headers = ['Fecha', 'Hora', 'Estudiante', 'Grado', 'Seccion', 'Estado', 'Registrado por', 'Docente', 'ID'];
      matrix = rows.map((r) => {
        const st = (state.students || []).find((s) => s.id === r.studentId);
        const tc = (state.teachers || []).find((t) => t.id === r.takenByTeacherId);
        let timeStr = '';
        try {
          if (r.updatedAt) timeStr = new Date(r.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch (_) {}
        return [
          r.date || '',
          timeStr,
          st ? st.fullName : (r.studentId || ''),
          st ? st.grade : '',
          st ? st.section : '',
          statusMap[r.status] || r.status || '',
          roleMap[r.sourceRole] || r.sourceRole || '',
          tc ? tc.fullName : '',
          r.id || ''
        ];
      });
    } else if (tableName === 'coverages') {
      headers = ['Fecha', 'Dia', 'Inicio', 'Fin', 'Grado', 'Seccion', 'Materia', 'Titular', 'Suplente', 'ID'];
      matrix = rows.map((r) => {
        const orig = (state.teachers || []).find((t) => t.id === r.originalTeacherId);
        const cov = (state.teachers || []).find((t) => t.id === r.coverTeacherId);
        return [r.date || '', r.dayOfWeek || '', r.startTime || '', r.endTime || '', r.grade || '', r.section || '', r.subject || '', orig ? orig.fullName : '', cov ? cov.fullName : '', r.id || ''];
      });
    } else {
                if (existing.grade !== nr.grade) changes.push('Grado');
                if (existing.name !== nr.name) changes.push('Materia');
                if ((existing.weeklyPeriods || null) !== nr.weeklyPeriods) changes.push('Períodos');
                if ((existing.priority || 'normal') !== nr.priority) changes.push('Prioridad');
              }
              if (changes.length) toUpdate.push({ existing, nr, changes });
              else unchangedCount++;
            } else if (tableName === 'attendance') {
      const statusMap = { present: 'Presente', absent: 'Ausente', late: 'Tarde', late_office: 'Tarde en Dirección', excused: 'Permiso' };
      const roleMap = { director: 'Dirección', teacher: 'Docente', admin: 'Admin' };
      headers = ['Fecha', 'Hora', 'Estudiante', 'Grado', 'Seccion', 'Estado', 'Registrado por', 'Docente', 'ID'];
      matrix = rows.map((r) => {
        const st = (state.students || []).find((s) => s.id === r.studentId);
        const tc = (state.teachers || []).find((t) => t.id === r.takenByTeacherId);
        let timeStr = '';
        try {
          if (r.updatedAt) timeStr = new Date(r.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch (_) {}
        return [
          r.date || '',
          timeStr,
          st ? st.fullName : (r.studentId || ''),
          st ? st.grade : '',
          st ? st.section : '',
          statusMap[r.status] || r.status || '',
          roleMap[r.sourceRole] || r.sourceRole || '',
          tc ? tc.fullName : '',
          r.id || ''
        ];
      });
    } else if (tableName === 'coverages') {
      headers = ['Fecha', 'Dia', 'Inicio', 'Fin', 'Grado', 'Seccion', 'Materia', 'Titular', 'Suplente', 'ID'];
      matrix = rows.map((r) => {
        const orig = (state.teachers || []).find((t) => t.id === r.originalTeacherId);
        const cov = (state.teachers || []).find((t) => t.id === r.coverTeacherId);
        return [r.date || '', r.dayOfWeek || '', r.startTime || '', r.endTime || '', r.grade || '', r.section || '', r.subject || '', orig ? orig.fullName : '', cov ? cov.fullName : '', r.id || ''];
      });
    } else {
              toAdd.push(nr);
            }
          });

          const toRemove = current.filter((x) => !seenIds.has(x.id));
          if (toAdd.length === 0 && toUpdate.length === 0 && toRemove.length === 0) {
            ctx.toast('La base de datos ya está actualizada: 0 cambios.');
            return;
          }

          ctx.openModal(`
            <h3 style="margin-top:0;">Comparación de Excel (${esc(activeAuditTable)})</h3>
            <div style="display:grid;gap:0.45rem;margin:0.75rem 0;">
              <div class="alert-banner alert-info"><strong>${toAdd.length}</strong> registro(s) nuevo(s) por agregar</div>
              <div class="alert-banner alert-warning"><strong>${toUpdate.length}</strong> registro(s) modificado(s) por actualizar</div>
              <div class="alert-banner" style="background:var(--surface-muted);"><strong>${toRemove.length}</strong> registro(s) actuales que no vienen en el Excel · ${unchangedCount} sin cambios</div>
            </div>
            ${toUpdate.length ? `
              <div style="max-height:140px;overflow:auto;font-size:0.78rem;margin-bottom:0.65rem;padding:0.5rem;background:var(--surface-muted);border-radius:10px;">
                ${toUpdate.slice(0, 12).map((u) => `<div>• <strong>${esc(u.nr.fullName || u.nr.name)}</strong>: ${esc(u.changes.join(', '))}</div>`).join('')}
              </div>
            ` : ''}
            ${toRemove.length ? `
              <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.82rem;margin-bottom:0.75rem;cursor:pointer;">
                <input type="checkbox" id="csv-apply-deletes" />
                <span>Eliminar también los ${toRemove.length} registro(s) que faltan en el Excel</span>
              </label>
            ` : ''}
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="button" id="csv-confirm-apply" class="btn btn-primary">Aplicar cambios</button>
            </div>
          `, (modal) => {
            modal.querySelector('#csv-confirm-apply').addEventListener('click', () => {
              const delMissing = Boolean(modal.querySelector('#csv-apply-deletes')?.checked);
              if (activeAuditTable === 'students') {
                toUpdate.forEach((u) => db.updateStudent(u.existing.id, u.nr));
                toAdd.forEach((a) => {
                  try {
                    const [created] = db.bulkAddStudents(a.fullName, a.grade || '1ro Básico', a.section || 'A');
                    if (created && (a.email || a.guardianPhone)) {
                      db.updateStudent(created.id, { email: a.email || '', guardianPhone: a.guardianPhone || '' });
                    }
                  } catch (_) {}
                });
              } else if (activeAuditTable === 'teachers') {
                toUpdate.forEach((u) => db.updateTeacher(u.existing.id, u.nr));
                if (toAdd.length) db.addTeachersBulkOrSingle(toAdd);
              } else if (activeAuditTable === 'subjects') {
                toUpdate.forEach((u) => {
                  Object.assign(u.existing, u.nr);
                });
                toAdd.forEach((a) => {
                  try {
                    const { created } = db.addSubjects(a.name, a.grade ? [a.grade] : []);
                    const sub = created && created[0];
                    if (sub) {
                      if (a.weeklyPeriods) db.setSubjectWeeklyRule(sub.id, { weeklyPeriods: Number(a.weeklyPeriods) });
                      if (a.color) db.setSubjectColor(sub.id, a.color);
                    }
                  } catch (_) {}
                });
                db._persist('csv-subjects');
              }
              if (delMissing) {
                toRemove.forEach((r) => db.deleteTableRow(activeAuditTable, r.id));
              }
              ctx.closeModal();
              ctx.render();
              ctx.toast(`Cambios aplicados: +${toAdd.length}, ${toUpdate.length} editados${delMissing ? `, -${toRemove.length}` : ''}.`);
            });
          });
        };
        reader.readAsText(file, 'UTF-8');
        csvImportFile.value = '';
      });
    }

    container.querySelectorAll('[data-audit-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeAuditTable = btn.dataset.auditTab;
        ctx.render();
      });
    });

    container.querySelectorAll('[data-audit-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rowId = btn.dataset.auditDel;
        ctx.confirmHold({
          title: `Borrar registro de "${activeAuditTable}"`,
          message: `Se eliminará permanentemente el registro ${rowId} de la tabla ${activeAuditTable}.`,
          holdLabel: 'Sostener para borrar',
          onConfirm: () => {
            db.deleteTableRow(activeAuditTable, rowId);
            ctx.render();
            ctx.toast('Registro eliminado.');
          }
        });
      });
    });

    container.querySelectorAll('[data-audit-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = rows.find((r) => r.id === btn.dataset.auditEdit);
        if (!row) return;
        const editableKeys = Object.keys(row).filter(
          (k) => !['id', 'tenantId', 'createdAt', 'updatedAt'].includes(k) && (typeof row[k] === 'string' || typeof row[k] === 'number' || typeof row[k] === 'boolean' || row[k] === null)
        );
        ctx.openModal(`
          <h3 style="margin-top:0;">✏️ Editar registro (${esc(activeAuditTable)})</h3>
          <form id="audit-visual-form">
            <div style="display:flex;flex-direction:column;gap:0.5rem;max-height:300px;overflow-y:auto;margin-bottom:0.8rem;">
              ${editableKeys.map((k) => {
                const v = row[k];
                if (typeof v === 'boolean') {
                  return `<label style="display:flex;align-items:center;gap:0.45rem;font-size:0.86rem;"><input type="checkbox" data-af-key="${esc(k)}" data-af-type="bool" ${v ? 'checked' : ''} /> <strong>${esc(k)}</strong></label>`;
                }
                const isNum = typeof v === 'number';
                return `<div class="field" style="margin-bottom:0;">
                  <label class="mini-label">${esc(k)}</label>
                  <input class="input" type="${isNum ? 'number' : 'text'}" data-af-key="${esc(k)}" data-af-type="${isNum ? 'num' : 'str'}" value="${esc(v ?? '')}" />
                </div>`;
              }).join('')}
            </div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Guardar cambios</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#audit-visual-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const updated = { ...row };
            modal.querySelectorAll('[data-af-key]').forEach((inp) => {
              const k = inp.dataset.afKey;
              const tp = inp.dataset.afType;
              if (tp === 'bool') updated[k] = inp.checked;
              else if (tp === 'num') updated[k] = inp.value === '' ? null : Number(inp.value);
              else updated[k] = inp.value;
            });
            const nextRows = rows.map((r) => (r.id === row.id ? updated : r));
            db.replaceTableRows(activeAuditTable, nextRows);
            ctx.closeModal();
            ctx.render();
            ctx.toast('Registro actualizado.');
          });
        });
      });
    });

    container.querySelector('#audit-edit-json-btn').addEventListener('click', () => {
      ctx.openModal(`
        <h3 style="margin-top:0;">Auditoría JSON · ${esc(activeAuditTable)}</h3>
        <textarea id="audit-full-json" class="textarea" rows="14" style="font-family:monospace;font-size:0.8rem;">${esc(JSON.stringify(rows, null, 2))}</textarea>
        <div style="display:flex;justify-content:flex-end;gap:0.5rem;margin-top:0.8rem;">
          <button type="button" class="btn" data-close-modal>Cancelar</button>
          <button type="button" id="save-full-json" class="btn btn-primary">Aplicar tabla</button>
        </div>
      `, (modal) => {
        modal.querySelector('#save-full-json').addEventListener('click', () => {
          try {
            const parsed = JSON.parse(modal.querySelector('#audit-full-json').value);
            db.replaceTableRows(activeAuditTable, parsed);
            ctx.closeModal();
            ctx.render();
            ctx.toast('Tabla actualizada.');
          } catch (err) {
            ctx.toast('JSON inválido: ' + err.message);
          }
        });
      });
    });
  }

  global.GoClassAdminView = { renderAdminMasterView };
})(window);
