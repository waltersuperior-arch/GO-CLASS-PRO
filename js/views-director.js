(function (global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let reportUnit = 1;
  let reportPairKey = '__ALL__';
  let studentDirFilter = 'all'; // 'all' | 'plan' | 'absences'
  let studentDirSort = 'name'; // 'name' | 'att' | 'absences' | 'points'
  let addStudentsPanelOpen = null;

  function getKnownGradeSections(state) {
    const grades = new Set();
    const sections = new Set();
    const pairsMap = new Map();
    for (const cs of (state.classSections || [])) {
      if (cs.grade) grades.add(cs.grade);
      if (cs.section) sections.add(cs.section);
      if (cs.grade && cs.section) pairsMap.set(`${cs.grade}|||${cs.section}`, { grade: cs.grade, section: cs.section });
    }
    for (const s of state.students) {
      if (s.grade) grades.add(s.grade);
      if (s.section) sections.add(s.section);
      if (s.grade && s.section) pairsMap.set(`${s.grade}|||${s.section}`, { grade: s.grade, section: s.section });
    }
    for (const sc of state.schedules) {
      if (sc.grade) grades.add(sc.grade);
      if (sc.section) sections.add(sc.section);
      if (sc.grade && sc.section) pairsMap.set(`${sc.grade}|||${sc.section}`, { grade: sc.grade, section: sc.section });
    }
    return {
      grades: Array.from(grades),
      sections: Array.from(sections),
      pairs: Array.from(pairsMap.entries()).map(([key, val]) => ({ key, ...val }))
    };
  }

  function gradePillHtml(grade, extra = '') {
    const gt = global.GoClassDB.getGradeTheme(grade);
    return `<span class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};">${esc(grade)}${extra ? ` · ${esc(extra)}` : ''}</span>`;
  }

  function renderDirectorOverview(container, ctx) {
    const db = global.GoClassDB;
    const state = db.state;
    const officeLateSet = db.getTodayOfficeLateSet();
    const improvementAlerts = state.students.filter((s) => db.getStudentMetrics(s.id).needsImprovementPlan);
    const reduced = state.settings.reducedPeriodMinutes;
    const needsInitialAcademicSetup =
      (state.subjects || []).length === 0 || state.teachers.length === 0 || state.schedules.length === 0;
    const assignedTeacherIds = new Set(
      (state.schedules || []).filter((sc) => !sc.isFree && sc.teacherId).map((sc) => sc.teacherId)
    );
    const teachersNoSubjects = (state.teachers || []).filter(
      (tc) => !assignedTeacherIds.has(tc.id) && (!Array.isArray(tc.subjects) || !tc.subjects.some(Boolean))
    );
    const teachersNoSchedule = (state.teachers || []).filter(
      (tc) => !assignedTeacherIds.has(tc.id) && Array.isArray(tc.subjects) && tc.subjects.some(Boolean)
    );
    const subjectsNoTeacher = (state.subjects || []).filter(
      (s) => db.getTeachersForSubject(s.name).explicit.length === 0
    );
    const subjectsNoPeriods = (state.subjects || []).filter(
      (s) => !(Number(s.weeklyPeriods) > 0)
    );
    const sectionsNoStudents = db.getAllSections().filter(
      (sec) => !(state.students || []).some((st) => st.grade === sec.grade && st.section === sec.section)
    );

    const directorPendingItems = [];
    if (teachersNoSubjects.length > 0) {
      directorPendingItems.push({
        id: 'teachers-no-subs',
        title: teachersNoSubjects.length === 1 ? '1 docente sin materias' : `${teachersNoSubjects.length} docentes sin materias`,
        detailItems: teachersNoSubjects.map((tc) => tc.fullName),
        actionLabel: 'Asignar materias →',
        targetTab: 'director-config',
        targetCfg: 'teachers'
      });
    }
    if (teachersNoSchedule.length > 0) {
      directorPendingItems.push({
        id: 'teachers-no-sched',
        title: teachersNoSchedule.length === 1 ? '1 docente sin horario' : `${teachersNoSchedule.length} docentes sin horario`,
        detailItems: teachersNoSchedule.map((tc) => `${tc.fullName} (${tc.subjects.filter(Boolean).join(', ')})`),
        actionLabel: 'Asignar horario →',
        targetTab: 'director-config',
        targetCfg: 'schedule'
      });
    }
    if (subjectsNoTeacher.length > 0) {
      directorPendingItems.push({
        id: 'subjects-no-teacher',
        title: subjectsNoTeacher.length === 1 ? '1 materia sin docente' : `${subjectsNoTeacher.length} materias sin docente`,
        detailItems: subjectsNoTeacher.map((s) => s.name),
        actionLabel: 'Ir a Materias →',
        targetTab: 'director-config',
        targetCfg: 'subjects'
      });
    }
    if (subjectsNoPeriods.length > 0) {
      directorPendingItems.push({
        id: 'subjects-no-periods',
        title: subjectsNoPeriods.length === 1 ? '1 materia sin períodos/sem' : `${subjectsNoPeriods.length} materias sin períodos/sem`,
        detailItems: subjectsNoPeriods.map((s) => s.name),
        actionLabel: 'Definir períodos →',
        targetTab: 'director-config',
        targetCfg: 'subjects'
      });
    }
    if (sectionsNoStudents.length > 0) {
      directorPendingItems.push({
        id: 'sections-no-students',
        title: sectionsNoStudents.length === 1 ? '1 sección sin estudiantes' : `${sectionsNoStudents.length} secciones sin estudiantes`,
        detailItems: sectionsNoStudents.map((sec) => `${sec.grade} · ${sec.section}`),
        actionLabel: 'Agregar estudiantes →',
        targetTab: 'director-config',
        targetCfg: 'students'
      });
    }
    const totalPendingCount = directorPendingItems.reduce((sum, it) => sum + it.detailItems.length, 0);
    const ico = (name, size = 15) => (global.GoClassIcons ? global.GoClassIcons.icon(name, size) : '');
    const scn = (name, size = 84) => (global.GoClassIcons?.scene ? global.GoClassIcons.scene(name, size) : '');
    const hasRooms = (state.rooms || []).length > 0;
    const activeNotices = db.getActiveNoticesFor('director');
    const knownDirGrades = getKnownGradeSections(state).grades;
    const schoolShareName = state.branding?.schoolName || 'GO CLASS';
    const schoolDirectUrl = `${window.location.origin}${window.location.pathname}?colegio=${encodeURIComponent(state.tenantId)}`;
    const shareMessage = `Ingresa a GO CLASS (${schoolShareName}) desde este enlace:\n${schoolDirectUrl}`;
    const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
    const mailtoShareUrl = `mailto:?subject=${encodeURIComponent(`Acceso a ${schoolShareName} en GO CLASS`)}&body=${encodeURIComponent(shareMessage)}`;
    const canNativeShare = Boolean(navigator.share);
    const noticeMeta = {
      general: { icon: ico('megaphone', 13), label: 'General' },
      urgente: { icon: ico('alert', 13), label: 'Urgente' },
      evento: { icon: ico('sparkles', 13), label: 'Evento' },
      horario: { icon: ico('clock', 13), label: 'Horario' }
    };
    const audienceLabel = (aud) => {
      if (!aud || aud === 'all') return 'Todo el centro';
      if (aud === 'teachers') return 'Solo docentes';
      if (aud === 'students') return 'Estudiantes';
      return aud;
    };

    container.innerHTML = `
      ${needsInitialAcademicSetup ? `
        <section class="alert-banner alert-info pulse-attention" style="justify-content:space-between;align-items:center;flex-wrap:wrap;">
          <div>
            <strong>🚀 Configuración inicial pendiente</strong>
          </div>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
            <button type="button" id="go-to-academic-setup" class="btn btn-sm btn-primary">Ir a Configuración →</button>
          </div>
        </section>
      ` : ''}

      ${!needsInitialAcademicSetup && directorPendingItems.length > 0 ? `
        <details class="card" open style="padding:0.75rem 0.95rem;margin-bottom:0.95rem;border-left:4px solid #f59e0b;">
          <summary style="cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:0.6rem;flex-wrap:wrap;">
            <span style="display:inline-flex;align-items:center;gap:0.45rem;font-weight:800;font-size:0.92rem;">
              ${ico('alert', 15)} Pendientes de Dirección
              <span class="badge badge-warning">${totalPendingCount}</span>
            </span>
            <span style="font-size:0.76rem;color:var(--text-muted);font-weight:700;">Ver / Ocultar ▾</span>
          </summary>
          <div style="display:flex;flex-direction:column;gap:0.45rem;margin-top:0.7rem;">
            ${directorPendingItems.map((item) => {
              const preview = item.detailItems.slice(0, 3).map((d) => esc(d)).join(' · ');
              const hasMore = item.detailItems.length > 3;
              return `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.65rem;flex-wrap:wrap;padding:0.55rem 0.7rem;border-radius:10px;background:var(--surface-muted);border:1px solid var(--border);">
                  <div style="min-width:200px;flex:1;">
                    <div style="font-weight:750;font-size:0.84rem;">${esc(item.title)}</div>
                    <div style="font-size:0.77rem;color:var(--text-muted);margin-top:0.12rem;">
                      ${preview}${hasMore ? ` y ${item.detailItems.length - 3} más` : ''}
                    </div>
                    ${hasMore ? `
                      <details style="margin-top:0.25rem;">
                        <summary style="cursor:pointer;font-size:0.73rem;font-weight:700;color:var(--brand-primary);list-style:none;">Ver los ${item.detailItems.length} ▾</summary>
                        <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.25rem;line-height:1.45;">
                          ${item.detailItems.map((d) => esc(d)).join(' · ')}
                        </div>
                      </details>
                    ` : ''}
                  </div>
                  <button type="button" class="btn btn-sm btn-primary" data-pending-tab="${esc(item.targetTab)}" data-pending-cfg="${esc(item.targetCfg)}">${esc(item.actionLabel)}</button>
                </div>
              `;
            }).join('')}
          </div>
        </details>
      ` : ''}

      <div class="grid-3 kpi-strip">
        <div class="card kpi-card" style="--kpi-accent:#3b82f6;">
          <div class="kpi-top">
            <span class="stat-label">Estudiantes</span>
            <span class="kpi-dot" style="background:rgba(59,130,246,0.14);color:#2563eb;">${ico('users', 14)}</span>
          </div>
          <div class="stat-value">${state.students.length}</div>
        </div>
        <div class="card kpi-card" style="--kpi-accent:#8b5cf6;">
          <div class="kpi-top">
            <span class="stat-label">Docentes · Horarios</span>
            <span class="kpi-dot" style="background:rgba(139,92,246,0.14);color:#7c3aed;">${ico('calendar', 14)}</span>
          </div>
          <div class="stat-value">${state.teachers.length} <span style="font-size:0.85rem;font-weight:600;color:var(--text-muted);">/ ${state.schedules.length}</span></div>
        </div>
        <div class="card kpi-card" style="--kpi-accent:${improvementAlerts.length ? '#dc2626' : '#16a34a'};">
          <div class="kpi-top">
            <span class="stat-label">Plan de Mejora</span>
            <span class="kpi-dot" style="background:${improvementAlerts.length ? 'rgba(220,38,38,0.14)' : 'rgba(22,163,74,0.14)'};color:${improvementAlerts.length ? '#dc2626' : '#16a34a'};">${improvementAlerts.length ? ico('alert', 14) : ico('check', 14)}</span>
          </div>
          <div class="stat-value" style="color:${improvementAlerts.length ? 'var(--danger)' : 'var(--success)'};">${improvementAlerts.length}</div>
        </div>
      </div>

      ${global.__goClassDemoMode ? `
      <section class="card" style="padding:0.85rem 1rem;margin-bottom:1rem;display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
        <div style="min-width:200px;flex:1;">
          <div style="font-size:0.88rem;font-weight:800;display:flex;align-items:center;gap:0.35rem;">${ico('send', 15)} Enlace de acceso del colegio</div>
          <div style="font-size:0.76rem;color:var(--text-muted);margin-top:0.15rem;">Disponible en el Plan Completo para compartir con tus docentes y estudiantes.</div>
        </div>
        <a href="./planes.html" class="btn btn-sm btn-primary" style="text-decoration:none;">Ver Plan Completo</a>
      </section>
      ` : `
      <section class="card" style="padding:0.85rem 1rem;margin-bottom:1rem;display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
        <div style="min-width:200px;flex:1;">
          <div style="font-size:0.88rem;font-weight:800;display:flex;align-items:center;gap:0.35rem;">${ico('send', 15)} Enlace de acceso del colegio</div>
          <div style="font-size:0.76rem;color:var(--text-muted);margin-top:0.15rem;word-break:break-all;">${esc(schoolDirectUrl)}</div>
        </div>
        <div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;">
          <button type="button" id="dir-copy-school-link" class="btn btn-sm">${ico('link', 14)} Copiar</button>
          <a href="${esc(whatsappShareUrl)}" target="_blank" rel="noopener" class="btn btn-sm" style="text-decoration:none;background:rgba(37,211,102,0.14);color:#16a34a;border-color:rgba(37,211,102,0.35);">WhatsApp</a>
          <a href="${esc(mailtoShareUrl)}" class="btn btn-sm" style="text-decoration:none;">Correo</a>
          ${canNativeShare ? `<button type="button" id="dir-native-share-link" class="btn btn-sm btn-primary">Compartir</button>` : ''}
        </div>
      </section>
      `}

      ${(() => {
        const rawGradesUrl = String(state.branding?.gradesPortalUrl || '').trim();
        if (!/^https?:\/\//i.test(rawGradesUrl)) return '';
        const gradesLabel = String(state.branding?.gradesPortalLabel || '').trim() || 'Portal de Notas';
        return `
          <section class="card" style="padding:0.85rem 1rem;margin-bottom:1rem;display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
            <div style="min-width:190px;flex:1;">
              <div style="font-size:0.88rem;font-weight:800;display:flex;align-items:center;gap:0.35rem;">📊 ${esc(gradesLabel)}</div>
              <div style="font-size:0.76rem;color:var(--text-muted);margin-top:0.15rem;">Cargar y actualizar calificaciones.</div>
            </div>
            <a href="${esc(rawGradesUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary" style="text-decoration:none;">Abrir portal ↗</a>
          </section>
        `;
      })()}

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">⏱️ Períodos Reducidos</h3>
            <span class="badge ${reduced ? 'badge-warning' : 'badge-neutral'}">${reduced ? `${reduced} min` : 'Normal'}</span>
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <button type="button" class="btn ${!reduced ? 'btn-primary' : ''}" data-reduced="0">Horario Normal</button>
            <button type="button" class="btn ${reduced === 15 ? 'btn-warning' : ''}" data-reduced="15">15 min</button>
            <button type="button" class="btn ${reduced === 20 ? 'btn-warning' : ''}" data-reduced="20">20 min</button>
          </div>
          ${reduced ? `
            <form id="reduced-recess-form" style="border-top:1px solid var(--border);margin-top:0.8rem;padding-top:0.75rem;display:flex;flex-direction:column;gap:0.6rem;">
              <div class="grid-2">
                <div class="field" style="margin:0;">
                  <label for="red-day-select">Día al que aplica</label>
                  <select id="red-day-select" class="select">
                    ${global.GoClassTime.getActiveSchoolDays(state.settings).map((d) => `<option value="${d.key}" ${(state.settings.reducedPeriodDay || global.GoClassTime.getCurrentDayKey()) === d.key ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}
                  </select>
                </div>
                <div class="field" style="margin:0;">
                  <label for="red-activity-name">Actividad al finalizar (opcional)</label>
                  <input id="red-activity-name" class="input" value="${esc(state.settings.reducedActivityName || '')}" placeholder="Vacío = Período Libre" />
                </div>
              </div>
              <div>
                <div style="font-size:0.78rem;font-weight:700;color:var(--text-muted);margin-bottom:0.35rem;">☕ Receso (fijo en ${esc(state.settings.recessStartTime)}–${esc(state.settings.recessEndTime)} por defecto)</div>
                <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">
                  <input id="red-rec-start" type="time" class="input" style="width:118px;padding:0.32rem 0.45rem;" value="${esc(state.settings.reducedRecessStart || state.settings.recessStartTime)}" />
                  <span>a</span>
                  <input id="red-rec-end" type="time" class="input" style="width:118px;padding:0.32rem 0.45rem;" value="${esc(state.settings.reducedRecessEnd || state.settings.recessEndTime)}" />
                  <button type="submit" class="btn btn-sm btn-primary">Aplicar ajustes</button>
                  ${state.settings.reducedRecessStart ? '<button type="button" id="red-rec-reset" class="btn btn-sm">Receso fijo</button>' : ''}
                </div>
              </div>
            </form>
          ` : ''}
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">🚨 Tardanzas y Permisos (Dirección → Aula)</h3>
            <button type="button" id="dir-qr-late-btn" class="btn btn-sm btn-primary">📷 Escanear QR</button>
          </div>
          <div class="field">
            <label for="dir-late-search">Buscar alumno para marcar tardanza o permiso</label>
            <input id="dir-late-search" class="input" placeholder="Escribe nombre, grado o ID..." />
          </div>
          <div id="dir-late-results" style="display:flex;flex-direction:column;gap:0.5rem;max-height:240px;overflow-y:auto;"></div>
        </section>
      </div>

      <!-- Suplencias / Coberturas -->
      ${(() => {
        const nowD = global.GoClassTime.getCurrentDate();
        const pad2 = (n) => String(n).padStart(2, '0');
        const todayStr = `${nowD.getFullYear()}-${pad2(nowD.getMonth() + 1)}-${pad2(nowD.getDate())}`;
        const tmrD = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() + 1);
        const tomorrowStr = `${tmrD.getFullYear()}-${pad2(tmrD.getMonth() + 1)}-${pad2(tmrD.getDate())}`;
        const upcomingCovs = db.getUpcomingCoverages({ daysAhead: 30 });
        const fmtCovDate = (ds) => {
          if (ds === todayStr) return 'Hoy';
          if (ds === tomorrowStr) return 'Mañana';
          const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ds || ''));
          if (!m) return ds;
          const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
          const dk = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'][dt.getDay()];
          return `${global.GoClassTime.getDayLabel(dk).slice(0, 3)} ${m[3]}/${m[2]}`;
        };
        return `
      <details class="card">
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:750;list-style:none;">
          <span>🔄 Suplencias / Coberturas (${upcomingCovs.length} activa${upcomingCovs.length === 1 ? '' : 's'})</span>
          <span class="badge badge-neutral">Abrir ▾</span>
        </summary>
        <div style="margin-top:0.85rem;border-top:1px solid var(--border);padding-top:0.85rem;">
        ${state.schedules.filter((s) => !s.isFree).length === 0 ? `
          <div class="empty-state" style="padding:1rem;">Configura primero el horario y docentes para recibir sugerencias.</div>
        ` : `
          <div class="grid-3" style="margin-bottom:0.7rem;">
            <div class="field" style="margin:0;">
              <label for="cov-date-input">Fecha <span id="cov-date-day-badge" class="badge badge-neutral" style="margin-left:0.25rem;font-size:0.7rem;"></span></label>
              <input id="cov-date-input" type="date" class="input" value="${esc(todayStr)}" min="${esc(todayStr)}" />
            </div>
            <div class="field" style="margin:0;">
              <label for="cov-sec-select">Grado y Sección</label>
              <select id="cov-sec-select" class="select">
                ${db.getAllSections().map((p) => `<option value="${esc(p.key)}">${esc(p.grade)} · ${esc(p.section)}</option>`).join('')}
              </select>
            </div>
            <div class="field" style="margin:0;">
              <label for="cov-schedule-select">Horario / Clase a cubrir</label>
              <select id="cov-schedule-select" class="select"></select>
            </div>
          </div>
          <div id="cov-suggestions-box" style="display:flex;flex-direction:column;gap:0.45rem;"></div>
          ${upcomingCovs.length ? `
            <div style="border-top:1px solid var(--border);margin-top:0.85rem;padding-top:0.75rem;">
              <strong style="display:block;font-size:0.82rem;margin-bottom:0.4rem;">Coberturas programadas (${upcomingCovs.length}):</strong>
              <div style="display:flex;flex-direction:column;gap:0.4rem;">
                ${upcomingCovs.map((cv) => {
                  const covT = state.teachers.find((x) => x.id === cv.coverTeacherId);
                  const gt = db.getGradeTheme(cv.grade);
                  return `<div class="student-row grade-banner" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};padding:0.5rem 0.7rem;">
                    <div>
                      <span class="badge ${cv.date === todayStr ? 'badge-warning' : 'badge-neutral'}" style="margin-right:0.35rem;">${esc(fmtCovDate(cv.date))}</span>
                      <strong>${esc(cv.subject)}</strong> (${esc(cv.startTime)}–${esc(cv.endTime)}) · ${gradePillHtml(cv.grade, cv.section)}
                      <div style="font-size:0.78rem;color:var(--text-muted);">Cubre: <strong>${esc(covT ? covT.fullName : 'Docente')}</strong></div>
                    </div>
                    <button type="button" class="btn btn-sm btn-danger" data-del-cov="${esc(cv.id)}">Quitar</button>
                  </div>`;
                }).join('')}
              </div>
            </div>
          ` : ''}
        `}
        </div>
      </details>`;
      })()}

      <!-- Cuadro Maestro de Asistencia por Unidad -->
      <details class="card">
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:750;list-style:none;">
          <span>📊 Cuadro Maestro de Asistencia (${esc(db.getUnitLabel(reportUnit))})</span>
          <span class="badge badge-neutral">Abrir ▾</span>
        </summary>
        <div style="margin-top:0.85rem;border-top:1px solid var(--border);padding-top:0.85rem;">
          <div style="display:flex;justify-content:flex-end;margin-bottom:0.65rem;">
            <button type="button" id="dir-export-att-csv" class="btn btn-sm">⬇️ Excel (${esc(db.getUnitLabel(reportUnit))})</button>
          </div>
        ${(() => {
          const uRange = db.getUnitDateRange(reportUnit);
          const [rg, rs] = reportPairKey === '__ALL__' ? ['', ''] : reportPairKey.split('|||');
          const rep = db.getUnitAttendanceReport({ unit: reportUnit, grade: rg, section: rs });
          const allPairs = db.getAllSections();
          return `
            <form id="dir-unit-dates-form" style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:flex-end;margin-bottom:0.85rem;">
              <div style="width:130px;">
                <label class="mini-label" for="dir-rep-unit">Unidad</label>
                <select id="dir-rep-unit" class="select">
                  ${[1, 2, 3, 4].map((u) => `<option value="${u}" ${Number(reportUnit) === u ? 'selected' : ''}>${esc(db.getUnitLabel(u))}</option>`).join('')}
                </select>
              </div>
              <div style="width:140px;">
                <label class="mini-label" for="dir-rep-start">Inicio unidad</label>
                <input id="dir-rep-start" type="date" class="input" value="${esc(uRange.start || '')}" />
              </div>
              <div style="width:140px;">
                <label class="mini-label" for="dir-rep-end">Fin unidad</label>
                <input id="dir-rep-end" type="date" class="input" value="${esc(uRange.end || '')}" />
              </div>
              <button type="submit" class="btn btn-primary btn-sm" style="min-height:40px;">Guardar fechas</button>
              <div style="flex:1;min-width:170px;">
                <label class="mini-label" for="dir-rep-sec">Sección</label>
                <select id="dir-rep-sec" class="select">
                  <option value="__ALL__">Todas las secciones</option>
                  ${allPairs.map((p) => `<option value="${esc(p.key)}" ${p.key === reportPairKey ? 'selected' : ''}>${esc(p.grade)} · ${esc(p.section)}</option>`).join('')}
                </select>
              </div>
            </form>
            ${rep.rows.length === 0 ? `
              <div class="empty-state">Sin estudiantes registrados todavía.</div>
            ` : `
              <div class="table-wrap" style="max-height:280px;overflow-y:auto;">
                <table>
                  <thead>
                    <tr>
                      <th>Estudiante</th>
                      <th>Sección</th>
                      <th>Presente</th>
                      <th>Tarde</th>
                      <th>Permiso</th>
                      <th>Sin permiso</th>
                      <th>%</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rep.rows.map((r) => `
                      <tr>
                        <td><strong>${esc(r.student.fullName)}</strong></td>
                        <td>${esc(r.student.grade)} · ${esc(r.student.section)}</td>
                        <td>${r.present}</td>
                        <td>${r.late}</td>
                        <td>${r.excused}</td>
                        <td style="color:${r.unexcused > 0 ? 'var(--danger)' : 'inherit'};font-weight:${r.unexcused > 0 ? '800' : '400'};">${r.unexcused}</td>
                        <td><span class="badge ${r.pct < 60 ? 'badge-danger' : 'badge-success'}">${r.pct}%</span></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `}
          `;
        })()}
        </div>
      </details>

      <section class="card" style="margin-bottom:0.9rem;">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
            <h3 class="card-title">${ico('megaphone', 18)} Tablón de Avisos</h3>
            <span class="badge ${activeNotices.length ? 'badge-primary' : 'badge-neutral'}">${activeNotices.length} activos</span>
          </div>
          <button type="button" id="dir-new-notice-btn" class="btn btn-sm btn-primary">+ Nuevo aviso</button>
        </div>
        ${activeNotices.length === 0 ? `
          <div class="empty-state" style="padding:1rem;">${scn('empty-notices', 84)}Publica avisos importantes para docentes o estudiantes y mira quiénes ya los leyeron.</div>
        ` : `
          <div class="notice-strip">
            ${activeNotices.map((n) => {
              const nm = noticeMeta[n.category] || noticeMeta.general;
              const ackCount = Array.isArray(n.ackBy) ? n.ackBy.length : 0;
              return `
                <article class="notice-card is-${esc(n.category || 'general')}">
                  <div>
                    <div class="notice-top">
                      <span class="notice-pill">${nm.icon} ${nm.label}</span>
                      <div style="display:flex;gap:0.25rem;align-items:center;">
                        <button type="button" class="btn btn-sm" style="min-height:26px;padding:0.15rem 0.42rem;font-size:0.72rem;${n.pinned ? 'color:var(--brand-primary);' : ''}" data-pin-notice="${esc(n.id)}" title="${n.pinned ? 'Quitar fijado' : 'Fijar arriba'}">${ico('pin', 13)}</button>
                        <button type="button" class="btn btn-sm" style="min-height:26px;padding:0.15rem 0.42rem;font-size:0.72rem;color:var(--danger);" data-del-notice="${esc(n.id)}" title="Eliminar aviso">${ico('trash', 13)}</button>
                      </div>
                    </div>
                    <h4 class="notice-title" style="margin-top:0.45rem;">${esc(n.title)}</h4>
                    ${n.message ? `<p class="notice-body" style="margin-top:0.25rem;">${esc(n.message)}</p>` : ''}
                  </div>
                  <div class="notice-footer">
                    <span>${esc(audienceLabel(n.audience))}${n.expiresAt ? ` · Hasta ${esc(n.expiresAt)}` : ''}</span>
                    <span class="badge badge-success" style="font-size:0.68rem;">✓ ${ackCount} enterados</span>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        `}
      </section>

      <details class="card" ${improvementAlerts.length > 0 ? 'open' : ''}>
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:750;list-style:none;">
          <span style="display:inline-flex;align-items:center;gap:0.4rem;">${ico('chart', 17)} Alertas de Plan de Mejora</span>
          <span class="badge ${improvementAlerts.length ? 'badge-danger' : 'badge-success'}">${improvementAlerts.length ? `${improvementAlerts.length} alertas` : 'Sin alertas'}</span>
        </summary>
        <div style="margin-top:0.85rem;border-top:1px solid var(--border);padding-top:0.85rem;">
        ${improvementAlerts.length === 0 ? `
          <div class="empty-state">
            ${scn('empty-alerts', 84)}
            ${state.students.length === 0 ? 'Sin estudiantes registrados todavía.' : 'Todos los estudiantes están al día.'}
          </div>
        ` : `
          <div style="display:flex;flex-direction:column;gap:0.55rem;">
            ${improvementAlerts.map((s) => {
              const m = db.getStudentMetrics(s.id);
              return `
                <div class="student-row is-improvement-alert">
                  <div>
                    <strong>${esc(s.fullName)}</strong>
                    <div style="margin-top:0.2rem;">${gradePillHtml(s.grade, s.section)}</div>
                  </div>
                  <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                    <span class="badge badge-danger">Asistencia: ${m.attendanceAvg}%</span>
                    <span class="badge badge-danger">Desempeño: ${m.performanceScore} pts</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
        </div>
      </details>
    `;

    const newNoticeBtn = container.querySelector('#dir-new-notice-btn');
    if (newNoticeBtn) {
      newNoticeBtn.addEventListener('click', () => {
        ctx.openModal(`
          <div class="card-header" style="margin-bottom:0.75rem;">
            <h3 class="card-title">📢 Publicar Aviso</h3>
            <button type="button" id="close-notice-modal" class="btn btn-sm">Cerrar</button>
          </div>
          <form id="dir-notice-form">
            <div class="field">
              <label for="not-title">Título del aviso</label>
              <input id="not-title" class="input" placeholder="ej. Mañana acto cívico a las 15:00" required />
            </div>
            <div class="field">
              <label for="not-msg">Detalles (opcional)</label>
              <textarea id="not-msg" class="input" rows="2" placeholder="Indicaciones breves para quienes reciben el aviso..."></textarea>
            </div>
            <div class="grid-2">
              <div class="field">
                <label for="not-cat">Estilo</label>
                <select id="not-cat" class="select">
                  <option value="general">📢 General</option>
                  <option value="urgente">🚨 Urgente</option>
                  <option value="evento">🎉 Evento</option>
                  <option value="horario">⏰ Horario</option>
                </select>
              </div>
              <div class="field">
                <label for="not-aud">Dirigido a</label>
                <select id="not-aud" class="select">
                  <option value="all">Todo el centro</option>
                  <option value="teachers">Solo docentes</option>
                  <option value="students">Todos los estudiantes</option>
                  ${knownDirGrades.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="grid-2" style="align-items:end;">
              <div class="field">
                <label for="not-exp">Visible hasta (opcional)</label>
                <input id="not-exp" type="date" class="input" />
              </div>
              <div class="field">
                <label style="display:flex;align-items:center;gap:0.45rem;cursor:pointer;padding:0.45rem 0;">
                  <input id="not-pin" type="checkbox" />
                  <span>📌 Fijar al inicio</span>
                </label>
              </div>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Publicar en el Tablón</button>
          </form>
        `, (modal) => {
          modal.querySelector('#close-notice-modal').addEventListener('click', ctx.closeModal);
          modal.querySelector('#dir-notice-form').addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              db.publishNotice({
                title: modal.querySelector('#not-title').value,
                message: modal.querySelector('#not-msg').value,
                category: modal.querySelector('#not-cat').value,
                audience: modal.querySelector('#not-aud').value,
                expiresAt: modal.querySelector('#not-exp').value,
                pinned: modal.querySelector('#not-pin').checked,
                createdBy: 'Dirección'
              });
              ctx.closeModal();
              ctx.toast('Aviso publicado en el tablón.');
              ctx.render();
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        });
      });
    }

    container.querySelectorAll('[data-pin-notice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        db.togglePinNotice(btn.dataset.pinNotice);
        ctx.render();
      });
    });

    container.querySelectorAll('[data-del-notice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        db.deleteNotice(btn.dataset.delNotice);
        ctx.toast('Aviso eliminado.');
        ctx.render();
      });
    });

    const wizBtn = container.querySelector('#open-setup-wizard-btn');
    if (wizBtn) {
      wizBtn.addEventListener('click', () => {
        global.GoClassWizard.openSetupWizard(ctx, 0);
      });
    }

    const wizFromDir = container.querySelector('#open-setup-wizard-from-dir');
    if (wizFromDir) {
      wizFromDir.addEventListener('click', () => {
        global.GoClassWizard.openSetupWizard(ctx, 0);
      });
    }

    // Abrir automáticamente el Asistente Guiado solo en la primera entrada del Director (por usuario/dispositivo)
    const dirWizDone = global.GoClassWizard?.isWizardDone ? global.GoClassWizard.isWizardDone('director', ctx) : Boolean(state.settings.wizardDismissed);
    if (needsInitialAcademicSetup && !dirWizDone && ctx.session.role === 'director') {
      setTimeout(() => {
        const stillPending = global.GoClassWizard?.isWizardDone ? !global.GoClassWizard.isWizardDone('director', ctx) : !db.state.settings.wizardDismissed;
        if (stillPending && document.getElementById('modal-root')?.classList.contains('hidden')) {
          global.GoClassWizard.openSetupWizard(ctx, 0);
        }
      }, 150);
    } else if (!dirWizDone && ctx.session.role === 'director' && !global.__goClassTourActive && global.GoClassWizard?.startDirectorSpotlight) {
      setTimeout(() => {
        const stillPending = global.GoClassWizard?.isWizardDone ? !global.GoClassWizard.isWizardDone('director', ctx) : !db.state.settings.wizardDismissed;
        if (stillPending && !global.__goClassTourActive && document.getElementById('modal-root')?.classList.contains('hidden')) {
          global.GoClassWizard?.markWizardDone?.('director', ctx);
          global.GoClassWizard.startDirectorSpotlight(ctx, { allowClose: false });
        }
      }, 180);
    }

    const setupBtn = container.querySelector('#go-to-academic-setup');
    if (setupBtn) {
      setupBtn.addEventListener('click', () => {
        ctx.session.activeTab = 'director-config';
        ctx.render();
      });
    }

    container.querySelectorAll('[data-pending-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.pendingTab;
        const cfg = btn.dataset.pendingCfg;
        if (cfg && global.GoClassScheduleViews?.openConfigSection) {
          global.GoClassScheduleViews.openConfigSection(cfg);
        }
        if (tab) {
          ctx.session.activeTab = tab;
          ctx.render();
        }
      });
    });

    const dirCopyBtn = container.querySelector('#dir-copy-school-link');
    if (dirCopyBtn) {
      dirCopyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(schoolDirectUrl);
          ctx.toast('Enlace copiado al portapapeles.');
        } catch (_) {
          ctx.openModal(`
            <h3 style="margin-top:0;">Enlace de acceso del colegio</h3>
            <p style="font-size:0.86rem;color:var(--text-muted);">Copia este enlace y compártelo con tus docentes y estudiantes:</p>
            <input id="dir-fallback-link-inp" class="input" value="${esc(schoolDirectUrl)}" readonly />
            <div style="display:flex;justify-content:flex-end;margin-top:0.85rem;">
              <button type="button" class="btn btn-primary btn-sm" data-close-modal>Cerrar</button>
            </div>
          `, (modal) => {
            const inp = modal.querySelector('#dir-fallback-link-inp');
            if (inp) { inp.focus(); inp.select(); }
          });
        }
      });
    }

    const dirNativeShareBtn = container.querySelector('#dir-native-share-link');
    if (dirNativeShareBtn && navigator.share) {
      dirNativeShareBtn.addEventListener('click', async () => {
        try {
          await navigator.share({
            title: `${schoolShareName} · GO CLASS`,
            text: `Ingresa a ${schoolShareName} en GO CLASS`,
            url: schoolDirectUrl
          });
        } catch (_) {}
      });
    }

    const annualBtn = container.querySelector('#open-annual-editor-from-dir');
    if (annualBtn) {
      annualBtn.addEventListener('click', () => {
        if (global.GoClassScheduleViews?.openConfigSection) {
          global.GoClassScheduleViews.openConfigSection('schedule');
        }
        ctx.session.activeTab = 'director-config';
        ctx.render();
      });
    }

    // Cuadro Maestro de Asistencia por Unidad
    const repUnitSel = container.querySelector('#dir-rep-unit');
    if (repUnitSel) {
      repUnitSel.addEventListener('change', () => {
        reportUnit = Number(repUnitSel.value) || 1;
        ctx.render();
      });
    }
    const repSecSel = container.querySelector('#dir-rep-sec');
    if (repSecSel) {
      repSecSel.addEventListener('change', () => {
        reportPairKey = repSecSel.value;
        ctx.render();
      });
    }
    const unitDatesForm = container.querySelector('#dir-unit-dates-form');
    if (unitDatesForm) {
      unitDatesForm.addEventListener('submit', (e) => {
        e.preventDefault();
        db.setUnitDateRange(
          reportUnit,
          container.querySelector('#dir-rep-start').value,
          container.querySelector('#dir-rep-end').value
        );
        ctx.toast(`Fechas guardadas para ${db.getUnitLabel(reportUnit)}.`);
        ctx.render();
      });
    }
    const exportAttCsv = container.querySelector('#dir-export-att-csv');
    if (exportAttCsv) {
      exportAttCsv.addEventListener('click', () => {
        const [rg, rs] = reportPairKey === '__ALL__' ? ['', ''] : reportPairKey.split('|||');
        const rep = db.getUnitAttendanceReport({ unit: reportUnit, grade: rg, section: rs });
        const header = ['Estudiante', 'Grado', 'Sección', 'Presente', 'Tarde', 'Con permiso', 'Sin permiso', '% Asistencia'];
        const lines = [header, ...rep.rows.map((r) => [
          r.student.fullName, r.student.grade, r.student.section, r.present, r.late, r.excused, r.unexcused, `${r.pct}%`
        ])];
        const csv = lines.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `asistencia-unidad-${reportUnit}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      });
    }

    container.querySelectorAll('[data-reduced]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.reduced);
        const activeDays = global.GoClassTime.getActiveSchoolDays(state.settings);
        const todayKey = global.GoClassTime.getCurrentDayKey();
        const defaultDay = activeDays.some((d) => d.key === todayKey) ? todayKey : activeDays[0].key;
        db.updateSettings({
          reducedPeriodMinutes: val === 0 ? null : val,
          reducedPeriodDay: val === 0 ? '' : (state.settings.reducedPeriodDay || defaultDay),
          ...(val === 0 ? { reducedRecessStart: '', reducedRecessEnd: '', reducedActivityName: '' } : {})
        });
        ctx.render();
        ctx.toast(val === 0 ? 'Horario normal restaurado.' : `Períodos reducidos a ${val} min para ${global.GoClassTime.getDayLabel(db.state.settings.reducedPeriodDay)}.`);
      });
    });

    const redRecForm = container.querySelector('#reduced-recess-form');
    if (redRecForm) {
      redRecForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const s = container.querySelector('#red-rec-start').value;
        const en = container.querySelector('#red-rec-end').value;
        if ((global.GoClassTime.parseHHMM(en) || 0) <= (global.GoClassTime.parseHHMM(s) || 0)) {
          return ctx.toast('La hora de fin del receso debe ser mayor a la de inicio.');
        }
        const day = container.querySelector('#red-day-select').value;
        const actName = container.querySelector('#red-activity-name').value.trim();
        db.updateSettings({
          reducedPeriodDay: day,
          reducedActivityName: actName,
          reducedRecessStart: s === state.settings.recessStartTime && en === state.settings.recessEndTime ? '' : s,
          reducedRecessEnd: s === state.settings.recessStartTime && en === state.settings.recessEndTime ? '' : en
        });
        ctx.toast(`Horario reducido actualizado para ${global.GoClassTime.getDayLabel(day)}.`);
        ctx.render();
      });
    }
    const redRecReset = container.querySelector('#red-rec-reset');
    if (redRecReset) {
      redRecReset.addEventListener('click', () => {
        db.updateSettings({ reducedRecessStart: '', reducedRecessEnd: '' });
        ctx.toast('Receso restaurado a su horario fijo.');
        ctx.render();
      });
    }

    const searchInput = container.querySelector('#dir-late-search');
    const resultsEl = container.querySelector('#dir-late-results');

    function renderLateList(query = '') {
      if (state.students.length === 0) {
        resultsEl.innerHTML = `<div class="empty-state" style="padding:0.85rem;">Aún no hay estudiantes registrados.</div>`;
        return;
      }
      const todayAttMap = db.getTodayAttendanceMap();
      const q = query.trim().toLowerCase();
      let list = [];
      let headerNote = '';

      if (!q) {
        // Sin búsqueda: mostrar hasta 4 estudiantes con tardanza/permiso hoy o recurrentes (2+ tardanzas)
        const lateCounts = new Map();
        for (const a of state.attendance) {
          if (a.status === 'late_office' || a.status === 'late_class') {
            lateCounts.set(a.studentId, (lateCounts.get(a.studentId) || 0) + 1);
          }
        }
        const recurrent = state.students
          .filter((s) => officeLateSet.has(s.id) || todayAttMap.get(s.id)?.status === 'absent_excused' || (lateCounts.get(s.id) || 0) >= 2)
          .sort((a, b) => (officeLateSet.has(b.id) ? 1 : 0) - (officeLateSet.has(a.id) ? 1 : 0) || (lateCounts.get(b.id) || 0) - (lateCounts.get(a.id) || 0))
          .slice(0, 4);

        if (recurrent.length === 0) {
          resultsEl.innerHTML = `<div style="font-size:0.8rem;color:var(--text-muted);padding:0.35rem 0.1rem;">Escribe el nombre, grado o ID de un estudiante para marcar tardanza o permiso.</div>`;
          return;
        }
        list = recurrent;
        headerNote = `<div style="font-size:0.74rem;font-weight:700;color:var(--text-muted);">Recurrentes / hoy (${recurrent.length})</div>`;
      } else {
        list = state.students
          .filter((s) => s.fullName.toLowerCase().includes(q) || s.grade.toLowerCase().includes(q) || s.id.toLowerCase().includes(q))
          .slice(0, 8);
        if (list.length === 0) {
          resultsEl.innerHTML = `<div class="empty-state" style="padding:0.85rem;">Sin coincidencias para "${esc(query)}".</div>`;
          return;
        }
      }

      resultsEl.innerHTML = headerNote + list.map((s) => {
        const isLate = officeLateSet.has(s.id);
        const isExcused = todayAttMap.get(s.id)?.status === 'absent_excused';
        const gt = db.getGradeTheme(s.grade);
        return `
          <div class="student-row ${isLate ? 'is-late-office' : 'grade-banner'}" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};">
            <div>
              <strong>${esc(s.fullName)}</strong>
              <div style="margin-top:0.2rem;">${gradePillHtml(s.grade, s.section)}</div>
            </div>
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm ${isLate ? 'btn-warning' : 'btn-primary'}" data-mark-late="${esc(s.id)}">
                ${isLate ? '✓ Tarde' : 'Tarde'}
              </button>
              <button type="button" class="btn btn-sm ${isExcused ? 'btn-primary' : ''}" data-mark-excused="${esc(s.id)}">
                ${isExcused ? '✓ Permiso' : 'Permiso'}
              </button>
            </div>
          </div>
        `;
      }).join('');

      resultsEl.querySelectorAll('[data-mark-late]').forEach((b) => {
        b.addEventListener('click', () => {
          db.setAttendanceStatus({
            studentId: b.dataset.markLate,
            status: 'late_office',
            sourceRole: 'director',
            checkType: 'daily',
            periodId: 'daily'
          });
          if (ctx.sound) ctx.sound.warning();
          ctx.toast('Sincronizado con el aula: "Tarde (En Dirección)".');
          ctx.render();
        });
      });

      resultsEl.querySelectorAll('[data-mark-excused]').forEach((b) => {
        b.addEventListener('click', () => {
          db.setAttendanceStatus({
            studentId: b.dataset.markExcused,
            status: 'absent_excused',
            sourceRole: 'director',
            checkType: 'daily',
            periodId: 'daily'
          });
          if (ctx.sound) ctx.sound.success();
          ctx.toast('Sincronizado con el aula: "Permiso".');
          ctx.render();
        });
      });
    }

    searchInput.addEventListener('input', () => renderLateList(searchInput.value));
    renderLateList();

    const dirQrBtn = container.querySelector('#dir-qr-late-btn');
    if (dirQrBtn) {
      dirQrBtn.addEventListener('click', () => {
        let stream = null;
        let scanTimer = null;
        let scanning = true;
        let currentFacing = 'environment';
        let scannedCount = 0;
        let lastCode = '';
        let lastCodeAt = 0;

        const stopCamera = () => {
          scanning = false;
          if (scanTimer) clearTimeout(scanTimer);
          if (stream) {
            stream.getTracks().forEach((tr) => tr.stop());
            stream = null;
          }
        };

        ctx.openModal(`
          <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.65rem;">
            <h3 style="margin:0;">📷 Escanear Tardanza · Dirección</h3>
            <span id="dir-qr-count-badge" class="badge badge-warning">0 registrados</span>
          </div>
          <div style="position:relative;border-radius:14px;overflow:hidden;background:#0f172a;aspect-ratio:4/3;max-height:300px;display:flex;align-items:center;justify-content:center;margin-bottom:0.65rem;">
            <video id="dir-qr-video" autoplay playsinline muted style="width:100%;height:100%;object-fit:cover;"></video>
            <div style="position:absolute;inset:14%;border:2.5px dashed rgba(245,158,11,0.9);border-radius:14px;pointer-events:none;"></div>
            <div id="dir-qr-status" style="position:absolute;bottom:0.45rem;left:0.5rem;right:0.5rem;text-align:center;font-size:0.76rem;color:#fff;background:rgba(15,23,42,0.72);padding:0.25rem 0.5rem;border-radius:8px;">Iniciando cámara…</div>
          </div>
          <div id="dir-qr-feedback" class="hidden" style="padding:0.65rem 0.85rem;border-radius:12px;margin-bottom:0.65rem;font-size:0.86rem;"></div>
          <form id="dir-qr-manual-form" style="display:flex;gap:0.4rem;margin-bottom:0.65rem;">
            <input id="dir-qr-manual-input" class="input" placeholder="O escribe / pega código QR o ID..." autocomplete="off" />
            <button type="submit" class="btn btn-sm btn-primary">Marcar tarde</button>
          </form>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
            <button type="button" id="dir-qr-flip-btn" class="btn btn-sm">🔄 Cambiar cámara</button>
            <button type="button" id="dir-qr-close-btn" class="btn btn-sm">Cerrar</button>
          </div>
        `, (modal) => {
          const videoEl = modal.querySelector('#dir-qr-video');
          const statusEl = modal.querySelector('#dir-qr-status');
          const feedbackEl = modal.querySelector('#dir-qr-feedback');
          const countBadge = modal.querySelector('#dir-qr-count-badge');
          const canvasEl = document.createElement('canvas');
          const canvasCtx = canvasEl.getContext('2d', { willReadFrequently: true });
          const nativeDetector = ('BarcodeDetector' in window) ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;

          const showFeedback = (ok, html) => {
            feedbackEl.classList.remove('hidden');
            feedbackEl.style.background = ok ? 'rgba(245,158,11,0.14)' : 'rgba(220,38,38,0.12)';
            feedbackEl.style.border = ok ? '1px solid rgba(245,158,11,0.45)' : '1px solid rgba(220,38,38,0.4)';
            feedbackEl.style.color = ok ? '#92400e' : '#b91c1c';
            feedbackEl.innerHTML = html;
          };

          const handleQrCode = (rawCode) => {
            const code = String(rawCode || '').trim();
            if (!code) return;
            const now = Date.now();
            if (code === lastCode && now - lastCodeAt < 2500) return;
            lastCode = code;
            lastCodeAt = now;

            const st = db.findStudentByQr(code);
            if (!st) {
              if (ctx.sound) ctx.sound.error();
              showFeedback(false, `<strong>Código no reconocido:</strong> ${esc(code)}`);
              return;
            }
            db.setAttendanceStatus({
              studentId: st.id,
              status: 'late_office',
              sourceRole: 'director',
              checkType: 'daily',
              periodId: 'daily'
            });
            scannedCount++;
            countBadge.textContent = `${scannedCount} registrado${scannedCount === 1 ? '' : 's'}`;
            if (ctx.sound) ctx.sound.warning();
            showFeedback(
              true,
              `<strong>✓ Tarde (En Dirección)</strong> · ${esc(st.fullName)}<div style="font-size:0.78rem;margin-top:0.15rem;">${esc(st.grade)} · Sección ${esc(st.section)}</div>`
            );
            renderLateList(searchInput.value);
          };

          async function scanFrame() {
            if (!scanning) return;
            try {
              if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
                let detectedValue = '';
                if (nativeDetector) {
                  try {
                    const codes = await nativeDetector.detect(videoEl);
                    if (codes.length > 0 && codes[0].rawValue) detectedValue = codes[0].rawValue;
                  } catch (_) {}
                }
                if (!detectedValue && typeof global.jsQR === 'function' && canvasCtx) {
                  const targetW = Math.min(640, videoEl.videoWidth);
                  const targetH = Math.round((videoEl.videoHeight / videoEl.videoWidth) * targetW);
                  if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
                    canvasEl.width = targetW;
                    canvasEl.height = targetH;
                  }
                  canvasCtx.drawImage(videoEl, 0, 0, targetW, targetH);
                  const imgData = canvasCtx.getImageData(0, 0, targetW, targetH);
                  const qrRes = global.jsQR(imgData.data, targetW, targetH, { inversionAttempts: 'attemptBoth' });
                  if (qrRes && qrRes.data) detectedValue = qrRes.data;
                }
                if (detectedValue) handleQrCode(detectedValue);
              }
            } catch (_) {}
            if (scanning) scanTimer = setTimeout(scanFrame, 140);
          }

          function startCamera(facingMode) {
            currentFacing = facingMode || 'environment';
            if (scanTimer) clearTimeout(scanTimer);
            if (stream) {
              stream.getTracks().forEach((tr) => tr.stop());
              stream = null;
            }
            videoEl.style.transform = currentFacing === 'user' ? 'scaleX(-1)' : 'none';
            statusEl.textContent = `Iniciando ${currentFacing === 'user' ? 'cámara frontal' : 'cámara trasera'}…`;
            if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
              statusEl.textContent = 'Cámara no disponible · usa el campo de código QR abajo';
              return;
            }
            navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: currentFacing } } })
              .then((s) => {
                if (!scanning) { s.getTracks().forEach((tr) => tr.stop()); return; }
                stream = s;
                videoEl.srcObject = stream;
                videoEl.play().catch(() => {});
                statusEl.textContent = 'Apunta el carné QR del estudiante que llegó tarde';
                scanFrame();
              })
              .catch(() => {
                statusEl.textContent = 'No se pudo abrir esta cámara · prueba cambiar de cámara o usa el campo abajo';
              });
          }

          modal.querySelector('#dir-qr-flip-btn').addEventListener('click', () => {
            startCamera(currentFacing === 'environment' ? 'user' : 'environment');
          });
          modal.querySelector('#dir-qr-manual-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const inp = modal.querySelector('#dir-qr-manual-input');
            handleQrCode(inp.value);
            inp.value = '';
          });
          modal.querySelector('#dir-qr-close-btn').addEventListener('click', () => {
            stopCamera();
            ctx.closeModal();
            if (scannedCount > 0) ctx.render();
          });
          startCamera('environment');
        }, { onClose: () => { stopCamera(); if (scannedCount > 0) ctx.render(); } });
      });
    }

    // Sugeridor de Coberturas
    const covDateInput = container.querySelector('#cov-date-input');
    const covDayBadge = container.querySelector('#cov-date-day-badge');
    const covSecSel = container.querySelector('#cov-sec-select');
    const covSel = container.querySelector('#cov-schedule-select');
    const covBox = container.querySelector('#cov-suggestions-box');
    const getDayKeyFromDate = (dateStr) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
      if (!m) return global.GoClassTime.getCurrentDayKey();
      const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
      return ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'][dt.getDay()] || 'lunes';
    };
    if (covDateInput && covSecSel && covSel && covBox) {
      const renderCovSuggestions = () => {
        const sc = state.schedules.find((x) => x.id === covSel.value);
        if (!sc) {
          covBox.innerHTML = '';
          return;
        }
        const suggestions = db.suggestSubstituteTeachers({
          dayOfWeek: sc.dayOfWeek || 'lunes',
          startTime: sc.startTime,
          endTime: sc.endTime,
          grade: sc.grade,
          subject: sc.subject,
          originalTeacherId: sc.teacherId,
          date: covDateInput.value
        });
        if (suggestions.length === 0) {
          covBox.innerHTML = '<div class="empty-state" style="padding:0.8rem;">No hay docentes libres en esta franja horaria.</div>';
          return;
        }
        covBox.innerHTML = suggestions.slice(0, 6).map((s, idx) => `
          <div class="student-row" style="padding:0.55rem 0.75rem;${idx === 0 ? 'border-color:var(--success);background:var(--success-soft);' : ''}">
            <div>
              <strong>${idx === 0 ? '⭐ ' : ''}${esc(s.teacher.fullName)}</strong>
              <div style="display:flex;gap:0.3rem;flex-wrap:wrap;margin-top:0.2rem;">
                ${s.reasons.map((r) => `<span class="badge badge-neutral">${esc(r)}</span>`).join('')}
              </div>
            </div>
            <button type="button" class="btn btn-sm btn-primary" data-assign-cov="${esc(s.teacher.id)}">Asignar</button>
          </div>
        `).join('');

        covBox.querySelectorAll('[data-assign-cov]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const targetDate = covDateInput.value;
            const dayVal = getDayKeyFromDate(targetDate);
            db.assignCoverage({
              date: targetDate,
              scheduleId: sc.id,
              dayOfWeek: dayVal,
              startTime: sc.startTime,
              endTime: sc.endTime,
              grade: sc.grade,
              section: sc.section,
              subject: sc.subject,
              originalTeacherId: sc.teacherId,
              coverTeacherId: btn.dataset.assignCov
            });
            ctx.toast('Suplente programado y sincronizado.');
            ctx.render();
          });
        });
      };

      const refreshCovClasses = () => {
        const dayVal = getDayKeyFromDate(covDateInput.value);
        if (covDayBadge) covDayBadge.textContent = global.GoClassTime.getDayLabel(dayVal);
        const [gVal, sVal] = (covSecSel.value || '').split('|||');
        const list = state.schedules
          .filter((sc) => !sc.isFree && (sc.dayOfWeek || 'lunes') === dayVal && sc.grade === gVal && sc.section === sVal)
          .sort((a, b) => (global.GoClassTime.parseHHMM(a.startTime) ?? 0) - (global.GoClassTime.parseHHMM(b.startTime) ?? 0));
        if (list.length === 0) {
          covSel.innerHTML = '<option value="">Sin clases en este día</option>';
          covBox.innerHTML = '';
          return;
        }
        covSel.innerHTML = list.map((sc) => {
          const tc = state.teachers.find((x) => x.id === sc.teacherId);
          return `<option value="${esc(sc.id)}">${esc(sc.startTime)}–${esc(sc.endTime)} · ${esc(sc.subject)} (${esc(tc ? tc.fullName : 'Docente')})</option>`;
        }).join('');
        renderCovSuggestions();
      };

      covDateInput.addEventListener('change', refreshCovClasses);
      covSecSel.addEventListener('change', refreshCovClasses);
      covSel.addEventListener('change', renderCovSuggestions);
      refreshCovClasses();
    }

    container.querySelectorAll('[data-del-cov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        db.deleteCoverage(btn.dataset.delCov);
        ctx.render();
      });
    });
  }

  function renderDirectorStudents(container, ctx) {
    const db = global.GoClassDB;
    const students = db.state.students;
    const known = getKnownGradeSections(db.state);

    const enriched = students.map((s) => ({
      s,
      m: db.getStudentMetrics(s.id),
      unexcused: db.getStudentUnexcusedAbsences(s.id),
      points: db.getStudentPoints(s.id)
    }));

    const filteredStudents = enriched.filter(({ m, unexcused }) => {
      if (studentDirFilter === 'plan') return m.needsImprovementPlan;
      if (studentDirFilter === 'absences') return unexcused.count > 0;
      return true;
    });

    const sortItems = (arr) => [...arr].sort((a, b) => {
      if (studentDirSort === 'att') return a.m.attendanceAvg - b.m.attendanceAvg || a.s.fullName.localeCompare(b.s.fullName, 'es');
      if (studentDirSort === 'absences') return b.unexcused.count - a.unexcused.count || a.s.fullName.localeCompare(b.s.fullName, 'es');
      if (studentDirSort === 'points') return b.points - a.points || a.s.fullName.localeCompare(b.s.fullName, 'es');
      return a.s.fullName.localeCompare(b.s.fullName, 'es');
    });

    const planTotal = enriched.filter((x) => x.m.needsImprovementPlan).length;
    const absTotal = enriched.filter((x) => x.unexcused.count > 0).length;

    container.innerHTML = `
      <!-- Directorio principal de estudiantes -->
      <section class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">🪪 Directorio de Estudiantes (${students.length})</h3>
            <span style="font-size:0.78rem;color:var(--text-muted);">Consulta fichas, carnés QR, asistencia, faltas y puntos por grado y sección.</span>
          </div>
          ${students.length > 0 ? `
            <div style="display:flex;gap:0.4rem;align-items:center;flex-wrap:wrap;">
              <input id="student-filter-input" class="input" style="width:200px;padding:0.35rem 0.65rem;font-size:0.82rem;" placeholder="🔍 Buscar alumno o ID…" />
              <select id="student-sort-select" class="select" style="width:auto;padding:0.35rem 0.6rem;font-size:0.82rem;">
                <option value="name" ${studentDirSort === 'name' ? 'selected' : ''}>Orden: A–Z</option>
                <option value="att" ${studentDirSort === 'att' ? 'selected' : ''}>Menor asistencia</option>
                <option value="absences" ${studentDirSort === 'absences' ? 'selected' : ''}>Más faltas sin permiso</option>
                <option value="points" ${studentDirSort === 'points' ? 'selected' : ''}>Más puntos ⭐</option>
              </select>
            </div>
          ` : ''}
        </div>

        ${students.length > 0 ? `
          <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-bottom:0.85rem;">
            <button type="button" class="btn btn-sm ${studentDirFilter === 'all' ? 'btn-primary' : ''}" data-st-dir-filter="all">Todos (${students.length})</button>
            <button type="button" class="btn btn-sm ${studentDirFilter === 'plan' ? 'btn-danger' : ''}" data-st-dir-filter="plan">Plan de Mejora (${planTotal})</button>
            <button type="button" class="btn btn-sm ${studentDirFilter === 'absences' ? 'btn-warning' : ''}" data-st-dir-filter="absences">Con faltas sin permiso (${absTotal})</button>
          </div>
        ` : ''}

        ${students.length === 0 ? `
          <div class="empty-state">
            <strong>0 estudiantes cargados</strong>
            <p style="margin:0.35rem 0 0;font-size:0.85rem;">Usa el bloque de Carga Masiva abajo para registrar tus grados y secciones.</p>
          </div>
        ` : filteredStudents.length === 0 ? `
          <div class="empty-state">No hay estudiantes que coincidan con este filtro.</div>
        ` : `
          <div id="students-grouped-list" style="display:flex;flex-direction:column;gap:0.7rem;">
            ${(() => {
              const groups = new Map();
              if (studentDirFilter === 'all') {
                for (const sec of db.getAllSections()) {
                  const key = `${sec.grade}|||${sec.section}`;
                  if (!groups.has(key)) groups.set(key, { key, grade: sec.grade, section: sec.section, items: [] });
                }
              }
              for (const item of filteredStudents) {
                const key = `${item.s.grade}|||${item.s.section}`;
                if (!groups.has(key)) groups.set(key, { key, grade: item.s.grade, section: item.s.section, items: [] });
                groups.get(key).items.push(item);
              }
              const list = Array.from(groups.values()).sort((a, b) => a.grade.localeCompare(b.grade, 'es') || a.section.localeCompare(b.section, 'es'));
              return list.map((grp, idx) => {
                const gt = db.getGradeTheme(grp.grade);
                const room = db.getSectionRoom(grp.grade, grp.section);
                const alertCount = grp.items.filter((x) => x.m.needsImprovementPlan).length;
                const sortedItems = sortItems(grp.items);
                return `
                  <details class="card grade-banner student-group-box" data-group-key="${esc(grp.key)}" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};padding:0.75rem 0.9rem;box-shadow:none;" ${list.length === 1 && idx === 0 ? 'open' : ''}>
                    <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;list-style:none;">
                      <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                        ${gradePillHtml(grp.grade, grp.section)}
                        <span class="badge ${grp.items.length === 0 ? 'badge-warning' : 'badge-neutral'}">${grp.items.length} alumno${grp.items.length === 1 ? '' : 's'}</span>
                        ${room ? `<span class="badge badge-neutral">📍 ${esc(room)}</span>` : ''}
                        ${alertCount ? `<span class="badge badge-danger">⚠️ ${alertCount} Plan Mejora</span>` : ''}
                      </div>
                      <span style="font-size:0.78rem;font-weight:700;color:var(--text-muted);">Ver lista ▾</span>
                    </summary>
                    <div style="margin-top:0.75rem;border-top:1px solid var(--border);padding-top:0.7rem;display:flex;flex-direction:column;gap:0.5rem;">
                      ${grp.items.length === 0 ? `
                        <div class="empty-state" style="padding:0.75rem;">
                          <div>Aún no hay estudiantes registrados en esta sección.</div>
                          <button type="button" class="btn btn-sm btn-primary" data-quick-add-sec="${esc(grp.grade)}|||${esc(grp.section)}" style="margin-top:0.45rem;">+ Agregar alumnos aquí</button>
                        </div>
                      ` : `
                        <div style="display:flex;justify-content:flex-end;gap:0.4rem;flex-wrap:wrap;">
                          <button type="button" class="btn btn-sm btn-primary" data-quick-add-sec="${esc(grp.grade)}|||${esc(grp.section)}">+ Agregar alumnos</button>
                          <button type="button" class="btn btn-sm btn-danger" data-clear-group="${esc(grp.key)}">Vaciar ${esc(grp.grade)} · ${esc(grp.section)}</button>
                        </div>
                      `}
                      ${sortedItems.map(({ s, m, unexcused, points }) => `
                        <div class="student-row student-item-row ${m.needsImprovementPlan ? 'is-improvement-alert' : ''}" data-search="${esc((s.fullName + ' ' + s.id + ' ' + s.grade + ' ' + s.section).toLowerCase())}" style="padding:0.6rem 0.75rem;">
                          <div>
                            <strong>${esc(s.fullName)}</strong>
                            <div style="display:flex;gap:0.3rem;flex-wrap:wrap;align-items:center;margin-top:0.2rem;">
                              <code style="font-size:0.72rem;color:var(--text-muted);">${esc(s.id)}</code>
                              <span class="badge ${m.attendanceAvg < 60 ? 'badge-danger' : 'badge-neutral'}">Asist: ${m.attendanceAvg}%</span>
                              ${unexcused.count > 0 ? `<span class="badge badge-danger">Sin permiso: ${unexcused.count}</span>` : ''}
                              ${points > 0 ? `<span class="badge badge-warning">⭐ ${points}</span>` : ''}
                              ${s.guardianPhone ? `<span style="font-size:0.74rem;color:var(--text-muted);">Tel: ${esc(s.guardianPhone)}</span>` : ''}
                            </div>
                          </div>
                          <div style="display:flex;gap:0.35rem;align-items:center;flex-wrap:wrap;">
                            ${m.needsImprovementPlan ? '<span class="badge badge-danger">Plan Mejora</span>' : ''}
                            <button type="button" class="btn btn-sm" data-view-qr="${esc(s.id)}">Ver QR</button>
                            <button type="button" class="btn btn-sm btn-primary" data-edit-student="${esc(s.id)}">Editar</button>
                            <button type="button" class="btn btn-sm btn-danger" data-del-student="${esc(s.id)}">Eliminar</button>
                          </div>
                        </div>
                      `).join('')}
                    </div>
                  </details>
                `;
              }).join('');
            })()}
          </div>
        `}
      </section>

      <!-- Registro / Carga Masiva (conserva estado abierto mientras agregas varias secciones) -->
      <details id="dir-add-students-det" class="card" ${(addStudentsPanelOpen === null ? students.length === 0 : addStudentsPanelOpen) ? 'open' : ''}>
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:750;list-style:none;">
          <span>➕ Cargar / Agregar Estudiantes (Registro anual)</span>
          <span class="badge badge-neutral" id="bulk-line-count">${students.length === 0 ? '0 nombres detectados' : 'Abrir ▾'}</span>
        </summary>
        <div style="margin-top:0.85rem;border-top:1px solid var(--border);padding-top:0.85rem;">
          <form id="bulk-students-form">
            <div class="grid-2">
              <div class="field">
                <label for="bulk-grade">Grado</label>
                <input id="bulk-grade" class="input" list="grade-suggestions" placeholder="ej. 4to Bachillerato" required />
                <datalist id="grade-suggestions">
                  <option value="1ro Básico"></option>
                  <option value="2do Básico"></option>
                  <option value="3ro Básico"></option>
                  <option value="4to Bachillerato"></option>
                  <option value="5to Bachillerato"></option>
                </datalist>
              </div>
              <div class="field">
                <label for="bulk-section">Sección</label>
                <input id="bulk-section" class="input" list="section-suggestions" placeholder="ej. Sección A" required />
                <datalist id="section-suggestions">
                  <option value="Sección A"></option>
                  <option value="Sección B"></option>
                  <option value="Sección C"></option>
                </datalist>
              </div>
            </div>

            <div class="field">
              <label for="bulk-names-textarea">Lista de nombres y apellidos (uno por línea)</label>
              <textarea id="bulk-names-textarea" class="textarea" rows="6" placeholder="Ana Lucía Méndez Pérez&#10;Carlos Eduardo López Gómez&#10;María Fernanda Castillo Ruiz"></textarea>
            </div>

            <button type="submit" class="btn btn-primary">Generar Fichas + Códigos QR</button>
          </form>

          ${known.grades.length > 0 ? `
            <div style="border-top:1px solid var(--border);margin-top:0.9rem;padding-top:0.8rem;">
              <div style="font-size:0.82rem;font-weight:750;margin-bottom:0.45rem;">🎨 Color por Grado</div>
              <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                ${known.grades.map((g) => {
                  const gt = db.getGradeTheme(g);
                  return `
                    <label class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};cursor:pointer;">
                      <input type="color" data-grade-color="${esc(g)}" value="${esc(gt.color)}" style="width:22px;height:22px;border:none;padding:0;background:none;cursor:pointer;" />
                      <span>${esc(g)}</span>
                    </label>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      </details>
    `;

    container.querySelectorAll('[data-st-dir-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        studentDirFilter = b.dataset.stDirFilter;
        ctx.render();
      });
    });
    container.querySelectorAll('[data-quick-add-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [g, s] = (btn.dataset.quickAddSec || '').split('|||');
        const det = container.querySelector('#dir-add-students-det');
        const gInp = container.querySelector('#bulk-grade');
        const sInp = container.querySelector('#bulk-section');
        const txt = container.querySelector('#bulk-names-textarea');
        if (det) {
          det.open = true;
          addStudentsPanelOpen = true;
        }
        if (gInp && g) gInp.value = g;
        if (sInp && s) sInp.value = s;
        if (det) det.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (txt) setTimeout(() => txt.focus(), 220);
      });
    });
    const sortSel = container.querySelector('#student-sort-select');
    if (sortSel) {
      sortSel.addEventListener('change', () => {
        studentDirSort = sortSel.value;
        ctx.render();
      });
    }

    container.querySelectorAll('[data-grade-color]').forEach((inp) => {
      inp.addEventListener('change', () => {
        db.setGradeColor(inp.dataset.gradeColor, inp.value);
        ctx.render();
        ctx.toast(`Color actualizado para ${inp.dataset.gradeColor}.`);
      });
    });

    const textarea = container.querySelector('#bulk-names-textarea');
    const countBadge = container.querySelector('#bulk-line-count');
    textarea.addEventListener('input', () => {
      const count = textarea.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).length;
      countBadge.textContent = `${count} nombre${count === 1 ? '' : 's'} detectado${count === 1 ? '' : 's'}`;
    });

    container.querySelector('#bulk-students-form').addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const created = db.bulkAddStudents(
          textarea.value,
          container.querySelector('#bulk-grade').value,
          container.querySelector('#bulk-section').value
        );
        ctx.toast(`${created.length} fichas y códigos QR generados.`);
        ctx.render();
      } catch (err) {
        ctx.toast(err.message);
      }
    });

    container.querySelectorAll('[data-view-qr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = db.state.students.find((x) => x.id === btn.dataset.viewQr);
        if (!s) return;
        ctx.openModal(`
          <div style="text-align:center;">
            <h3 style="margin-top:0;">${esc(s.fullName)}</h3>
            <div style="margin-bottom:0.5rem;">${gradePillHtml(s.grade, s.section)}</div>
            <div class="qr-box" style="border:1px solid var(--border);margin:0.5rem auto;">
              ${global.GoClassQR.renderQRCodeSVG(s.qrPayload, 190)}
            </div>
            <p style="font-size:0.78rem;color:var(--text-muted);"><code>${esc(s.qrPayload)}</code></p>
            <button type="button" class="btn btn-primary" data-close-modal>Cerrar</button>
          </div>
        `);
      });
    });

    container.querySelectorAll('[data-edit-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = db.state.students.find((x) => x.id === btn.dataset.editStudent);
        if (!s) return;
        ctx.openModal(`
          <h3 style="margin-top:0;">Editar Ficha · ${esc(s.fullName)}</h3>
          <form id="edit-student-modal-form">
            <div class="field">
              <label>Nombre completo</label>
              <input id="es-name" class="input" value="${esc(s.fullName)}" required />
            </div>
            <div class="grid-2">
              <div class="field">
                <label>Grado</label>
                <input id="es-grade" class="input" value="${esc(s.grade)}" required />
              </div>
              <div class="field">
                <label>Sección</label>
                <input id="es-section" class="input" value="${esc(s.section)}" required />
              </div>
            </div>
            <div class="grid-2">
              <div class="field">
                <label>Teléfono del encargado</label>
                <input id="es-phone" class="input" value="${esc(s.guardianPhone)}" placeholder="ej. 5555-1234" />
              </div>
              <div class="field">
                <label>Correo institucional / contacto</label>
                <input id="es-email" type="email" class="input" value="${esc(s.email)}" placeholder="nombre@colegio.edu.gt" />
              </div>
            </div>
            <div class="grid-2">
              <div class="field">
                <label>Estado de salud</label>
                <input id="es-health" class="input" value="${esc(s.healthStatus)}" />
              </div>
              <div class="field">
                <label>Promedio desempeño (0-100)</label>
                <input id="es-score" type="number" min="0" max="100" class="input" value="${esc(s.performanceScore)}" />
              </div>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;margin-top:0.8rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Guardar Ficha</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#edit-student-modal-form').addEventListener('submit', (ev) => {
            ev.preventDefault();
            db.updateStudent(s.id, {
              fullName: modal.querySelector('#es-name').value.trim(),
              grade: modal.querySelector('#es-grade').value.trim() || s.grade,
              section: modal.querySelector('#es-section').value.trim() || s.section,
              guardianPhone: modal.querySelector('#es-phone').value.trim(),
              email: modal.querySelector('#es-email').value.trim(),
              healthStatus: modal.querySelector('#es-health').value.trim() || 'Sin observaciones',
              performanceScore: Math.max(0, Math.min(100, Number(modal.querySelector('#es-score').value) || 0))
            });
            ctx.closeModal();
            ctx.render();
            ctx.toast('Ficha actualizada.');
          });
        });
      });
    });

    const addStudentsDet = container.querySelector('#dir-add-students-det');
    if (addStudentsDet) {
      addStudentsDet.addEventListener('toggle', () => {
        addStudentsPanelOpen = addStudentsDet.open;
      });
    }

    const filterInput = container.querySelector('#student-filter-input');
    if (filterInput) {
      filterInput.addEventListener('input', () => {
        const q = filterInput.value.trim().toLowerCase();
        container.querySelectorAll('.student-group-box').forEach((box) => {
          let visibleCount = 0;
          box.querySelectorAll('.student-item-row').forEach((row) => {
            const match = !q || (row.dataset.search || '').includes(q);
            row.classList.toggle('hidden', !match);
            if (match) visibleCount++;
          });
          box.classList.toggle('hidden', visibleCount === 0);
          if (q && visibleCount > 0) box.open = true;
        });
      });
    }

    container.querySelectorAll('[data-clear-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [g, s] = btn.dataset.clearGroup.split('|||');
        const count = students.filter((st) => st.grade === g && st.section === s).length;
        ctx.confirmHold({
          title: `Vaciar estudiantes de ${g} · ${s}`,
          message: `Se eliminarán ${count} estudiante(s) y sus registros de asistencia de ${g} · ${s}.`,
          holdLabel: 'Sostener para vaciar sección',
          holdMs: 1600,
          onConfirm: () => {
            const removed = db.deleteStudentsBySection(g, s);
            ctx.toast(`${removed} estudiante(s) eliminados de ${g} · ${s}.`);
            ctx.render();
          }
        });
      });
    });

    container.querySelectorAll('[data-del-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = db.state.students.find((x) => x.id === btn.dataset.delStudent);
        if (!s) return;
        ctx.confirmHold({
          title: `Eliminar estudiante "${s.fullName}"`,
          message: `Se eliminará la ficha, el código QR y el historial de asistencia de ${s.fullName} (${s.grade} · ${s.section}).`,
          holdLabel: 'Sostener para eliminar estudiante',
          onConfirm: () => {
            db.deleteStudent(s.id);
            ctx.toast(`Estudiante "${s.fullName}" eliminado.`);
            ctx.render();
          }
        });
      });
    });
  }

  function renderDirectorTeachers(container, ctx) {
    global.GoClassScheduleViews.renderScheduleModule(container, ctx);
  }

  global.GoClassDirectorViews = {
    renderDirectorOverview,
    renderDirectorStudents,
    renderDirectorTeachers
  };
})(window);
