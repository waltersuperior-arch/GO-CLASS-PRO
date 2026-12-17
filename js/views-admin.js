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
            <label for="new-tenant-input">Crear nueva institución</label>
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
              <input id="new-tenant-input" class="input" style="flex:1;min-width:140px;" placeholder="ej. instituto-norte" />
              <input id="new-tenant-director-email" type="email" class="input" style="flex:1;min-width:170px;" placeholder="Correo del Director (ej. dir@gmail.com)" />
              <button type="button" id="create-tenant-btn" class="btn btn-primary">Crear</button>
            </div>
          </div>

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
            <button type="submit" class="btn btn-sm btn-primary">Guardar Directores Autorizados</button>
          </form>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">📋 Registros del sistema</h3>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
            ${tables.map((t) => `<button type="button" class="btn btn-sm ${t.key === activeAuditTable ? 'btn-primary' : ''}" data-audit-tab="${t.key}">${esc(t.label)}</button>`).join('')}
            <button type="button" id="audit-edit-json-btn" class="btn btn-sm">Editar JSON</button>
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
                    <td><code>${esc(JSON.stringify(r).slice(0, 140))}${JSON.stringify(r).length > 140 ? '…' : ''}</code></td>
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
    container.querySelector('#admin-branding-form').addEventListener('submit', (e) => {
      e.preventDefault();
      db.updateBranding({
        schoolName: container.querySelector('#brand-school-input').value.trim() || 'GO CLASS',
        tagline: container.querySelector('#brand-tagline-input').value.trim(),
        primaryColor: container.querySelector('#brand-primary-input').value,
        accentColor: container.querySelector('#brand-accent-input').value,
        facebookPageUrl: container.querySelector('#brand-fb-input').value.trim()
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
      const id = container.querySelector('#tenant-select').value;
      db.switchTenant(id);
      ctx.applyBranding();
      ctx.render();
      ctx.toast(`Institución activa: ${id}`);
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
        const id = container.querySelector('#new-tenant-input').value;
        const dirEmail = (container.querySelector('#new-tenant-director-email')?.value || '').trim().toLowerCase();
        db.switchTenant(id);
        if (dirEmail && dirEmail.includes('@')) {
          db.setDirectorEmails([dirEmail]);
        }
        ctx.applyBranding();
        ctx.render();
        ctx.toast(dirEmail ? `Institución "${db.state.tenantId}" creada (Director: ${dirEmail}).` : `Institución "${db.state.tenantId}" creada.`);
      } catch (err) {
        ctx.toast(err.message);
      }
    });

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
