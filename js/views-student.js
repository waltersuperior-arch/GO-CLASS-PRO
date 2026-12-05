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
  let studentTab = 'horario'; // 'horario' | 'tareas' | 'carne'
  let lastTutorReply = null;

  function renderStudentView(container, ctx) {
    const db = global.GoClassDB;
    const state = db.state;
    const students = state.students;

    if (!selectedStudentId || !students.some((s) => s.id === selectedStudentId)) {
      selectedStudentId = ctx.session.userId || students[0]?.id || '';
    }

    const student = students.find((s) => s.id === selectedStudentId) || null;

    if (!student) {
      container.innerHTML = `
        <details class="micro-guide" open>
          <summary>💡 Guía Rápida · Portal Estudiante <span>▾</span></summary>
          <p>Aquí consultas tu carné QR digital, tu racha de asistencia, tu horario personal y la bitácora de tareas con actualización optimizada cada 5 minutos.</p>
        </details>
        <div class="card">
          <div class="empty-state">
            <h3 style="margin-top:0;">Sin perfil estudiantil todavía (Estado en Cero)</h3>
            <p>Dirección debe cargar la lista de estudiantes para generar tu carné QR digital y habilitar tu portal.</p>
          </div>
        </div>
      `;
      return;
    }

    const t = global.GoClassTime;
    const activeDays = t.getActiveSchoolDays(state.settings);
    if (!selectedScheduleDay || !activeDays.some((d) => d.key === selectedScheduleDay)) {
      const todayKey = t.getCurrentDayKey();
      selectedScheduleDay = activeDays.some((d) => d.key === todayKey) ? todayKey : activeDays[0].key;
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
    const levelLabel = metrics.streak >= 20 ? '🏆 Leyenda' : metrics.streak >= 10 ? '🌟 Constante' : metrics.streak >= 3 ? '⚡ En Racha' : '🌱 Iniciando';
    const todayIso = t.getCurrentDate().toISOString().slice(0, 10);

    const ico = (name, size = 15) => (global.GoClassIcons ? global.GoClassIcons.icon(name, size) : '');
    let studentTabHtml = '';

    if (studentTab === 'horario') {
      studentTabHtml = `
        <div class="grid-3" style="margin-bottom:0.85rem;">
          <div class="card" style="padding:0.75rem 0.9rem;">
            <div class="stat-label">Racha · ${levelLabel}</div>
            <div class="stat-value">🔥 ${metrics.streak}d</div>
          </div>
          <div class="card" style="padding:0.75rem 0.9rem;">
            <div class="stat-label">Participación</div>
            <div class="stat-value">⭐ ${db.getStudentPoints(student.id)}</div>
          </div>
          <div class="card" style="padding:0.75rem 0.9rem;">
            <div class="stat-label">Asistencia</div>
            <div class="stat-value">${metrics.attendanceAvg}%</div>
          </div>
        </div>

        ${unexcused.count > 0 ? `
          <div class="alert-banner alert-warning" style="margin-bottom:0.85rem;font-size:0.82rem;">
            <span>📌</span>
            <div>Tienes <strong>${unexcused.count} falta(s) sin permiso</strong> (${esc(unexcused.dates.slice(0, 3).join(', '))}).</div>
          </div>
        ` : ''}

        <section class="card grade-banner" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};">
          <div class="card-header">
            <div>
              <h3 class="card-title">Horario Semanal · ${esc(student.grade)} · ${esc(student.section)}</h3>
              ${myRoom ? `<span style="font-size:0.78rem;color:var(--text-muted);">📍 ${esc(myRoom)}</span>` : ''}
            </div>
            <div style="display:flex;gap:0.35rem;align-items:center;flex-wrap:wrap;">
              <button type="button" id="student-week-toggle" class="btn btn-sm">${showFullWeek ? 'Solo hoy' : 'Semana'}</button>
              <button type="button" id="student-print-schedule" class="btn btn-sm">🖨️ Imprimir</button>
              <button type="button" id="student-csv-schedule" class="btn btn-sm">⬇️ Excel</button>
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
                ${mySchedules.map((sc) => {
                  const tc = state.teachers.find((x) => x.id === sc.teacherId);
                  const subColor = db.getSubjectColor(sc.subject);
                  const blockRoom = db.getResolvedRoom(student.grade, student.section, sc.subject, sc.room);
                  if (sc.isFree) {
                    return `<div class="schedule-block is-free"><div class="schedule-block-time"><span>${esc(sc.effectiveStart)} – ${esc(sc.effectiveEnd)}</span></div><div class="schedule-block-title">Libre</div></div>`;
                  }
                  return `<div class="schedule-block" style="--block-color:${subColor};">
                    <div class="schedule-block-time"><span>${esc(sc.effectiveStart)} – ${esc(sc.effectiveEnd)}</span>${sc.isDoublePeriod ? '<span class="badge badge-warning" style="padding:0.1rem 0.4rem;font-size:0.66rem;">Doble</span>' : ''}</div>
                    <div class="schedule-block-title" style="color:${subColor};">${esc(sc.subject)}</div>
                    <div class="schedule-block-teacher">${esc(tc ? tc.fullName : 'Docente')}${blockRoom ? ` · ${esc(blockRoom)}` : ''}</div>
                  </div>`;
                }).join('')}
              </div>
            `}
          ` : (global.GoClassScheduleViews?.renderSectionWeekGrid ? global.GoClassScheduleViews.renderSectionWeekGrid(db, student.grade, student.section) : '')}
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
            <div class="empty-state">No tienes tareas pendientes publicadas.</div>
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
              <h3 class="card-title">🤖 Tutor IA (Gemini)</h3>
              <span class="badge badge-primary">Privacidad ON</span>
            </div>
            <form id="student-tutor-form" style="display:flex;gap:0.5rem;flex-wrap:wrap;">
              <input id="student-tutor-topic" class="input" style="flex:1;min-width:190px;" placeholder="Pregunta sobre un tema escolar..." required />
              <button type="submit" id="student-tutor-btn" class="btn btn-primary">Consultar</button>
            </form>
            ${lastTutorReply ? `
              <div class="alert-banner alert-info" style="margin-top:0.85rem;white-space:pre-line;flex-direction:column;">
                <strong>${esc(lastTutorReply.source)}</strong>
                <span>${esc(lastTutorReply.reply)}</span>
              </div>
            ` : ''}
          </section>
        </div>
      `;
    }

    container.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.65rem;flex-wrap:wrap;margin-bottom:0.8rem;">
        <select id="student-switcher" class="select" style="width:auto;min-width:210px;font-weight:800;">
          ${students.map((s) => `<option value="${esc(s.id)}" ${s.id === student.id ? 'selected' : ''}>${esc(s.fullName)} · ${esc(s.grade)}</option>`).join('')}
        </select>
        <button type="button" id="student-manual-refresh" class="btn btn-sm">↻ Actualizar</button>
      </div>

      <div class="tc-tabs" style="grid-template-columns:repeat(3,1fr);">
        <button type="button" class="tc-tab-btn ${studentTab === 'horario' ? 'is-active' : ''}" data-st-tab="horario">${ico('calendar', 15)} Horario</button>
        <button type="button" class="tc-tab-btn ${studentTab === 'tareas' ? 'is-active' : ''}" data-st-tab="tareas">${ico('book', 15)} Tareas ${myLogs.length ? `<span class="badge badge-primary" style="font-size:0.66rem;padding:0 0.35rem;">${myLogs.length}</span>` : ''}</button>
        <button type="button" class="tc-tab-btn ${studentTab === 'carne' ? 'is-active' : ''}" data-st-tab="carne">${ico('sparkles', 15)} Carné y Tutor</button>
      </div>

      ${studentTabHtml}
    `;

    container.querySelectorAll('[data-st-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        studentTab = b.dataset.stTab;
        ctx.render();
      });
    });

    container.querySelector('#student-switcher').addEventListener('change', (e) => {
      selectedStudentId = e.target.value;
      ctx.render();
    });

    const wkToggle = container.querySelector('#student-week-toggle');
    if (wkToggle) wkToggle.addEventListener('click', () => { showFullWeek = !showFullWeek; ctx.render(); });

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
