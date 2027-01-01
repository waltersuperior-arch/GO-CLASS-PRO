(function (global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let selectedStudentId = '';
  let selectedScheduleDay = '';
  let showFullWeek = true;
  let studentWeekToggledByUser = false;
  let studentTab = 'horario'; // 'horario' | 'tareas' | 'carne'
  let lastTutorReply = null;

  function renderStudentView(container, ctx) {
    const db = global.GoClassDB;
    const state = db.state;
    const isVeyon = Boolean(ctx.session.veyon);
    const lockedGrade = (ctx.session.lockedGrade || '').trim();
    const lockedSection = (ctx.session.lockedSection || '').trim();
    const allStudents = state.students || [];
    const scopedStudents = (lockedGrade || lockedSection)
      ? allStudents.filter((s) =>
          (!lockedGrade || s.grade.toLowerCase() === lockedGrade.toLowerCase()) &&
          (!lockedSection || s.section.toLowerCase() === lockedSection.toLowerCase())
        )
      : allStudents;
    // Abrir automáticamente el Asistente Guiado en la primera entrada del Estudiante (por usuario/dispositivo)
    const stWizDone = global.GoClassWizard?.isWizardDone ? global.GoClassWizard.isWizardDone('student', ctx) : Boolean(state.settings?.studentWizardDismissed);
    if (!stWizDone && ctx.session.role === 'student' && !global.__goClassTourActive && global.GoClassWizard?.openStudentWizard) {
      setTimeout(() => {
        const stillPending = global.GoClassWizard?.isWizardDone ? !global.GoClassWizard.isWizardDone('student', ctx) : !db.state.settings?.studentWizardDismissed;
        if (stillPending && !global.__goClassTourActive && document.getElementById('modal-root')?.classList.contains('hidden')) {
          global.GoClassWizard.openStudentWizard(ctx, { allowClose: false });
        }
      }, 180);
    }
    const students = scopedStudents.length ? scopedStudents : allStudents;

    const isPrivilegedStudentPreview = ctx.session.role === 'admin' || ctx.session.role === 'director';
    const hasLinkedStudent = Boolean(ctx.session.userId && allStudents.some((s) => s.id === ctx.session.userId));
    const canSwitchStudents = !isVeyon && isPrivilegedStudentPreview;
    if (hasLinkedStudent) {
      selectedStudentId = ctx.session.userId;
    } else if (isPrivilegedStudentPreview) {
      if (!selectedStudentId || !students.some((s) => s.id === selectedStudentId)) {
        selectedStudentId = students[0]?.id || '';
      }
    } else {
      selectedStudentId = '';
    }

    const student = students.find((s) => s.id === selectedStudentId) || null;
    if (isVeyon && studentTab === 'carne') studentTab = 'horario';

    if (!student) {
      const scn = (name, size = 104) => (global.GoClassIcons?.scene ? global.GoClassIcons.scene(name, size) : '');
      const hasAnyStudents = students.length > 0;
      container.innerHTML = `
        <div class="card">
          <div class="empty-state">
            ${scn('empty-schedule', 104)}
            <h3 style="margin-top:0;">${hasAnyStudents ? 'Tu cuenta aún no está vinculada' : 'Aún no hay estudiantes registrados'}</h3>
            <p>${hasAnyStudents ? 'Vincula tu ficha para ver tu horario, tus tareas y tu carné QR.' : 'Cuando Dirección registre a los estudiantes, aquí verás tu carné QR, tu horario y tus tareas.'}</p>
            ${hasAnyStudents && ctx.session.role === 'student' ? `<button type="button" id="open-student-link-btn" class="btn btn-primary" style="margin-top:0.65rem;">Vincular mi perfil</button>` : ''}
          </div>
        </div>
      `;
      const linkBtn = container.querySelector('#open-student-link-btn');
      if (linkBtn) {
        linkBtn.addEventListener('click', () => global.GoClassWizard?.openStudentWizard?.(ctx));
      }
      return;
    }

    const t = global.GoClassTime;
    const activeDays = t.getActiveSchoolDays(state.settings);
    const todayKeyInit = t.getCurrentDayKey();
    const reducedMin = Number(state.settings?.reducedPeriodMinutes) || 0;
    const reducedDayKey = state.settings?.reducedPeriodDay || todayKeyInit;
    if (reducedMin > 0 && reducedDayKey === todayKeyInit && !studentWeekToggledByUser && activeDays.some((d) => d.key === todayKeyInit)) {
      showFullWeek = false;
      selectedScheduleDay = todayKeyInit;
    }
    if (!selectedScheduleDay || !activeDays.some((d) => d.key === selectedScheduleDay)) {
      selectedScheduleDay = activeDays.some((d) => d.key === todayKeyInit) ? todayKeyInit : activeDays[0].key;
    }

    const metrics = db.getStudentMetrics(student.id);
    const unexcused = db.getStudentUnexcusedAbsences(student.id);
    const mySchedules = t.resolveEffectiveSchedule(
      state.schedules.filter(
        (sc) =>
          sc.grade === student.grade &&
          sc.section === student.section &&
          (sc.dayOfWeek || 'lunes') === selectedScheduleDay
      ),
      state.settings,
      selectedScheduleDay
    );
    const myLogs = state.logs
      .filter((l) => l.grade === student.grade && l.section === student.section && (!l.targetStudentId || l.targetStudentId === student.id))
      .sort((a, b) => {
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
    const gt = db.getGradeTheme(student.grade);
    const myRoom = db.getSectionRoom(student.grade, student.section);
    const hasRooms = (state.rooms || []).length > 0;
    const fbUrl = (state.branding.facebookPageUrl || '').trim();
    const levelLabel = metrics.streak >= 20 ? 'Leyenda' : metrics.streak >= 10 ? 'Constante' : metrics.streak >= 3 ? 'En Racha' : 'Iniciando';
    const todayIso = t.getCurrentDate().toISOString().slice(0, 10);

    const myResources = (state.resources || []).filter((r) => {
      if (r.visibleToStudents !== true || r.grade !== student.grade) return false;
      if (Array.isArray(r.targetSections) && r.targetSections.length > 0) {
        return r.targetSections.includes(student.section);
      }
      return !r.targetSection || r.targetSection === student.section;
    });
    const myAnnouncements = myResources.filter((r) => r.category === 'anuncio' || r.fileType === 'anuncio');
    const myFiles = myResources.filter((r) => r.category !== 'anuncio' && r.fileType !== 'anuncio');
    const linkifyEsc = (txt) => esc(txt).replace(/(https?:\/\/[^\s<]+)/gi, '<a href="$1" target="_blank" rel="noopener noreferrer" style="color:var(--brand-primary);font-weight:700;word-break:break-all;">$1</a>');
    const ico = (name, size = 15) => (global.GoClassIcons ? global.GoClassIcons.icon(name, size) : '');
    const scn = (name, size = 96) => (global.GoClassIcons?.scene ? global.GoClassIcons.scene(name, size) : '');
    const todayKey = t.getCurrentDayKey();
    const nowMin = t.getMinutesOfDay();
    const upcomingCovs = db.getUpcomingCoverages({ grade: student.grade, section: student.section, daysAhead: 7 });
    const nowLocal = t.getCurrentDate();
    const pad2 = (n) => String(n).padStart(2, '0');
    const todayLocalStr = `${nowLocal.getFullYear()}-${pad2(nowLocal.getMonth() + 1)}-${pad2(nowLocal.getDate())}`;
    const tmrLocal = new Date(nowLocal.getFullYear(), nowLocal.getMonth(), nowLocal.getDate() + 1);
    const tomorrowLocalStr = `${tmrLocal.getFullYear()}-${pad2(tmrLocal.getMonth() + 1)}-${pad2(tmrLocal.getDate())}`;
    const formatCovDateLabel = (ds) => {
      if (ds === todayLocalStr) return 'Hoy';
      if (ds === tomorrowLocalStr) return 'Mañana';
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ds || ''));
      if (!m) return ds;
      const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
      const dk = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'][dt.getDay()];
      return `${t.getDayLabel(dk)} ${m[3]}/${m[2]}`;
    };
    const changesBannerHtml = (reducedMin > 0 || upcomingCovs.length > 0) ? `
      <div class="alert-banner alert-warning" style="margin-bottom:0.85rem;font-size:0.82rem;align-items:flex-start;">
        <span style="margin-top:0.1rem;">${ico('alert', 16)}</span>
        <div style="display:flex;flex-direction:column;gap:0.35rem;flex:1;">
          <strong>Cambios en tu horario</strong>
          ${reducedMin > 0 ? `
            <div>⏱️ <strong>Horario reducido (${esc(t.getDayLabel(reducedDayKey))}):</strong> períodos de ${reducedMin} min${state.settings.reducedActivityName ? ` · ${esc(state.settings.reducedActivityName)}` : ''}.</div>
            ${showFullWeek ? `<button type="button" id="st-open-reduced-day" class="btn btn-sm" style="margin-top:0.25rem;align-self:flex-start;">Ver horario de ${esc(t.getDayLabel(reducedDayKey))} (${reducedMin} min)</button>` : ''}
          ` : ''}
          ${upcomingCovs.map((cv) => {
            const covT = state.teachers.find((x) => x.id === cv.coverTeacherId);
            return `<div>🔄 <strong>${esc(formatCovDateLabel(cv.date))} (${esc(cv.startTime)}–${esc(cv.endTime)}) · ${esc(cv.subject)}:</strong> cubrirá <strong>${esc(covT ? covT.fullName : 'otro docente')}</strong>. Toma en cuenta los recursos a utilizar con este docente.</div>`;
          }).join('')}
        </div>
      </div>
    ` : '';
    const hasGemini = Boolean((db.meta.geminiApiKey || '').trim());
    const studentNotices = db.getActiveNoticesFor('student', student.grade);
    const unreadStudentNotices = studentNotices.filter((n) => !Array.isArray(n.ackBy) || !n.ackBy.includes(student.id)).length;
    const noticeMeta = {
      general: { icon: ico('megaphone', 13), label: 'General' },
      urgente: { icon: ico('alert', 13), label: 'Urgente' },
      evento: { icon: ico('sparkles', 13), label: 'Evento' },
      horario: { icon: ico('clock', 13), label: 'Horario' }
    };
    const noticesHtml = studentNotices.length > 0 ? `
      <div class="notice-board-wrap">
        <div class="notice-board-head">
          <span style="font-size:0.86rem;font-weight:800;display:inline-flex;align-items:center;gap:0.35rem;">${ico('megaphone', 16)} Avisos ${unreadStudentNotices > 0 ? `<span class="badge badge-primary">${unreadStudentNotices} nuevo${unreadStudentNotices === 1 ? '' : 's'}</span>` : '<span class="badge badge-success">Al día</span>'}</span>
        </div>
        <div class="notice-strip">
          ${studentNotices.map((n) => {
            const nm = noticeMeta[n.category] || noticeMeta.general;
            const acked = Array.isArray(n.ackBy) && n.ackBy.includes(student.id);
            return `
              <article class="notice-card is-${esc(n.category || 'general')} ${acked ? 'is-acked' : ''}">
                <div>
                  <div class="notice-top">
                    <span class="notice-pill">${nm.icon} ${nm.label}</span>
                    ${n.pinned ? `<span style="color:var(--text-muted);" title="Fijado">${ico('pin', 13)}</span>` : ''}
                  </div>
                  <h4 class="notice-title" style="margin-top:0.4rem;">${esc(n.title)}</h4>
                  ${n.message ? `<p class="notice-body" style="margin-top:0.22rem;">${esc(n.message)}</p>` : ''}
                </div>
                <div class="notice-footer">
                  <span>${esc(n.createdBy || 'Dirección')}</span>
                  <button type="button" class="notice-ack-btn ${acked ? 'is-done' : ''}" data-st-ack-notice="${esc(n.id)}" ${acked ? 'disabled' : ''}>${acked ? '✓ Visto' : '✓ Enterado'}</button>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </div>
    ` : '';
    let studentTabHtml = '';

    if (studentTab === 'horario') {
      studentTabHtml = `
          ${changesBannerHtml}

          ${!isVeyon ? `
          <div class="grid-3 kpi-strip">
            <div class="card kpi-card" style="--kpi-accent:#f97316;">
              <div class="kpi-top">
                <span class="stat-label">${levelLabel}</span>
                <span class="kpi-dot" style="background:rgba(249,115,22,0.14);color:#ea580c;">${ico('flame', 14)}</span>
              </div>
              <div class="stat-value">${metrics.streak}d</div>
            </div>
            <div class="card kpi-card" style="--kpi-accent:#eab308;">
              <div class="kpi-top">
                <span class="stat-label">Participación</span>
                <span class="kpi-dot" style="background:rgba(234,179,8,0.16);color:#ca8a04;">${ico('star', 14)}</span>
              </div>
              <div class="stat-value">${db.getStudentPoints(student.id)}</div>
            </div>
            <div class="card kpi-card" style="--kpi-accent:${metrics.attendanceAvg >= 80 ? '#16a34a' : '#dc2626'};">
              <div class="kpi-top">
                <span class="stat-label">Asistencia</span>
                <span class="kpi-dot" style="background:${metrics.attendanceAvg >= 80 ? 'rgba(22,163,74,0.14)' : 'rgba(220,38,38,0.14)'};color:${metrics.attendanceAvg >= 80 ? '#16a34a' : '#dc2626'};">${ico('check', 14)}</span>
              </div>
              <div class="stat-value">${metrics.attendanceAvg}%</div>
            </div>
          </div>

          ${unexcused.count > 0 ? `
            <div class="alert-banner alert-warning" style="margin-bottom:0.85rem;font-size:0.82rem;">
              <span>${ico('alert', 16)}</span>
              <div>Tienes <strong>${unexcused.count} falta(s) sin permiso</strong> (${esc(unexcused.dates.slice(0, 3).join(', '))}).</div>
            </div>
          ` : ''}
        ` : ''}

        <section class="card grade-banner" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};">
          <div class="card-header">
            <div>
              <h3 class="card-title">
                ${showFullWeek ? 'Horario Semanal' : `Horario de ${esc(t.getDayLabel(selectedScheduleDay))}`} · ${esc(student.grade)} · ${esc(student.section)}
                ${!showFullWeek && t.isReducedActiveForDay(state.settings, selectedScheduleDay) ? `<span class="badge badge-warning" style="margin-left:0.35rem;">⏱️ ${reducedMin} min</span>` : ''}
              </h3>
              ${myRoom ? `<span style="font-size:0.78rem;color:var(--text-muted);">📍 ${esc(myRoom)}</span>` : ''}
            </div>
            <div style="display:flex;gap:0.35rem;align-items:center;flex-wrap:wrap;">
              <button type="button" id="student-week-toggle" class="btn btn-sm">${showFullWeek ? 'Solo hoy' : 'Semana'}</button>
              <button type="button" id="student-print-schedule" class="btn btn-sm">${ico('printer', 14)} Imprimir</button>
              <button type="button" id="student-csv-schedule" class="btn btn-sm">${ico('download', 14)} Excel</button>
            </div>
          </div>
          ${!showFullWeek ? `
            <div style="display:flex;gap:0.3rem;flex-wrap:wrap;margin-bottom:0.75rem;">
              ${activeDays.map((d) => `<button type="button" class="btn btn-sm ${selectedScheduleDay === d.key ? 'btn-primary' : ''}" data-student-day="${d.key}">${esc(d.label.slice(0, 3))}</button>`).join('')}
            </div>
            ${mySchedules.length === 0 ? `
              <div class="empty-state">Sin clases para ${esc(t.getDayLabel(selectedScheduleDay))}.</div>
            ` : `
              <div style="display:flex;flex-direction:column;gap:0.5rem;">
                ${(() => {
                  const dayReduced = t.isReducedActiveForDay(state.settings, selectedScheduleDay);
                  const recStart = (dayReduced && state.settings.reducedRecessStart) || state.settings.recessStartTime;
                  const recEnd = (dayReduced && state.settings.reducedRecessEnd) || state.settings.recessEndTime;
                  const recStartMin = t.parseHHMM(recStart);
                  const recEndMin = t.parseHHMM(recEnd);
                  const items = mySchedules.map((sc) => ({ kind: 'class', sortMin: sc.effectiveStartMin, sc }));
                  if (recStart && recEnd && recStartMin !== null && recEndMin !== null && recEndMin > recStartMin) {
                    items.push({ kind: 'recess', sortMin: recStartMin, start: recStart, end: recEnd });
                  }
                  if (dayReduced) {
                    const lastClassEndMin = mySchedules.reduce((mx, sc) => Math.max(mx, sc.effectiveEndMin || 0), 0);
                    const schoolEndMin = t.parseHHMM(state.settings.schoolEndTime);
                    if (lastClassEndMin > 0 && schoolEndMin !== null && schoolEndMin > lastClassEndMin) {
                      items.push({
                        kind: 'activity',
                        sortMin: lastClassEndMin,
                        start: t.formatMinutes(lastClassEndMin),
                        end: state.settings.schoolEndTime,
                        title: state.settings.reducedActivityName || 'Período libre'
                      });
                    }
                  }
                  items.sort((a, b) => a.sortMin - b.sortMin);
                  return items.map((item) => {
                    if (item.kind === 'recess') {
                      return `<div class="schedule-block is-free"><div class="schedule-block-time"><span>${esc(item.start)} – ${esc(item.end)}</span></div><div class="schedule-block-title">☕ Recreo</div></div>`;
                    }
                    if (item.kind === 'activity') {
                      return `<div class="schedule-block is-free"><div class="schedule-block-time"><span>${esc(item.start)} – ${esc(item.end)}</span><span class="badge badge-warning" style="padding:0.1rem 0.45rem;font-size:0.66rem;">Horario reducido</span></div><div class="schedule-block-title">${esc(item.title)}</div></div>`;
                    }
                    const sc = item.sc;
                    const tc = state.teachers.find((x) => x.id === sc.teacherId);
                    const activeCov = upcomingCovs.find((cv) => cv.scheduleId === sc.id && cv.dayOfWeek === selectedScheduleDay) || null;
                    const covTc = activeCov ? state.teachers.find((x) => x.id === activeCov.coverTeacherId) : null;
                    const subColor = db.getSubjectColor(sc.subject);
                    const blockRoom = db.getResolvedRoom(student.grade, student.section, sc.subject, sc.room);
                    if (sc.isFree) {
                      return `<div class="schedule-block is-free"><div class="schedule-block-time"><span>${esc(sc.effectiveStart)} – ${esc(sc.effectiveEnd)}</span></div><div class="schedule-block-title">Libre</div></div>`;
                    }
                    const isLiveNow = selectedScheduleDay === todayKey && nowMin >= sc.effectiveStartMin && nowMin < sc.effectiveEndMin;
                    return `<div class="schedule-block" style="--block-color:${subColor};${isLiveNow ? 'box-shadow:0 0 0 2px ' + subColor + ';' : ''}">
                      <div class="schedule-block-time">
                        <span>${esc(sc.effectiveStart)} – ${esc(sc.effectiveEnd)}</span>
                        <span style="display:inline-flex;gap:0.25rem;align-items:center;">
                          ${isLiveNow ? '<span class="badge badge-success" style="padding:0.1rem 0.45rem;font-size:0.66rem;">En curso</span>' : ''}
                          ${activeCov ? `<span class="badge badge-warning" style="padding:0.1rem 0.45rem;font-size:0.66rem;">Cambio de docente · ${esc(formatCovDateLabel(activeCov.date))}</span>` : ''}
                          ${sc.isDoublePeriod ? '<span class="badge badge-warning" style="padding:0.1rem 0.4rem;font-size:0.66rem;">Doble</span>' : ''}
                        </span>
                      </div>
                      <div class="schedule-block-title" style="color:${subColor};">${esc(sc.subject)}</div>
                      ${activeCov ? `
                        <div class="schedule-block-teacher">Cubre: <strong>${esc(covTc ? covTc.fullName : 'Docente suplente')}</strong>${tc ? ` (en lugar de ${esc(tc.fullName)})` : ''}${blockRoom ? ` · ${esc(blockRoom)}` : ''}</div>
                        <div style="font-size:0.74rem;color:var(--text-muted);margin-top:0.15rem;">Toma en cuenta los recursos a utilizar con este docente.</div>
                      ` : `
                        <div class="schedule-block-teacher">${esc(tc ? tc.fullName : 'Docente')}${blockRoom ? ` · ${esc(blockRoom)}` : ''}</div>
                      `}
                    </div>`;
                  }).join('');
                })()}
              </div>
            `}
          ` : (global.GoClassScheduleViews?.renderSectionWeekGrid ? global.GoClassScheduleViews.renderSectionWeekGrid(db, student.grade, student.section, { readOnly: true }) : '')}
        </section>
      `;
    } else if (studentTab === 'tareas') {
      studentTabHtml = `
        <section class="card" style="margin-bottom:0.9rem;">
          <div class="card-header">
            <h3 class="card-title">Mis Tareas y Entregas</h3>
            <span class="badge badge-neutral">${myLogs.length}</span>
          </div>
          ${myLogs.length === 0 ? `
            <div class="empty-state">${scn('empty-tasks', 88)}No tienes tareas pendientes publicadas.</div>
          ` : `
            <div class="task-timeline">
              ${myLogs.map((log) => {
                const isRecovery = log.kind === 'plan_mejora';
                const isUrgent = log.dueDate && log.dueDate <= todayIso;
                const gcalUrl = db.buildGoogleCalendarUrl({
                  title: `${log.subject}: ${log.title}`,
                  details: log.description || `Entrega escolar (${student.grade} ${student.section})`,
                  dateStr: log.dueDate || todayIso
                });
                return `<div class="task-card ${isRecovery ? 'is-recovery' : isUrgent ? 'is-urgent' : ''}" style="${!isRecovery && !isUrgent ? `border-left-color:${db.getSubjectColor(log.subject)};` : ''}">
                  <div style="min-width:0;flex:1;">
                    <div style="display:flex;gap:0.35rem;align-items:center;flex-wrap:wrap;margin-bottom:0.2rem;">
                      <strong>${isRecovery ? '🛟 ' : ''}${esc(log.title)}</strong>
                      ${log.dueDate ? `<span class="badge ${isUrgent ? 'badge-danger' : 'badge-primary'}">${esc(log.dueDate)}</span>` : ''}
                    </div>
                    <div style="font-size:0.78rem;color:var(--text-muted);">${esc(log.subject)} · ${esc(log.description || 'Sin indicaciones adicionales')}</div>
                  </div>
                  <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
                    <a href="${esc(gcalUrl)}" target="_blank" rel="noopener" class="btn btn-sm" style="min-height:28px;font-size:0.72rem;text-decoration:none;">📅 Calendar</a>
                    ${log.classroomUrl ? `<a href="${esc(log.classroomUrl)}" target="_blank" rel="noopener" class="btn btn-sm btn-primary" style="min-height:28px;font-size:0.72rem;text-decoration:none;">🎓 Classroom</a>` : ''}
                  </div>
                </div>`;
              }).join('')}
            </div>
          `}
        </section>

        ${myAnnouncements.length > 0 ? `
          <section class="card" style="margin-bottom:0.9rem;border-left:4px solid var(--brand-primary);">
            <div class="card-header">
              <h3 class="card-title">${ico('megaphone', 17)} Anuncios y Enlaces de Clase</h3>
              <span class="badge badge-primary">${myAnnouncements.length}</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:0.5rem;">
              ${myAnnouncements.map((a) => `
                <div class="student-row" style="flex-direction:column;align-items:flex-start;gap:0.35rem;">
                  <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;width:100%;justify-content:space-between;">
                    <strong>${esc(a.title)}</strong>
                    <span class="badge badge-neutral" style="font-size:0.7rem;">${esc(a.subject)}</span>
                  </div>
                  ${a.body ? `<div style="font-size:0.86rem;line-height:1.45;white-space:pre-wrap;word-break:break-word;">${linkifyEsc(a.body)}</div>` : ''}
                  ${a.externalUrl ? `<a href="${esc(a.externalUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary" style="text-decoration:none;">${ico('link', 13)} Abrir enlace ↗</a>` : ''}
                </div>
              `).join('')}
            </div>
          </section>
        ` : ''}

        <section class="card" style="margin-bottom:0.9rem;">
          <div class="card-header">
            <h3 class="card-title">${ico('folder', 17)} Formatos y Recursos de Clase</h3>
            <span class="badge badge-neutral">${myFiles.length}</span>
          </div>
          ${myFiles.length === 0 ? `
            <div class="empty-state" style="padding:0.95rem;">Cuando tu docente comparta guías, materiales o enlaces de clase, aparecerán aquí para descargar.</div>
          ` : `
            <div style="display:flex;flex-direction:column;gap:0.45rem;">
              ${myFiles.map((r) => `
                <div class="student-row">
                  <div style="min-width:0;flex:1;">
                    <strong>${esc(r.title)}</strong>
                    <div style="font-size:0.76rem;color:var(--text-muted);">${esc(r.subject)}${r.fileName ? ` · ${esc(r.fileName)}` : ''}</div>
                  </div>
                  ${r.externalUrl ? `
                    <a href="${esc(r.externalUrl)}" target="_blank" rel="noopener" class="btn btn-sm btn-primary" style="text-decoration:none;">${ico('link', 13)} Abrir</a>
                  ` : r.blobId ? `
                    <button type="button" class="btn btn-sm btn-primary" data-st-dl-res="${esc(r.id)}">${ico('download', 13)} Descargar</button>
                  ` : ''}
                </div>
              `).join('')}
            </div>
          `}
        </section>

        ${fbUrl ? `
          <section class="card">
            <div class="card-header" style="margin-bottom:0.4rem;">
              <h3 class="card-title">📣 Noticias del Instituto</h3>
              <a href="${esc(fbUrl)}" target="_blank" rel="noopener" class="btn btn-sm btn-primary" style="text-decoration:none;">Ver en Facebook ↗</a>
            </div>
            <p style="margin:0;font-size:0.82rem;color:var(--text-muted);">Publicaciones y avisos oficiales de <strong>${esc(state.branding.schoolName)}</strong>.</p>
          </section>
        ` : ''}
      `;
    } else {
      studentTabHtml = `
        <div class="grid-2">
          <section class="qr-card" style="background:linear-gradient(155deg, ${gt.color}, #0f172a);">
            <span class="badge" style="background:rgba(255,255,255,0.22);color:#fff;">
              Carné QR · ${esc(state.branding.schoolName)}${hasRooms ? ` · ${esc(db.getUnitLabel())}` : ''}
            </span>
            <div class="qr-box">${global.GoClassQR.renderQRCodeSVG(student.qrPayload, 178)}</div>
            <div>
              <h3 style="margin:0;font-size:1.2rem;">${esc(student.fullName)}</h3>
              <p style="margin:0.2rem 0 0;opacity:0.95;font-size:0.86rem;">${esc(student.grade)} · ${esc(student.section)}${myRoom ? ` · ${esc(myRoom)}` : ''}</p>
              <code style="font-size:0.75rem;opacity:0.85;">${esc(student.qrPayload)}</code>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <h3 class="card-title">${ico('bot', 18)} Tutor IA</h3>
              <span class="badge ${hasGemini ? 'badge-primary' : 'badge-neutral'}">${hasGemini ? 'Disponible' : 'Inactivo'}</span>
            </div>
            ${hasGemini ? `
              <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-bottom:0.65rem;">
                <button type="button" class="btn btn-sm" data-tutor-preset="Explícame de forma sencilla: ">Resumen rápido</button>
                <button type="button" class="btn btn-sm" data-tutor-preset="Dame un ejemplo práctico de: ">Ejemplo práctico</button>
                <button type="button" class="btn btn-sm" data-tutor-preset="Hazme 3 preguntas de repaso sobre: ">Repaso</button>
              </div>
              <form id="student-tutor-form" style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                <input id="student-tutor-topic" class="input" style="flex:1;min-width:190px;" placeholder="Escribe un tema o pregunta escolar..." required />
                <button type="submit" id="student-tutor-btn" class="btn btn-primary">Consultar</button>
              </form>
              ${lastTutorReply ? `
                <div class="alert-banner alert-info" style="margin-top:0.85rem;white-space:pre-line;flex-direction:column;">
                  <strong>${esc(lastTutorReply.source)}</strong>
                  <span>${esc(lastTutorReply.reply)}</span>
                </div>
              ` : ''}
            ` : `
              <div class="empty-state" style="padding:1.1rem;">El tutor estará disponible cuando el centro educativo active la asistencia con IA.</div>
            `}
          </section>
        </div>
      `;
    }

    container.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.65rem;flex-wrap:wrap;margin-bottom:0.8rem;">
        ${isVeyon ? `
          <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
            <span class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};">${esc(student.grade)} · ${esc(student.section)}</span>
            ${myRoom ? `<span style="font-size:0.82rem;color:var(--text-muted);">${ico('mapPin', 14)} ${esc(myRoom)}</span>` : ''}
          </div>
        ` : canSwitchStudents ? `
          <select id="student-switcher" class="select" style="width:auto;min-width:210px;font-weight:800;">
            ${students.map((s) => `<option value="${esc(s.id)}" ${s.id === student.id ? 'selected' : ''}>${esc(s.fullName)} · ${esc(s.grade)}</option>`).join('')}
          </select>
        ` : `
          <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
            <strong style="font-size:1rem;">${esc(student.fullName)}</strong>
            <span class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};">${esc(student.grade)} · ${esc(student.section)}</span>
          </div>
        `}
        <button type="button" id="student-manual-refresh" class="btn btn-sm">${ico('refresh', 14)} Actualizar</button>
      </div>

      <div class="tc-tabs tc-stat-tiles" style="grid-template-columns:repeat(${isVeyon ? 2 : 3}, minmax(0, 1fr));">
        <button type="button" class="tc-tab-btn ${studentTab === 'horario' ? 'is-active' : ''}" data-st-tab="horario">
          <span class="tc-tile-label">${ico('calendar', 13)} Horario</span>
          <span class="tc-tile-num">${state.schedules.filter((sc) => !sc.isFree && sc.grade === student.grade && sc.section === student.section && (sc.dayOfWeek || 'lunes') === todayKey).length}</span>
          <span class="tc-tile-sub">Clases hoy</span>
        </button>
        <button type="button" class="tc-tab-btn ${studentTab === 'tareas' ? 'is-active' : ''}" data-st-tab="tareas">
          <span class="tc-tile-label">${ico('book', 13)} Tareas</span>
          <span class="tc-tile-num">${myLogs.length + myResources.length}</span>
          <span class="tc-tile-sub">Y recursos</span>
        </button>
          ${changesBannerHtml}

          ${!isVeyon ? `
        <button type="button" class="tc-tab-btn ${studentTab === 'carne' ? 'is-active' : ''}" data-st-tab="carne">
          <span class="tc-tile-label">${ico('sparkles', 13)} Carné</span>
          <span class="tc-tile-num">QR</span>
          <span class="tc-tile-sub">Y tutor</span>
        </button>
        ` : ''}
      </div>

      ${noticesHtml}

      ${studentTabHtml}
    `;

    container.querySelectorAll('[data-st-ack-notice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (db.acknowledgeNotice(btn.dataset.stAckNotice, student.id)) {
          if (ctx.sound) ctx.sound.success();
          ctx.toast('Confirmación enviada.');
          ctx.render();
        }
      });
    });

    container.querySelectorAll('[data-st-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        studentTab = b.dataset.stTab;
        ctx.render();
      });
    });

    const switcher = container.querySelector('#student-switcher');
    if (switcher) {
      switcher.addEventListener('change', (e) => {
        selectedStudentId = e.target.value;
        ctx.render();
      });
    }

    container.querySelectorAll('[data-st-dl-res]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = myFiles.find((x) => x.id === btn.dataset.stDlRes);
        if (!res || !res.blobId || !global.GoClassFiles?.getBlob) {
          ctx.toast('Archivo aún no disponible. Pide a tu docente que lo vuelva a subir.');
          return;
        }
        try {
          const blob = await global.GoClassFiles.getBlob(res.blobId);
          if (!blob) {
            ctx.toast('Archivo aún no disponible. Pide a tu docente que lo vuelva a subir.');
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = res.fileName || res.title || 'recurso';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
        } catch (_) {
          ctx.toast('No se pudo descargar el archivo.');
        }
      });
    });

    const wkToggle = container.querySelector('#student-week-toggle');
    if (wkToggle) wkToggle.addEventListener('click', () => { studentWeekToggledByUser = true; showFullWeek = !showFullWeek; ctx.render(); });

    const openReducedBtn = container.querySelector('#st-open-reduced-day');
    if (openReducedBtn) {
      openReducedBtn.addEventListener('click', () => {
        studentWeekToggledByUser = true;
        showFullWeek = false;
        selectedScheduleDay = reducedDayKey;
        ctx.render();
      });
    }

    const prBtn = container.querySelector('#student-print-schedule');
    if (prBtn) prBtn.addEventListener('click', () => global.GoClassPrint.printSectionWeek(db, student.grade, student.section, student.fullName));

    const csvBtn = container.querySelector('#student-csv-schedule');
    if (csvBtn) csvBtn.addEventListener('click', () => global.GoClassPrint.downloadSectionWeekCsv(db, student.grade, student.section));

    container.querySelectorAll('[data-student-day]').forEach((btn) => {
      btn.addEventListener('click', () => { selectedScheduleDay = btn.dataset.studentDay; ctx.render(); });
    });

    container.querySelector('#student-manual-refresh').addEventListener('click', async () => {
      await db.manualRefreshStudentSync();
      ctx.toast('Datos actualizados.');
      ctx.render();
    });

    container.querySelectorAll('[data-tutor-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inp = container.querySelector('#student-tutor-topic');
        if (!inp) return;
        inp.value = btn.dataset.tutorPreset;
        inp.focus();
      });
    });

    const tutorForm = container.querySelector('#student-tutor-form');
    if (tutorForm) {
      tutorForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = container.querySelector('#student-tutor-btn');
        btn.disabled = true;
        btn.textContent = 'Pensando…';
        try {
          lastTutorReply = await global.GoClassGemini.askAcademicAssistant({
            topic: container.querySelector('#student-tutor-topic').value,
            mode: 'tutor',
            meta: db.meta,
            knownStudents: state.students
          });
          ctx.render();
        } catch (err) {
          ctx.toast(err.message);
          btn.disabled = false;
          btn.textContent = 'Consultar';
        }
      });
    }
  }

  global.GoClassStudentView = { renderStudentView };
})(window);
