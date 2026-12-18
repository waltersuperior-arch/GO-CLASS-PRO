(function (global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const TOTAL_STEPS = 6;
  const GRADE_SUGGESTIONS = ['1ro Básico', '2do Básico', '3ro Básico', '4to Bachillerato', '5to Bachillerato', '4to Perito', '5to Perito', '6to Perito'];

  function openSetupWizard(ctx, initialStep = 0) {
    let step = Math.max(0, Math.min(TOTAL_STEPS, initialStep));
    const db = global.GoClassDB;
    const L = global.GoClassListen;

    function dismissAndClose(goToSchedule = false) {
      db.updateSettings({ wizardDismissed: true });
      ctx.closeModal();
      if (goToSchedule) {
        global.GoClassScheduleViews.openAnnualEditor();
        ctx.session.activeTab = 'director-teachers';
        ctx.render();
        ctx.toast('📍 Estás en: Menú → Horarios y Doc. → Constructor de Horarios');
        setTimeout(() => {
          const target = document.getElementById('schedule-builder-card');
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
        return;
      }
      ctx.render();
    }

    function renderStep() {
      const state = db.state;
      const settings = state.settings;
      const sections = db.getAllSections();
      const subjects = state.subjects || [];
      const teachers = state.teachers;
      const rooms = state.rooms || [];
      const specialSpaces = state.specialSpaces || [];

      const pct = step === 0 ? 0 : Math.round((step / TOTAL_STEPS) * 100);
      const progressHtml = step === 0 ? '' : `
        <div class="wiz-duo-head">
          <button type="button" id="wiz-prev-top" class="btn btn-sm" style="min-height:32px;padding:0.2rem 0.55rem;" title="Paso anterior">←</button>
          <div class="wiz-duo-progress" aria-label="Progreso ${pct}%">
            <div class="wiz-duo-bar" style="width:${pct}%;"></div>
          </div>
          <span style="font-size:0.76rem;font-weight:800;color:var(--text-muted);font-variant-numeric:tabular-nums;">${step}/${TOTAL_STEPS}</span>
          <button type="button" id="wiz-x-close" class="btn btn-sm" style="min-height:32px;padding:0.2rem 0.55rem;">✕</button>
        </div>
      `;

      const mascotSpeeches = {
        1: { mood: 'teacher', text: 'Paso 1: Elige qué días funciona el establecimiento y su horario.' },
        2: { mood: 'thinking', text: 'Paso 2: Agrega los grados y cuántas secciones tiene cada uno.' },
        3: { mood: 'teacher', text: 'Paso 3: Pega las materias de cada grado (una por línea).' },
        4: { mood: 'teacher', text: 'Paso 4: Registra a tus docentes y marca qué materias imparten.' },
        5: { mood: 'thinking', text: 'Paso 5 (Opcional): Agrega salones o espacios especiales.' },
        6: { mood: 'celebrate', text: '¡Último paso! Revisa tu resumen y arma el horario.' }
      };

      const listenBanner = (step > 0 && L)
        ? L.render({ mood: mascotSpeeches[step].mood, size: 68, speech: mascotSpeeches[step].text, layout: 'inline' })
        : '';

      let bodyHtml = '';

      if (step === 0) {
        bodyHtml = `
          <div style="display:flex;justify-content:flex-end;">
            <button type="button" id="wiz-x-close" class="btn btn-sm" style="min-height:30px;padding:0.15rem 0.55rem;">✕</button>
          </div>
          ${L ? L.render({
            mood: 'hello',
            size: 148,
            speech: '¡Hola! Soy Listen. Te ayudaré a configurar tu establecimiento paso a paso.',
            layout: 'center'
          }) : '<h2 style="text-align:center;">¡Hola! Soy Listen</h2>'}
          <p style="text-align:center;font-size:0.86rem;color:var(--text-muted);margin:0.35rem auto 1rem;max-width:340px;">
            Tócame cuando quieras escucharme. Solo nos tomará unos minutos dejar todo listo.
          </p>
          <div class="wiz-duo-footer">
            <button type="button" id="wiz-skip-all" class="btn btn-sm">Ya tengo todo listo</button>
            <button type="button" id="wiz-start-duo" class="btn-duo-cta">Continuar</button>
          </div>
        `;
      } else if (step === 1) {
        const t = global.GoClassTime;
        const activeDays = t.getActiveSchoolDays(settings);
        bodyHtml = `
          ${listenBanner}
          <form id="wiz-step1-form">
            <div class="field">
              <label for="w-edulevel">Nivel educativo del establecimiento</label>
              <select id="w-edulevel" class="select">
                <option value="medio" ${(settings.educationLevel || 'medio') === 'medio' ? 'selected' : ''}>Nivel Medio (Básico / Diversificado)</option>
                <option value="primaria" ${settings.educationLevel === 'primaria' ? 'selected' : ''}>Nivel Primario</option>
                <option value="otro" ${settings.educationLevel === 'otro' ? 'selected' : ''}>Preprimaria / Otro</option>
              </select>
            </div>
            <div class="field">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;flex-wrap:wrap;">
                <label>Días de funcionamiento</label>
                <div style="display:flex;gap:0.25rem;flex-wrap:wrap;">
                  <button type="button" class="btn btn-sm" data-w-preset="lun-vie" style="min-height:24px;font-size:0.7rem;padding:0.1rem 0.45rem;">Lun–Vie</button>
                  <button type="button" class="btn btn-sm" data-w-preset="sabado" style="min-height:24px;font-size:0.7rem;padding:0.1rem 0.45rem;">Solo Sáb.</button>
                  <button type="button" class="btn btn-sm" data-w-preset="finde" style="min-height:24px;font-size:0.7rem;padding:0.1rem 0.45rem;">Sáb–Dom</button>
                </div>
              </div>
              <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-top:0.25rem;">
                ${t.SCHOOL_DAYS.map((d) => `<label style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.8rem;background:var(--surface-muted);padding:0.2rem 0.48rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="w-school-days" value="${d.key}" ${activeDays.some((ad) => ad.key === d.key) ? 'checked' : ''} /> ${esc(d.label.slice(0, 3))}</label>`).join('')}
              </div>
            </div>
            <div class="grid-3">
              <div class="field"><label>Apertura</label><input id="w-start" type="time" class="input" value="${esc(settings.schoolStartTime || '13:00')}" required /></div>
              <div class="field"><label>Cierre</label><input id="w-end" type="time" class="input" value="${esc(settings.schoolEndTime || '18:00')}" required /></div>
              <div class="field"><label>Período (min)</label><input id="w-step" type="number" min="15" max="90" step="5" class="input" value="${esc(settings.defaultPeriodMinutes || 30)}" required /></div>
            </div>
            <div class="grid-2">
              <div class="field"><label>Recreo inicio</label><input id="w-rstart" type="time" class="input" value="${esc(settings.recessStartTime || '15:00')}" required /></div>
              <div class="field"><label>Recreo fin</label><input id="w-rend" type="time" class="input" value="${esc(settings.recessEndTime || '15:30')}" required /></div>
            </div>
            <div class="wiz-duo-footer">
              <button type="button" id="wiz-skip-all" class="btn btn-sm">Saltar asistente</button>
              <button type="submit" class="btn-duo-cta">Continuar</button>
            </div>
          </form>
        `;
      } else if (step === 2) {
        bodyHtml = `
          ${listenBanner}
          <form id="wiz-step2-form" style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:flex-end;margin-bottom:0.8rem;">
            <div style="flex:1;min-width:170px;">
              <label class="mini-label">Grado</label>
              <input id="w-grade" class="input" list="w-grade-list" placeholder="ej. 4to Bachillerato" required />
              <datalist id="w-grade-list">${GRADE_SUGGESTIONS.map((g) => `<option value="${esc(g)}"></option>`).join('')}</datalist>
            </div>
            <div style="width:140px;">
              <label class="mini-label">Secciones</label>
              <select id="w-seccount" class="select">
                ${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${n === 2 ? 'selected' : ''}>${n} (A${n > 1 ? `–${'ABCDEF'[n - 1]}` : ''})</option>`).join('')}
              </select>
            </div>
            <button type="submit" class="btn btn-primary btn-sm" style="min-height:40px;">+ Agregar</button>
          </form>
          ${sections.length ? `
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-bottom:0.9rem;">
              ${sections.map((p) => {
                const gt = db.getGradeTheme(p.grade);
                return `<span class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};">${esc(p.grade)} · ${esc(p.section)}</span>`;
              }).join('')}
            </div>
          ` : '<div class="empty-state" style="padding:0.8rem;margin-bottom:0.8rem;">Aún sin secciones. Agrega al menos un grado arriba.</div>'}
          <div class="wiz-duo-footer">
            <div style="display:flex;gap:0.4rem;">
              <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
              <button type="button" id="wiz-skip-all" class="btn btn-sm">Saltar</button>
            </div>
            <button type="button" id="wiz-next" class="btn-duo-cta">Continuar</button>
          </div>
        `;
      } else if (step === 3) {
        const wizardGrades = [...new Set(sections.map((p) => p.grade))];
        bodyHtml = `
          ${listenBanner}
          <form id="wiz-step3-form" style="margin-bottom:0.8rem;">
            ${wizardGrades.length ? `
              <div class="field">
                <label>Grado(s) (obligatorio)</label>
                <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                  ${wizardGrades.map((g) => `<label style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.8rem;background:var(--surface-muted);padding:0.2rem 0.5rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="w-sub-grades" value="${esc(g)}" /> ${esc(g)}</label>`).join('')}
                </div>
              </div>
            ` : ''}
            <div class="field">
              <textarea id="w-subjects" class="textarea" rows="4" placeholder="Matemática&#10;Lenguaje&#10;Computación I&#10;Programación Comercial&#10;Ciencias Sociales"></textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">+ Guardar Materias</button>
          </form>
          ${subjects.length ? `
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-bottom:0.9rem;">
              ${subjects.map((sub) => {
                const missG = wizardGrades.length > 0 && (sub.grades || []).length === 0;
                return `<span class="badge ${missG ? 'badge-warning pulse-attention' : 'badge-neutral'}" style="border-left:3px solid ${db.getSubjectColor(sub.name)};">${esc(sub.name)} ${missG ? '· ⚠️ Sin grado' : (sub.grades || []).length ? `(${esc(sub.grades.join(', '))})` : ''}</span>`;
              }).join('')}
            </div>
          ` : '<div class="empty-state" style="padding:0.8rem;margin-bottom:0.8rem;">0 materias registradas.</div>'}
          <div class="wiz-duo-footer">
            <div style="display:flex;gap:0.4rem;">
              <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
              <button type="button" id="wiz-skip-all" class="btn btn-sm">Saltar</button>
            </div>
            <button type="button" id="wiz-next" class="btn-duo-cta">Continuar</button>
          </div>
        `;
      } else if (step === 4) {
        bodyHtml = `
          ${listenBanner}
          <form id="wiz-step4-form" style="margin-bottom:0.8rem;">
            <div class="grid-2">
              <div class="field"><label>Nombre completo</label><input id="w-tname" class="input" placeholder="ej. Lic. Roberto Juárez" required /></div>
              <div class="field"><label>Máx. períodos/semana (opc.)</label><input id="w-tmax" type="number" min="1" max="60" class="input" placeholder="25 ó 30" /></div>
            </div>
            ${subjects.length ? `
              <div class="field">
                <label>Materias que imparte (por grado)</label>
                ${global.GoClassScheduleViews && global.GoClassScheduleViews.renderSubjectsGroupedByGradePicker
                  ? global.GoClassScheduleViews.renderSubjectsGroupedByGradePicker(db, { inputName: 'w-tsubs', maxHeight: '185px' })
                  : `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">${subjects.map((s) => `<label style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.8rem;background:var(--surface-muted);padding:0.2rem 0.5rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="w-tsubs" value="${esc(s.name)}" /> ${esc(s.name)}</label>`).join('')}</div>`}
              </div>
            ` : ''}
            <button type="submit" class="btn btn-primary btn-sm">+ Agregar Docente</button>
          </form>
          ${teachers.length ? `
            <div style="display:flex;flex-direction:column;gap:0.35rem;max-height:140px;overflow-y:auto;margin-bottom:0.85rem;">
              ${[...teachers]
                .sort((a, b) => {
                  const aPend = subjects.length > 0 && (a.subjects || []).length === 0 ? 0 : 1;
                  const bPend = subjects.length > 0 && (b.subjects || []).length === 0 ? 0 : 1;
                  return aPend - bPend || a.fullName.localeCompare(b.fullName, 'es');
                })
                .map((tc) => {
                  const missingSubs = subjects.length > 0 && (tc.subjects || []).length === 0;
                  return `<div class="student-row ${missingSubs ? 'pulse-attention' : ''}" style="padding:0.4rem 0.65rem;flex-direction:column;align-items:stretch;gap:0.25rem;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;flex-wrap:wrap;">
                      <strong>${esc(tc.fullName)}</strong>
                      ${tc.maxWeeklyPeriods ? `<span class="badge badge-neutral">Máx ${tc.maxWeeklyPeriods}</span>` : ''}
                    </div>
                    ${missingSubs
                      ? '<span class="badge badge-warning" style="align-self:flex-start;">⚠️ Sin materias</span>'
                      : (global.GoClassScheduleViews && global.GoClassScheduleViews.renderTeacherSubjectsGrouped
                        ? global.GoClassScheduleViews.renderTeacherSubjectsGrouped(db, tc.subjects || [])
                        : `<span style="font-size:0.75rem;color:var(--text-muted);">${esc((tc.subjects || []).join(', '))}</span>`)}
                  </div>`;
                }).join('')}
            </div>
          ` : '<div class="empty-state" style="padding:0.75rem;margin-bottom:0.8rem;">0 docentes registrados.</div>'}
          <div class="wiz-duo-footer">
            <div style="display:flex;gap:0.4rem;">
              <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
              <button type="button" id="wiz-skip-all" class="btn btn-sm">Saltar</button>
            </div>
            <button type="button" id="wiz-next" class="btn-duo-cta">Continuar</button>
          </div>
        `;
      } else if (step === 5) {
        bodyHtml = `
          ${listenBanner}
          <form id="wiz-rooms-form" style="display:flex;gap:0.45rem;flex-wrap:wrap;margin-bottom:0.75rem;">
            <input id="w-rooms" class="input" style="flex:1;min-width:200px;" placeholder="Salones regulares: Salón 1, Salón 2, Salón 3" />
            <button type="submit" class="btn btn-sm">+ Salones</button>
          </form>
          ${rooms.length ? `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-bottom:0.75rem;">${rooms.map((r) => `<span class="badge badge-neutral" style="gap:0.35rem;">📍 ${esc(r.name)} <button type="button" data-w-del-room="${esc(r.id)}" style="border:none;background:none;cursor:pointer;font-weight:800;padding:0;color:inherit;" title="Eliminar salón">×</button></span>`).join('')}</div>` : ''}
          <form id="wiz-space-form" style="border-top:1px solid var(--border);padding-top:0.7rem;margin-bottom:0.85rem;">
            <div class="field"><label>Espacio especial (ej. Laboratorio de Computación)</label><input id="w-spname" class="input" placeholder="Opcional" /></div>
            ${subjects.length ? `
              <div style="margin-bottom:0.55rem;">
                ${global.GoClassScheduleViews && global.GoClassScheduleViews.renderSubjectsGroupedByGradePicker
                  ? global.GoClassScheduleViews.renderSubjectsGroupedByGradePicker(db, { inputName: 'w-spsubs', maxHeight: '160px', highlightUnassigned: false })
                  : `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">${subjects.map((s) => `<label style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.8rem;background:var(--surface-muted);padding:0.2rem 0.5rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="w-spsubs" value="${esc(s.name)}" /> ${esc(s.name)}</label>`).join('')}</div>`}
              </div>
            ` : ''}
            <button type="submit" class="btn btn-sm">+ Espacio Especial</button>
          </form>
          ${specialSpaces.length ? `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-bottom:0.85rem;">${specialSpaces.map((sp) => `<span class="badge badge-primary" style="gap:0.35rem;">🏛️ ${esc(sp.name)} <button type="button" data-w-del-space="${esc(sp.id)}" style="border:none;background:none;cursor:pointer;font-weight:800;padding:0;color:inherit;" title="Eliminar espacio">×</button></span>`).join('')}</div>` : ''}
          <div class="wiz-duo-footer">
            <div style="display:flex;gap:0.4rem;">
              <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
              <button type="button" id="wiz-skip-all" class="btn btn-sm">Saltar</button>
            </div>
            <button type="button" id="wiz-next" class="btn-duo-cta">Continuar</button>
          </div>
        `;
      } else {
        const ready = sections.length > 0 && subjects.length > 0 && teachers.length > 0;
        const schedCount = state.schedules.length;
        const curCount = (state.curriculum || []).length;
        const missingTeachers = subjects.length > 0 ? teachers.filter((tc) => (tc.subjects || []).length === 0).length : 0;

        bodyHtml = `
          ${listenBanner}

          <div class="grid-2" style="margin-bottom:0.85rem;">
            <div class="student-row" style="padding:0.55rem 0.7rem;">
              <span>🏷️ Secciones</span>
              <strong class="badge ${sections.length ? 'badge-success' : 'badge-warning pulse-attention'}">${sections.length}</strong>
            </div>
            <div class="student-row" style="padding:0.55rem 0.7rem;">
              <span>📚 Materias</span>
              <strong class="badge ${subjects.length ? 'badge-success' : 'badge-warning pulse-attention'}">${subjects.length}</strong>
            </div>
            <div class="student-row" style="padding:0.55rem 0.7rem;">
              <span>👩‍🏫 Docentes</span>
              <strong class="badge ${teachers.length ? 'badge-success' : 'badge-warning pulse-attention'}">${teachers.length}</strong>
            </div>
            <div class="student-row" style="padding:0.55rem 0.7rem;">
              <span>🗓️ Bloques creados</span>
              <strong class="badge ${schedCount ? 'badge-primary' : 'badge-neutral'}">${schedCount}</strong>
            </div>
          </div>

          ${missingTeachers > 0 ? `
            <div class="alert-banner alert-warning" style="margin-bottom:0.8rem;font-size:0.82rem;">
              <span>⚠️</span>
              <span>Hay <strong>${missingTeachers} docente(s)</strong> sin materias asignadas aún. Puedes continuar o volver al Paso 4 para asignarlas.</span>
            </div>
          ` : ''}

          ${!ready ? `
            <div class="alert-banner alert-danger" style="margin-bottom:0.85rem;font-size:0.82rem;">
              <span>🛑</span>
              <span>Necesitas al menos <strong>1 sección, 1 materia y 1 docente</strong> antes de armar el horario. Usa los pasos arriba para completar lo que falta.</span>
            </div>
          ` : `
            <div style="display:flex;flex-direction:column;gap:0.55rem;margin-bottom:0.9rem;">
              <button type="button" id="wiz-run-auto-now" class="btn btn-success" style="justify-content:space-between;">
                <span>✨ Generar Horario Automático ahora (con períodos dobles)</span>
                <span>⚡</span>
              </button>
              <button type="button" id="wiz-finish-schedule" class="btn btn-primary" style="justify-content:space-between;">
                <span>🗓️ Abrir Constructor de Horario General (manual / ajustes)</span>
                <span>→</span>
              </button>
            </div>
          `}

          <div class="wiz-duo-footer">
            <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
            <button type="button" id="wiz-finish-panel" class="btn-duo-cta">${schedCount > 0 ? 'Finalizar' : 'Ir al Panel'}</button>
          </div>
        `;
      }

      ctx.openModal(`
        ${progressHtml}
        ${bodyHtml}
      `, (modal) => {
        if (L) L.bindInteractive(modal);
        const closeBtn = modal.querySelector('#wiz-x-close');
        if (closeBtn) closeBtn.addEventListener('click', () => dismissAndClose(false));
        const skipBtn = modal.querySelector('#wiz-skip-all');
        if (skipBtn) skipBtn.addEventListener('click', () => dismissAndClose(false));
        const startDuo = modal.querySelector('#wiz-start-duo');
        if (startDuo) startDuo.addEventListener('click', () => {
          if (L) L.playListenVoice();
          step = 1;
          renderStep();
        });
        const prevBtnTop = modal.querySelector('#wiz-prev-top');
        if (prevBtnTop) prevBtnTop.addEventListener('click', () => { step = Math.max(0, step - 1); renderStep(); });
        const prevBtn = modal.querySelector('#wiz-prev');
        if (prevBtn) prevBtn.addEventListener('click', () => { step = Math.max(0, step - 1); renderStep(); });
        const nextBtn = modal.querySelector('#wiz-next');
        if (nextBtn) nextBtn.addEventListener('click', () => { step++; renderStep(); });

        modal.querySelectorAll('[data-wiz-jump]').forEach((b) =>
          b.addEventListener('click', () => { step = Number(b.dataset.wizJump); renderStep(); })
        );

        const f1 = modal.querySelector('#wiz-step1-form');
        if (f1) {
          modal.querySelectorAll('[data-w-preset]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const map = { 'lun-vie': ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'], 'sabado': ['sabado'], 'finde': ['sabado', 'domingo'] };
              const set = new Set(map[btn.dataset.wPreset] || []);
              modal.querySelectorAll('input[name="w-school-days"]').forEach((cb) => { cb.checked = set.has(cb.value); });
            });
          });
          f1.addEventListener('submit', (e) => {
            e.preventDefault();
            const pickedDays = Array.from(modal.querySelectorAll('input[name="w-school-days"]:checked')).map((i) => i.value);
            if (pickedDays.length === 0) {
              ctx.toast('Marca al menos un día de funcionamiento.');
              return;
            }
            db.updateSettings({
              educationLevel: modal.querySelector('#w-edulevel')?.value || 'medio',
              schoolDays: pickedDays,
              schoolStartTime: modal.querySelector('#w-start').value,
              schoolEndTime: modal.querySelector('#w-end').value,
              defaultPeriodMinutes: Math.max(15, Number(modal.querySelector('#w-step').value) || 30),
              recessStartTime: modal.querySelector('#w-rstart').value,
              recessEndTime: modal.querySelector('#w-rend').value
            });
            step = 2;
            renderStep();
          });
        }

        const f2 = modal.querySelector('#wiz-step2-form');
        if (f2) {
          f2.addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              db.addClassSections(modal.querySelector('#w-grade').value, modal.querySelector('#w-seccount').value);
              renderStep();
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }

        const f3 = modal.querySelector('#wiz-step3-form');
        if (f3) {
          f3.addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              const pickedGrades = Array.from(modal.querySelectorAll('input[name="w-sub-grades"]:checked')).map((i) => i.value);
              const totalGrades = [...new Set(sections.map((p) => p.grade))].length;
              if (totalGrades > 0 && pickedGrades.length === 0) {
                ctx.toast('Marca al menos un grado para estas materias.');
                return;
              }
              db.addSubjects(modal.querySelector('#w-subjects').value, pickedGrades);
              renderStep();
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }

        const f4 = modal.querySelector('#wiz-step4-form');
        if (f4) {
          if (global.GoClassScheduleViews && global.GoClassScheduleViews.bindSubjectPickerEvents) {
            global.GoClassScheduleViews.bindSubjectPickerEvents(modal);
          }
          f4.addEventListener('submit', (e) => {
            e.preventDefault();
            const subs = Array.from(modal.querySelectorAll('input[name="w-tsubs"]:checked')).map((i) => i.value);
            const maxVal = modal.querySelector('#w-tmax').value;
            db.addTeachersBulkOrSingle([{
              fullName: modal.querySelector('#w-tname').value,
              subjects: subs,
              maxWeeklyPeriods: maxVal ? Number(maxVal) : null
            }]);
            renderStep();
          });
        }

        const fRooms = modal.querySelector('#wiz-rooms-form');
        if (fRooms) {
          fRooms.addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              db.addRooms(modal.querySelector('#w-rooms').value);
              renderStep();
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }

        const fSpace = modal.querySelector('#wiz-space-form');
        if (fSpace) {
          if (global.GoClassScheduleViews && global.GoClassScheduleViews.bindSubjectPickerEvents) {
            global.GoClassScheduleViews.bindSubjectPickerEvents(modal);
          }
          fSpace.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = modal.querySelector('#w-spname').value.trim();
            if (!name) return;
            try {
              const subs = Array.from(modal.querySelectorAll('input[name="w-spsubs"]:checked')).map((i) => i.value);
              db.addSpecialSpace({ name, subjectNames: subs, capacity: 1 });
              renderStep();
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }
        modal.querySelectorAll('[data-w-del-room]').forEach((b) =>
          b.addEventListener('click', () => {
            db.deleteRoom(b.dataset.wDelRoom);
            renderStep();
          })
        );
        modal.querySelectorAll('[data-w-del-space]').forEach((b) =>
          b.addEventListener('click', () => {
            db.deleteSpecialSpace(b.dataset.wDelSpace);
            renderStep();
          })
        );

        const finPanel = modal.querySelector('#wiz-finish-panel');
        if (finPanel) finPanel.addEventListener('click', () => dismissAndClose(false));
        const finSched = modal.querySelector('#wiz-finish-schedule');
        if (finSched) finSched.addEventListener('click', () => dismissAndClose(true));
        const runAutoNow = modal.querySelector('#wiz-run-auto-now');
        if (runAutoNow) {
          runAutoNow.addEventListener('click', () => {
            try {
              const res = global.GoClassGenerator.generateAutoSchedule(db, { clearExisting: false, preferDouble: true, useCatalogDirect: true });
              ctx.toast(`✨ ${res.placedPeriods} períodos colocados automáticamente.`);
              dismissAndClose(true);
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }
      });
    }

    renderStep();
  }

  function openTeacherWizard(ctx, initialStep = 1) {
    const db = global.GoClassDB;
    const stepsInfo = [
      {
        title: '1. ⚡ Tus Clases de Hoy y Mi Horario',
        body: `
          <p style="font-size:0.88rem;color:var(--text-muted);line-height:1.5;">
            Elige tu nombre una sola vez en <strong>Mi perfil</strong> y la app te recordará cada vez que entres.
          </p>
          <ul style="font-size:0.86rem;line-height:1.6;padding-left:1.2rem;margin:0.4rem 0 0.85rem;">
            <li>Verás en grande tu <strong>período actual o próximo</strong> con cuenta regresiva y animación de aviso cuando se acerca la hora.</li>
            <li>Abajo aparecen los botones táctiles de tus demás clases de hoy (incluyendo <strong>suplencias</strong> o <strong>actividades de período reducido</strong>).</li>
            <li>Desde <strong>🗓️ Mi Horario Semanal</strong> puedes consultar toda tu semana e imprimirla en hoja carta.</li>
          </ul>
        `
      },
      {
        title: '2. 📋 Check Inicial y Asistencia Inteligente',
        body: `
          <p style="font-size:0.88rem;color:var(--text-muted);line-height:1.5;">
            Al tocar una sección ves todo lo importante antes de empezar la clase:
          </p>
          <ul style="font-size:0.86rem;line-height:1.6;padding-left:1.2rem;margin:0.4rem 0 0.85rem;">
            <li><strong>Asistencia diaria:</strong> la pasa el primer docente del día; si aún no se ha marcado, el aviso se corre al siguiente y guarda quién la registró.</li>
            <li>Puedes marcar <strong>Presente</strong>, <strong>Tarde</strong>, <strong>Con permiso</strong> o <strong>Sin permiso</strong> (con conteo histórico visible y aviso al estudiante).</li>
            <li><strong>Recordatorios desde casa:</strong> entra en cualquier momento a <strong>+ Recordatorio</strong> para dejar notas por estudiante o sección y que aparezcan aquí al iniciar clase.</li>
          </ul>
        `
      },
      {
        title: '3. 🧭 Guía Express de Temas y Cierre Rápido',
        body: `
          <p style="font-size:0.88rem;color:var(--text-muted);line-height:1.5;">
            Ideal cuando das la misma materia a varias secciones (A, B, C, D):
          </p>
          <ul style="font-size:0.86rem;line-height:1.6;padding-left:1.2rem;margin:0.4rem 0 0.85rem;">
            <li>En <strong>+ Planificar Temas</strong> cargas con tiempo tus temas ordenados, materiales y pasos breves.</li>
            <li>Cada sección lleva su propio avance: si hoy tocas <strong>✓ Terminé el tema</strong> en 4to A, avanza solo 4to A; si no terminaste en 4to B, el tema se queda para su siguiente clase.</li>
            <li>En el <strong>Cierre rápido</strong> anotas en 10 segundos dónde te quedaste y qué queda pendiente (ej. <em>revisar cuadernos</em>).</li>
          </ul>
        `
      },
      {
        title: '4. 📊 Cuadros de Notas y Plan de Mejora (< 60%)',
        body: `
          <p style="font-size:0.88rem;color:var(--text-muted);line-height:1.5;">
            Tus cuadros están ligados directamente al Check Inicial:
          </p>
          <ul style="font-size:0.86rem;line-height:1.6;padding-left:1.2rem;margin:0.4rem 0 0.85rem;">
            <li>Si pasa <strong>1 semana (7 días)</strong> desde la fecha de entrega y quedan estudiantes sin nota, el Check Inicial te avisa cuántos están pendientes.</li>
            <li>Si un estudiante obtiene <strong>menos del 60%</strong>, aparece marcado para <strong>Plan de Mejora</strong> con un botón directo para asignarle su actividad de recuperación.</li>
          </ul>
        `
      },
      {
        title: '5. 📝 Tareas, Google Calendar y Asistente IA',
        body: `
          <p style="font-size:0.88rem;color:var(--text-muted);line-height:1.5;">
            Publica tareas con fecha de entrega y enlace opcional a <strong>Google Classroom</strong>:
          </p>
          <ul style="font-size:0.86rem;line-height:1.6;padding-left:1.2rem;margin:0.4rem 0 0.85rem;">
            <li>Los estudiantes ven sus tareas ordenadas por entrega y pueden guardarlas en su <strong>Google Calendar</strong> en 1 clic.</li>
            <li>Durante el <strong>Recreo Protegido</strong> la asignación de tareas se bloquea automáticamente.</li>
            <li>Usa el <strong>Asistente IA (Gemini)</strong> para preparar resúmenes y refuerzos sin enviar datos personales de estudiantes.</li>
          </ul>
        `
      }
    ];

    let step = initialStep;
    const total = stepsInfo.length;

    function renderStep() {
      const cur = stepsInfo[step - 1];
      const L = global.GoClassListen;
      const pct = Math.round((step / total) * 100);
      const listenBanner = L
        ? L.render({ mood: step === total ? 'celebrate' : 'teacher', size: 66, speech: cur.title, layout: 'inline' })
        : `<h3 style="margin:0 0 0.45rem;">${cur.title}</h3>`;

      ctx.openModal(`
        <div class="wiz-duo-head">
          ${step > 1 ? '<button type="button" id="tw-prev-top" class="btn btn-sm" style="min-height:32px;padding:0.2rem 0.55rem;">←</button>' : ''}
          <div class="wiz-duo-progress" aria-label="Progreso ${pct}%">
            <div class="wiz-duo-bar" style="width:${pct}%;"></div>
          </div>
          <span style="font-size:0.76rem;font-weight:800;color:var(--text-muted);font-variant-numeric:tabular-nums;">${step}/${total}</span>
          <button type="button" class="btn btn-sm" data-close-modal style="min-height:32px;padding:0.2rem 0.55rem;">✕</button>
        </div>
        ${listenBanner}
        ${cur.body}
        <div class="wiz-duo-footer">
          ${step > 1 ? '<button type="button" id="tw-prev" class="btn btn-sm">← Anterior</button>' : '<span></span>'}
          ${step < total
            ? '<button type="button" id="tw-next" class="btn-duo-cta">Continuar</button>'
            : '<button type="button" id="tw-done" class="btn-duo-cta">Empezar</button>'}
        </div>
      `, (modal) => {
        if (L) L.bindInteractive(modal);
        const prevTop = modal.querySelector('#tw-prev-top');
        if (prevTop) prevTop.addEventListener('click', () => { step--; renderStep(); });
        const prev = modal.querySelector('#tw-prev');
        if (prev) prev.addEventListener('click', () => { step--; renderStep(); });
        const next = modal.querySelector('#tw-next');
        if (next) next.addEventListener('click', () => { step++; renderStep(); });
        const done = modal.querySelector('#tw-done');
        if (done) done.addEventListener('click', () => {
          db.updateSettings({ teacherWizardDismissed: true });
          ctx.closeModal();
        });
      });
    }

    renderStep();
  }

  global.GoClassWizard = { openSetupWizard, openTeacherWizard };
})(window);
