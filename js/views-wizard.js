(function (global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const TOTAL_STEPS = 8;
  const GRADE_SUGGESTIONS = ['1ro Básico', '2do Básico', '3ro Básico', '4to Bachillerato', '5to Bachillerato', '4to Perito', '5to Perito', '6to Perito'];

  function wizardStorageKey(role, ctx) {
    const tenant = global.GoClassDB?.state?.tenantId || 'default';
    const isTester = Boolean(ctx?.session?.isTester || global.__goClassTesterMode);
    if (isTester) return `goclass_tester_wiz_done_${tenant}_${role}`;
    const uid = String(ctx?.session?.userId || ctx?.session?.email || 'anon').trim().toLowerCase();
    return `goclass_wiz_done_v1_${tenant}_${role}_${uid}`;
  }

  function isWizardDone(role, ctx) {
    try {
      const key = wizardStorageKey(role, ctx);
      const store = (ctx?.session?.isTester || global.__goClassTesterMode) ? sessionStorage : localStorage;
      return store.getItem(key) === '1';
    } catch (_) { return false; }
  }

  function markWizardDone(role, ctx) {
    try {
      const key = wizardStorageKey(role, ctx);
      const store = (ctx?.session?.isTester || global.__goClassTesterMode) ? sessionStorage : localStorage;
      store.setItem(key, '1');
    } catch (_) {}
  }

  function resetTesterWizards() {
    try {
      Object.keys(sessionStorage).forEach((k) => {
        if (k.startsWith('goclass_tester_wiz_done_')) sessionStorage.removeItem(k);
      });
    } catch (_) {}
  }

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
      markWizardDone('director', ctx);
      ctx.closeModal();
      if (goToSchedule) {
        if (global.GoClassScheduleViews?.openConfigSection) {
          global.GoClassScheduleViews.openConfigSection('schedule');
        }
        ctx.session.activeTab = 'director-config';
        ctx.render();
        ctx.toast('Estás en Crear Horario.');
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
            Configura tu establecimiento en pocos minutos.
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
          'custom': `Marca abajo los días exactos (${draftDays.length} seleccionado${draftDays.length === 1 ? '' : 's'}).`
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
                ${(() => {
                  const defCount = global.__goClassDemoMode ? 1 : 2;
                  return [1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${n === defCount ? 'selected' : ''}>${n} (A${n > 1 ? `–${'ABCDEF'[n - 1]}` : ''})</option>`).join('');
                })()}
              </select>
            </div>
            <button type="submit" class="btn btn-primary btn-sm" style="min-height:40px;">+ Agregar</button>
          </form>
          ${sections.length ? `
            <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
              ${sections.map((p) => {
                const gt = db.getGradeTheme(p.grade);
                return `<span class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};font-size:0.86rem;display:inline-flex;align-items:center;gap:0.35rem;"><span>${esc(p.grade)} · ${esc(p.section)}</span><button type="button" data-wiz-del-sec="${esc(`${p.grade}|||${p.section}`)}" aria-label="Quitar sección" style="background:none;border:none;color:inherit;cursor:pointer;font-weight:900;padding:0 0.15rem;line-height:1;opacity:0.75;">×</button></span>`;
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
              <textarea id="w-subjects" class="textarea" rows="4" placeholder="Matemática, 5&#10;Lenguaje, 4&#10;Computación I (si no pones número, usa los períodos por defecto)"></textarea>
            </div>
            <div style="display:flex;gap:0.6rem;align-items:center;flex-wrap:wrap;">
              <label style="display:inline-flex;align-items:center;gap:0.4rem;font-size:0.84rem;color:var(--text-muted);">
                <span>Períodos por semana (por defecto):</span>
                <input id="w-sub-default-periods" type="number" min="1" max="20" value="5" class="input" style="width:68px;padding:0.28rem 0.45rem;" />
              </label>
              <button type="submit" class="btn btn-primary btn-sm">+ Guardar Materias</button>
            </div>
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
            const hasMissingPeriods = subjects.some((s) => !(Number(s.weeklyPeriods) > 0));
            return `
              <details class="duo-collapse" ${hasMissingPeriods ? 'open' : ''}>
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
                            <input type="number" min="1" max="20" value="${esc(sub.weeklyPeriods || '')}" placeholder="p/s" data-wiz-sub-periods="${esc(sub.id)}" style="width:54px;padding:0.15rem 0.3rem;margin-left:auto;border:1px solid var(--border);border-radius:6px;font-size:0.78rem;" title="Períodos por semana" />
                            <button type="button" data-wiz-del-sub="${esc(sub.id)}" aria-label="Quitar materia" style="background:none;border:none;color:var(--text-muted);cursor:pointer;font-weight:900;padding:0 0.2rem;line-height:1;">×</button>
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
                <span>No usamos espacios especiales <small style="display:block;font-weight:500;color:var(--text-muted);">Continuar al siguiente paso</small></span>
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
      } else if (step === 7) {
        const students = state.students || [];
        innerHtml = `
          ${L ? L.render({
            mood: 'clipboard',
            size: 78,
            speech: students.length
              ? `¡Genial! Ya tienes ${students.length} estudiante(s) registrado(s). Puedes cargar otra sección o continuar.`
              : 'Agrega tus estudiantes pegando la lista por sección (o continúa si prefieres hacerlo después).',
            layout: 'inline'
          }) : ''}
          ${sections.length === 0 ? `
            <div class="empty-state" style="padding:1rem;">
              Primero agrega al menos una sección para registrar estudiantes.
              <div style="margin-top:0.65rem;"><button type="button" class="btn btn-sm btn-primary" data-wiz-goto="3">Ir a Secciones →</button></div>
            </div>
          ` : `
            <form id="wiz-stu-form" style="margin-bottom:0.75rem;">
              <div class="field">
                <label for="w-stu-sec">Sección</label>
                <select id="w-stu-sec" class="select">
                  ${sections.map((p) => `<option value="${esc(`${p.grade}|||${p.section}`)}">${esc(p.grade)} · ${esc(p.section)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="w-stu-names">Lista de estudiantes (uno por línea)</label>
                <textarea id="w-stu-names" class="textarea" rows="4" placeholder="Pega un nombre por línea, por ejemplo:&#10;Sofía Morales&#10;Carlos Pérez&#10;Andrea López"></textarea>
              </div>
              <button type="submit" class="btn btn-primary btn-sm">+ Agregar Estudiantes</button>
            </form>
            ${students.length > 0 ? `
              <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                ${sections.map((p) => {
                  const cnt = students.filter((st) => st.grade === p.grade && st.section === p.section).length;
                  const gt = db.getGradeTheme(p.grade);
                  return `<span class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};font-size:0.82rem;">${esc(p.grade)} · ${esc(p.section)}: <strong>${cnt}</strong></span>`;
                }).join('')}
              </div>
            ` : ''}
          `}
        `;
        footerHtml = `
          <button type="button" id="wiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="wiz-next" class="btn-duo-cta">${students.length ? 'Continuar' : 'Omitir por ahora →'}</button>
        `;
      } else {
        const missingTeachersList = subjects.length > 0 ? teachers.filter((tc) => (tc.subjects || []).length === 0) : [];
        const missingPeriodsList = subjects.filter((sub) => {
          if (Number(sub.weeklyPeriods) > 0) return false;
          const byG = sub.weeklyByGrade || {};
          return !Object.values(byG).some((v) => Number(v) > 0);
        });
        const missingItems = [];
        if (sections.length === 0) missingItems.push({ label: 'Faltan grados y secciones', goStep: 3, btn: 'Ir a Secciones' });
        if (subjects.length === 0) missingItems.push({ label: 'Faltan materias del ciclo', goStep: 4, btn: 'Ir a Materias' });
        if (missingPeriodsList.length > 0) {
          const namesP = missingPeriodsList.slice(0, 3).map((x) => x.name).join(', ');
          missingItems.push({
            label: `${missingPeriodsList.length} materia(s) sin períodos semanales (${namesP}${missingPeriodsList.length > 3 ? '…' : ''})`,
            goStep: 4,
            btn: 'Definir períodos'
          });
        }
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
            <div class="student-row" style="padding:0.55rem 0.7rem;"><span>Estudiantes</span><strong class="badge ${(state.students || []).length ? 'badge-success' : 'badge-neutral'}">${(state.students || []).length}</strong></div>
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
                <span>Abrir Crear Horario</span>
                <span>→</span>
              </button>
            </div>
          ` : ''}
          <div class="alert-banner alert-info" style="margin-top:0.8rem;flex-direction:column;align-items:flex-start;gap:0.25rem;font-size:0.8rem;">
            <strong>📌 Siguientes pasos clave:</strong>
            ${(state.students || []).length === 0 ? '<span>1. <strong>Estudiantes:</strong> puedes cargar tus alumnos aquí en el paso anterior o en <em>Configuración → Estudiantes</em>.</span>' : ''}
            <span>${(state.students || []).length === 0 ? '2.' : '1.'} <strong>Invitar a tu equipo:</strong> comparte el <em>Enlace de acceso del colegio</em> por WhatsApp o Correo desde el panel de <em>Dirección</em>.</span>
          </div>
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
            if (L) { L.burstStars(stage); L.playListenVoice('hola'); }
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
                'custom': 'Marca abajo los días exactos de clase.'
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
            try {
              db.updateSettings({
                schoolStartTime: sStart,
                schoolEndTime: sEnd,
                defaultPeriodMinutes: pMin,
                recessStartTime: rStart,
                recessEndTime: addMinutesHHMM(rStart, rDur)
              });
              step = 3;
              renderStep();
            } catch (err) {
              ctx.toast(err.message);
            }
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
        modal.querySelectorAll('[data-wiz-del-sec]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const [g, s] = (btn.dataset.wizDelSec || '').split('|||');
            if (!g || !s) return;
            db.deleteSectionByPair(g, s);
            renderStep();
          });
        });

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
              const defPer = Math.max(1, Math.min(20, Number(modal.querySelector('#w-sub-default-periods')?.value) || 5));
              const rawText = modal.querySelector('#w-subjects').value;
              const processedText = String(rawText || '')
                .split(/\r?\n/)
                .map((ln) => {
                  const t = ln.trim();
                  if (!t) return '';
                  return t.includes(',') ? t : `${t}, ${defPer}`;
                })
                .filter(Boolean)
                .join('\n');
              db.addSubjects(processedText, pickedGrades);
              renderStep();
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }
        modal.querySelectorAll('[data-wiz-sub-periods]').forEach((inp) => {
          inp.addEventListener('change', () => {
            const val = Math.max(1, Math.min(20, Number(inp.value) || 1));
            inp.value = String(val);
            db.setSubjectWeeklyRule(inp.dataset.wizSubPeriods, { weeklyPeriods: val });
          });
        });
        modal.querySelectorAll('[data-wiz-del-sub]').forEach((btn) => {
          btn.addEventListener('click', () => {
            db.deleteSubject(btn.dataset.wizDelSub);
            renderStep();
          });
        });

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
            try {
              const subs = Array.from(modal.querySelectorAll('input[name="w-tsubs"]:checked')).map((i) => i.value);
              const maxVal = modal.querySelector('#w-tmax').value;
              db.addTeachersBulkOrSingle([{
                fullName: modal.querySelector('#w-tname').value,
                subjects: subs,
                maxWeeklyPeriods: maxVal ? Number(maxVal) : null
              }]);
              renderStep();
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }

        // Paso 6: Salones y espacios conversacional
        const spYes = modal.querySelector('#wiz-sp-yes');
        if (spYes) spYes.addEventListener('click', () => { showSpecialForm = true; renderStep(); });
        const spNo = modal.querySelector('#wiz-sp-no');
        if (spNo) spNo.addEventListener('click', () => { step = 7; renderStep(); });

        const fStu = modal.querySelector('#wiz-stu-form');
        if (fStu) {
          fStu.addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              const [g, s] = (modal.querySelector('#w-stu-sec')?.value || '').split('|||');
              const raw = modal.querySelector('#w-stu-names')?.value || '';
              const added = db.bulkAddStudents(raw, g, s);
              ctx.toast(`${added.length} estudiante(s) agregados a ${g} · ${s}.`);
              renderStep();
            } catch (err) {
              ctx.toast(err.message);
            }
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
              if (L) L.playListenVoice('listo');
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
            if (L) { L.burstStars(modal.querySelector('.listen-stage')); L.playListenVoice('hola'); }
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

  function openTeacherWizard(ctx, opts = {}) {
    const allowClose = opts.allowClose !== false;
    const db = global.GoClassDB;
    const L = global.GoClassListen;
    const total = 1;
    let step = 0;
    let editMode = false;
    let createNewMode = false;

    const findCurrentTeacher = () => {
      const teachers = db.state.teachers || [];
      if (ctx.session?.userId) {
        const byId = teachers.find((t) => t.id === ctx.session.userId);
        if (byId) return byId;
      }
      if (ctx.session?.email) {
        const em = ctx.session.email.trim().toLowerCase();
        const byEm = teachers.find((t) => (t.email || '').trim().toLowerCase() === em);
        if (byEm) return byEm;
      }
      return null;
    };

    function draw() {
      const teachers = db.state.teachers || [];
      const subjects = db.state.subjects || [];
      const schedules = db.state.schedules || [];
      const me = findCurrentTeacher();
      const needsInfo = !me || !me.fullName || (subjects.length > 0 && !(me.subjects || []).length);
      const pct = step === 0 ? 0 : Math.round((step / total) * 100);

      const topHtml = step === 0 ? `
        <div class="duo-stage-top" style="display:flex;justify-content:flex-end;">
          ${allowClose ? `<button type="button" class="btn btn-sm" data-close-modal style="min-height:34px;padding:0.2rem 0.65rem;">✕</button>` : ''}
        </div>
      ` : `
        <div class="duo-stage-top">
          <div class="wiz-duo-head" style="margin-bottom:0;">
            <button type="button" id="twiz-prev-top" class="btn btn-sm" style="min-height:34px;padding:0.2rem 0.6rem;">←</button>
            <div class="wiz-duo-progress"><div class="wiz-duo-bar" style="width:${pct}%;"></div></div>
            <span style="font-size:0.8rem;font-weight:800;color:var(--text-muted);font-variant-numeric:tabular-nums;">${step}/${total}</span>
            ${allowClose ? `<button type="button" class="btn btn-sm" data-close-modal style="min-height:34px;padding:0.2rem 0.6rem;">✕</button>` : ''}
          </div>
        </div>
      `;

      let inner = '';
      let footer = '';

      if (step === 0) {
        inner = `
          ${L ? L.render({
            mood: 'hello',
            size: 158,
            speech: me
              ? `¡Hola, ${me.fullName.split(' ')[0]}! Soy Listen, tu asistente de aula.`
              : '¡Hola! Soy Listen. Te ayudo a dejar listo tu perfil docente.',
            layout: 'center'
          }) : ''}
          <p style="text-align:center;font-size:0.95rem;color:var(--text-muted);margin:0.5rem auto 0;max-width:390px;">
            ${needsInfo
              ? 'Revisemos tu perfil rápido y luego te muestro dónde están tus herramientas de clase.'
              : 'Tu perfil ya está listo. Veamos qué puedes hacer y dónde encontrar cada herramienta.'}
          </p>
        `;
        footer = `
          ${allowClose ? `<button type="button" class="btn btn-sm" data-close-modal>Cerrar</button>` : `<span></span>`}
          <button type="button" id="twiz-start" class="btn-duo-cta">Continuar</button>
        `;
      } else if (step === 1) {
        const showForm = needsInfo || editMode;
        if (!showForm && me) {
          const myBlocks = schedules.filter((s) => s.teacherId === me.id).length;
          inner = `
            ${L ? L.render({
              mood: 'celebrate',
              size: 78,
              speech: '¡Tu perfil docente está completo! Si necesitas actualizar algo, puedes editarlo aquí.',
              layout: 'inline'
            }) : ''}
            <div class="card" style="padding:1rem 1.2rem;margin-top:0.35rem;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;">
                <div>
                  <div style="font-size:1.05rem;font-weight:850;">${esc(me.fullName)}</div>
                  <div style="font-size:0.84rem;color:var(--text-muted);margin-top:0.15rem;">${esc(me.email || ctx.session?.email || 'Sin correo vinculado')}</div>
                </div>
                <button type="button" id="twiz-edit-btn" class="btn btn-sm">Editar mis datos</button>
              </div>
              <div style="margin-top:0.75rem;display:flex;gap:0.4rem;flex-wrap:wrap;">
                <span class="badge badge-primary">${(me.subjects || []).length} materia(s) asignada(s)</span>
                <span class="badge badge-neutral">${myBlocks} bloque(s) en horario</span>
              </div>
              ${(me.subjects || []).length ? `
                <div style="margin-top:0.65rem;display:flex;gap:0.35rem;flex-wrap:wrap;">
                  ${me.subjects.map((sn) => `<span class="badge badge-neutral" style="border-left:3px solid ${db.getSubjectColor(sn)};">${esc(sn)}</span>`).join('')}
                </div>
              ` : ''}
            </div>
          `;
          footer = `
            <button type="button" id="twiz-prev" class="btn btn-sm">← Anterior</button>
            <button type="button" id="twiz-next" class="btn-duo-cta">Continuar</button>
          `;
        } else {
          const canPickExisting = !me && teachers.length > 0 && !createNewMode;
          const selectedSubs = me ? (me.subjects || []) : [];
          inner = `
            ${L ? L.render({
              mood: 'clipboard',
              size: 78,
              speech: canPickExisting
                ? 'Elige tu nombre de la lista o regístrate como docente nuevo.'
                : 'Completa tu nombre y marca las materias que impartes.',
              layout: 'inline'
            }) : ''}
            ${canPickExisting ? `
              <div class="card" style="padding:0.95rem 1.1rem;margin-bottom:0.75rem;">
                <div class="field" style="margin-bottom:0.55rem;">
                  <label for="twiz-link-search">Busca tu nombre en la lista del centro</label>
                  <input id="twiz-link-search" type="search" class="input" placeholder="Escribe tu nombre o apellido..." autocomplete="off" />
                </div>
                <div id="twiz-link-results" class="wiz-search-list">
                  ${teachers.slice().sort((a, b) => a.fullName.localeCompare(b.fullName, 'es')).map((t) => `
                    <button type="button" class="wiz-search-item" data-pick-twiz="${esc(t.id)}" data-search-txt="${esc(t.fullName.toLowerCase())}">
                      <strong>${esc(t.fullName)}</strong>
                      <span>Elegir ›</span>
                    </button>
                  `).join('')}
                </div>
                <div id="twiz-link-empty" class="hidden" style="font-size:0.84rem;color:var(--text-muted);padding:0.5rem 0;">No encontramos coincidencias. Puedes registrarte como docente nuevo.</div>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.65rem;">
                  <button type="button" id="twiz-new-mode-btn" class="btn btn-sm">Soy docente nuevo</button>
                </div>
              </div>
            ` : `
              <form id="twiz-profile-form" class="card" style="padding:1rem 1.15rem;">
                <div class="grid-2">
                  <div class="field">
                    <label for="twiz-name">Nombre completo</label>
                    <input id="twiz-name" class="input" value="${esc(me ? me.fullName : '')}" placeholder="Ej. Prof. Carlos Méndez" required />
                  </div>
                  <div class="field">
                    <label for="twiz-email">Correo electrónico</label>
                    <input id="twiz-email" type="email" class="input" value="${esc((me && me.email) || ctx.session?.email || '')}" placeholder="docente@colegio.edu" />
                  </div>
                </div>
                ${subjects.length ? `
                  <div class="field">
                    <label>Materias que impartes</label>
                    ${global.GoClassScheduleViews && global.GoClassScheduleViews.renderSubjectsGroupedByGradePicker
                      ? global.GoClassScheduleViews.renderSubjectsGroupedByGradePicker(db, { inputName: 'twiz-subs', selectedNames: selectedSubs, maxHeight: '175px' })
                      : `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">${subjects.map((s) => `<label style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.84rem;background:var(--surface-muted);padding:0.25rem 0.55rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="twiz-subs" value="${esc(s.name)}" ${selectedSubs.includes(s.name) ? 'checked' : ''} /> ${esc(s.name)}</label>`).join('')}</div>`}
                  </div>
                ` : ''}
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                  <button type="submit" class="btn btn-primary btn-sm">Guardar perfil</button>
                  ${editMode ? '<button type="button" id="twiz-cancel-edit" class="btn btn-sm">Cancelar</button>' : ''}
                  ${createNewMode && teachers.length ? '<button type="button" id="twiz-back-pick" class="btn btn-sm">Volver a la lista</button>' : ''}
                </div>
              </form>
            `}
          `;
          footer = `
            <button type="button" id="twiz-prev" class="btn btn-sm">← Anterior</button>
            <button type="button" id="twiz-next" class="btn-duo-cta">Continuar</button>
          `;
        }
      } else if (step === 2) {
        inner = `
          ${L ? L.render({
            mood: 'teacher',
            size: 78,
            speech: 'Aquí tienes la ruta exacta para entrar a cada herramienta dentro de tu clase.',
            layout: 'inline'
          }) : ''}
          <div class="card" style="padding:1rem 1.2rem;margin-top:0.35rem;">
            <h3 style="margin:0 0 0.7rem;">Dónde está cada opción</h3>
            <div class="wiz-loc-list">
              <div class="wiz-loc-item">
                <strong>Tu clase actual o siguiente</strong>
                <div class="wiz-path"><span>Hoy</span><span class="wiz-arrow">›</span><span>Tarjeta principal</span></div>
                <small>Muestra qué grado, materia y tiempo restante tienes en el período.</small>
              </div>
              <div class="wiz-loc-item">
                <strong>Escáner QR de asistencia</strong>
                <div class="wiz-path"><span>Abre una clase</span><span class="wiz-arrow">›</span><span>Pestaña Lista</span><span class="wiz-arrow">›</span><span class="wiz-pill-primary">Escanear QR</span></div>
                <small>El botón azul está arriba de la lista de estudiantes (cámara trasera o frontal).</small>
              </div>
              <div class="wiz-loc-item">
                <strong>Ruleta, Equipos, Puntos y Conducta</strong>
                <div class="wiz-path"><span>Abre una clase</span><span class="wiz-arrow">›</span><span>Arriba a la derecha</span><span class="wiz-arrow">›</span><span class="wiz-pill-primary">Herramientas</span></div>
                <small>Se abre sobre tu clase sin salir de la pestaña actual.</small>
              </div>
            </div>
            <div style="margin-top:0.85rem;display:flex;justify-content:center;">
              <button type="button" id="twiz-live-tour" class="btn btn-primary">Mostrarme en pantalla dónde está cada botón →</button>
            </div>
          </div>
        `;
        footer = `
          <button type="button" id="twiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="twiz-next" class="btn-duo-cta">Continuar</button>
        `;
      } else {
        inner = `
          ${L ? L.render({
            mood: 'celebrate',
            size: 78,
            speech: '¡Todo listo! Así ubicas tus temas, recursos, tareas y horario semanal.',
            layout: 'inline'
          }) : ''}
          <div class="card" style="padding:1rem 1.2rem;margin-top:0.35rem;">
            <h3 style="margin:0 0 0.7rem;">Pestañas dentro de tu clase</h3>
            <div class="wiz-loc-list">
              <div class="wiz-loc-item">
                <strong>Temas y Bitácora</strong>
                <div class="wiz-path"><span>Abre una clase</span><span class="wiz-arrow">›</span><span>Pestaña Clase</span></div>
                <small>Anota qué avance llevas y qué queda pendiente para la próxima sesión.</small>
              </div>
              <div class="wiz-loc-item">
                <strong>Guías, Formatos y Tareas</strong>
                <div class="wiz-path"><span>Abre una clase</span><span class="wiz-arrow">›</span><span>Pestañas Recursos · Cuadros · Tareas</span></div>
                <small>Publica archivos para tus alumnos, lleva notas y asigna entregas.</small>
              </div>
              <div class="wiz-loc-item">
                <strong>Mi Horario Semanal</strong>
                <div class="wiz-path"><span>Hoy</span><span class="wiz-arrow">›</span><span>Arriba a la derecha</span><span class="wiz-arrow">›</span><span class="wiz-pill-primary">Horario</span></div>
                <small>Revisa toda tu semana e imprímela cuando la necesites.</small>
              </div>
            </div>
          </div>
        `;
        footer = `
          <button type="button" id="twiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="twiz-done" class="btn-duo-cta">¡Listo, ir al aula!</button>
        `;
      }

      ctx.openModal(`
        ${topHtml}
        <div class="duo-stage-body"><div class="duo-stage-inner is-step-entering">${inner}</div></div>
        <div class="duo-stage-bottom"><div class="duo-stage-bottom-inner">${footer}</div></div>
      `, (modal) => {
        if (L) L.bindInteractive(modal);
        const start = modal.querySelector('#twiz-start');
        if (start) {
          start.addEventListener('click', () => {
            if (L) { L.burstStars(modal.querySelector('.listen-stage')); L.playListenVoice('hola'); }
            modal.querySelector('.duo-stage-inner')?.classList.add('is-step-leaving');
            setTimeout(() => {
              if (!needsInfo) {
                markWizardDone('teacher', ctx);
                startTeacherSpotlight(ctx, { allowClose: false });
              } else {
                step = 1;
                draw();
              }
            }, 260);
          });
        }
        const prevTop = modal.querySelector('#twiz-prev-top');
        if (prevTop) prevTop.addEventListener('click', () => { step--; draw(); });
        const prev = modal.querySelector('#twiz-prev');
        if (prev) prev.addEventListener('click', () => { step--; draw(); });
        const next = modal.querySelector('#twiz-next');
        if (next) next.addEventListener('click', () => {
          if (!findCurrentTeacher()) {
            ctx.toast('Primero elige tu perfil docente o regístrate.');
            return;
          }
          markWizardDone('teacher', ctx);
          startTeacherSpotlight(ctx, { allowClose: false });
        });
        const done = modal.querySelector('#twiz-done');
        if (done) {
          done.addEventListener('click', () => {
            if (L) L.playListenVoice('listo');
            markWizardDone('teacher', ctx);
            ctx.closeModal();
            ctx.render();
          });
        }
        const liveBtn = modal.querySelector('#twiz-live-tour');
        if (liveBtn) {
          liveBtn.addEventListener('click', () => {
            markWizardDone('teacher', ctx);
            startTeacherSpotlight(ctx, { allowClose: false });
          });
        }

        const editBtn = modal.querySelector('#twiz-edit-btn');
        if (editBtn) editBtn.addEventListener('click', () => { editMode = true; draw(); });
        const cancelEdit = modal.querySelector('#twiz-cancel-edit');
        if (cancelEdit) cancelEdit.addEventListener('click', () => { editMode = false; draw(); });
        const newModeBtn = modal.querySelector('#twiz-new-mode-btn');
        if (newModeBtn) newModeBtn.addEventListener('click', () => { createNewMode = true; draw(); });
        const backPickBtn = modal.querySelector('#twiz-back-pick');
        if (backPickBtn) backPickBtn.addEventListener('click', () => { createNewMode = false; draw(); });

        const twizSearch = modal.querySelector('#twiz-link-search');
        if (twizSearch) {
          const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          twizSearch.addEventListener('input', () => {
            const q = norm(twizSearch.value.trim());
            let shown = 0;
            modal.querySelectorAll('[data-pick-twiz]').forEach((btn) => {
              const ok = !q || norm(btn.dataset.searchTxt).includes(q);
              btn.style.display = ok ? '' : 'none';
              if (ok) shown++;
            });
            const emptyEl = modal.querySelector('#twiz-link-empty');
            if (emptyEl) emptyEl.classList.toggle('hidden', shown > 0);
          });
        }
        modal.querySelectorAll('[data-pick-twiz]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const pickedId = btn.dataset.pickTwiz;
            if (!pickedId) return;
            const targetTc = (db.state.teachers || []).find((t) => t.id === pickedId);
            const myEm = String(ctx.session?.email || '').trim().toLowerCase();
            const targetEm = String(targetTc?.email || '').trim().toLowerCase();
            if (targetEm && myEm && targetEm !== myEm) {
              ctx.toast('Este perfil docente ya está vinculado a otra cuenta de Google.');
              return;
            }
            if (ctx.session?.email) {
              try { db.updateTeacher(pickedId, { email: ctx.session.email }); } catch (_) {}
            }
            ctx.session.userId = pickedId;
            if (ctx.saveSession) ctx.saveSession();
            ctx.toast('Perfil docente vinculado.');
            if (ctx && typeof ctx.render === 'function') ctx.render();
            draw();
          });
        });

        if (global.GoClassScheduleViews && global.GoClassScheduleViews.bindSubjectPickerEvents) {
          global.GoClassScheduleViews.bindSubjectPickerEvents(modal, 'twiz-subs');
        }

        const form = modal.querySelector('#twiz-profile-form');
        if (form) {
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            const fullName = modal.querySelector('#twiz-name').value.trim();
            const email = modal.querySelector('#twiz-email').value.trim();
            const pickedSubs = Array.from(modal.querySelectorAll('input[name="twiz-subs"]:checked')).map((c) => c.value);
            if (!fullName) { ctx.toast('Escribe tu nombre completo.'); return; }
            try {
              if (me) {
                db.updateTeacher(me.id, { fullName, email, subjects: pickedSubs });
                ctx.session.userId = me.id;
              } else {
                const [created] = db.addTeachersBulkOrSingle([{ fullName, email, subjects: pickedSubs }]);
                if (created) ctx.session.userId = created.id;
              }
              editMode = false;
              createNewMode = false;
              if (ctx.saveSession) ctx.saveSession();
              ctx.toast('Perfil docente guardado.');
              if (ctx && typeof ctx.render === 'function') ctx.render();
              draw();
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }
      }, { fullscreen: true });
    }

    draw();
  }

  function openStudentWizard(ctx, opts = {}) {
    const allowClose = opts.allowClose !== false;
    const db = global.GoClassDB;
    const L = global.GoClassListen;
    const total = 1;
    let step = 0;
    let editMode = false;
    let createNewMode = false;

    const findCurrentStudent = () => {
      const students = db.state.students || [];
      if (ctx.session?.userId) {
        const byId = students.find((s) => s.id === ctx.session.userId);
        if (byId) return byId;
      }
      if (ctx.session?.email) {
        const em = ctx.session.email.trim().toLowerCase();
        const byEm = students.find((s) => (s.email || '').trim().toLowerCase() === em);
        if (byEm) return byEm;
      }
      return null;
    };

    function draw() {
      const students = db.state.students || [];
      const sections = db.getAllSections();
      const me = findCurrentStudent();
      const needsInfo = !me || !me.fullName || !me.grade || !me.section;
      const pct = step === 0 ? 0 : Math.round((step / total) * 100);

      const topHtml = step === 0 ? `
        <div class="duo-stage-top" style="display:flex;justify-content:flex-end;">
          ${allowClose ? `<button type="button" class="btn btn-sm" data-close-modal style="min-height:34px;padding:0.2rem 0.65rem;">✕</button>` : ''}
        </div>
      ` : `
        <div class="duo-stage-top">
          <div class="wiz-duo-head" style="margin-bottom:0;">
            <button type="button" id="swiz-prev-top" class="btn btn-sm" style="min-height:34px;padding:0.2rem 0.6rem;">←</button>
            <div class="wiz-duo-progress"><div class="wiz-duo-bar" style="width:${pct}%;"></div></div>
            <span style="font-size:0.8rem;font-weight:800;color:var(--text-muted);font-variant-numeric:tabular-nums;">${step}/${total}</span>
            ${allowClose ? `<button type="button" class="btn btn-sm" data-close-modal style="min-height:34px;padding:0.2rem 0.6rem;">✕</button>` : ''}
          </div>
        </div>
      `;

      let inner = '';
      let footer = '';

      if (step === 0) {
        inner = `
          ${L ? L.render({
            mood: 'hello',
            size: 158,
            speech: me
              ? `¡Hola, ${me.fullName.split(' ')[0]}! Soy Listen, tu guía en el Portal Estudiantil.`
              : '¡Hola! Soy Listen. Vamos a ubicar tu perfil y enseñarte tu portal.',
            layout: 'center'
          }) : ''}
          <p style="text-align:center;font-size:0.95rem;color:var(--text-muted);margin:0.5rem auto 0;max-width:390px;">
            ${needsInfo
              ? 'Primero identifiquemos tu perfil y luego te muestro tu carné QR, horario y tareas.'
              : 'Ya tienes todo listo. Te muestro dónde ver tu carné QR, tus clases de hoy y tus tareas.'}
          </p>
        `;
        footer = `
          ${allowClose ? `<button type="button" class="btn btn-sm" data-close-modal>Cerrar</button>` : `<span></span>`}
          <button type="button" id="swiz-start" class="btn-duo-cta">Continuar</button>
        `;
      } else if (step === 1) {
        const showForm = needsInfo || editMode;
        if (!showForm && me) {
          inner = `
            ${L ? L.render({
              mood: 'celebrate',
              size: 78,
              speech: '¡Tu perfil está activo! Tu Carné QR ya está listo para registrar asistencia.',
              layout: 'inline'
            }) : ''}
            <div class="card" style="padding:1rem 1.2rem;margin-top:0.35rem;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;">
                <div>
                  <div style="font-size:1.05rem;font-weight:850;">${esc(me.fullName)}</div>
                  <div style="font-size:0.86rem;color:var(--text-muted);margin-top:0.15rem;">${esc(me.grade)} · Sección ${esc(me.section)}</div>
                </div>
                <button type="button" id="swiz-edit-btn" class="btn btn-sm">Actualizar mis datos</button>
              </div>
              <div style="margin-top:0.75rem;display:flex;gap:0.4rem;flex-wrap:wrap;">
                <span class="badge badge-success">Carné QR activo</span>
                <span class="badge badge-neutral">${esc(me.email || ctx.session?.email || 'Sin correo')}</span>
              </div>
            </div>
          `;
          footer = `
            <button type="button" id="swiz-prev" class="btn btn-sm">← Anterior</button>
            <button type="button" id="swiz-next" class="btn-duo-cta" ${!me ? 'disabled style="opacity:0.45;cursor:not-allowed;"' : ''}>Continuar</button>
          `;
        } else {
          const canPickExisting = !me && students.length > 0 && !createNewMode;
          inner = `
            ${L ? L.render({
              mood: 'clipboard',
              size: 78,
              speech: canPickExisting
                ? 'Búscate en la lista del establecimiento o regístrate si eres nuevo.'
                : 'Completa tus datos para generar o actualizar tu Carné QR.',
              layout: 'inline'
            }) : ''}
            ${canPickExisting ? `
              <div class="card" style="padding:0.95rem 1.1rem;margin-bottom:0.75rem;">
                <div class="field" style="margin-bottom:0.55rem;">
                  <label for="swiz-link-search">Escribe tu nombre o apellido</label>
                  <input id="swiz-link-search" type="search" class="input" placeholder="Ej. Sofía Morales..." autocomplete="off" />
                </div>
                <div id="swiz-link-hint" style="font-size:0.82rem;color:var(--text-muted);padding:0.25rem 0;">Escribe al menos 3 letras de tu nombre o apellido para buscar tu perfil.</div>
                <div id="swiz-link-results" class="wiz-search-list hidden">
                  ${(() => {
                    const myEm = String(ctx.session?.email || '').trim().toLowerCase();
                    return students
                      .filter((st) => {
                        const stEm = String(st.email || '').trim().toLowerCase();
                        return !stEm || !myEm || stEm === myEm;
                      })
                      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'))
                      .map((st) => `
                    <button type="button" class="wiz-search-item" data-pick-swiz="${esc(st.id)}" data-search-txt="${esc(`${st.fullName} ${st.grade} ${st.section}`.toLowerCase())}">
                      <div>
                        <strong>${esc(st.fullName)}</strong>
                        <small>${esc(st.grade)} · Sección ${esc(st.section)}</small>
                      </div>
                      <span>Elegir ›</span>
                    </button>`).join('');
                  })()}
                </div>
                <div id="swiz-link-empty" class="hidden" style="font-size:0.84rem;color:var(--text-muted);padding:0.5rem 0;">No encontramos tu nombre disponible. Puedes registrarte como estudiante nuevo.</div>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.65rem;">
                  ${sections.length ? '<button type="button" id="swiz-new-mode-btn" class="btn btn-sm">Soy estudiante nuevo</button>' : ''}
                </div>
              </div>
            ` : `
              ${!me && !sections.length ? `
                <div class="empty-state">Aún no hay grados configurados en el centro. Pide a Dirección que cree las secciones para poder registrarte.</div>
              ` : `
                <form id="swiz-profile-form" class="card" style="padding:1rem 1.15rem;">
                  <div class="field">
                    <label for="swiz-name">Nombre completo</label>
                    <input id="swiz-name" class="input" value="${esc(me ? me.fullName : '')}" placeholder="Ej. Sofía Morales" required />
                  </div>
                  ${!me ? `
                    <div class="field">
                      <label for="swiz-sec">Grado y Sección</label>
                      <select id="swiz-sec" class="select" required>
                        <option value="">Selecciona tu grado y sección...</option>
                        ${sections.map((p) => `<option value="${esc(`${p.grade}|||${p.section}`)}">${esc(p.grade)} · Sección ${esc(p.section)}</option>`).join('')}
                      </select>
                    </div>
                  ` : ''}
                  <div class="grid-2">
                    <div class="field">
                      <label for="swiz-email">Correo${ctx.session?.email && !ctx.session?.isTester ? ' (Google)' : ' (opcional)'}</label>
                      <input id="swiz-email" type="email" class="input" value="${esc((me && me.email) || ctx.session?.email || '')}" placeholder="estudiante@colegio.edu" ${ctx.session?.email && !ctx.session?.isTester ? 'readonly' : ''} />
                    </div>
                    <div class="field">
                      <label for="swiz-phone">Teléfono de encargado (opcional)</label>
                      <input id="swiz-phone" class="input" value="${esc((me && me.guardianPhone) || '')}" placeholder="Ej. 5555-0000" />
                    </div>
                  </div>
                  <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                    <button type="submit" class="btn btn-primary btn-sm">Guardar mis datos</button>
                    ${editMode ? '<button type="button" id="swiz-cancel-edit" class="btn btn-sm">Cancelar</button>' : ''}
                    ${createNewMode && students.length ? '<button type="button" id="swiz-back-pick" class="btn btn-sm">Volver a la lista</button>' : ''}
                  </div>
                </form>
              `}
            `}
          `;
          footer = `
            <button type="button" id="swiz-prev" class="btn btn-sm">← Anterior</button>
            <button type="button" id="swiz-next" class="btn-duo-cta" ${!me ? 'disabled style="opacity:0.45;cursor:not-allowed;"' : ''}>Continuar</button>
          `;
        }
      } else if (step === 2) {
        inner = `
          ${L ? L.render({
            mood: 'clipboard',
            size: 78,
            speech: 'Así encuentras tu Carné QR y tu horario en un toque.',
            layout: 'inline'
          }) : ''}
          <div class="card" style="padding:1rem 1.2rem;margin-top:0.35rem;">
            <h3 style="margin:0 0 0.7rem;">Carné QR y Horario</h3>
            <div class="wiz-loc-list">
              <div class="wiz-loc-item">
                <strong>Tu Carné QR</strong>
                <div class="wiz-path"><span>Mi Portal</span><span class="wiz-arrow">›</span><span>Pestaña Carné y Tutor</span></div>
                <small>Muéstralo en la entrada o a tu docente para registrar tu asistencia.</small>
              </div>
              <div class="wiz-loc-item">
                <strong>Clases de hoy o semana completa</strong>
                <div class="wiz-path"><span>Mi Portal</span><span class="wiz-arrow">›</span><span>Pestaña Horario</span><span class="wiz-arrow">›</span><span class="wiz-pill-primary">Solo hoy / Semana</span></div>
                <small>Alterna entre tu día actual y toda tu semana arriba a la derecha.</small>
              </div>
            </div>
            <div style="margin-top:0.85rem;display:flex;justify-content:center;">
              <button type="button" id="swiz-live-tour" class="btn btn-primary">Mostrarme en pantalla dónde está cada botón →</button>
            </div>
          </div>
        `;
        footer = `
          <button type="button" id="swiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="swiz-next" class="btn-duo-cta">Continuar</button>
        `;
      } else {
        inner = `
          ${L ? L.render({
            mood: 'celebrate',
            size: 78,
            speech: '¡Listo! Aquí ves dónde están tus tareas, archivos y avisos.',
            layout: 'inline'
          }) : ''}
          <div class="card" style="padding:1rem 1.2rem;margin-top:0.35rem;">
            <h3 style="margin:0 0 0.7rem;">Tareas, Formatos y Avisos</h3>
            <div class="wiz-loc-list">
              <div class="wiz-loc-item">
                <strong>Tareas y Formatos de clase</strong>
                <div class="wiz-path"><span>Mi Portal</span><span class="wiz-arrow">›</span><span>Pestaña Tareas y Formatos</span></div>
                <small>Consulta tus entregas pendientes y descarga las guías de tus docentes.</small>
              </div>
              <div class="wiz-loc-item">
                <strong>Avisos de Dirección</strong>
                <div class="wiz-path"><span>Arriba de tu portal</span><span class="wiz-arrow">›</span><span>Avisos</span><span class="wiz-arrow">›</span><span class="wiz-pill-primary">✓ Enterado</span></div>
                <small>Confirma cuando hayas leído un aviso importante.</small>
              </div>
            </div>
          </div>
        `;
        footer = `
          <button type="button" id="swiz-prev" class="btn btn-sm">← Anterior</button>
          <button type="button" id="swiz-done" class="btn-duo-cta">¡Listo, ir a mi portal!</button>
        `;
      }

      ctx.openModal(`
        ${topHtml}
        <div class="duo-stage-body"><div class="duo-stage-inner is-step-entering">${inner}</div></div>
        <div class="duo-stage-bottom"><div class="duo-stage-bottom-inner">${footer}</div></div>
      `, (modal) => {
        if (L) L.bindInteractive(modal);
        const start = modal.querySelector('#swiz-start');
        if (start) {
          start.addEventListener('click', () => {
            if (L) { L.burstStars(modal.querySelector('.listen-stage')); L.playListenVoice('hola'); }
            modal.querySelector('.duo-stage-inner')?.classList.add('is-step-leaving');
            setTimeout(() => {
              if (!needsInfo) {
                markWizardDone('student', ctx);
                startStudentSpotlight(ctx, { allowClose: false });
              } else {
                step = 1;
                draw();
              }
            }, 260);
          });
        }
        const prevTop = modal.querySelector('#swiz-prev-top');
        if (prevTop) prevTop.addEventListener('click', () => { step--; draw(); });
        const prev = modal.querySelector('#swiz-prev');
        if (prev) prev.addEventListener('click', () => { step--; draw(); });
        const next = modal.querySelector('#swiz-next');
        if (next) next.addEventListener('click', () => {
          if (!findCurrentStudent()) {
            ctx.toast('Primero busca y elige tu nombre o regístrate como estudiante nuevo.');
            return;
          }
          markWizardDone('student', ctx);
          startStudentSpotlight(ctx, { allowClose: false });
        });
        const done = modal.querySelector('#swiz-done');
        if (done) {
          done.addEventListener('click', () => {
            if (L) L.playListenVoice('listo');
            markWizardDone('student', ctx);
            ctx.closeModal();
            ctx.render();
          });
        }
        const liveBtn = modal.querySelector('#swiz-live-tour');
        if (liveBtn) {
          liveBtn.addEventListener('click', () => {
            markWizardDone('student', ctx);
            startStudentSpotlight(ctx, { allowClose: false });
          });
        }

        const editBtn = modal.querySelector('#swiz-edit-btn');
        if (editBtn) editBtn.addEventListener('click', () => { editMode = true; draw(); });
        const cancelEdit = modal.querySelector('#swiz-cancel-edit');
        if (cancelEdit) cancelEdit.addEventListener('click', () => { editMode = false; draw(); });
        const newModeBtn = modal.querySelector('#swiz-new-mode-btn');
        if (newModeBtn) newModeBtn.addEventListener('click', () => { createNewMode = true; draw(); });
        const backPickBtn = modal.querySelector('#swiz-back-pick');
        if (backPickBtn) backPickBtn.addEventListener('click', () => { createNewMode = false; draw(); });

        const swizSearch = modal.querySelector('#swiz-link-search');
        if (swizSearch) {
          const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          const resultsEl = modal.querySelector('#swiz-link-results');
          const hintEl = modal.querySelector('#swiz-link-hint');
          const emptyEl = modal.querySelector('#swiz-link-empty');
          const myEm = String(ctx.session?.email || '').trim().toLowerCase();
          swizSearch.addEventListener('input', () => {
            const q = norm(swizSearch.value.trim());
            if (q.length < 3) {
              if (resultsEl) resultsEl.classList.add('hidden');
              if (emptyEl) emptyEl.classList.add('hidden');
              if (hintEl) hintEl.classList.remove('hidden');
              return;
            }
            if (hintEl) hintEl.classList.add('hidden');
            let shown = 0;
            modal.querySelectorAll('[data-pick-swiz]').forEach((btn) => {
              const matches = norm(btn.dataset.searchTxt).includes(q);
              const ok = matches && shown < 8;
              btn.style.display = ok ? '' : 'none';
              if (ok) shown++;
            });
            if (resultsEl) resultsEl.classList.toggle('hidden', shown === 0);
            if (emptyEl) {
              if (shown === 0) {
                const takenMatch = (db.state.students || []).some((st) => {
                  const stEm = String(st.email || '').trim().toLowerCase();
                  return stEm && myEm && stEm !== myEm && norm(`${st.fullName} ${st.grade} ${st.section}`).includes(q);
                });
                emptyEl.textContent = takenMatch
                  ? 'Ese perfil ya está vinculado a otra cuenta de Google. Si es un error, avisa a Dirección.'
                  : 'No encontramos tu nombre disponible. Puedes registrarte como estudiante nuevo.';
                emptyEl.classList.remove('hidden');
              } else {
                emptyEl.classList.add('hidden');
              }
            }
          });
        }
        modal.querySelectorAll('[data-pick-swiz]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const pickedId = btn.dataset.pickSwiz;
            if (!pickedId) return;
            const targetSt = (db.state.students || []).find((s) => s.id === pickedId);
            const myEm = String(ctx.session?.email || '').trim().toLowerCase();
            const targetEm = String(targetSt?.email || '').trim().toLowerCase();
            if (targetEm && myEm && targetEm !== myEm) {
              ctx.toast('Este perfil ya está vinculado a otra cuenta de Google.');
              return;
            }
            if (ctx.session?.email) {
              try { db.updateStudent(pickedId, { email: ctx.session.email }); } catch (_) {}
            }
            ctx.session.userId = pickedId;
            if (ctx.saveSession) ctx.saveSession();
            if (L) L.playListenVoice('genial');
            ctx.toast('Perfil estudiantil vinculado.');
            if (ctx && typeof ctx.render === 'function') ctx.render();
            draw();
          });
        });

        const form = modal.querySelector('#swiz-profile-form');
        if (form) {
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            const fullName = modal.querySelector('#swiz-name').value.trim();
            const email = modal.querySelector('#swiz-email').value.trim();
            const guardianPhone = modal.querySelector('#swiz-phone').value.trim();
            if (!fullName) { ctx.toast('Escribe tu nombre completo.'); return; }
            try {
              if (me) {
                db.updateStudent(me.id, { fullName, email, guardianPhone });
                ctx.session.userId = me.id;
              } else {
                const secVal = modal.querySelector('#swiz-sec')?.value || '';
                const [grade, section] = secVal.split('|||');
                if (!grade || !section) { ctx.toast('Selecciona tu grado y sección.'); return; }
                const [created] = db.bulkAddStudents(fullName, grade, section);
                if (created) {
                  db.updateStudent(created.id, { email, guardianPhone });
                  ctx.session.userId = created.id;
                }
              }
              editMode = false;
              createNewMode = false;
              if (ctx.saveSession) ctx.saveSession();
              ctx.toast('Datos guardados.');
              if (ctx && typeof ctx.render === 'function') ctx.render();
              draw();
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        }
      }, { fullscreen: true });
    }

    draw();
  }

  function openRoleGuide(ctx, role = 'director') {
    if (role === 'teacher') {
      openTeacherWizard(ctx);
      return;
    }
    if (role === 'student') {
      openStudentWizard(ctx);
      return;
    }

    const L = global.GoClassListen;
    ctx.openModal(`
      <div class="duo-stage-top" style="display:flex;justify-content:flex-end;">
        <button type="button" class="btn btn-sm" data-close-modal style="min-height:34px;padding:0.2rem 0.65rem;">✕</button>
      </div>
      <div class="duo-stage-body">
        <div class="duo-stage-inner is-step-entering">
          ${L ? L.render({
            mood: 'hello',
            size: 158,
            speech: '¡Hola! Soy Listen. Te muestro en pantalla tus herramientas de Dirección.',
            layout: 'center'
          }) : ''}
          <p style="text-align:center;font-size:0.95rem;color:var(--text-muted);margin:0.5rem auto 0;max-width:390px;">
            Recorre cada sección de Dirección y revisa si falta algún dato por completar.
          </p>
        </div>
      </div>
      <div class="duo-stage-bottom">
        <div class="duo-stage-bottom-inner">
          <button type="button" class="btn btn-sm" data-close-modal>Cerrar</button>
          <button type="button" id="dwiz-start-tour" class="btn-duo-cta">Continuar</button>
        </div>
      </div>
    `, (modal) => {
      if (L) L.bindInteractive(modal);
      const startBtn = modal.querySelector('#dwiz-start-tour');
      if (startBtn) {
        startBtn.addEventListener('click', () => {
          if (L) { L.burstStars(modal.querySelector('.listen-stage')); L.playListenVoice(); }
          modal.querySelector('.duo-stage-inner')?.classList.add('is-step-leaving');
          setTimeout(() => startDirectorSpotlight(ctx, { allowClose: false }), 260);
        });
      }
    }, { fullscreen: true });
    return;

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

  // ==================== RECORRIDO INTERACTIVO SPOTLIGHT EN VIVO ====================
  let activeSpotlightCleanup = null;

  function bindSwipeGestures(el, { onNext, onPrev, canNext, canPrev, getDragTarget } = {}) {
    if (!el || el.dataset.swipeBound) return;
    el.dataset.swipeBound = '1';
    let sx = 0;
    let sy = 0;
    let dx = 0;
    let dragging = false;
    let lockedAxis = '';
    let dragEl = null;

    const resetDrag = (animate = true) => {
      if (!dragEl) return;
      if (animate) {
        dragEl.style.transition = 'transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.22s ease';
      }
      dragEl.style.transform = '';
      dragEl.style.opacity = '';
      const ref = dragEl;
      if (animate) {
        setTimeout(() => { if (ref) ref.style.transition = ''; }, 300);
      }
      dragEl = null;
    };

    const start = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target.closest('button, a, input, textarea, select, label, table, .notice-strip, .wiz-search-list, .duo-sub-groups')) return;
      sx = e.clientX;
      sy = e.clientY;
      dx = 0;
      dragging = true;
      lockedAxis = '';
      dragEl = typeof getDragTarget === 'function' ? getDragTarget(el) : el;
    };

    const move = (e) => {
      if (!dragging) return;
      if (!el.isConnected) { dragging = false; dragEl = null; return; }
      const curDx = e.clientX - sx;
      const curDy = e.clientY - sy;
      if (!lockedAxis) {
        if (Math.abs(curDx) < 8 && Math.abs(curDy) < 8) return;
        lockedAxis = Math.abs(curDx) > Math.abs(curDy) * 1.15 ? 'x' : 'y';
      }
      if (lockedAxis !== 'x') {
        dragging = false;
        resetDrag(true);
        return;
      }
      dx = Math.max(-180, Math.min(180, curDx));
      if (dragEl) {
        dragEl.style.transition = 'none';
        const rot = (dx * 0.022).toFixed(2);
        const fade = Math.max(0.65, 1 - Math.abs(dx) / 420).toFixed(2);
        dragEl.style.transform = `translate3d(${dx}px, 0, 0) rotate(${rot}deg)`;
        dragEl.style.opacity = fade;
      }
    };

    const end = () => {
      if (!dragging) return;
      dragging = false;
      const finalDx = dx;
      const target = dragEl;
      dx = 0;
      if (lockedAxis !== 'x' || Math.abs(finalDx) < 58) {
        resetDrag(true);
        return;
      }
      const goNext = finalDx < 0;
      const allowed = goNext
        ? (typeof canNext === 'function' ? canNext() : true)
        : (typeof canPrev === 'function' ? canPrev() : true);
      const action = goNext ? onNext : onPrev;
      if (!allowed || typeof action !== 'function') {
        resetDrag(true);
        return;
      }
      if (target) {
        target.style.transition = 'transform 0.18s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.18s ease';
        target.style.transform = `translate3d(${goNext ? -140 : 140}px, 0, 0) rotate(${goNext ? -3 : 3}deg)`;
        target.style.opacity = '0';
        setTimeout(() => {
          target.style.transition = '';
          target.style.transform = '';
          target.style.opacity = '';
          action();
        }, 165);
      } else {
        action();
      }
      dragEl = null;
    };

    el.addEventListener('pointerdown', start);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  // Gestos ← / → en todos los asistentes pantalla completa (móvil, tablet y PC)
  (() => {
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot) return;
    bindSwipeGestures(modalRoot, {
      getDragTarget: (root) => root.querySelector('.duo-stage-inner'),
      canNext: () => modalRoot.classList.contains('is-fullscreen') && Boolean(modalRoot.querySelector('#wiz-next, #twiz-start, #twiz-next, #swiz-start, #swiz-next, #dwiz-start-tour')),
      canPrev: () => modalRoot.classList.contains('is-fullscreen') && Boolean(modalRoot.querySelector('#wiz-prev, #twiz-prev, #swiz-prev, #wiz-prev-top, #twiz-prev-top, #swiz-prev-top')),
      onNext: () => {
        if (!modalRoot.classList.contains('is-fullscreen')) return;
        modalRoot.querySelector('#wiz-next, #twiz-start, #twiz-next, #swiz-start, #swiz-next, #dwiz-start-tour')?.click();
      },
      onPrev: () => {
        if (!modalRoot.classList.contains('is-fullscreen')) return;
        modalRoot.querySelector('#wiz-prev, #twiz-prev, #swiz-prev, #wiz-prev-top, #twiz-prev-top, #swiz-prev-top')?.click();
      }
    });
  })();

  // Gesto con 3 dedos hacia el centro: regresa a la pantalla de inicio del modo actual
  (() => {
    let startSpread = 0;
    let fired = false;
    const calcSpread = (touches) => {
      if (!touches || touches.length < 3) return 0;
      const cx = (touches[0].clientX + touches[1].clientX + touches[2].clientX) / 3;
      const cy = (touches[0].clientY + touches[1].clientY + touches[2].clientY) / 3;
      return (
        Math.hypot(touches[0].clientX - cx, touches[0].clientY - cy) +
        Math.hypot(touches[1].clientX - cx, touches[1].clientY - cy) +
        Math.hypot(touches[2].clientX - cx, touches[2].clientY - cy)
      ) / 3;
    };
    const goHomeForCurrentRole = () => {
      if (activeSpotlightCleanup) {
        try { activeSpotlightCleanup(); } catch (_) {}
      }
      const modalRoot = document.getElementById('modal-root');
      if (modalRoot && !modalRoot.classList.contains('hidden')) {
        modalRoot.querySelector('[data-close-modal]')?.click();
      }
      const appShell = document.getElementById('app-shell');
      if (!appShell || appShell.classList.contains('hidden')) return;
      const firstNav = document.querySelector('#sidebar-nav .nav-item, #bottom-nav .nav-item');
      if (firstNav) firstNav.click();
      if (global.GoClassSound && global.GoClassSound.switchFlip) global.GoClassSound.switchFlip(false);
    };
    document.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length === 3) {
        startSpread = calcSpread(e.touches);
        fired = false;
      }
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (!startSpread || fired || !e.touches || e.touches.length !== 3) return;
      const curSpread = calcSpread(e.touches);
      if (curSpread < startSpread * 0.68) {
        fired = true;
        startSpread = 0;
        goHomeForCurrentRole();
      }
    }, { passive: true });
    document.addEventListener('touchend', () => { startSpread = 0; fired = false; }, { passive: true });
  })();

  function startSpotlightTour(ctx, steps, opts = {}) {
    if (activeSpotlightCleanup) activeSpotlightCleanup();
    if (!steps || !steps.length) return;
    const allowClose = opts.allowClose !== false;
    ctx.closeModal();
    const L = global.GoClassListen;
    const hadTourFlag = Boolean(global.__goClassTourActive);
    global.__goClassTourActive = true;

    const root = document.createElement('div');
    root.id = 'go-spotlight-root';
    root.className = 'go-spot-root';
    root.innerHTML = `
      <div class="go-spot-ring" id="go-spot-ring"></div>
      <div class="go-spot-card" id="go-spot-card" role="dialog" aria-live="polite"></div>
    `;
    document.body.appendChild(root);

    const ring = root.querySelector('#go-spot-ring');
    const card = root.querySelector('#go-spot-card');
    let idx = 0;
    let currentEl = null;

    const cleanup = () => {
      window.removeEventListener('resize', positionNow);
      window.removeEventListener('scroll', positionNow, true);
      const resumeBar = document.getElementById('go-spot-resume-bar');
      if (resumeBar) resumeBar.remove();
      root.remove();
      if (activeSpotlightCleanup === cleanup) activeSpotlightCleanup = null;
      if (!hadTourFlag) {
        global.__goClassTourActive = false;
        try { if (ctx && typeof ctx.render === 'function') ctx.render(); } catch (_) {}
      }
    };
    activeSpotlightCleanup = cleanup;

    bindSwipeGestures(card, {
      canNext: () => idx < steps.length - 1 || Boolean(card.querySelector('#spot-next')),
      canPrev: () => idx > 0,
      onNext: () => {
        if (idx < steps.length - 1) {
          idx++;
          showStep(1);
        } else {
          if (L) L.playListenVoice('listo');
          cleanup();
        }
      },
      onPrev: () => {
        if (idx > 0) {
          idx--;
          showStep(-1);
        }
      }
    });

    const positionNow = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cw = Math.min(360, vw - 24);
      card.style.width = `${cw}px`;

      if (!currentEl || !document.body.contains(currentEl)) {
        ring.style.opacity = '0';
        ring.style.top = `${vh / 2}px`;
        ring.style.left = `${vw / 2}px`;
        ring.style.width = '0px';
        ring.style.height = '0px';
        card.style.top = `${Math.max(16, (vh - (card.offsetHeight || 180)) / 2)}px`;
        card.style.left = `${Math.max(12, (vw - cw) / 2)}px`;
        return;
      }

      const r = currentEl.getBoundingClientRect();
      const pad = 7;
      ring.style.opacity = '1';
      ring.style.top = `${Math.max(4, r.top - pad)}px`;
      ring.style.left = `${Math.max(4, r.left - pad)}px`;
      ring.style.width = `${Math.min(vw - 8, r.width + pad * 2)}px`;
      ring.style.height = `${Math.min(vh - 8, r.height + pad * 2)}px`;

      const ch = card.offsetHeight || 168;
      let top = r.bottom + 14;
      if (top + ch > vh - 12) {
        top = Math.max(12, r.top - ch - 14);
      }
      let left = r.left + r.width / 2 - cw / 2;
      left = Math.max(12, Math.min(left, vw - cw - 12));
      card.style.top = `${top}px`;
      card.style.left = `${left}px`;
    };

    const findVisibleEl = (selectorStr) => {
      if (!selectorStr) return null;
      const candidates = selectorStr.split(',').map((x) => x.trim()).filter(Boolean);
      for (const sel of candidates) {
        const el = document.querySelector(sel);
        if (el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0) {
          return el;
        }
      }
      return null;
    };

    const showStep = (dir = 1) => {
      const s = steps[idx];
      if (typeof s.prepare === 'function') {
        try { s.prepare(); } catch (_) {}
      }
      setTimeout(() => {
        currentEl = findVisibleEl(s.selector);
        let usedFallback = false;
        if (!currentEl && s.skipIfMissing) {
          if (idx + dir >= 0 && idx + dir < steps.length) {
            idx += dir;
            showStep(dir);
            return;
          }
          if (dir > 0) {
            cleanup();
            return;
          }
        }
        if (!currentEl && s.fallbackSelector) {
          currentEl = findVisibleEl(s.fallbackSelector);
          usedFallback = Boolean(currentEl);
        }
        if (currentEl) {
          try { currentEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' }); } catch (_) {}
        }
        const displayText = (!currentEl || usedFallback) && s.missingText ? s.missingText : s.text;
        const canTry = Boolean(s.tryLabel && currentEl && !usedFallback);

        card.innerHTML = `
          <div class="go-spot-head">
            <div class="go-spot-mascot">
              ${L ? L.render({ mood: idx === steps.length - 1 ? 'celebrate' : (s.mood || 'teacher'), size: 46, interactive: true, layout: 'center' }) : ''}
            </div>
            <div style="flex:1;min-width:0;">
              <div class="go-spot-step">Paso ${idx + 1} de ${steps.length}</div>
              <strong class="go-spot-title">${esc(s.title)}</strong>
            </div>
            ${allowClose ? '<button type="button" class="btn btn-sm" id="spot-close" style="min-height:28px;padding:0.1rem 0.45rem;" title="Cerrar recorrido">✕</button>' : ''}
          </div>
          <p class="go-spot-text">${esc(displayText)}</p>
          ${Array.isArray(s.badges) && s.badges.length ? `
            <div class="go-spot-legend">
              ${s.badges.map((b) => `<span class="go-spot-badge"><i style="background:${esc(b.color)};"></i>${esc(b.label)}</span>`).join('')}
            </div>
          ` : ''}
          <div class="go-spot-actions">
            ${idx > 0 ? '<button type="button" class="btn btn-sm" id="spot-prev">← Anterior</button>' : '<span></span>'}
            <div style="display:flex;gap:0.4rem;flex-wrap:wrap;justify-content:flex-end;">
              ${canTry ? `<button type="button" class="btn btn-sm" id="spot-try">${esc(s.tryLabel)}</button>` : ''}
              <button type="button" class="btn btn-sm btn-primary" id="spot-next">${idx < steps.length - 1 ? 'Siguiente →' : '¡Listo!'}</button>
            </div>
          </div>
        `;
        if (L) L.bindInteractive(card);
        card.classList.remove('is-step-pop');
        void card.offsetWidth;
        card.classList.add('is-step-pop');
        const closeSpotBtn = card.querySelector('#spot-close');
        if (closeSpotBtn) closeSpotBtn.addEventListener('click', cleanup);
        const tryBtn = card.querySelector('#spot-try');
        if (tryBtn && currentEl) {
          tryBtn.addEventListener('click', () => {
            const target = currentEl;
            root.style.display = 'none';
            const prevResume = document.getElementById('go-spot-resume-bar');
            if (prevResume) prevResume.remove();
            const resumeBar = document.createElement('div');
            resumeBar.id = 'go-spot-resume-bar';
            resumeBar.className = 'go-spot-resume-bar';
            resumeBar.innerHTML = `
              <button type="button" class="btn btn-sm btn-primary" id="spot-resume-btn">↩ Volver al asistente</button>
              <button type="button" class="btn btn-sm" id="spot-resume-exit" title="Salir de la guía">✕</button>
            `;
            document.body.appendChild(resumeBar);
            resumeBar.querySelector('#spot-resume-btn').addEventListener('click', () => {
              resumeBar.remove();
              try { if (ctx && typeof ctx.closeModal === 'function') ctx.closeModal(); } catch (_) {}
              root.style.display = '';
              showStep(0);
            });
            resumeBar.querySelector('#spot-resume-exit').addEventListener('click', cleanup);
            try { target.click(); } catch (_) {}
          });
        }
        const prevBtn = card.querySelector('#spot-prev');
        if (prevBtn) prevBtn.addEventListener('click', () => { idx--; showStep(-1); });
        card.querySelector('#spot-next').addEventListener('click', () => {
          if (idx < steps.length - 1) {
            idx++;
            if (idx === 1 && L) L.playListenVoice('mira');
            showStep(1);
          } else {
            if (L) L.playListenVoice('listo');
            cleanup();
          }
        });

        setTimeout(positionNow, 60);
        setTimeout(positionNow, 260);
      }, s.prepare ? 160 : 40);
    };

    window.addEventListener('resize', positionNow);
    window.addEventListener('scroll', positionNow, true);
    showStep();
  }

  function startTeacherSpotlight(ctx, opts = {}) {
    if (ctx && typeof ctx.render === 'function') ctx.render();
    startSpotlightTour(ctx, [
      {
        mood: 'calendar',
        selector: '#tc-home-print-week',
        fallbackSelector: '#teacher-identity-select, #main-content',
        title: 'Tu Horario Semanal',
        text: 'En Inicio ves toda tu semana de clases abajo. Toca cualquier período para abrirlo y gestionar tus archivos o tareas.',
        missingText: 'Tu horario semanal aparecerá en Inicio cuando Dirección asigne tus períodos.',
        prepare: () => {
          if (global.GoClassTeacherView?.goHome && global.GoClassTeacherView.goHome()) {
            ctx.render();
          }
        }
      },
      {
        mood: 'teacher',
        selector: '[data-enter-class]',
        skipIfMissing: true,
        title: 'Tus clases de hoy',
        text: 'Toca Abrir en cualquiera de tus secciones. Si aún no tienes clases, pide a Dirección que asigne tus períodos en Horarios.'
      },
      {
        mood: 'teacher',
        selector: '[data-tc-tab="clase"]',
        skipIfMissing: true,
        title: 'Pestaña Clase (Temas y Bitácora)',
        text: 'Aquí planificas tus temas y anotas qué avance llevas en cada sección.',
        badges: [
          { color: '#3b82f6', label: 'Muestra tu progreso de temas o unidad actual' }
        ],
        prepare: () => {
          if (!document.querySelector('[data-tc-tab]')) {
            document.querySelector('[data-enter-class]')?.click();
          }
          const tab = document.querySelector('[data-tc-tab="clase"]');
          if (tab && !tab.classList.contains('is-active')) tab.click();
        }
      },
      {
        mood: 'clipboard',
        selector: '[data-tc-tab="lista"]',
        skipIfMissing: true,
        title: 'Pestaña Lista (Asistencia)',
        text: 'Aquí marcas asistencia diaria o abres el escáner de carnés QR.',
        badges: [
          { color: '#ef4444', label: 'Cuadro rojo = Falta pasar asistencia' },
          { color: '#22c55e', label: 'Cuadro verde = Asistencia completa' }
        ],
        prepare: () => {
          const tab = document.querySelector('[data-tc-tab="lista"]');
          if (tab && !tab.classList.contains('is-active')) tab.click();
        }
      },
      {
        mood: 'clipboard',
        selector: '#open-qr-scanner-btn',
        fallbackSelector: '[data-tc-tab="lista"]',
        title: 'Botón Escanear QR',
        text: 'Abre la cámara (frontal o trasera) para registrar asistencia. Ten un carné QR impreso o en otro dispositivo para probarlo.',
        missingText: 'El botón Escanear QR aparecerá dentro de Lista en cuanto Dirección registre estudiantes en esta sección.',
        tryLabel: 'Probar escáner QR',
        badges: [
          { color: '#22c55e', label: 'Pantalla verde = Alumno registrado' },
          { color: '#ef4444', label: 'Pantalla roja = Código inválido o de otra sección' }
        ],
        prepare: () => {
          const tab = document.querySelector('[data-tc-tab="lista"]');
          if (tab && !tab.classList.contains('is-active')) tab.click();
          else if (!document.querySelector('#open-qr-scanner-btn') && ctx && typeof ctx.render === 'function') ctx.render();
        }
      },
      {
        mood: 'celebrate',
        selector: '#open-classroom-tools-btn',
        skipIfMissing: true,
        title: 'Herramientas de Clase',
        text: 'Abre Ruleta, Equipos, Puntos y Conducta desde tu clase.',
        tryLabel: 'Abrir Herramientas'
      },
      {
        mood: 'teacher',
        selector: '[data-tc-tab="recursos"]',
        skipIfMissing: true,
        title: 'Pestaña Recursos (Carpetas y Anuncios)',
        text: 'Organiza archivos en carpetas y subcarpetas, crea pestañas propias o publica Anuncios con enlaces. Todo se guarda como Solo docente hasta que lo marques en verde para tus alumnos.',
        prepare: () => {
          const tab = document.querySelector('[data-tc-tab="recursos"]');
          if (tab && !tab.classList.contains('is-active')) tab.click();
        }
      },
      {
        mood: 'teacher',
        selector: '[data-tc-tab="tareas"]',
        skipIfMissing: true,
        title: 'Pestaña Tareas',
        text: 'Publica tareas, evaluaciones o avisos con fecha límite para tus estudiantes.',
        prepare: () => {
          const tab = document.querySelector('[data-tc-tab="tareas"]');
          if (tab && !tab.classList.contains('is-active')) tab.click();
        }
      }
    ], opts);
  }

  function startDirectorSpotlight(ctx, opts = {}) {
    const db = global.GoClassDB;
    const state = db ? (db.state || (db.getState ? db.getState() : {})) : {};
    const sections = db && db.getAllSections ? db.getAllSections() : [];
    const subjects = state.subjects || [];
    const teachers = state.teachers || [];
    const students = state.students || [];
    const schedules = state.schedules || [];

    const steps = [
      {
        mood: 'teacher',
        selector: '[data-nav-tab="director-overview"]',
        title: 'Panel de Dirección',
        text: 'Aquí ves los Pendientes de Dirección, tardanzas del día, suplencias y avisos.',
        badges: [
          { color: '#ef4444', label: 'Rojo = Sin docente o sin asistencia' },
          { color: '#f59e0b', label: 'Ámbar = Tardanza o dato pendiente' }
        ],
        prepare: () => { ctx.session.activeTab = 'director-overview'; ctx.render(); }
      },
      {
        mood: 'clipboard',
        selector: '#dir-copy-school-link',
        fallbackSelector: '[data-nav-tab="director-overview"]',
        title: 'Enlace de acceso del colegio',
        text: 'Comparte este enlace por WhatsApp o Correo para que docentes y estudiantes entren directo a tu establecimiento.'
      },
      {
        mood: 'calendar',
        selector: '[data-nav-tab="director-teachers"]',
        title: 'Tablero de Horarios',
        text: schedules.length
          ? 'Aquí filtras, imprimes el horario completo y tocas cualquier clase para asignar suplentes.'
          : 'Aún no hay bloques de horario. Al crearlo en Configuración aparecerá aquí listo para usar.',
        badges: [
          { color: '#0ea5e9', label: 'Tocar una clase = Asignar suplente' }
        ]
      },
      {
        mood: 'clipboard',
        selector: '[data-nav-tab="director-config"]',
        title: 'Configuración y Estudiantes',
        text: students.length
          ? `Tienes ${students.length} estudiante(s). Desde Configuración manejas Grados, Secciones y Estudiantes, Materias, Docentes y Crear Horario.`
          : 'Desde Configuración manejas Grados, Secciones y Estudiantes (con carnés QR), Materias, Docentes y Crear Horario.',
        prepare: () => { ctx.session.activeTab = 'director-config'; ctx.render(); }
      }
    ];

    if (!sections.length) {
      steps.push({
        mood: 'alert',
        selector: '[data-open-cfg="sections"]',
        fallbackSelector: '[data-nav-tab="director-config"]',
        title: 'Falta: Grados y Secciones',
        text: 'Toca aquí para crear tus grados y sus secciones (A, B, C...) primero.',
        missingText: 'Abre Configuración y entra en Grados, Secciones y Estudiantes para crear los grados y secciones.'
      });
    }
    if (!students.length) {
      steps.push({
        mood: 'alert',
        selector: '[data-open-cfg="students"]',
        fallbackSelector: '[data-nav-tab="director-config"]',
        title: 'Falta: Estudiantes',
        text: 'Entra a Estudiantes para cargar tu lista de alumnos y generar sus carnés QR.',
        missingText: 'Abre Configuración → Estudiantes para agregar a tus alumnos.'
      });
    }
    if (!subjects.length) {
      steps.push({
        mood: 'alert',
        selector: '[data-open-cfg="subjects"]',
        fallbackSelector: '[data-nav-tab="director-config"]',
        title: 'Falta: Materias y Períodos',
        text: 'Toca aquí para registrar las materias de cada grado y sus períodos semanales.',
        missingText: 'Abre Configuración y entra en Materias y Períodos para registrar tus asignaturas.'
      });
    }
    if (!teachers.length) {
      steps.push({
        mood: 'alert',
        selector: '[data-open-cfg="teachers"]',
        fallbackSelector: '[data-nav-tab="director-config"]',
        title: 'Falta: Docentes',
        text: 'Toca aquí para agregar a tu personal docente y asignarles sus materias.',
        missingText: 'Abre Configuración y entra en Docentes para agregar a tu personal.'
      });
    }
    if (!schedules.length) {
      steps.push({
        mood: 'thinking',
        selector: '[data-open-cfg="schedule"]',
        fallbackSelector: '[data-nav-tab="director-config"]',
        title: 'Falta: Crear Horario',
        text: 'Cuando tengas secciones, materias y docentes, entra aquí para armar el horario automático o manual.',
        missingText: 'Abre Configuración y entra en Crear Horario para armar el horario automático o manual.'
      });
    }

    startSpotlightTour(ctx, steps, opts);
  }

  function startStudentSpotlight(ctx, opts = {}) {
    if (ctx && typeof ctx.render === 'function') ctx.render();
    startSpotlightTour(ctx, [
      {
        mood: 'clipboard',
        selector: '[data-st-tab="horario"]',
        skipIfMissing: true,
        title: 'Tu Horario',
        text: 'Aquí ves tus clases del día y puedes cambiar entre Solo hoy y Semana completa.',
        badges: [
          { color: '#22c55e', label: 'Verde = Asistencia registrada' },
          { color: '#f59e0b', label: 'Ámbar = Llegada tarde' }
        ],
        prepare: () => {
          const tab = document.querySelector('[data-st-tab="horario"]');
          if (tab && !tab.classList.contains('is-active')) tab.click();
        }
      },
      {
        mood: 'clipboard',
        selector: '#student-week-toggle',
        fallbackSelector: '[data-st-tab="horario"]',
        title: 'Solo hoy / Semana',
        text: 'Usa este botón para alternar rápidamente entre las clases de hoy y toda la semana.',
        missingText: 'Este botón aparecerá dentro de tu Horario en cuanto el centro publique tus clases.',
        tryLabel: 'Probar cambio',
        prepare: () => {
          const tab = document.querySelector('[data-st-tab="horario"]');
          if (tab && !tab.classList.contains('is-active')) tab.click();
        }
      },
      {
        mood: 'teacher',
        selector: '[data-st-tab="tareas"]',
        skipIfMissing: true,
        title: 'Tareas y Formatos',
        text: 'Aquí revisas tus entregas pendientes y abres las guías o archivos de tus docentes.',
        tryLabel: 'Abrir Tareas',
        badges: [
          { color: '#0ea5e9', label: 'Número azul = Tareas o formatos activos' }
        ]
      },
      {
        mood: 'celebrate',
        selector: '[data-st-tab="carne"]',
        skipIfMissing: true,
        title: 'Tu Carné QR y Tutor',
        text: 'Aquí tienes tu Carné QR real para pasar asistencia en clase y el acceso al Tutor.',
        tryLabel: 'Ver mi Carné QR',
        badges: [
          { color: '#22c55e', label: 'Escaneo correcto = Presente al instante' },
          { color: '#ef4444', label: 'Sin escaneo = Ausencia registrada' }
        ]
      }
    ], opts);
  }

  // ==================== MODO PRÁCTICA INTERACTIVO (SIN AFECTAR DATOS REALES) ====================
  function openTeacherPractice(ctx) {
    const L = global.GoClassListen;
    const S = ctx.sound || global.GoClassSound;
    const total = 3;
    let step = 1;
    let qrResult = ''; // '' | 'ok' | 'bad'
    const sampleAtt = { a: '', b: '', c: '' };
    const sampleStudents = [
      { id: 'a', name: 'Ana Sofía Morales' },
      { id: 'b', name: 'Carlos Daniel Pérez' },
      { id: 'c', name: 'María José López' }
    ];
    let rouletteText = 'Toca el botón para girar';

    const draw = () => {
      const pct = Math.round((step / total) * 100);
      let inner = '';
      if (step === 1) {
        inner = `
          ${L ? L.render({
            mood: qrResult === 'ok' ? 'celebrate' : qrResult === 'bad' ? 'alert' : 'clipboard',
            size: 74,
            speech: qrResult === 'ok'
              ? '¡Excelente! Así confirma la pantalla cuando el estudiante sí es de tu clase.'
              : qrResult === 'bad'
                ? '¡Así te avisa en rojo si el carné no existe o es de otra sección!'
                : 'Prueba simular cómo responde el escáner QR al pasar asistencia.',
            layout: 'inline'
          }) : ''}
          <div class="card" style="padding:1rem 1.2rem;text-align:center;">
            <div class="wiz-practice-note">Práctica sin riesgo · No altera tus datos reales</div>
            <div class="wiz-practice-flash ${qrResult === 'ok' ? 'is-ok' : qrResult === 'bad' ? 'is-bad' : ''}">
              ${qrResult === 'ok'
                ? '<strong>✓ PRESENTЕ</strong><span>Ana Sofía Morales · 4to A</span>'
                : qrResult === 'bad'
                  ? '<strong>✕ CÓDIGO INVÁLIDO</strong><span>Pertenece a otra sección</span>'
                  : '<strong>Vista previa del escáner QR</strong><span>Toca uno de los botones abajo</span>'}
            </div>
            <div style="display:flex;gap:0.55rem;justify-content:center;flex-wrap:wrap;margin-top:0.85rem;">
              <button type="button" id="prac-qr-ok" class="btn btn-primary btn-sm">Simular QR válido</button>
              <button type="button" id="prac-qr-bad" class="btn btn-danger btn-sm">Simular QR inválido</button>
            </div>
          </div>
        `;
      } else if (step === 2) {
        const doneCount = Object.values(sampleAtt).filter(Boolean).length;
        const allDone = doneCount === sampleStudents.length;
        inner = `
          ${L ? L.render({
            mood: allDone ? 'celebrate' : 'teacher',
            size: 74,
            speech: allDone
              ? '¡Lista completa! El punto rojo desaparece para avisarte que ya terminaste.'
              : 'Marca P, T o A a cada estudiante de ejemplo para ver cómo cambia el estado.',
            layout: 'inline'
          }) : ''}
          <div class="card" style="padding:1rem 1.2rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.65rem;">
              <strong>Lista de ejemplo</strong>
              <span class="badge ${allDone ? 'badge-success' : 'badge-danger'}">${allDone ? 'Lista completa' : `Faltan ${sampleStudents.length - doneCount}`}</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:0.45rem;">
              ${sampleStudents.map((st) => `
                <div class="wiz-practice-row">
                  <span>${esc(st.name)}</span>
                  <div style="display:flex;gap:0.3rem;">
                    <button type="button" class="btn btn-sm ${sampleAtt[st.id] === 'P' ? 'btn-primary' : ''}" data-prac-att="${st.id}:P">P</button>
                    <button type="button" class="btn btn-sm ${sampleAtt[st.id] === 'T' ? 'btn-primary' : ''}" data-prac-att="${st.id}:T">T</button>
                    <button type="button" class="btn btn-sm ${sampleAtt[st.id] === 'A' ? 'btn-danger' : ''}" data-prac-att="${st.id}:A">A</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      } else {
        inner = `
          ${L ? L.render({
            mood: 'celebrate',
            size: 74,
            speech: '¡Prueba la ruleta aleatoria! Sirve para elegir quién participa en clase.',
            layout: 'inline'
          }) : ''}
          <div class="card" style="padding:1rem 1.2rem;text-align:center;">
            <div class="wiz-practice-note">Práctica sin riesgo · Puedes repetirla cuando quieras</div>
            <div class="wiz-roulette-box" id="prac-roulette-out">${esc(rouletteText)}</div>
            <button type="button" id="prac-spin-btn" class="btn btn-primary" style="margin-top:0.8rem;">Girar ruleta de prueba</button>
          </div>
        `;
      }

      ctx.openModal(`
        <div class="duo-stage-top">
          <div class="wiz-duo-head" style="margin-bottom:0;">
            <button type="button" id="prac-back-wiz" class="btn btn-sm" style="min-height:34px;padding:0.2rem 0.6rem;">←</button>
            <div class="wiz-duo-progress"><div class="wiz-duo-bar" style="width:${pct}%;"></div></div>
            <span style="font-size:0.8rem;font-weight:800;color:var(--text-muted);font-variant-numeric:tabular-nums;">Práctica ${step}/${total}</span>
            <button type="button" class="btn btn-sm" data-close-modal style="min-height:34px;padding:0.2rem 0.6rem;">✕</button>
          </div>
        </div>
        <div class="duo-stage-body"><div class="duo-stage-inner is-step-entering">${inner}</div></div>
        <div class="duo-stage-bottom">
          <div class="duo-stage-bottom-inner">
            ${step > 1 ? '<button type="button" id="prac-prev" class="btn btn-sm">← Anterior</button>' : '<button type="button" id="prac-exit" class="btn btn-sm">Volver</button>'}
            ${step < total
              ? '<button type="button" id="prac-next" class="btn-duo-cta">Siguiente prueba →</button>'
              : '<button type="button" id="prac-finish" class="btn-duo-cta">¡Ir al recorrido real!</button>'}
          </div>
        </div>
      `, (modal) => {
        if (L) L.bindInteractive(modal);
        const backWiz = modal.querySelector('#prac-back-wiz');
        if (backWiz) backWiz.addEventListener('click', () => (step > 1 ? (step--, draw()) : openTeacherWizard(ctx)));
        const exitBtn = modal.querySelector('#prac-exit');
        if (exitBtn) exitBtn.addEventListener('click', () => openTeacherWizard(ctx));
        const prevBtn = modal.querySelector('#prac-prev');
        if (prevBtn) prevBtn.addEventListener('click', () => { step--; draw(); });
        const nextBtn = modal.querySelector('#prac-next');
        if (nextBtn) nextBtn.addEventListener('click', () => { step++; draw(); });
        const finBtn = modal.querySelector('#prac-finish');
        if (finBtn) finBtn.addEventListener('click', () => startTeacherSpotlight(ctx));

        const qrOk = modal.querySelector('#prac-qr-ok');
        if (qrOk) qrOk.addEventListener('click', () => { qrResult = 'ok'; if (S && S.success) S.success(); draw(); });
        const qrBad = modal.querySelector('#prac-qr-bad');
        if (qrBad) qrBad.addEventListener('click', () => { qrResult = 'bad'; if (S && S.error) S.error(); draw(); });

        modal.querySelectorAll('[data-prac-att]').forEach((b) => {
          b.addEventListener('click', () => {
            const [id, st] = b.dataset.pracAtt.split(':');
            sampleAtt[id] = st;
            if (S && S.tap) S.tap();
            draw();
          });
        });

        const spinBtn = modal.querySelector('#prac-spin-btn');
        if (spinBtn) {
          spinBtn.addEventListener('click', () => {
            const out = modal.querySelector('#prac-roulette-out');
            spinBtn.disabled = true;
            let ticks = 0;
            const timer = setInterval(() => {
              ticks++;
              const pick = sampleStudents[ticks % sampleStudents.length].name;
              if (out) out.textContent = pick;
              if (ticks >= 10) {
                clearInterval(timer);
                const winner = sampleStudents[Math.floor(Math.random() * sampleStudents.length)].name;
                rouletteText = `¡Turno de: ${winner}!`;
                if (out) out.textContent = rouletteText;
                if (S && S.celebrate) S.celebrate();
                if (L) L.burstStars(modal.querySelector('.listen-stage'));
                spinBtn.disabled = false;
              }
            }, 75);
          });
        }
      }, { fullscreen: true });
    };

    draw();
  }

  function openStudentPractice(ctx) {
    const L = global.GoClassListen;
    const S = ctx.sound || global.GoClassSound;
    const total = 3;
    let step = 1;
    let scanned = false;
    let acked = false;
    let weekView = false;

    const draw = () => {
      const pct = Math.round((step / total) * 100);
      let inner = '';
      if (step === 1) {
        inner = `
          ${L ? L.render({
            mood: scanned ? 'celebrate' : 'hello',
            size: 74,
            speech: scanned
              ? '¡Listo! Así se marca tu asistencia al instante cuando escanean tu Carné QR.'
              : 'Simula que tu docente escanea tu Carné QR para ver qué sucede.',
            layout: 'inline'
          }) : ''}
          <div class="card" style="padding:1rem 1.2rem;text-align:center;">
            <div class="wiz-practice-note">Práctica sin riesgo · No altera tu asistencia real</div>
            <div class="wiz-practice-flash ${scanned ? 'is-ok' : ''}">
              ${scanned
                ? '<strong>✓ PRESENTE REGISTRADO</strong><span>Racha activa +1</span>'
                : '<strong>Tu Carné QR de ejemplo</strong><span>Muéstralo al docente al llegar</span>'}
            </div>
            <button type="button" id="sprac-scan-btn" class="btn btn-primary btn-sm" style="margin-top:0.85rem;">${scanned ? 'Probar otra vez' : 'Simular escaneo de mi QR'}</button>
          </div>
        `;
      } else if (step === 2) {
        inner = `
          ${L ? L.render({
            mood: acked ? 'celebrate' : 'clipboard',
            size: 74,
            speech: acked
              ? '¡Perfecto! Así Dirección sabe que ya leíste el aviso.'
              : 'Cuando veas un aviso nuevo de Dirección, toca Enterado para confirmar.',
            layout: 'inline'
          }) : ''}
          <div class="card" style="padding:1rem 1.2rem;">
            <div style="font-size:0.78rem;font-weight:800;color:#0284c7;margin-bottom:0.25rem;">Aviso de ejemplo · Dirección</div>
            <div style="font-weight:800;font-size:0.96rem;margin-bottom:0.25rem;">Evaluación parcial esta semana</div>
            <p style="margin:0 0 0.8rem;font-size:0.86rem;color:var(--text-muted);">Recuerda traer tu cuaderno y materiales completos para el período de clase.</p>
            <button type="button" id="sprac-ack-btn" class="btn ${acked ? 'btn-sm' : 'btn-primary btn-sm'}" ${acked ? 'disabled' : ''}>${acked ? '✓ Visto' : '✓ Enterado'}</button>
          </div>
        `;
      } else {
        inner = `
          ${L ? L.render({
            mood: 'teacher',
            size: 74,
            speech: 'Alterna entre Solo hoy y Semana para ver qué clase te toca en cada momento.',
            layout: 'inline'
          }) : ''}
          <div class="card" style="padding:1rem 1.2rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.65rem;">
              <strong>${weekView ? 'Vista Semana (ejemplo)' : 'Vista Solo hoy (ejemplo)'}</strong>
              <button type="button" id="sprac-week-btn" class="btn btn-sm">${weekView ? 'Solo hoy' : 'Semana'}</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:0.35rem;font-size:0.85rem;">
              <div class="wiz-practice-row"><span>13:00–13:30 · Matemática</span><span class="badge badge-success">En vivo</span></div>
              <div class="wiz-practice-row"><span>13:30–14:00 · Computación I</span><span class="badge badge-neutral">Siguiente</span></div>
              ${weekView ? `
                <div class="wiz-practice-row"><span>Martes · Inglés Técnico</span><span class="badge badge-neutral">Lab</span></div>
                <div class="wiz-practice-row"><span>Miércoles · Contabilidad</span><span class="badge badge-neutral">Salón 2</span></div>
              ` : ''}
            </div>
          </div>
        `;
      }

      ctx.openModal(`
        <div class="duo-stage-top">
          <div class="wiz-duo-head" style="margin-bottom:0;">
            <button type="button" id="sprac-back-wiz" class="btn btn-sm" style="min-height:34px;padding:0.2rem 0.6rem;">←</button>
            <div class="wiz-duo-progress"><div class="wiz-duo-bar" style="width:${pct}%;"></div></div>
            <span style="font-size:0.8rem;font-weight:800;color:var(--text-muted);font-variant-numeric:tabular-nums;">Práctica ${step}/${total}</span>
            <button type="button" class="btn btn-sm" data-close-modal style="min-height:34px;padding:0.2rem 0.6rem;">✕</button>
          </div>
        </div>
        <div class="duo-stage-body"><div class="duo-stage-inner is-step-entering">${inner}</div></div>
        <div class="duo-stage-bottom">
          <div class="duo-stage-bottom-inner">
            ${step > 1 ? '<button type="button" id="sprac-prev" class="btn btn-sm">← Anterior</button>' : '<button type="button" id="sprac-exit" class="btn btn-sm">Volver</button>'}
            ${step < total
              ? '<button type="button" id="sprac-next" class="btn-duo-cta">Siguiente prueba →</button>'
              : '<button type="button" id="sprac-finish" class="btn-duo-cta">¡Ir al recorrido real!</button>'}
          </div>
        </div>
      `, (modal) => {
        if (L) L.bindInteractive(modal);
        const backWiz = modal.querySelector('#sprac-back-wiz');
        if (backWiz) backWiz.addEventListener('click', () => (step > 1 ? (step--, draw()) : openStudentWizard(ctx)));
        const exitBtn = modal.querySelector('#sprac-exit');
        if (exitBtn) exitBtn.addEventListener('click', () => openStudentWizard(ctx));
        const prevBtn = modal.querySelector('#sprac-prev');
        if (prevBtn) prevBtn.addEventListener('click', () => { step--; draw(); });
        const nextBtn = modal.querySelector('#sprac-next');
        if (nextBtn) nextBtn.addEventListener('click', () => { step++; draw(); });
        const finBtn = modal.querySelector('#sprac-finish');
        if (finBtn) finBtn.addEventListener('click', () => startStudentSpotlight(ctx));

        const scanBtn = modal.querySelector('#sprac-scan-btn');
        if (scanBtn) {
          scanBtn.addEventListener('click', () => {
            scanned = true;
            if (S && S.success) S.success();
            if (L) L.burstStars(modal.querySelector('.listen-stage'));
            draw();
          });
        }
        const ackBtn = modal.querySelector('#sprac-ack-btn');
        if (ackBtn) {
          ackBtn.addEventListener('click', () => {
            acked = true;
            if (S && S.celebrate) S.celebrate();
            draw();
          });
        }
        const wkBtn = modal.querySelector('#sprac-week-btn');
        if (wkBtn) wkBtn.addEventListener('click', () => { weekView = !weekView; if (S && S.switchFlip) S.switchFlip(weekView); draw(); });
      }, { fullscreen: true });
    };

    draw();
  }

  global.GoClassWizard = { openSetupWizard, openTeacherWizard, openStudentWizard, openTeacherPractice, openStudentPractice, openRoleGuide, startTeacherSpotlight, startStudentSpotlight, startDirectorSpotlight, startSpotlightTour, isWizardDone, markWizardDone, resetTesterWizards };
})(window);
