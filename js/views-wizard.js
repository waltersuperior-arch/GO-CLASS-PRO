(function (global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const TOTAL_STEPS = 7;
  const GRADE_SUGGESTIONS = ['1ro Básico', '2do Básico', '3ro Básico', '4to Bachillerato', '5to Bachillerato', '4to Perito', '5to Perito', '6to Perito'];

  function addMinutesHHMM(hhmm, deltaMin) {
    const t = global.GoClassTime;
    const base = t.parseHHMM(hhmm);
    if (base === null) return hhmm || '15:30';
    return t.formatMinutes(base + (Number(deltaMin) || 0));
  }

  function diffMinutesHHMM(startStr, endStr) {
    const t = global.GoClassTime;
    const s = t.parseHHMM(startStr);
    const e = t.parseHHMM(endStr);
    if (s === null || e === null || e <= s) return 30;
    return e - s;
  }

  function openSetupWizard(ctx, initialStep = 0) {
    let step = Math.max(0, Math.min(TOTAL_STEPS, initialStep));
    const db = global.GoClassDB;
    const L = global.GoClassListen;
    const t = global.GoClassTime;

    let draftDays = [...t.getActiveSchoolDays(db.state.settings).map((d) => d.key)];
    if (draftDays.length === 0) draftDays = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'];
    let dayPreset = (() => {
      const s = draftDays.join(',');
      if (s === 'lunes,martes,miercoles,jueves,viernes') return 'lun-vie';
      if (s === 'sabado') return 'sabado';
      if (s === 'sabado,domingo') return 'finde';
      return 'custom';
    })();
    let showSpecialForm = false;

    function dismissAndClose(goToSchedule = false) {
      db.updateSettings({ wizardDismissed: true });
      ctx.closeModal();
      if (goToSchedule) {
        global.GoClassScheduleViews.openAnnualEditor();
        ctx.session.activeTab = 'director-teachers';
        ctx.render();
        ctx.toast('Estás en el Constructor de Horarios.');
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
      const topBarHtml = step === 0 ? `
        <div class="duo-stage-top" style="display:flex;justify-content:flex-end;">
          <button type="button" id="wiz-x-close" class="btn btn-sm" style="min-height:34px;padding:0.2rem 0.65rem;">✕</button>
        </div>
      ` : `
        <div class="duo-stage-top">
          <div class="wiz-duo-head" style="margin-bottom:0;">
            <button type="button" id="wiz-prev-top" class="btn btn-sm" style="min-height:34px;padding:0.2rem 0.6rem;" title="Paso anterior">←</button>
            <div class="wiz-duo-progress" aria-label="Progreso ${pct}%">
              <div class="wiz-duo-bar" style="width:${pct}%;"></div>
            </div>
            <span style="font-size:0.8rem;font-weight:800;color:var(--text-muted);font-variant-numeric:tabular-nums;">${step}/${TOTAL_STEPS}</span>
            <button type="button" id="wiz-x-close" class="btn btn-sm" style="min-height:34px;padding:0.2rem 0.6rem;">✕</button>
          </div>
        </div>
      `;

      let innerHtml = '';
      let footerHtml = '';

      if (step === 0) {
        innerHtml = `
          ${L ? L.render({
            mood: 'hello',
            size: 164,
            speech: '¡Hola! Soy Listen',
            layout: 'center'
          }) : '<h2 style="text-align:center;">¡Hola! Soy Listen</h2>'}
          <p style="text-align:center;font-size:0.96rem;color:var(--text-muted);margin:0.5rem auto 0;max-width:360px;line-height:1.45;">
            Te ayudaré a configurar tu establecimiento paso a paso, de forma clara y sin saturarte.
          </p>
        `;
        footerHtml = `
          <button type="button" id="wiz-skip-all" class="btn btn-sm">Ya tengo todo listo</button>
          <button type="button" id="wiz-start-duo" class="btn-duo-cta">Continuar</button>
        `;
      } else if (step === 1) {
        const daySpeechMap = {
          'lun-vie': '¡Perfecto! Trabajaremos de Lunes a Viernes.',
          'sabado': 'Entendido, jornada de Solo Sábados.',
          'finde': 'Muy bien, atenderemos Sábados y Domingos.',
          'custom': `Genial, marca abajo los días exactos (${draftDays.length} seleccionado${draftDays.length === 1 ? '' : 's'}).`
        };
        const speech = dayPreset ? (daySpeechMap[dayPreset] || 'Dime, ¿qué días estarán trabajando?') : 'Dime, ¿qué días estarán trabajando?';
        innerHtml = `
          <div id="wiz-listen-host">
            ${L ? L.render({ mood: 'clipboard', size: 78, speech, layout: 'inline' }) : ''}
          </div>
          <div class="duo-choice-grid" style="margin-top:0.5rem;">
            <button type="button" class="duo-choice-card ${dayPreset === 'lun-vie' ? 'is-selected' : ''}" data-day-card="lun-vie">
              <span>📅</span>
              <span>Lunes a Viernes <small style="display:block;font-weight:500;color:var(--text-muted);">Jornada escolar diaria tradicional</small></span>
            </button>
            <button type="button" class="duo-choice-card ${dayPreset === 'sabado' ? 'is-selected' : ''}" data-day-card="sabado">
              <span>📘</span>
              <span>Solo Sábados <small style="display:block;font-weight:500;color:var(--text-muted);">Plan fin de semana / madurez</small></span>
            </button>
            <button type="button" class="duo-choice-card ${dayPreset === 'finde' ? 'is-selected' : ''}" data-day-card="finde">
              <span>🗓️</span>
              <span>Sábado y Domingo <small style="display:block;font-weight:500;color:var(--text-muted);">Jornada completa de fin de semana</small></span>
            </button>
            <button type="button" class="duo-choice-card ${dayPreset === 'custom' ? 'is-selected' : ''}" data-day-card="custom">
              <span>⚙️</span>
              <span>Personalizado <small style="display:block;font-weight:500;color:var(--text-muted);">Elige los días exactos de la semana</small></span>
            </button>
          </div>
          <div id="wiz-custom-days-box" class="${dayPreset === 'custom' ? 'duo-reveal' : 'hidden'}" style="margin-top:0.85rem;padding:0.75rem;border-radius:14px;background:var(--surface-muted);border:1px solid var(--border);">
            <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
              ${t.SCHOOL_DAYS.map((d) => `
                <label style="display:inline-flex;align-items:center;gap:0.3rem;font-size:0.86rem;background:var(--surface);padding:0.32rem 0.62rem;border-radius:10px;border:1px solid var(--border);cursor:pointer;">
                  <input type="checkbox" name="w-school-days" value="${d.key}" ${draftDays.includes(d.key) ? 'checked' : ''} /> ${esc(d.label)}
                </label>
              `).join('')}
            </div>
          </div>
        `;
        footerHtml = `
          <button type="button" id="wiz-skip-all" class="btn btn-sm">Saltar</button>
          <button type="button" id="wiz-step1-next" class="btn-duo-cta">Continuar</button>
        `;
      } else if (step === 2) {
        const curStart = settings.schoolStartTime || '13:00';
        const curEnd = settings.schoolEndTime || '18:00';
        const curStep = Number(settings.defaultPeriodMinutes) || 30;
        const isCustomPeriod = ![30, 35, 40, 45].includes(curStep);
        const curRStart = settings.recessStartTime || '15:00';
        const curRDur = diffMinutesHHMM(curRStart, settings.recessEndTime || '15:30');
        const isCustomRecess = ![15, 20, 30].includes(curRDur);
        const curREnd = addMinutesHHMM(curRStart, curRDur);
        innerHtml = `
          <div id="wiz-listen-host">
            ${L ? L.render({
              mood: 'teacher',
              size: 78,
              speech: 'Ahora dime a qué hora inician y terminan las clases, y cuánto dura tu recreo.',
              layout: 'inline'
            }) : ''}
          </div>
          <form id="wiz-step2-hours-form">
            <div class="grid-2" style="margin-bottom:0.85rem;">
              <div class="field" style="margin-bottom:0;"><label>Hora de inicio</label><input id="w-start" type="time" class="input" value="${esc(curStart)}" required /></div>
              <div class="field" style="margin-bottom:0;"><label>Hora de cierre</label><input id="w-end" type="time" class="input" value="${esc(curEnd)}" required /></div>
            </div>
            <div class="field">
              <label>Duración de cada período</label>
              <div class="duo-pill-opts" data-pill-group="period">
                ${[30, 35, 40, 45].map((m) => `<button type="button" class="duo-pill-opt ${curStep === m ? 'is-selected' : ''}" data-period-min="${m}">${m} min</button>`).join('')}
                <button type="button" class="duo-pill-opt ${isCustomPeriod ? 'is-selected' : ''}" data-period-min="custom">Otro</button>
              </div>
              <div id="w-step-custom-wrap" class="${isCustomPeriod ? 'duo-reveal' : 'hidden'}" style="margin-top:0.45rem;max-width:180px;">
                <input id="w-step-custom" type="number" min="10" max="120" class="input" value="${curStep}" placeholder="Minutos" />
              </div>
              <input id="w-step" type="hidden" value="${curStep}" />
            </div>
            <div style="border-top:1px solid var(--border);padding-top:0.85rem;margin-top:0.85rem;">
              <div class="grid-2" style="align-items:end;">
                <div class="field" style="margin-bottom:0;">
                  <label>¿A qué hora inicia el recreo?</label>
                  <input id="w-rstart" type="time" class="input" value="${esc(curRStart)}" required />
                </div>
                <div class="field" style="margin-bottom:0;">
                  <label>¿Cuánto dura el recreo?</label>
                  <div class="duo-pill-opts" data-pill-group="recess">
                    ${[15, 20, 30].map((m) => `<button type="button" class="duo-pill-opt ${curRDur === m ? 'is-selected' : ''}" data-recess-dur="${m}">${m} min</button>`).join('')}
                    <button type="button" class="duo-pill-opt ${isCustomRecess ? 'is-selected' : ''}" data-recess-dur="custom">Otro</button>
                  </div>
                  <div id="w-rdur-custom-wrap" class="${isCustomRecess ? 'duo-reveal' : 'hidden'}" style="margin-top:0.45rem;max-width:180px;">
                    <input id="w-rdur-custom" type="number" min="5" max="90" class="input" value="${curRDur}" placeholder="Minutos" />
                  </div>
                  <input id="w-rdur" type="hidden" value="${curRDur}" />
                </div>
              </div>
              <div id="w-recess-summary" class="alert-banner alert-info" style="margin-top:0.85rem;font-size:0.9rem;">
                Jornada: <strong>${esc(curStart)}</strong> a <strong>${esc(curEnd)}</strong> (períodos de ${curStep} min) · Recreo: <strong>${esc(curRStart)}</strong> a <strong>${esc(curREnd)}</strong> (${curRDur} min).
              </div>
            </div>
          </form>
        `;
        footerHtml = `
          <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="wiz-step2-save" class="btn-duo-cta">Continuar</button>
        `;
      } else if (step === 3) {
        innerHtml = `
          ${L ? L.render({
            mood: 'clipboard',
            size: 78,
            speech: sections.length
              ? `¡Excelente! Ya tenemos ${sections.length} sección(es). Puedes agregar más grados o continuar.`
              : '¿Qué grados y secciones tendrá este establecimiento?',
            layout: 'inline'
          }) : ''}
          <form id="wiz-sec-form" style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:flex-end;margin-bottom:0.85rem;">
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
            <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
              ${sections.map((p) => {
                const gt = db.getGradeTheme(p.grade);
                return `<span class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};font-size:0.86rem;">${esc(p.grade)} · ${esc(p.section)}</span>`;
              }).join('')}
            </div>
          ` : '<div class="empty-state" style="padding:0.9rem;">Aún sin secciones. Agrega al menos un grado arriba.</div>'}
        `;
        footerHtml = `
          <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="wiz-next" class="btn-duo-cta">Continuar</button>
        `;
      } else if (step === 4) {
        const wizardGrades = [...new Set(sections.map((p) => p.grade))];
        innerHtml = `
          ${L ? L.render({
            mood: 'teacher',
            size: 78,
            speech: subjects.length
              ? `Ya tenemos ${subjects.length} materia(s) guardada(s). Si necesitas agregar más, escríbelas abajo.`
              : 'Dime qué materias se imparten en cada grado (escribe una por línea).',
            layout: 'inline'
          }) : ''}
          <form id="wiz-sub-form" style="margin-bottom:0.5rem;">
            ${wizardGrades.length ? `
              <div class="field">
                <label>Paso 1: Elige el o los grados</label>
                <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                  ${wizardGrades.map((g) => `<label style="display:inline-flex;align-items:center;gap:0.3rem;font-size:0.86rem;background:var(--surface-muted);padding:0.3rem 0.65rem;border-radius:10px;border:1px solid var(--border);cursor:pointer;"><input type="checkbox" name="w-sub-grades" value="${esc(g)}" /> ${esc(g)}</label>`).join('')}
                </div>
              </div>
            ` : ''}
            <div class="field">
              <label for="w-subjects">Agrega nuevas materias aquí (una por línea)</label>
              <textarea id="w-subjects" class="textarea" rows="4" placeholder="Agrega aquí tus materias, por ejemplo:&#10;Matemática&#10;Lenguaje&#10;Computación I&#10;Ciencias Sociales"></textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">+ Guardar Materias</button>
          </form>
          ${subjects.length ? (() => {
            const grouped = new Map();
            wizardGrades.forEach((g) => grouped.set(g, []));
            const noGradeList = [];
            subjects.forEach((sub) => {
              const gs = Array.isArray(sub.grades) ? sub.grades.filter(Boolean) : [];
              if (!gs.length) {
                noGradeList.push(sub);
                return;
              }
              gs.forEach((g) => {
                if (!grouped.has(g)) grouped.set(g, []);
                grouped.get(g).push(sub);
              });
            });
            const entries = [];
            grouped.forEach((list, gradeName) => {
              if (!list.length) return;
              const sorted = list.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
              entries.push({ gradeName, list: sorted, isWarn: false });
            });
            if (noGradeList.length) {
              const sortedNo = noGradeList.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
              entries.push({ gradeName: 'Sin grado asignado', list: sortedNo, isWarn: wizardGrades.length > 0 });
            }
            return `
              <details class="duo-collapse">
                <summary>Ver materias ya agregadas (${subjects.length}) <span>▾</span></summary>
                <div class="duo-sub-groups">
                  ${entries.map((grp) => `
                    <div class="duo-sub-group${grp.isWarn ? ' is-warn' : ''}">
                      <div class="duo-sub-group-head">
                        <strong>${esc(grp.gradeName)}</strong>
                        <span>${grp.list.length} ${grp.list.length === 1 ? 'materia' : 'materias'}</span>
                      </div>
                      <div class="duo-sub-grid">
                        ${grp.list.map((sub) => `
                          <div class="duo-sub-item">
                            <span class="duo-sub-dot" style="background:${db.getSubjectColor(sub.name)};"></span>
                            <span>${esc(sub.name)}</span>
                          </div>
                        `).join('')}
                      </div>
                    </div>
                  `).join('')}
                </div>
              </details>
            `;
          })() : ''}
        `;
        footerHtml = `
          <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="wiz-next" class="btn-duo-cta">Continuar</button>
        `;
      } else if (step === 5) {
        innerHtml = `
          <div id="wiz-listen-host">
            ${L ? L.render({
              mood: 'teacher',
              size: 78,
              speech: teachers.length
                ? `Tenemos ${teachers.length} docente(s). Escribe el nombre de un docente nuevo para asignarle sus materias.`
                : 'Escribe el nombre de tu primer docente para empezar.',
              layout: 'inline'
            }) : ''}
          </div>
          <form id="wiz-tea-form">
            <div class="grid-2">
              <div class="field"><label for="w-tname">Nombre completo del docente</label><input id="w-tname" class="input" placeholder="ej. Lic. Roberto Juárez" required /></div>
              <div class="field"><label for="w-tmax">Máx. períodos/semana (opc.)</label><input id="w-tmax" type="number" min="1" max="60" class="input" placeholder="25 ó 30" /></div>
            </div>
            <div id="wiz-tea-subs-wrap" class="hidden" style="margin-bottom:0.75rem;">
              ${subjects.length ? `
                <div class="field" style="margin-bottom:0.6rem;">
                  <label id="wiz-tea-subs-label">¿Qué materias imparte?</label>
                  ${global.GoClassScheduleViews && global.GoClassScheduleViews.renderSubjectsGroupedByGradePicker
                    ? global.GoClassScheduleViews.renderSubjectsGroupedByGradePicker(db, { inputName: 'w-tsubs', maxHeight: '175px' })
                    : `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">${subjects.map((s) => `<label style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.84rem;background:var(--surface-muted);padding:0.25rem 0.55rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="w-tsubs" value="${esc(s.name)}" /> ${esc(s.name)}</label>`).join('')}</div>`}
                </div>
              ` : ''}
              <button type="submit" class="btn btn-primary btn-sm">+ Guardar Docente</button>
            </div>
          </form>
          ${teachers.length ? `
            <details class="duo-collapse">
              <summary>Ver docentes agregados (${teachers.length}) <span>▾</span></summary>
              <div style="display:flex;flex-direction:column;gap:0.35rem;max-height:160px;overflow-y:auto;margin-top:0.6rem;">
                ${teachers.map((tc) => `
                  <div class="student-row" style="padding:0.45rem 0.7rem;">
                    <strong>${esc(tc.fullName)}</strong>
                    <span style="font-size:0.78rem;color:var(--text-muted);">${esc((tc.subjects || []).length ? `${tc.subjects.length} materia(s): ${tc.subjects.slice(0, 3).join(', ')}` : 'Sin materias asignadas')}</span>
                  </div>
                `).join('')}
              </div>
            </details>
          ` : ''}
        `;
        footerHtml = `
          <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="wiz-next" class="btn-duo-cta">Continuar</button>
        `;
      } else if (step === 6) {
        const hasSpacesOrRooms = rooms.length > 0 || specialSpaces.length > 0 || showSpecialForm;
        innerHtml = `
          ${L ? L.render({
            mood: 'thinking',
            size: 78,
            speech: '¿Usan salones especiales como Laboratorio de Computación? Si los agregas, evitaré que dos clases choquen ahí a la misma hora.',
            layout: 'inline'
          }) : ''}
          ${!hasSpacesOrRooms ? `
            <div class="duo-choice-grid" style="margin-top:0.5rem;">
              <button type="button" id="wiz-sp-yes" class="duo-choice-card">
                <span>🏫</span>
                <span>Sí, agregar salones o espacios especiales <small style="display:block;font-weight:500;color:var(--text-muted);">Ej. Laboratorio de Computación, Salón 1, Capilla</small></span>
              </button>
              <button type="button" id="wiz-sp-no" class="duo-choice-card">
                <span>➡️</span>
                <span>No usamos espacios especiales <small style="display:block;font-weight:500;color:var(--text-muted);">Continuar directo al resumen final</small></span>
              </button>
            </div>
          ` : `
            <div class="duo-reveal">
              <form id="wiz-rooms-form" style="display:flex;gap:0.45rem;flex-wrap:wrap;margin-bottom:0.75rem;">
                <input id="w-rooms" class="input" style="flex:1;min-width:200px;" placeholder="Salones regulares: Salón 1, Salón 2, Salón 3" />
                <button type="submit" class="btn btn-sm">+ Salones</button>
              </form>
              ${rooms.length ? `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-bottom:0.75rem;">${rooms.map((r) => `<span class="badge badge-neutral" style="gap:0.35rem;">${esc(r.name)} <button type="button" data-w-del-room="${esc(r.id)}" style="border:none;background:none;cursor:pointer;font-weight:800;padding:0;color:inherit;">×</button></span>`).join('')}</div>` : ''}
              <form id="wiz-space-form" style="border-top:1px solid var(--border);padding-top:0.7rem;">
                <div class="field"><label>Espacio especial (ej. Laboratorio de Computación)</label><input id="w-spname" class="input" placeholder="Nombre del espacio especial" /></div>
                ${subjects.length ? `
                  <div style="margin-bottom:0.55rem;">
                    ${global.GoClassScheduleViews && global.GoClassScheduleViews.renderSubjectsGroupedByGradePicker
                      ? global.GoClassScheduleViews.renderSubjectsGroupedByGradePicker(db, { inputName: 'w-spsubs', maxHeight: '140px', highlightUnassigned: false })
                      : `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">${subjects.map((s) => `<label style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.8rem;background:var(--surface-muted);padding:0.2rem 0.5rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="w-spsubs" value="${esc(s.name)}" /> ${esc(s.name)}</label>`).join('')}</div>`}
                  </div>
                ` : ''}
                <button type="submit" class="btn btn-sm">+ Espacio Especial</button>
              </form>
              ${specialSpaces.length ? `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-top:0.7rem;">${specialSpaces.map((sp) => `<span class="badge badge-primary" style="gap:0.35rem;">${esc(sp.name)} <button type="button" data-w-del-space="${esc(sp.id)}" style="border:none;background:none;cursor:pointer;font-weight:800;padding:0;color:inherit;">×</button></span>`).join('')}</div>` : ''}
            </div>
          `}
        `;
        footerHtml = `
          <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="wiz-next" class="btn-duo-cta">Continuar</button>
        `;
      } else {
        const missingTeachersList = subjects.length > 0 ? teachers.filter((tc) => (tc.subjects || []).length === 0) : [];
        const missingItems = [];
        if (sections.length === 0) missingItems.push({ label: 'Faltan grados y secciones', goStep: 3, btn: 'Ir a Secciones' });
        if (subjects.length === 0) missingItems.push({ label: 'Faltan materias del ciclo', goStep: 4, btn: 'Ir a Materias' });
        if (teachers.length === 0) missingItems.push({ label: 'Faltan docentes registrados', goStep: 5, btn: 'Ir a Docentes' });
        if (missingTeachersList.length > 0) {
          const namesPreview = missingTeachersList.slice(0, 3).map((x) => x.fullName).join(', ');
          missingItems.push({
            label: `${missingTeachersList.length} docente(s) sin materias (${namesPreview}${missingTeachersList.length > 3 ? '…' : ''})`,
            goStep: 5,
            btn: 'Completar'
          });
        }
        const ready = sections.length > 0 && subjects.length > 0 && teachers.length > 0;
        const schedCount = state.schedules.length;
        const speech = missingItems.length === 0
          ? '¡Todo está completo! Ya puedes generar tu horario automático.'
          : `Oye, antes de terminar: detecté ${missingItems.length} detalle(s) pendiente(s).`;

        innerHtml = `
          ${L ? L.render({ mood: missingItems.length === 0 ? 'celebrate' : 'alert', size: 84, speech, layout: 'inline' }) : ''}
          <div class="grid-2" style="margin-bottom:0.9rem;">
            <div class="student-row" style="padding:0.55rem 0.7rem;"><span>Secciones</span><strong class="badge ${sections.length ? 'badge-success' : 'badge-warning'}">${sections.length}</strong></div>
            <div class="student-row" style="padding:0.55rem 0.7rem;"><span>Materias</span><strong class="badge ${subjects.length ? 'badge-success' : 'badge-warning'}">${subjects.length}</strong></div>
            <div class="student-row" style="padding:0.55rem 0.7rem;"><span>Docentes</span><strong class="badge ${teachers.length ? 'badge-success' : 'badge-warning'}">${teachers.length}</strong></div>
            <div class="student-row" style="padding:0.55rem 0.7rem;"><span>Bloques</span><strong class="badge ${schedCount ? 'badge-primary' : 'badge-neutral'}">${schedCount}</strong></div>
          </div>
          ${missingItems.length > 0 ? `
            <div style="display:flex;flex-direction:column;gap:0.4rem;margin-bottom:0.9rem;">
              ${missingItems.map((m) => `
                <div class="alert-banner alert-warning" style="justify-content:space-between;align-items:center;font-size:0.84rem;gap:0.5rem;">
                  <span>${esc(m.label)}</span>
                  <button type="button" class="btn btn-sm" data-wiz-goto="${m.goStep}">${esc(m.btn)} →</button>
                </div>
              `).join('')}
            </div>
          ` : ''}
          ${ready ? `
            <div style="display:flex;flex-direction:column;gap:0.55rem;">
              <button type="button" id="wiz-run-auto-now" class="btn btn-success" style="justify-content:space-between;">
                <span>Generar Horario Automático ahora</span>
                <span>→</span>
              </button>
              <button type="button" id="wiz-finish-schedule" class="btn btn-primary" style="justify-content:space-between;">
                <span>Abrir Constructor Manual</span>
                <span>→</span>
              </button>
            </div>
          ` : ''}
        `;
        footerHtml = `
          <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="wiz-finish-panel" class="btn-duo-cta">Finalizar</button>
        `;
      }

      ctx.openModal(`
        ${topBarHtml}
        <div class="duo-stage-body">
          <div class="duo-stage-inner">
            ${innerHtml}
          </div>
        </div>
        <div class="duo-stage-bottom">
          <div class="duo-stage-bottom-inner">
            ${footerHtml}
          </div>
        </div>
      `, (modal) => {
        if (L) L.bindInteractive(modal);
        const closeBtn = modal.querySelector('#wiz-x-close');
        if (closeBtn) closeBtn.addEventListener('click', () => dismissAndClose(false));
        const skipBtn = modal.querySelector('#wiz-skip-all');
        if (skipBtn) skipBtn.addEventListener('click', () => dismissAndClose(false));
        const prevTop = modal.querySelector('#wiz-prev-top');
        if (prevTop) prevTop.addEventListener('click', () => { step = Math.max(0, step - 1); renderStep(); });
        const prevBtn = modal.querySelector('#wiz-prev');
        if (prevBtn) prevBtn.addEventListener('click', () => { step = Math.max(0, step - 1); renderStep(); });
        const nextBtn = modal.querySelector('#wiz-next');
        if (nextBtn) nextBtn.addEventListener('click', () => { step++; renderStep(); });
        modal.querySelectorAll('[data-wiz-goto]').forEach((b) => {
          b.addEventListener('click', () => { step = Number(b.dataset.wizGoto); renderStep(); });
        });

        const startDuo = modal.querySelector('#wiz-start-duo');
        if (startDuo) {
          startDuo.addEventListener('click', () => {
            const stage = modal.querySelector('.listen-stage');
            if (L) { L.burstStars(stage); L.playListenVoice(); }
            setTimeout(() => { step = 1; renderStep(); }, 280);
          });
        }

        // Paso 1: Días de trabajo interactivos
        modal.querySelectorAll('[data-day-card]').forEach((card) => {
          card.addEventListener('click', () => {
            if (ctx.sound) ctx.sound.tap();
            const key = card.dataset.dayCard;
            dayPreset = key;
            if (key === 'lun-vie') draftDays = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'];
            else if (key === 'sabado') draftDays = ['sabado'];
            else if (key === 'finde') draftDays = ['sabado', 'domingo'];
            modal.querySelectorAll('[data-day-card]').forEach((c) => c.classList.toggle('is-selected', c.dataset.dayCard === key));
            const customBox = modal.querySelector('#wiz-custom-days-box');
            if (customBox) customBox.classList.toggle('hidden', key !== 'custom');
            const bubble = modal.querySelector('#wiz-listen-host .listen-bubble');
            if (bubble) {
              const msgs = {
                'lun-vie': '¡Perfecto! Trabajaremos de Lunes a Viernes.',
                'sabado': 'Entendido, jornada de Solo Sábados.',
                'finde': 'Muy bien, atenderemos Sábados y Domingos.',
                'custom': 'Genial, marca abajo los días exactos de clase.'
              };
              bubble.textContent = msgs[key] || bubble.textContent;
            }
          });
        });

        const step1Next = modal.querySelector('#wiz-step1-next');
        if (step1Next) {
          step1Next.addEventListener('click', () => {
            if (dayPreset === 'custom') {
              const checked = Array.from(modal.querySelectorAll('input[name="w-school-days"]:checked')).map((i) => i.value);
              if (checked.length === 0) {
                ctx.toast('Marca al menos un día de funcionamiento.');
                return;
              }
              draftDays = checked;
            }
            db.updateSettings({ schoolDays: draftDays });
            step = 2;
            renderStep();
          });
        }

        // Paso 2: Horario y resumen animado en vivo (sin modificar globo de Listen)
        const updateHoursSummaryLive = () => {
          const sStart = modal.querySelector('#w-start')?.value || '13:00';
          const sEnd = modal.querySelector('#w-end')?.value || '18:00';
          const pMin = Math.max(10, Number(modal.querySelector('#w-step')?.value || 30));
          const rStart = modal.querySelector('#w-rstart')?.value || '15:00';
          const rDur = Math.max(5, Number(modal.querySelector('#w-rdur')?.value || 30));
          const rEnd = addMinutesHHMM(rStart, rDur);
          const sumEl = modal.querySelector('#w-recess-summary');
          if (sumEl) {
            sumEl.innerHTML = `Jornada: <strong>${esc(sStart)}</strong> a <strong>${esc(sEnd)}</strong> (períodos de ${pMin} min) · Recreo: <strong>${esc(rStart)}</strong> a <strong>${esc(rEnd)}</strong> (${rDur} min).`;
            sumEl.classList.remove('is-popping');
            void sumEl.offsetWidth;
            sumEl.classList.add('is-popping');
          }
        };

        modal.querySelectorAll('[data-period-min]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (ctx.sound) ctx.sound.tap();
            modal.querySelectorAll('[data-period-min]').forEach((b) => b.classList.remove('is-selected'));
            btn.classList.add('is-selected');
            const customWrap = modal.querySelector('#w-step-custom-wrap');
            const customInp = modal.querySelector('#w-step-custom');
            const hid = modal.querySelector('#w-step');
            if (btn.dataset.periodMin === 'custom') {
              if (customWrap) customWrap.classList.remove('hidden');
              if (hid && customInp) hid.value = customInp.value || 30;
              if (customInp) customInp.focus();
            } else {
              if (customWrap) customWrap.classList.add('hidden');
              if (hid) hid.value = btn.dataset.periodMin;
            }
            updateHoursSummaryLive();
          });
        });

        modal.querySelectorAll('[data-recess-dur]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (ctx.sound) ctx.sound.tap();
            modal.querySelectorAll('[data-recess-dur]').forEach((b) => b.classList.remove('is-selected'));
            btn.classList.add('is-selected');
            const customWrap = modal.querySelector('#w-rdur-custom-wrap');
            const customInp = modal.querySelector('#w-rdur-custom');
            const hid = modal.querySelector('#w-rdur');
            if (btn.dataset.recessDur === 'custom') {
              if (customWrap) customWrap.classList.remove('hidden');
              if (hid && customInp) hid.value = customInp.value || 25;
              if (customInp) customInp.focus();
            } else {
              if (customWrap) customWrap.classList.add('hidden');
              if (hid) hid.value = btn.dataset.recessDur;
            }
            updateHoursSummaryLive();
          });
        });

        ['#w-start', '#w-end', '#w-rstart'].forEach((sel) => {
          const el = modal.querySelector(sel);
          if (el) el.addEventListener('input', updateHoursSummaryLive);
        });
        const pCustom = modal.querySelector('#w-step-custom');
        if (pCustom) pCustom.addEventListener('input', () => {
          const hid = modal.querySelector('#w-step');
          if (hid) hid.value = pCustom.value || 30;
          updateHoursSummaryLive();
        });
        const rCustom = modal.querySelector('#w-rdur-custom');
        if (rCustom) rCustom.addEventListener('input', () => {
          const hid = modal.querySelector('#w-rdur');
          if (hid) hid.value = rCustom.value || 20;
          updateHoursSummaryLive();
        });

        const step2Save = modal.querySelector('#wiz-step2-save');
        if (step2Save) {
          step2Save.addEventListener('click', () => {
            const sStart = modal.querySelector('#w-start').value || '13:00';
            const sEnd = modal.querySelector('#w-end').value || '18:00';
            const pMin = Math.max(10, Number(modal.querySelector('#w-step').value) || 30);
            const rStart = modal.querySelector('#w-rstart').value || '15:00';
            const rDur = Math.max(5, Number(modal.querySelector('#w-rdur').value) || 30);
            db.updateSettings({
              schoolStartTime: sStart,
              schoolEndTime: sEnd,
              defaultPeriodMinutes: pMin,
              recessStartTime: rStart,
              recessEndTime: addMinutesHHMM(rStart, rDur)
            });
            step = 3;
            renderStep();
          });
        }

        // Paso 3: Secciones
        const fSec = modal.querySelector('#wiz-sec-form');
        if (fSec) {
          fSec.addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              db.addClassSections(modal.querySelector('#w-grade').value, modal.querySelector('#w-seccount').value);
              renderStep();
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }

        // Paso 4: Materias
        const fSub = modal.querySelector('#wiz-sub-form');
        if (fSub) {
          fSub.addEventListener('submit', (e) => {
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

        // Paso 5: Docentes con revelación progresiva y reacción en vivo
        const fTea = modal.querySelector('#wiz-tea-form');
        if (fTea) {
          if (global.GoClassScheduleViews && global.GoClassScheduleViews.bindSubjectPickerEvents) {
            global.GoClassScheduleViews.bindSubjectPickerEvents(modal);
          }
          const nameInp = modal.querySelector('#w-tname');
          const subsWrap = modal.querySelector('#wiz-tea-subs-wrap');
          const subsLabel = modal.querySelector('#wiz-tea-subs-label');
          const syncTeacherProgressive = () => {
            const nm = (nameInp?.value || '').trim();
            if (subsWrap) subsWrap.classList.toggle('hidden', !nm);
            if (subsLabel && nm) subsLabel.textContent = `¿Qué materias imparte ${nm}?`;
            const checked = Array.from(modal.querySelectorAll('input[name="w-tsubs"]:checked')).map((i) => i.value);
            const bubble = modal.querySelector('#wiz-listen-host .listen-bubble');
            if (bubble && nm) {
              bubble.textContent = checked.length
                ? `${nm} tendrá ${checked.length} materia(s): ${checked.slice(0, 3).join(', ')}${checked.length > 3 ? '…' : ''}.`
                : `Marca abajo las materias de ${nm} y presiona Guardar Docente.`;
            }
          };
          if (nameInp) nameInp.addEventListener('input', syncTeacherProgressive);
          modal.querySelectorAll('input[name="w-tsubs"]').forEach((cb) => cb.addEventListener('change', syncTeacherProgressive));

          fTea.addEventListener('submit', (e) => {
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

        // Paso 6: Salones y espacios conversacional
        const spYes = modal.querySelector('#wiz-sp-yes');
        if (spYes) spYes.addEventListener('click', () => { showSpecialForm = true; renderStep(); });
        const spNo = modal.querySelector('#wiz-sp-no');
        if (spNo) spNo.addEventListener('click', () => { step = 7; renderStep(); });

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
          b.addEventListener('click', () => { db.deleteRoom(b.dataset.wDelRoom); renderStep(); })
        );
        modal.querySelectorAll('[data-w-del-space]').forEach((b) =>
          b.addEventListener('click', () => { db.deleteSpecialSpace(b.dataset.wDelSpace); renderStep(); })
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
              ctx.toast(`${res.placedPeriods} períodos colocados automáticamente.`);
              dismissAndClose(true);
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }
      }, { fullscreen: true });
    }

    renderStep();
  }

  function renderTourModal(ctx, { welcomeSpeech, steps, onComplete, extraAction }) {
    let step = 0;
    const total = steps.length;
    const L = global.GoClassListen;

    function draw() {
      const pct = step === 0 ? 0 : Math.round((step / total) * 100);
      const topHtml = step === 0 ? `
        <div class="duo-stage-top" style="display:flex;justify-content:flex-end;">
          <button type="button" class="btn btn-sm" data-close-modal style="min-height:34px;padding:0.2rem 0.65rem;">✕</button>
        </div>
      ` : `
        <div class="duo-stage-top">
          <div class="wiz-duo-head" style="margin-bottom:0;">
            <button type="button" id="tour-prev-top" class="btn btn-sm" style="min-height:34px;padding:0.2rem 0.6rem;">←</button>
            <div class="wiz-duo-progress"><div class="wiz-duo-bar" style="width:${pct}%;"></div></div>
            <span style="font-size:0.8rem;font-weight:800;color:var(--text-muted);font-variant-numeric:tabular-nums;">${step}/${total}</span>
            <button type="button" class="btn btn-sm" data-close-modal style="min-height:34px;padding:0.2rem 0.6rem;">✕</button>
          </div>
        </div>
      `;

      let inner = '';
      let footer = '';
      if (step === 0) {
        inner = `
          ${L ? L.render({ mood: 'hello', size: 158, speech: welcomeSpeech, layout: 'center' }) : ''}
          <p style="text-align:center;font-size:0.95rem;color:var(--text-muted);margin:0.5rem auto 0;max-width:360px;">
            Te enseñaré paso a paso qué herramientas tienes disponibles aquí.
          </p>
        `;
        footer = `
          <button type="button" class="btn btn-sm" data-close-modal>Cerrar</button>
          <button type="button" id="tour-start" class="btn-duo-cta">Continuar</button>
        `;
      } else {
        const cur = steps[step - 1];
        inner = `
          ${L ? L.render({ mood: step === total ? 'celebrate' : (cur.mood || 'teacher'), size: 78, speech: cur.speech, layout: 'inline' }) : ''}
          <div class="card" style="padding:1.1rem 1.25rem;margin-top:0.4rem;">
            <h3 style="margin:0 0 0.55rem;">${esc(cur.title)}</h3>
            <ul style="margin:0;padding-left:1.2rem;line-height:1.65;font-size:0.92rem;color:var(--text-muted);">
              ${cur.points.map((pt) => `<li>${pt}</li>`).join('')}
            </ul>
            ${cur.hasSetupBtn && extraAction ? `<div style="margin-top:0.9rem;">${extraAction.html}</div>` : ''}
          </div>
        `;
        footer = `
          <button type="button" id="tour-prev" class="btn btn-sm">← Anterior</button>
          ${step < total
            ? '<button type="button" id="tour-next" class="btn-duo-cta">Continuar</button>'
            : '<button type="button" id="tour-done" class="btn-duo-cta">Entendido</button>'}
        `;
      }

      ctx.openModal(`
        ${topHtml}
        <div class="duo-stage-body"><div class="duo-stage-inner">${inner}</div></div>
        <div class="duo-stage-bottom"><div class="duo-stage-bottom-inner">${footer}</div></div>
      `, (modal) => {
        if (L) L.bindInteractive(modal);
        const start = modal.querySelector('#tour-start');
        if (start) {
          start.addEventListener('click', () => {
            if (L) { L.burstStars(modal.querySelector('.listen-stage')); L.playListenVoice(); }
            setTimeout(() => { step = 1; draw(); }, 280);
          });
        }
        const prevTop = modal.querySelector('#tour-prev-top');
        if (prevTop) prevTop.addEventListener('click', () => { step--; draw(); });
        const prev = modal.querySelector('#tour-prev');
        if (prev) prev.addEventListener('click', () => { step--; draw(); });
        const next = modal.querySelector('#tour-next');
        if (next) next.addEventListener('click', () => { step++; draw(); });
        const done = modal.querySelector('#tour-done');
        if (done) done.addEventListener('click', () => { if (onComplete) onComplete(); ctx.closeModal(); });
        if (extraAction && extraAction.bind) extraAction.bind(modal);
      }, { fullscreen: true });
    }

    draw();
  }

  function openTeacherWizard(ctx) {
    const db = global.GoClassDB;
    renderTourModal(ctx, {
      welcomeSpeech: '¡Hola! Soy Listen. Te muestro tus herramientas de aula.',
      onComplete: () => db.updateSettings({ teacherWizardDismissed: true }),
      steps: [
        {
          mood: 'teacher',
          speech: 'En Hoy ves tu clase actual en vivo y toda tu semana.',
          title: 'Tus Clases de Hoy y Horario Semanal',
          points: [
            'La tarjeta principal muestra tu <strong>período actual o próximo</strong> con el tiempo restante.',
            'Desde <strong>Horario</strong> puedes ver toda tu semana e imprimirla en hoja carta.'
          ]
        },
        {
          mood: 'clipboard',
          speech: 'Con el escáner QR pasas lista en segundos desde la tablet.',
          title: 'Asistencia Diaria y Escáner QR',
          points: [
            'Abre una clase → <strong>Lista → Escanear QR</strong> para leer el carné con cámara trasera o frontal.',
            'Verás en vivo quiénes faltan por llegar conforme los estudiantes escanean.'
          ]
        },
        {
          mood: 'thinking',
          speech: 'Guarda el avance de cada sección para no olvidar dónde te quedaste.',
          title: 'Temas, Bitácora y Cierre Rápido',
          points: [
            'Planifica tus temas y marca <strong>Terminé el tema</strong> por separado para cada sección.',
            'Anota en 10 segundos qué queda pendiente para la próxima clase.'
          ]
        },
        {
          mood: 'teacher',
          speech: 'Lleva cuadros de notas y detecta alertas de Plan de Mejora.',
          title: 'Cuadros, Tareas y Recursos',
          points: [
            'Publica tareas con fecha de entrega y enlace opcional a Classroom o Drive.',
            'Comparte formatos y guías en <strong>Recursos</strong> para que tus alumnos los abran en el laboratorio.'
          ]
        }
      ]
    });
  }

  function openRoleGuide(ctx, role = 'director') {
    if (role === 'student') {
      renderTourModal(ctx, {
        welcomeSpeech: '¡Hola! Soy Listen. Así usas tu Portal Estudiantil.',
        steps: [
          {
            mood: 'clipboard',
            speech: 'Aquí siempre tienes a la mano tu horario actualizado.',
            title: 'Tu Horario y Clases de Hoy',
            points: [
              'Alterna entre <strong>Semana</strong> y <strong>Solo hoy</strong> para ver tu clase en curso.',
              'También puedes imprimir tu horario o descargarlo en Excel.'
            ]
          },
          {
            mood: 'thinking',
            speech: 'Revisa los avisos importantes y confirma con Enterado.',
            title: 'Avisos, Tareas y Formatos',
            points: [
              'En <strong>Tareas y Formatos</strong> ves tus entregas pendientes y descargas archivos de clase.',
              'Toca <strong>✓ Enterado</strong> en los avisos de Dirección para avisar que ya los leíste.'
            ]
          },
          {
            mood: 'celebrate',
            speech: 'Tu Carné QR sirve para registrar tu asistencia al instante.',
            title: 'Carné QR y Tutor IA',
            points: [
              'Muestra tu <strong>Carné QR</strong> en la entrada o al docente para marcar tu asistencia.',
              'Si el centro activa el <strong>Tutor IA</strong>, puedes pedir resúmenes y repasos rápidos.'
            ]
          }
        ]
      });
      return;
    }

    renderTourModal(ctx, {
      welcomeSpeech: '¡Hola! Soy Listen. Te explico las herramientas de Dirección.',
      extraAction: {
        html: '<button type="button" id="guide-open-setup-wiz" class="btn btn-primary">Abrir Asistente de Configuración →</button>',
        bind: (modal) => {
          const b = modal.querySelector('#guide-open-setup-wiz');
          if (b) b.addEventListener('click', () => openSetupWizard(ctx, 0));
        }
      },
      steps: [
        {
          mood: 'teacher',
          speech: 'Desde Configuración armas secciones, materias, docentes y horarios.',
          title: 'Configuración y Generador de Horarios',
          hasSetupBtn: true,
          points: [
            'Define días de clase, jornada, recreo, secciones, materias y docentes.',
            'Usa el <strong>Horario Automático</strong> para acomodar todo sin topes entre docentes ni salones.'
          ]
        },
        {
          mood: 'clipboard',
          speech: 'En tiempo real controlas tardanzas, suplencias y períodos reducidos.',
          title: 'Operación Diaria desde Dirección',
          points: [
            'Activa <strong>Períodos Reducidos</strong> (15 o 20 min) para un día especial.',
            'Asigna <strong>Suplencias</strong> en 1 clic con sugerencias inteligentes de docentes disponibles.'
          ]
        },
        {
          mood: 'celebrate',
          speech: 'Envía avisos en el tablón y revisa quiénes ya los leyeron.',
          title: 'Estudiantes, Tablón de Avisos y Reportes',
          points: [
            'Registra estudiantes en lote y genera sus <strong>Carnés QR</strong> listos para imprimir.',
            'Publica avisos en el <strong>Tablón</strong> y consulta el <strong>Cuadro Maestro</strong> y alertas.'
          ]
        }
      ]
    });
  }

  global.GoClassWizard = { openSetupWizard, openTeacherWizard, openRoleGuide };
})(window);
