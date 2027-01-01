(function (global) {
  'use strict';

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

  function formatCountdown(mins) {
    const total = Math.max(0, Math.round(Number(mins) || 0));
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }

  const TEACHER_PREF_KEY = 'goclass_active_teacher_v06';
  let selectedTeacherId = '';
  let teacherScreen = 'home'; // 'home' | 'class' | 'schedule'
  let teacherTab = 'clase'; // 'clase' | 'lista' | 'cuadros' | 'tareas'
  let selectedSectionKey = '';
  let selectedSubject = '';
  let lastAutoHeroKey = '';
  let lastWarnedHeroKey = '';
  let unlockAttendanceEdit = false;
  let enteredFromDayKey = '';
  let otherSectionsOpen = false;
  let activeGradebookId = '';
  let resCategory = 'contenido'; // 'contenido' | 'actividad'
  let resUnit = 0; // 0 -> activeUnit
  let resFolderId = '';
  let resDropzoneOpen = false;
  const expandedFolders = new Set();
  const roulettePickedBySection = new Map();
  let lastAiReply = null;

  function loadRememberedTeacherId() {
    try { return localStorage.getItem(TEACHER_PREF_KEY) || ''; } catch (_) { return ''; }
  }

  function saveRememberedTeacherId(id) {
    try {
      if (id) localStorage.setItem(TEACHER_PREF_KEY, id);
      else localStorage.removeItem(TEACHER_PREF_KEY);
    } catch (_) {}
  }

  function getUniqueSections(state) {
    const map = new Map();
    for (const cs of (state.classSections || [])) map.set(`${cs.grade}|||${cs.section}`, { grade: cs.grade, section: cs.section });
    for (const s of state.students) map.set(`${s.grade}|||${s.section}`, { grade: s.grade, section: s.section });
    for (const sc of state.schedules) map.set(`${sc.grade}|||${sc.section}`, { grade: sc.grade, section: sc.section });
    return Array.from(map.entries()).map(([key, val]) => ({ key, ...val }));
  }

  function getTeacherTodayBlocks(db, teacherId, dayKey) {
    const t = global.GoClassTime;
    const state = db.state;
    const todayCoverages = db.getTodayCoverages();
    const coveringIds = new Set(todayCoverages.filter((c) => c.coverTeacherId === teacherId).map((c) => c.scheduleId));
    const raw = state.schedules.filter(
      (sc) => !sc.isFree && (sc.dayOfWeek || 'lunes') === dayKey && (sc.teacherId === teacherId || coveringIds.has(sc.id))
    );
    return t.resolveEffectiveSchedule(raw, state.settings, dayKey).map((b) => {
      const coveredBy = todayCoverages.find(
        (c) => c.scheduleId === b.id && c.originalTeacherId === teacherId && c.coverTeacherId !== teacherId
      );
      return {
        ...b,
        isCoverage: coveringIds.has(b.id),
        coveredByTeacherId: coveredBy ? coveredBy.coverTeacherId : ''
      };
    });
  }

  function renderTeacherView(container, ctx) {
    const db = global.GoClassDB;
    const t = global.GoClassTime;
    const P = global.GoClassPrint;
    const state = db.state;
    const settings = state.settings;
    // Abrir automáticamente el Asistente Guiado en la primera entrada del Docente (por usuario/dispositivo)
    const tcWizDone = global.GoClassWizard?.isWizardDone ? global.GoClassWizard.isWizardDone('teacher', ctx) : Boolean(settings?.teacherWizardDismissed);
    if (!tcWizDone && ctx.session.role === 'teacher' && !global.__goClassTourActive && global.GoClassWizard?.openTeacherWizard) {
      setTimeout(() => {
        const stillPending = global.GoClassWizard?.isWizardDone ? !global.GoClassWizard.isWizardDone('teacher', ctx) : !db.state.settings?.teacherWizardDismissed;
        if (stillPending && !global.__goClassTourActive && document.getElementById('modal-root')?.classList.contains('hidden')) {
          global.GoClassWizard.openTeacherWizard(ctx, { allowClose: false });
        }
      }, 180);
    }
    const teachers = state.teachers || [];
    const sections = getUniqueSections(state);
    const todayKey = t.getCurrentDayKey();
    const nowMin = t.getMinutesOfDay();

    const hasLinkedTeacher = Boolean(ctx.session.userId && teachers.some((tc) => tc.id === ctx.session.userId));
    const canSwitchTeachers = ctx.session.role === 'admin';
    if (hasLinkedTeacher && ctx.session.role !== 'admin') {
      selectedTeacherId = ctx.session.userId;
    } else if (ctx.session.role === 'admin') {
      if (!selectedTeacherId || !teachers.some((tc) => tc.id === selectedTeacherId)) {
        const fromSession = hasLinkedTeacher ? ctx.session.userId : '';
        const fromStore = loadRememberedTeacherId();
        selectedTeacherId = fromSession || (teachers.some((tc) => tc.id === fromStore) ? fromStore : (teachers[0]?.id || ''));
      }
    } else {
      selectedTeacherId = '';
    }
    const activeTeacher = teachers.find((tc) => tc.id === selectedTeacherId) || null;
    const myTodayBlocks = activeTeacher ? getTeacherTodayBlocks(db, activeTeacher.id, todayKey) : [];

    // Período actual o próximo del docente hoy
    let heroBlock = null;
    let heroState = 'none';
    let heroCountdownMin = 0;
    let heroProgressPct = 0;
    for (const blk of myTodayBlocks) {
      if (nowMin >= blk.effectiveStartMin && nowMin < blk.effectiveEndMin) {
        heroBlock = blk;
        const total = Math.max(1, blk.effectiveEndMin - blk.effectiveStartMin);
        heroCountdownMin = blk.effectiveEndMin - nowMin;
        heroProgressPct = Math.min(100, Math.max(0, Math.round(((nowMin - blk.effectiveStartMin) / total) * 100)));
        heroState = heroCountdownMin <= 5 ? 'soon' : 'active';
        break;
      }
      if (blk.effectiveStartMin > nowMin) {
        heroBlock = blk;
        heroCountdownMin = blk.effectiveStartMin - nowMin;
        heroState = heroCountdownMin <= 10 ? 'soon' : 'upcoming';
        break;
      }
    }
    if (!heroBlock && myTodayBlocks.length > 0) heroState = 'done';

    // Roll-over automático en tiempo real
    const currentAutoHeroKey = heroBlock ? `${activeTeacher?.id || ''}|${todayKey}|${heroBlock.id}|${heroBlock.effectiveStart}` : '';
    if (currentAutoHeroKey && currentAutoHeroKey !== lastAutoHeroKey) {
      const hadPrev = Boolean(lastAutoHeroKey);
      lastAutoHeroKey = currentAutoHeroKey;
      if (teacherScreen === 'home' || !selectedSectionKey) {
        selectedSectionKey = `${heroBlock.grade}|||${heroBlock.section}`;
        selectedSubject = heroBlock.subject;
        unlockAttendanceEdit = false;
      }
      if (hadPrev && ctx.sound) ctx.sound.warning();
    }
    if (heroBlock && heroState === 'soon' && lastWarnedHeroKey !== `${currentAutoHeroKey}|soon`) {
      lastWarnedHeroKey = `${currentAutoHeroKey}|soon`;
      if (ctx.sound) ctx.sound.warning();
    }

    const buildTeacherWeekTableHtml = (teacher) => {
      const days = t.getActiveSchoolDays(settings);
      const slots = t.generateTimeSlots(settings);
      const dayCols = days.map((d) => {
        const raw = state.schedules.filter((sc) => !sc.isFree && sc.teacherId === teacher.id && (sc.dayOfWeek || 'lunes') === d.key);
        const eff = t.resolveEffectiveSchedule(raw, settings, d.key);
        const effById = new Map(eff.map((e) => [e.id, e]));
        return { day: d, raw, effById, cellMap: P.computeCellMap(raw, slots), isRed: t.isReducedActiveForDay(settings, d.key) };
      });
      if (!dayCols.some((c) => c.raw.length > 0)) {
        const mySubs = Array.isArray(teacher.subjects) ? teacher.subjects.filter(Boolean) : [];
        return `<div class="empty-state">
          <strong style="display:block;color:var(--text);margin-bottom:0.25rem;">Pendiente de actualizar el horario por Dirección</strong>
          <span>Cuando Dirección asigne tus períodos, aparecerán aquí.</span>
          ${mySubs.length ? `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;justify-content:center;margin-top:0.65rem;">${mySubs.map((s) => `<span class="badge badge-neutral">${esc(s)}</span>`).join('')}</div>` : ''}
        </div>`;
      }
      let out = `<div class="sg-wrap"><table class="sg-table"><thead><tr><th class="sg-time">Hora</th>${dayCols.map((c) => `<th><strong>${esc(c.day.label)}</strong>${c.isRed ? ` <span class="badge badge-warning" style="font-size:0.65rem;">${settings.reducedPeriodMinutes}m</span>` : ''}</th>`).join('')}</tr></thead><tbody>`;
      slots.forEach((sl, i) => {
        if (sl.isRecess) {
          const redCol = dayCols.find((c) => c.isRed);
          const redRecNote = (redCol && settings.reducedRecessStart && settings.reducedRecessEnd)
            ? ` <span class="badge badge-warning" style="font-size:0.66rem;margin-left:0.35rem;">${esc(redCol.day.label)}: ${esc(settings.reducedRecessStart)} – ${esc(settings.reducedRecessEnd)}</span>`
            : '';
          out += `<tr class="sg-recess"><td class="sg-time">${esc(sl.startTime)}<br><span>${esc(sl.endTime)}</span></td><td colspan="${dayCols.length}">☕ Recreo · ${esc(sl.startTime)} – ${esc(sl.endTime)}${redRecNote}</td></tr>`;
          return;
        }
        out += `<tr><td class="sg-time">${esc(sl.startTime)}<br><span>${esc(sl.endTime)}</span></td>`;
        dayCols.forEach((c) => {
          const cell = c.cellMap.map[i];
          if (cell && cell.type === 'covered') return;
          if (cell && cell.type === 'start') {
            const sc = cell.sc;
            const eff = c.effById.get(sc.id);
            const col = db.getSubjectColor(sc.subject);
            const room = db.getResolvedRoom(sc.grade, sc.section, sc.subject, sc.room);
            out += `<td rowspan="${cell.span}" style="--span:${cell.span};">
              <div class="sg-block" role="button" tabindex="0" data-enter-class="${esc(sc.grade)}|||${esc(sc.section)}" data-enter-subject="${esc(sc.subject)}" data-enter-day="${esc(c.day.key)}" title="Abrir clase para gestionar recursos, lista y tareas" style="--block-color:${col};--block-soft:${hexToRgba(col, 0.14)};cursor:pointer;">
                <div class="sg-block-title">${esc(sc.subject)}</div>
                <div class="sg-block-meta">${esc(sc.grade)} · ${esc(sc.section)}</div>
                ${room ? `<div class="sg-block-meta">📍 ${esc(room)}</div>` : ''}
                <div class="sg-block-meta">${esc(eff ? eff.effectiveStart : sc.startTime)}–${esc(eff ? eff.effectiveEnd : sc.endTime)}</div>
              </div>
            </td>`;
          } else {
            out += '<td></td>';
          }
        });
        out += '</tr>';
      });
      out += '</tbody></table></div>';
      return out;
    };

    // ==================== PANTALLA: MI HORARIO SEMANAL ====================
    if (teacherScreen === 'schedule' && activeTeacher) {
      const tblHtml = buildTeacherWeekTableHtml(activeTeacher);

      container.innerHTML = `
        <section class="card">
          <div class="card-header">
            <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
              <button type="button" id="tc-back-home" class="btn btn-sm btn-primary">← Volver a Inicio</button>
              <h3 class="card-title">🗓️ Mi Horario Semanal · ${esc(activeTeacher.fullName)}</h3>
            </div>
            <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
              <button type="button" id="tc-print-week" class="btn btn-sm btn-primary">🖨️ Imprimir Carta</button>
              <button type="button" id="tc-csv-week" class="btn btn-sm">⬇️ Excel</button>
            </div>
          </div>
          <p style="margin:0 0 0.65rem;font-size:0.82rem;color:var(--text-muted);">Toca cualquier período para abrir la clase y agregar archivos, tareas o pasar asistencia.</p>
          ${tblHtml}
        </section>
      `;

      container.querySelector('#tc-back-home').addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        teacherScreen = 'home';
        ctx.render();
      });
      container.querySelector('#tc-print-week').addEventListener('click', () => P.printTeacherWeek(db, activeTeacher.id));
      container.querySelector('#tc-csv-week').addEventListener('click', () => P.downloadTeacherWeekCsv(db, activeTeacher.id));
      container.querySelectorAll('[data-enter-class]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (ctx.sound) ctx.sound.tap();
          selectedSectionKey = btn.dataset.enterClass;
          selectedSubject = btn.dataset.enterSubject || '';
          enteredFromDayKey = btn.dataset.enterDay || '';
          unlockAttendanceEdit = false;
          teacherTab = 'clase';
          teacherScreen = 'class';
          ctx.render();
        });
      });
      return;
    }

    // ==================== PANTALLA 1: HOY (ESTILO APP STORE + LIQUID GLASS) ====================
    if (teacherScreen === 'home') {
      const ico = (name, size = 16) => (global.GoClassIcons ? global.GoClassIcons.icon(name, size) : '');
      const subIco = (name, size = 20) => (global.GoClassIcons?.subjectIcon ? global.GoClassIcons.subjectIcon(name, size) : '');
      const heroColor = heroBlock ? db.getSubjectColor(heroBlock.subject) : 'var(--brand-primary)';
      const todayReduced = t.isReducedActiveForDay(settings, todayKey);
      const todayActivitySlot = todayReduced ? t.getDisplayTimeSlots(settings, todayKey).find((sl) => sl.isActivityRow) : null;
      const heroRoom = heroBlock ? db.getResolvedRoom(heroBlock.grade, heroBlock.section, heroBlock.subject, heroBlock.room) : '';
      const teacherNotices = activeTeacher ? db.getActiveNoticesFor('teacher') : [];
      const unreadNotices = activeTeacher
        ? teacherNotices.filter((n) => !Array.isArray(n.ackBy) || !n.ackBy.includes(activeTeacher.id)).length
        : 0;
      const noticeMeta = {
        general: { icon: ico('megaphone', 13), label: 'General' },
        urgente: { icon: ico('alert', 13), label: 'Urgente' },
        evento: { icon: ico('sparkles', 13), label: 'Evento' },
        horario: { icon: ico('clock', 13), label: 'Horario' }
      };

      container.innerHTML = `
        <div class="tc-home-header" style="display:flex;align-items:center;justify-content:space-between;gap:0.65rem;flex-wrap:wrap;margin-bottom:0.75rem;">
          <div>
            <div class="ios-kicker"><span class="live-dot"></span> ${esc(t.getDayLabel(todayKey))} · ${esc(t.formatMinutes(nowMin))}${todayReduced ? ` · Reducido ${settings.reducedPeriodMinutes}m` : ''}</div>
            <div style="display:flex;align-items:center;gap:0.5rem;margin-top:0.2rem;flex-wrap:wrap;">
              ${teachers.length ? (canSwitchTeachers ? `
                <select id="teacher-identity-select" class="select" style="width:auto;min-width:190px;font-weight:800;font-size:1.05rem;border:none;background:transparent;padding:0.1rem 1.4rem 0.1rem 0;">
                  ${teachers.map((tc) => `<option value="${esc(tc.id)}" ${tc.id === selectedTeacherId ? 'selected' : ''}>${esc(tc.fullName)}</option>`).join('')}
                </select>
              ` : `<div style="font-weight:800;font-size:1.08rem;">${esc(activeTeacher ? activeTeacher.fullName : '')}</div>`) : '<span class="badge badge-warning">Sin docentes registrados</span>'}
            </div>
          </div>
        </div>

        ${activeTeacher ? `
          ${teacherNotices.length > 0 ? `
            <div class="notice-board-wrap">
              <div class="notice-board-head">
                <span style="font-size:0.86rem;font-weight:800;display:inline-flex;align-items:center;gap:0.35rem;">${ico('megaphone', 16)} Tablón de Avisos ${unreadNotices > 0 ? `<span class="badge badge-primary">${unreadNotices} nuevo${unreadNotices === 1 ? '' : 's'}</span>` : '<span class="badge badge-success">Al día</span>'}</span>
              </div>
              <div class="notice-strip">
                ${teacherNotices.map((n) => {
                  const nm = noticeMeta[n.category] || noticeMeta.general;
                  const acked = Array.isArray(n.ackBy) && n.ackBy.includes(activeTeacher.id);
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
                        <button type="button" class="notice-ack-btn ${acked ? 'is-done' : ''}" data-tc-ack-notice="${esc(n.id)}" ${acked ? 'disabled' : ''}>${acked ? '✓ Visto' : '✓ Enterado'}</button>
                      </div>
                    </article>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}

          ${heroBlock ? `
            <div class="ios-event-card ${heroState === 'soon' ? 'is-breathing-fast' : ''}" data-enter-class="${esc(heroBlock.grade)}|||${esc(heroBlock.section)}" data-enter-subject="${esc(heroBlock.subject)}" style="--duo-color:${heroColor};margin-bottom:1.1rem;">
              <div class="ios-event-banner">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.55rem;">
                  <span style="font-size:0.72rem;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">
                    ${nowMin >= heroBlock.effectiveStartMin
                      ? `EN CURSO · ${formatCountdown(heroCountdownMin)} RESTANTES`
                      : `PRÓXIMO PERÍODO · EN ${formatCountdown(heroCountdownMin)}`}
                  </span>
                  <span style="display:inline-flex;align-items:center;gap:0.3rem;">
                    ${heroBlock.isDoublePeriod ? '<span class="badge" style="background:rgba(255,255,255,0.22);color:#fff;">Doble</span>' : ''}
                    ${heroBlock.isCoverage ? '<span class="badge" style="background:#dcfce7;color:#166534;">Suplencia</span>' : ''}
                    ${heroBlock.coveredByTeacherId ? `<span class="badge" style="background:#fef3c7;color:#92400e;">Cubierta por ${esc((teachers.find((x) => x.id === heroBlock.coveredByTeacherId) || {}).fullName || 'Suplente')}</span>` : ''}
                    <span style="width:30px;height:30px;border-radius:999px;background:rgba(255,255,255,0.2);display:inline-grid;place-items:center;">${ico('bell', 15)}</span>
                  </span>
                </div>
                <div style="font-size:1.45rem;font-weight:900;letter-spacing:-0.02em;line-height:1.15;">${esc(heroBlock.subject)}</div>
                <div style="font-size:0.88rem;opacity:0.92;margin-top:0.2rem;">
                  ${esc(heroBlock.effectiveStart)} – ${esc(heroBlock.effectiveEnd)}${heroRoom ? ` · ${esc(heroRoom)}` : ''}
                </div>
                ${nowMin >= heroBlock.effectiveStartMin ? `
                  <div class="duo-progress-track">
                    <div class="duo-progress-fill" style="width:${heroProgressPct}%;"></div>
                  </div>
                ` : ''}
              </div>
              <div class="ios-event-footer">
                <div style="display:flex;align-items:center;gap:0.65rem;min-width:0;">
                  <div class="ios-squircle" style="--sq-color:${heroColor};width:40px;height:40px;">${subIco(heroBlock.subject, 20)}</div>
                  <div style="min-width:0;">
                    <div style="font-weight:800;font-size:0.92rem;">${esc(heroBlock.grade)} · ${esc(heroBlock.section)}</div>
                    <div style="font-size:0.76rem;color:var(--text-muted);">${heroRoom || 'Toca para abrir tu clase'}</div>
                  </div>
                </div>
                <span class="ios-pill-btn">Entrar</span>
              </div>
            </div>
          ` : `
            <section class="card" style="text-align:center;padding:1.5rem 1rem;margin-bottom:1rem;">
              <h3 style="margin:0 0 0.25rem;">${heroState === 'done' ? 'Clases de hoy completadas' : 'Sin clases programadas hoy'}</h3>
              <p style="margin:0;font-size:0.86rem;color:var(--text-muted);">Puedes abrir cualquier sección abajo para revisar tus temas, recursos o tareas.</p>
            </section>
          `}

          ${myTodayBlocks.length > 0 ? `
            <div class="ios-section-head">
              <h3 class="ios-section-title">Tus clases de hoy</h3>
              <button type="button" id="ios-see-week-link" class="ios-link-btn">Ver semana</button>
            </div>
            <section class="card" style="padding:0.4rem 0.95rem;">
              <div class="ios-list">
                ${myTodayBlocks.map((b) => {
                  const bCol = db.getSubjectColor(b.subject);
                  const isPast = nowMin >= b.effectiveEndMin;
                  const bRoom = db.getResolvedRoom(b.grade, b.section, b.subject, b.room);
                  const covName = b.coveredByTeacherId ? ((teachers.find((x) => x.id === b.coveredByTeacherId) || {}).fullName || 'Suplente') : '';
                  return `<div class="ios-row" style="opacity:${isPast ? '0.58' : '1'};">
                    <div style="display:flex;align-items:center;gap:0.75rem;min-width:0;flex:1;">
                      <div class="ios-squircle" style="--sq-color:${bCol};">${subIco(b.subject, 21)}</div>
                      <div style="min-width:0;">
                        <div style="font-weight:750;font-size:0.94rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(b.subject)}${b.isCoverage ? ' <span class="badge badge-success" style="font-size:0.65rem;">Suplencia</span>' : ''}${covName ? ` <span class="badge badge-warning" style="font-size:0.65rem;">Cubierta por ${esc(covName)}</span>` : ''}</div>
                        <div style="font-size:0.78rem;color:var(--text-muted);">${esc(b.grade)} · ${esc(b.section)} · ${esc(b.effectiveStart)}–${esc(b.effectiveEnd)}${bRoom ? ` · ${esc(bRoom)}` : ''}</div>
                      </div>
                    </div>
                    <button type="button" class="ios-pill-btn" data-enter-class="${esc(b.grade)}|||${esc(b.section)}" data-enter-subject="${esc(b.subject)}">${isPast ? 'Ver' : 'Abrir'}</button>
                  </div>`;
                }).join('')}
                ${todayActivitySlot ? `
                  <div class="ios-row">
                    <div style="display:flex;align-items:center;gap:0.75rem;min-width:0;flex:1;">
                      <div class="ios-squircle" style="--sq-color:var(--brand-primary);">${ico('sparkles', 20)}</div>
                      <div style="min-width:0;">
                        <div style="font-weight:750;font-size:0.94rem;">${esc(todayActivitySlot.activityLabel)}</div>
                        <div style="font-size:0.78rem;color:var(--text-muted);">${esc(todayActivitySlot.displayStart)}–${esc(todayActivitySlot.displayEnd)} · Actividad del día</div>
                      </div>
                    </div>
                  </div>
                ` : ''}
              </div>
            </section>
          ` : ''}

          ${(() => {
            const myTodaySectionKeys = new Set(
              myTodayBlocks
                .filter((b) => !b.coveredByTeacherId)
                .map((b) => `${b.grade}|||${b.section}`)
            );
            const todayAttMapHome = db.getTodayAttendanceMap();
            const excusedToday = (state.students || [])
              .filter((st) => todayAttMapHome.get(st.id)?.status === 'absent_excused' && myTodaySectionKeys.has(`${st.grade}|||${st.section}`))
              .sort((a, b) => `${a.grade} ${a.section}`.localeCompare(`${b.grade} ${b.section}`, 'es') || a.fullName.localeCompare(b.fullName, 'es'));
            if (!excusedToday.length) return '';
            return `
              <div class="alert-banner alert-warning" style="margin-top:0.9rem;font-size:0.82rem;align-items:flex-start;border-left:4px solid #f59e0b;">
                <span>📝</span>
                <div style="display:flex;flex-direction:column;gap:0.2rem;">
                  <strong>Estudiantes con permiso hoy (${excusedToday.length})</strong>
                  ${excusedToday.map((st) => `<div><strong>${esc(st.fullName)}</strong> · ${esc(st.grade)} ${esc(st.section)}</div>`).join('')}
                </div>
              </div>
            `;
          })()}

          ${(() => {
            const nowD = t.getCurrentDate();
            const pad2 = (n) => String(n).padStart(2, '0');
            const todayStr = `${nowD.getFullYear()}-${pad2(nowD.getMonth() + 1)}-${pad2(nowD.getDate())}`;
            const futureCovs = db.getUpcomingCoverages({ teacherId: activeTeacher.id, daysAhead: 7 })
              .filter((c) => c.coverTeacherId === activeTeacher.id && c.date > todayStr);
            if (!futureCovs.length) return '';
            const fmtD = (ds) => {
              const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ds || ''));
              if (!m) return ds;
              const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
              const dk = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'][dt.getDay()];
              return `${t.getDayLabel(dk)} ${m[3]}/${m[2]}`;
            };
            return `
              <div class="alert-banner alert-warning" style="margin-top:0.9rem;font-size:0.82rem;align-items:flex-start;">
                <span>🔄</span>
                <div style="display:flex;flex-direction:column;gap:0.25rem;">
                  <strong>Suplencias programadas (${futureCovs.length})</strong>
                  ${futureCovs.map((cv) => `<div>${esc(fmtD(cv.date))} (${esc(cv.startTime)}–${esc(cv.endTime)}) · <strong>${esc(cv.subject)}</strong> · ${esc(cv.grade)} ${esc(cv.section)}</div>`).join('')}
                </div>
              </div>
            `;
          })()}

          ${(() => {
            const rawGradesUrl = String(state.branding?.gradesPortalUrl || '').trim();
            if (!/^https?:\/\//i.test(rawGradesUrl)) return '';
            const gradesLabel = String(state.branding?.gradesPortalLabel || '').trim() || 'Portal de Notas';
            return `
              <section class="card" style="padding:0.85rem 1rem;margin-top:0.9rem;display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
                <div style="min-width:190px;flex:1;">
                  <div style="font-size:0.88rem;font-weight:800;display:flex;align-items:center;gap:0.35rem;">📊 ${esc(gradesLabel)}</div>
                  <div style="font-size:0.76rem;color:var(--text-muted);margin-top:0.15rem;">Cargar y actualizar calificaciones.</div>
                </div>
                <a href="${esc(rawGradesUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary" style="text-decoration:none;">Abrir portal ↗</a>
              </section>
            `;
          })()}

          <div id="tc-home-week-section" class="ios-section-head" style="margin-top:1.1rem;">
            <h3 class="ios-section-title">Mi horario semanal</h3>
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
              <button type="button" id="tc-home-print-week" class="btn btn-sm">Imprimir Carta</button>
              <button type="button" id="tc-home-csv-week" class="btn btn-sm">Excel</button>
            </div>
          </div>
          <section class="card" style="padding:0.75rem;">
            <p style="margin:0 0 0.6rem;font-size:0.8rem;color:var(--text-muted);">Toca cualquier período para abrir la clase y agregar archivos, tareas o asistencia.</p>
            ${buildTeacherWeekTableHtml(activeTeacher)}
          </section>
        ` : ''}

        ${sections.length > 0 ? `
          <details id="tc-other-sections" class="card" style="opacity:0.94;margin-top:0.9rem;" ${otherSectionsOpen ? 'open' : ''}>
            <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-size:0.86rem;font-weight:750;color:var(--text-muted);list-style:none;">
              <span style="display:inline-flex;align-items:center;gap:0.4rem;">${ico('folder', 16)} Otras secciones</span>
              <span>${otherSectionsOpen ? 'Ocultar ▴' : 'Abrir ▾'}</span>
            </summary>
            <div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-top:0.75rem;">
              ${sections.map((s) => {
                const gt = db.getGradeTheme(s.grade);
                return `<button type="button" class="btn btn-sm" data-enter-class="${esc(s.key)}" data-enter-subject="" style="border-left:4px solid ${gt.color};">${esc(s.grade)} · ${esc(s.section)}</button>`;
              }).join('')}
            </div>
          </details>
        ` : `
          <div class="card"><div class="empty-state">Aún no hay secciones registradas en el sistema.</div></div>
        `}
      `;

      container.querySelectorAll('[data-tc-ack-notice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!activeTeacher) return;
          if (db.acknowledgeNotice(btn.dataset.tcAckNotice, activeTeacher.id)) {
            if (ctx.sound) ctx.sound.success();
            ctx.toast('Confirmación enviada.');
            ctx.render();
          }
        });
      });

      const seeWeekLink = container.querySelector('#ios-see-week-link');
      if (seeWeekLink) seeWeekLink.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        const wkEl = container.querySelector('#tc-home-week-section');
        if (wkEl) wkEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      const homePrintWeek = container.querySelector('#tc-home-print-week');
      if (homePrintWeek && activeTeacher) homePrintWeek.addEventListener('click', () => P.printTeacherWeek(db, activeTeacher.id));
      const homeCsvWeek = container.querySelector('#tc-home-csv-week');
      if (homeCsvWeek && activeTeacher) homeCsvWeek.addEventListener('click', () => P.downloadTeacherWeekCsv(db, activeTeacher.id));

      const tcSel = container.querySelector('#teacher-identity-select');
      if (tcSel) {
        tcSel.addEventListener('change', () => {
          selectedTeacherId = tcSel.value;
          saveRememberedTeacherId(selectedTeacherId);
          lastAutoHeroKey = '';
          ctx.render();
        });
      }
      const weekBtn = container.querySelector('#open-my-week-btn');
      if (weekBtn) weekBtn.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        teacherScreen = 'schedule';
        ctx.render();
      });
      const wizBtn = container.querySelector('#open-teacher-wizard-btn');
      if (wizBtn && global.GoClassWizard?.openTeacherWizard) {
        wizBtn.addEventListener('click', () => global.GoClassWizard.openTeacherWizard(ctx));
      }
      const otherDet = container.querySelector('#tc-other-sections');
      if (otherDet) {
        otherDet.addEventListener('toggle', () => {
          otherSectionsOpen = otherDet.open;
        });
      }
      container.querySelectorAll('[data-enter-class]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (ctx.sound) ctx.sound.tap();
          selectedSectionKey = btn.dataset.enterClass;
          selectedSubject = btn.dataset.enterSubject || '';
          enteredFromDayKey = btn.dataset.enterDay || '';
          unlockAttendanceEdit = false;
          teacherTab = 'clase';
          teacherScreen = 'class';
          ctx.render();
        });
      });
      return;
    }

    // ==================== PANTALLA 2: DENTRO DE UNA CLASE (4 PESTAÑAS) ====================
    if (!selectedSectionKey || !sections.some((s) => s.key === selectedSectionKey)) {
      selectedSectionKey = sections[0]?.key || '';
    }
    const activeSection = sections.find((s) => s.key === selectedSectionKey) || null;
    if (!activeSection) {
      teacherScreen = 'home';
      renderTeacherView(container, ctx);
      return;
    }

    const sectionSchedules = state.schedules.filter((sc) => sc.grade === activeSection.grade && sc.section === activeSection.section);
    const sectionStudents = state.students.filter((st) => st.grade === activeSection.grade && st.section === activeSection.section);
    const periodStatus = t.getActivePeriodStatus(sectionSchedules, settings);
    const recessRange = `${settings.recessStartTime || '15:00'}–${settings.recessEndTime || '15:30'}`;

    const todayCoveragesHere = db.getTodayCoverages().filter(
      (cv) => cv.grade === activeSection.grade && cv.section === activeSection.section && cv.coverTeacherId === activeTeacher?.id
    );
    const allSectionSubjects = Array.from(new Set(sectionSchedules.filter((sc) => !sc.isFree).map((sc) => sc.subject)));
    const scheduledForTeacher = activeTeacher
      ? Array.from(new Set(sectionSchedules.filter((sc) => !sc.isFree && sc.teacherId === activeTeacher.id).map((sc) => sc.subject)))
      : [];
    const coveredForTeacher = Array.from(new Set(todayCoveragesHere.map((cv) => cv.subject).filter(Boolean)));
    // Estricto: el docente solo ve sus materias asignadas en el horario (o suplencias de hoy), nunca materias solo marcadas en el perfil
    const sectionSubjects = Array.from(new Set([...scheduledForTeacher, ...coveredForTeacher]));
    const canSeeRes = (r) => {
      if (ctx.session.role === 'admin' || ctx.session.role === 'director') return true;
      if (!activeTeacher) return false;
      if (r.teacherId) return r.teacherId === activeTeacher.id;
      return scheduledForTeacher.some((sub) => String(sub || '').toLowerCase() === String(r.subject || '').toLowerCase());
    };
    const hasAssignedClassHere = sectionSubjects.length > 0;
    if (!selectedSubject || (hasAssignedClassHere && !sectionSubjects.includes(selectedSubject))) {
      selectedSubject =
        (periodStatus.currentPeriod && !periodStatus.currentPeriod.isFree && sectionSubjects.includes(periodStatus.currentPeriod.subject) && periodStatus.currentPeriod.subject) ||
        sectionSubjects[0] ||
        '';
    }
    if (!hasAssignedClassHere) {
      selectedSubject = '';
    }

    const dailyAttStatus = db.getSectionDailyAttendanceStatus(activeSection.grade, activeSection.section);
    const attMap = db.getTodayAttendanceMap('daily', 'daily');
    const officeLateSet = db.getTodayOfficeLateSet();
    const isOtherDayPeriod = Boolean(enteredFromDayKey && enteredFromDayKey !== todayKey);
    if (isOtherDayPeriod && teacherTab === 'lista') teacherTab = 'clase';
    if (teacherTab === 'cuadros') teacherTab = 'clase';
    const attendanceLocked = isOtherDayPeriod || (dailyAttStatus.complete && !unlockAttendanceEdit);
    const todayAbsents = sectionStudents.filter((st) => {
      const s = attMap.get(st.id)?.status;
      return s === 'absent' || s === 'absent_excused';
    });
    const todayLates = sectionStudents.filter((st) => {
      const s = attMap.get(st.id)?.status;
      return s === 'late_office' || s === 'late_class' || officeLateSet.has(st.id);
    });

    const pendingReminders = (state.teacherReminders || []).filter(
      (r) => canSeeRes(r) && !r.done && r.grade === activeSection.grade && r.section === activeSection.section && (!r.subject || String(r.subject).toLowerCase() === selectedSubject.toLowerCase())
    );
    const pendingGradingAlerts = db.getPendingGradingAlerts(activeSection.grade, activeSection.section);
    const improvementAlerts = db.getImprovementPlanAlerts(activeSection.grade, activeSection.section);
    const topics = db.getLessonTopics(activeSection.grade, selectedSubject, activeTeacher?.id || '');
    const progress = db.getSectionProgress(activeSection.grade, activeSection.section, selectedSubject, activeTeacher?.id || '');
    const crossProg = db.getCrossSectionProgress(activeSection.grade, activeSection.section, selectedSubject, activeTeacher?.id || '');
    const currentTopic = topics[progress.currentTopicIndex] || null;
    const nextTopic = topics[progress.currentTopicIndex + 1] || null;
    const activeResUnit = resUnit || Number(settings.activeUnit || 1);

    const sectionActivities = hasAssignedClassHere
      ? (state.gradebookActivities || []).filter((a) => a.grade === activeSection.grade && a.section === activeSection.section && String(a.subject || '').toLowerCase() === selectedSubject.toLowerCase())
      : [];
    if (activeGradebookId && !sectionActivities.some((a) => a.id === activeGradebookId)) activeGradebookId = '';
    if (!activeGradebookId && sectionActivities.length > 0) activeGradebookId = sectionActivities[0].id;
    const activeActivity = sectionActivities.find((a) => a.id === activeGradebookId) || null;

    const gt = db.getGradeTheme(activeSection.grade);
    const activeRoom = db.getResolvedRoom(activeSection.grade, activeSection.section, selectedSubject, periodStatus.currentPeriod?.room || '');
    const hasGradeAlerts = pendingGradingAlerts.length > 0 || improvementAlerts.length > 0;

    let tabBody = '';

    if (teacherTab === 'clase') {
      tabBody = `
        <div style="display:flex;flex-direction:column;gap:0.85rem;">
          <!-- PASO 2: LO QUE DEJASTE EN LA CLASE ANTERIOR (Lunes -> Miércoles) -->
          ${(progress.whereWeLeftOff || progress.nextClassPending || pendingReminders.length > 0 || hasGradeAlerts) ? `
            <section class="card" style="padding:0.85rem 1rem;border-left:4px solid var(--brand-primary);background:var(--brand-primary-soft);">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.5rem;">
                <strong style="font-size:0.9rem;color:var(--brand-primary-dark);">
                  🔖 Para recordar · ${esc(activeSection.grade)} · Secc. ${esc(activeSection.section)} · ${esc(selectedSubject)}${progress.savedDayLabel ? ` (anotado el ${esc(progress.savedDayLabel)})` : ''}
                </strong>
                <div style="display:flex;gap:0.35rem;">
                  <button type="button" id="add-reminder-btn" class="btn btn-sm">+ Recordatorio</button>
                  ${(progress.whereWeLeftOff || progress.nextClassPending) ? '<button type="button" id="clear-prev-pending-btn" class="btn btn-sm btn-success">✓ Ya lo revisé</button>' : ''}
                </div>
              </div>
              ${progress.whereWeLeftOff ? `<div style="font-size:0.88rem;margin-bottom:0.25rem;"><strong>📍 Nos quedamos en:</strong> ${esc(progress.whereWeLeftOff)}</div>` : ''}
              ${progress.nextClassPending ? `<div style="font-size:0.88rem;color:#92400e;font-weight:750;margin-bottom:0.25rem;">📌 Pendiente para hoy: ${esc(progress.nextClassPending)}</div>` : ''}
              ${pendingReminders.map((r) => {
                const st = r.studentId ? state.students.find((x) => x.id === r.studentId) : null;
                return `<div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;font-size:0.84rem;background:var(--surface);padding:0.35rem 0.55rem;border-radius:8px;margin-top:0.3rem;">
                  <span>📝 ${st ? `<strong>${esc(st.fullName)}:</strong> ` : ''}${esc(r.text)}</span>
                  <button type="button" class="btn btn-sm" data-done-rem="${esc(r.id)}" style="min-height:24px;padding:0.1rem 0.4rem;font-size:0.7rem;">✓</button>
                </div>`;
              }).join('')}
              ${pendingGradingAlerts.map((a) => `<div style="font-size:0.82rem;color:var(--danger);font-weight:750;margin-top:0.35rem;">⚠️ ${a.missingCount} estudiante(s) sin nota (+7 días) en "${esc(a.activity.title)}"</div>`).join('')}
              ${improvementAlerts.map((al) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;font-size:0.82rem;margin-top:0.3rem;">
                <span>🛟 <strong>${esc(al.student.fullName)}</strong> (${al.lowActs[0].pct}%) requiere Plan de Mejora</span>
                <button type="button" class="btn btn-sm btn-warning" data-quick-recovery="${esc(al.student.id)}" data-rec-sub="${esc(al.lowActs[0].activity.subject)}" style="min-height:26px;font-size:0.72rem;">+ Plan Mejora</button>
              </div>`).join('')}
            </section>
          ` : `
            <div style="display:flex;justify-content:flex-end;">
              <button type="button" id="add-reminder-btn" class="btn btn-sm">+ Recordatorio</button>
            </div>
          `}

          <!-- PASO 3: TEMA DE HOY + PROGRESO COMPARATIVO + CIERRE -->
          <section class="card">
            <div class="card-header">
              <h3 class="card-title">🧭 Tema de Hoy · ${esc(selectedSubject)}</h3>
              <button type="button" id="open-plan-topics-btn" class="btn btn-sm">+ Temas</button>
            </div>
            ${crossProg.total > 0 ? `
              <div style="margin-bottom:0.75rem;padding:0.55rem 0.75rem;border-radius:10px;background:var(--surface-muted);border:1px solid var(--border);">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;flex-wrap:wrap;font-size:0.78rem;font-weight:750;">
                  <span>Progreso ${esc(activeSection.section)}: ${crossProg.myDone}/${crossProg.total} (${crossProg.myPct}%)</span>
                  ${crossProg.lagBehind
                    ? `<span class="badge badge-warning">⚠️ ${crossProg.lagBehind.diff} tema(s) atrás de ${esc(crossProg.lagBehind.section)} (${crossProg.lagBehind.pct}%)</span>`
                    : crossProg.otherCount > 0 ? '<span class="badge badge-success">✓ Al día con otras secciones</span>' : ''}
                </div>
                <div class="tc-progress-bar">
                  <div class="tc-progress-fill" style="width:${crossProg.myPct}%;"></div>
                </div>
              </div>
            ` : ''}
            ${currentTopic ? `
              <div style="padding:0.8rem 0.9rem;border-radius:12px;background:var(--surface-muted);border:1px solid var(--border);margin-bottom:0.85rem;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.45rem;">
                  <strong style="font-size:1rem;color:var(--brand-primary-dark);">${progress.currentTopicIndex + 1}/${topics.length}: ${esc(currentTopic.title)}</strong>
                  ${nextTopic ? `<span class="badge badge-neutral">Sigue: ${esc(nextTopic.title)}</span>` : ''}
                </div>
                ${currentTopic.materials.length ? `
                  <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-bottom:0.45rem;">
                    ${currentTopic.materials.map((m) => `<label style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.8rem;background:var(--surface);padding:0.2rem 0.5rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" /> ${esc(m)}</label>`).join('')}
                  </div>
                ` : ''}
                ${currentTopic.steps.length ? `
                  <div style="display:flex;flex-direction:column;gap:0.25rem;">
                    ${currentTopic.steps.map((st, idx) => `<label style="display:flex;align-items:center;gap:0.35rem;font-size:0.84rem;"><input type="checkbox" /> <span>${idx + 1}. ${esc(st)}</span></label>`).join('')}
                  </div>
                ` : ''}
              </div>
            ` : `
              <div class="empty-state" style="padding:0.75rem;margin-bottom:0.8rem;">
                Sin temas cargados para ${esc(selectedSubject)}. Toca <strong>+ Temas</strong> para agregarlos.
              </div>
            `}

            <div style="border-top:1px solid var(--border);padding-top:0.8rem;">
              <strong style="display:block;font-size:0.84rem;margin-bottom:0.45rem;">🏁 Al terminar hoy (aparecerá en tu próxima clase con ${esc(activeSection.section)}):</strong>
              <form id="quick-close-class-form" style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:flex-end;">
                <div style="flex:1;min-width:180px;">
                  <label class="mini-label" for="qc-where">¿Dónde nos quedamos hoy?</label>
                  <input id="qc-where" class="input" placeholder="ej. Terminamos ejemplo 2" />
                </div>
                <div style="flex:1;min-width:180px;">
                  <label class="mini-label" for="qc-pending">Pendiente para la próxima clase</label>
                  <input id="qc-pending" class="input" placeholder="ej. Revisar cuadernos" />
                </div>
                <button type="submit" class="btn btn-primary btn-sm" style="min-height:40px;">💾 Guardar para la próxima</button>
                ${currentTopic ? `<button type="button" id="finish-topic-btn" class="btn btn-sm btn-success" style="min-height:40px;">✓ Terminé el tema</button>` : ''}
              </form>
            </div>
          </section>
        </div>
      `;
    } else if (teacherTab === 'lista') {
      tabBody = `
        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">✅ Asistencia Diaria (${dailyAttStatus.count}/${sectionStudents.length})</h3>
              <span style="font-size:0.76rem;color:var(--text-muted);">
                ${dailyAttStatus.taken
                  ? `Registrada${dailyAttStatus.takenByName ? ` por ${esc(dailyAttStatus.takenByName)}` : ''} · Cuadro Maestro Dirección`
                  : 'Toma única al inicio del día · se guarda en el Cuadro Maestro'}
              </span>
            </div>
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
              ${!isOtherDayPeriod && (sectionStudents.length > 0 || global.__goClassTourActive) ? '<button type="button" id="open-qr-scanner-btn" class="btn btn-sm btn-primary">📷 Escanear QR</button>' : ''}
              ${!isOtherDayPeriod && dailyAttStatus.complete ? `<button type="button" id="toggle-att-unlock" class="btn btn-sm">${unlockAttendanceEdit ? 'Bloquear' : 'Ajustar'}</button>` : ''}
            </div>
          </div>
          ${isOtherDayPeriod ? `
            <div class="alert-banner alert-warning" style="margin-bottom:0.7rem;font-size:0.82rem;">
              <span>🗓️</span>
              <span>Estás viendo un período de <strong>${esc(t.getDayLabel(enteredFromDayKey))}</strong> (hoy es <strong>${esc(t.getDayLabel(todayKey))}</strong>). La asistencia solo se toma en el día actual; puedes seguir usando <strong>Clase</strong>, <strong>Recursos</strong> y <strong>Tareas</strong>.</span>
            </div>
          ` : attendanceLocked ? `
            <div class="alert-banner alert-info" style="margin-bottom:0.7rem;font-size:0.82rem;">
              <span>✅</span>
              <span>Asistencia diaria completada${dailyAttStatus.takenByName ? ` por <strong>${esc(dailyAttStatus.takenByName)}</strong>` : ''} y enviada al Cuadro Maestro de Dirección.</span>
            </div>
          ` : ''}
          ${sectionStudents.length === 0 ? `
            <div class="empty-state">${global.__goClassTourActive
              ? `Vista previa de guía: cuando Dirección cargue estudiantes en ${esc(activeSection.grade)} · ${esc(activeSection.section)}, aquí verás su lista y el botón <strong>Escanear QR</strong> arriba.`
              : `No hay estudiantes en ${esc(activeSection.grade)} · ${esc(activeSection.section)}.`}</div>
          ` : `
            <div style="display:flex;flex-direction:column;gap:0.45rem;">
              ${sectionStudents.map((st) => {
                const rec = attMap.get(st.id);
                const isLateOffice = officeLateSet.has(st.id) || rec?.status === 'late_office';
                const unexcused = db.getStudentUnexcusedAbsences(st.id);
                return `<div class="student-row ${isLateOffice ? 'is-late-office' : ''}">
                  <div>
                    <strong>${esc(st.fullName)}</strong>
                    <div style="display:flex;gap:0.3rem;flex-wrap:wrap;margin-top:0.15rem;">
                      ${isLateOffice ? '<span class="badge badge-warning">⚡ Tarde (En Dirección)</span>' : ''}
                      ${unexcused.count > 0 ? `<span class="badge badge-danger">Sin permiso: ${unexcused.count}</span>` : ''}
                    </div>
                  </div>
                  <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm ${rec?.status === 'present' ? 'btn-success' : ''}" data-mark-att="${esc(st.id)}" data-val="present" ${attendanceLocked ? 'disabled' : ''}>Presente</button>
                    <button type="button" class="btn btn-sm ${rec?.status === 'late_class' || isLateOffice ? 'btn-warning' : ''}" data-mark-att="${esc(st.id)}" data-val="${isLateOffice ? 'late_office' : 'late_class'}" ${attendanceLocked ? 'disabled' : ''}>${isLateOffice ? 'Tarde (Dir.)' : 'Tarde'}</button>
                    <button type="button" class="btn btn-sm ${rec?.status === 'absent_excused' ? 'btn-primary' : ''}" data-mark-att="${esc(st.id)}" data-val="absent_excused" ${attendanceLocked ? 'disabled' : ''}>Permiso</button>
                    <button type="button" class="btn btn-sm ${rec?.status === 'absent' ? 'btn-danger' : ''}" data-mark-att="${esc(st.id)}" data-val="absent" ${attendanceLocked ? 'disabled' : ''}>Falta</button>
                  </div>
                </div>`;
              }).join('')}
            </div>
          `}
        </section>
      `;
    } else if (teacherTab === 'recursos') {
      if (!hasAssignedClassHere) {
        tabBody = `<section class="card"><div class="empty-state">🔒 No tienes clases asignadas en <strong>${esc(activeSection.grade)} · ${esc(activeSection.section)}</strong>. Solo puedes ver y subir archivos de tus materias asignadas.</div></section>`;
      } else {
      const folders = (state.resourceFolders || []).filter(
        (f) => canSeeRes(f) && f.grade === activeSection.grade && f.subject.toLowerCase() === selectedSubject.toLowerCase() && Number(f.unit) === activeResUnit && f.category === resCategory
      );
      if (resFolderId && !folders.some((f) => f.id === resFolderId)) resFolderId = '';
      const gradeSections = sections.filter((s) => s.grade === activeSection.grade).map((s) => s.section);
      const isResInSec = (r, secName) => {
        if (Array.isArray(r.targetSections) && r.targetSections.length > 0) return r.targetSections.includes(secName);
        return !r.targetSection || r.targetSection === secName;
      };
      const formatResScope = (r) => {
        if (Array.isArray(r.targetSections) && r.targetSections.length > 0) {
          if (gradeSections.length > 0 && r.targetSections.length >= gradeSections.length) return `Todo ${activeSection.grade}`;
          return `Secc. ${r.targetSections.join(', ')}`;
        }
        return r.targetSection ? `Solo ${r.targetSection}` : `Todo ${activeSection.grade}`;
      };
      const linkifyEsc = (txt) => esc(txt).replace(/(https?:\/\/[^\s<]+)/gi, '<a href="$1" target="_blank" rel="noopener noreferrer" style="color:var(--brand-primary);font-weight:700;word-break:break-all;">$1</a>');
      const schoolUnits = db.getSchoolUnits();
      const resourceTabs = db.getResourceTabs(activeSection.grade, selectedSubject);
      if (resourceTabs.length > 0 && !resourceTabs.some((tb) => tb.id === resCategory)) resCategory = resourceTabs[0].id;
      const activeResTab = resourceTabs.find((tb) => tb.id === resCategory) || null;
      const isAnnouncementCat = Boolean(activeResTab && activeResTab.kind === 'anuncio');
      const keepRawFormat = Boolean(activeResTab && activeResTab.keepRawFormat);
      const isMaterialCat = !isAnnouncementCat && keepRawFormat;
      const childFolders = !isAnnouncementCat ? folders.filter((f) => (f.parentFolderId || '') === (resFolderId || '')) : [];
      const activeFolderObj = resFolderId ? folders.find((f) => f.id === resFolderId) : null;
      const folderChips = childFolders;
      const folderBreadcrumb = (() => {
        if (isAnnouncementCat || !activeFolderObj) return [];
        const trail = [];
        let cur = activeFolderObj;
        let guard = 0;
        while (cur && guard++ < 10) {
          trail.unshift(cur);
          cur = cur.parentFolderId ? folders.find((x) => x.id === cur.parentFolderId) : null;
        }
        return trail;
      })();
      const resList = (state.resources || [])
        .filter(
          (r) =>
            canSeeRes(r) &&
            r.grade === activeSection.grade &&
            r.subject.toLowerCase() === selectedSubject.toLowerCase() &&
            Number(r.unit) === activeResUnit &&
            r.category === resCategory &&
            (!resFolderId ? (isAnnouncementCat || !r.folderId) : r.folderId === resFolderId) &&
            isResInSec(r, activeSection.section)
        )
        .sort((a, b) => (Number(a.order) || 9999) - (Number(b.order) || 9999));

      tabBody = `
        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">📁 Recursos · ${esc(selectedSubject)}</h3>
              <span style="font-size:0.76rem;color:var(--text-muted);">Fijados a ${esc(activeSection.grade)} (${esc(db.getUnitLabel(activeResUnit))}) · límite 5 MB por archivo</span>
            </div>
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;align-items:center;">
              <select id="res-unit-select" class="select" style="width:auto;padding:0.25rem 0.5rem;font-size:0.8rem;">
                ${schoolUnits.map((u) => `<option value="${u}" ${activeResUnit === u ? 'selected' : ''}>${esc(db.getUnitLabel(u))}</option>`).join('')}
              </select>
              ${!isAnnouncementCat ? `<button type="button" id="res-add-folder-btn" class="btn btn-sm">${resFolderId ? '+ Subcarpeta' : '+ Carpeta'}</button>` : ''}
              ${!isAnnouncementCat ? `<button type="button" id="res-add-file-btn" class="btn btn-sm btn-primary">+ Subir / Enlace</button>` : ''}
            </div>
          </div>

          <div class="res-tile-grid">
            ${resourceTabs.map((tb) => {
              const tabAccentMap = { contenido: '#3b82f6', actividad: '#16a34a', material: '#f59e0b', anuncio: '#e11d48' };
              const tabAccent = tabAccentMap[tb.id] || '#8b5cf6';
              const tabIcoMap = { contenido: 'book', actividad: 'edit', material: 'folder', anuncio: 'megaphone' };
              const tabIcoName = tabIcoMap[tb.id] || (tb.kind === 'anuncio' ? 'megaphone' : 'folder');
              const tabCount = (state.resources || []).filter(
                (r) => canSeeRes(r) && r.grade === activeSection.grade && r.subject.toLowerCase() === selectedSubject.toLowerCase() && Number(r.unit) === activeResUnit && r.category === tb.id && isResInSec(r, activeSection.section)
              ).length;
              const isAct = resCategory === tb.id;
              return `
                <div class="res-tile-wrap ${isAct ? 'is-active' : ''}" style="--tab-accent:${tabAccent};--tab-soft:color-mix(in srgb, ${tabAccent} 13%, transparent);">
                  <button type="button" class="res-tile-btn ${isAct ? 'is-active' : ''}" data-res-cat="${esc(tb.id)}">
                    <span class="tc-tile-label">${global.GoClassIcons ? global.GoClassIcons.icon(tabIcoName, 13) : ''} ${esc(tb.label)}</span>
                    <span class="tc-tile-num">${tabCount}</span>
                    <span class="tc-tile-sub">${tb.kind === 'anuncio' ? 'Avisos' : 'Elementos'}</span>
                  </button>
                  ${isAct && tb.id !== 'anuncio' ? `
                    <div class="res-tile-tools">
                      <button type="button" class="res-tile-tool" data-edit-res-tab="${esc(tb.id)}" title="Editar pestaña">✎</button>
                      <button type="button" class="res-tile-tool is-del" data-del-res-tab="${esc(tb.id)}" title="Eliminar pestaña">×</button>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
            <button type="button" id="res-add-tab-btn" class="res-tile-btn res-tile-add" title="Crear pestaña personalizada">
              <span class="res-tile-add-plus">+</span>
              <span class="tc-tile-sub">Nueva pestaña</span>
            </button>
          </div>
          ${!activeResTab ? '<div class="empty-state">No hay pestañas visibles. Toca <strong>+ Pestaña</strong> para crear una.</div>' : ''}

          ${!isAnnouncementCat ? (() => {
            const folderIconSvg = '<svg class="ios-folder-svg" viewBox="0 0 36 30" aria-hidden="true"><path d="M2 6a4 4 0 0 1 4-4h7.5l3 3.5H30a4 4 0 0 1 4 4v14.5a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6z" fill="#5ac8fa"/><path d="M2 10.5h32V24a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V10.5z" fill="#64d2ff"/><path d="M2 10.5h32v1.6H2z" fill="rgba(255,255,255,0.45)"/></svg>';
            const allBucketRes = (state.resources || [])
              .filter(
                (r) => canSeeRes(r) && r.grade === activeSection.grade && r.subject.toLowerCase() === selectedSubject.toLowerCase() && Number(r.unit) === activeResUnit && r.category === resCategory && isResInSec(r, activeSection.section)
              )
              .sort((a, b) => (Number(a.order) || 9999) - (Number(b.order) || 9999));
            const renderFileRow = (r, depth) => {
              const icon = r.fileType === 'pdf' ? '📕' : r.fileType === 'docx' ? '📘' : r.fileType === 'file' ? '📦' : '🔗';
              const isOnlySec = Boolean(r.targetSection || (Array.isArray(r.targetSections) && r.targetSections.length > 0 && r.targetSections.length < gradeSections.length));
              const isStudentVisible = r.visibleToStudents === true;
              return `
                <div class="ios-tree-file-row ${isStudentVisible ? 'res-row-public' : 'res-row-private'}" style="--tree-depth:${depth};" data-res-row-id="${esc(r.id)}">
                  <div class="ios-tree-file-main">
                    <div class="ios-tree-file-top">
                      <strong>${icon} ${esc(r.title)}</strong>
                      <button type="button" class="badge ${isStudentVisible ? 'badge-success res-vis-pill-on' : 'badge-neutral'}" data-toggle-res-visible="${esc(r.id)}" style="font-size:0.66rem;border:none;cursor:pointer;font-weight:800;" title="Mostrar u ocultar para alumnos">
                        ${isStudentVisible ? '👁️ VISIBLE PARA ALUMNOS' : '🔒 Solo docente'}
                      </button>
                      <button type="button" class="badge ${isOnlySec ? 'badge-warning' : 'badge-neutral'}" data-toggle-res-scope="${esc(r.id)}" style="font-size:0.65rem;border:none;cursor:pointer;" title="Elegir secciones">
                        ${isOnlySec ? esc(formatResScope(r)) : `📌 ${esc(formatResScope(r))}`}
                      </button>
                    </div>
                    <div class="ios-tree-sub">${r.fileName ? `${esc(r.fileName)}${r.fileSize ? ` · ${global.GoClassFiles.formatBytes(r.fileSize)}` : ''}` : 'Enlace externo / Google Drive'}</div>
                  </div>
                  <div class="ios-tree-actions">
                    ${folders.length > 0 ? `<button type="button" class="ios-tree-act" data-move-to-folder="${esc(r.id)}" title="Mover a otra carpeta">📁</button>` : ''}
                    ${r.externalUrl ? `<a href="${esc(r.externalUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary" style="text-decoration:none;min-height:26px;padding:0 0.5rem;font-size:0.74rem;">Abrir</a>` : ''}
                    ${r.blobId && r.fileType === 'file' ? `<button type="button" class="btn btn-sm btn-primary" data-dl-res="${esc(r.id)}" style="min-height:26px;padding:0 0.5rem;font-size:0.74rem;">⬇️</button>` : (r.blobId ? `<button type="button" class="btn btn-sm btn-primary" data-view-res="${esc(r.id)}" style="min-height:26px;padding:0 0.5rem;font-size:0.74rem;">Ver</button><button type="button" class="btn btn-sm" data-dl-res="${esc(r.id)}" style="min-height:26px;padding:0 0.4rem;font-size:0.74rem;" title="Descargar">⬇️</button>` : '')}
                    <button type="button" class="ios-tree-act is-del" data-del-res="${esc(r.id)}" title="Eliminar">×</button>
                  </div>
                </div>
              `;
            };
            const countIn = (fid) => {
              const kids = folders.filter((x) => (x.parentFolderId || '') === fid).length;
              const direct = allBucketRes.filter((r) => (r.folderId || '') === fid).length;
              return { kids, direct, total: kids + direct };
            };
            const renderDropHtml = (folderLabel) => `
              <div id="res-dropzone" class="res-dropzone ios-tree-drop" tabindex="0">
                <strong>Arrastra y suelta aquí para subir a «${esc(folderLabel)}»</strong>
                <div style="font-size:0.74rem;margin-top:0.2rem;">${isMaterialCat ? 'Máx. 5 MB · Se guarda en su formato original para descargar' : 'Máx. 5 MB · En Word solo se conserva texto; si tiene tablas, imágenes o gráficos, súbelo como PDF. <a href="https://www.ilovepdf.com/es/word_a_pdf" target="_blank" rel="noopener noreferrer" style="color:var(--brand-primary);font-weight:700;" onclick="event.stopPropagation();">Convertir Word a PDF ↗</a>'}</div>
                <input type="file" id="res-drop-input" multiple ${isMaterialCat ? '' : 'accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"'} style="display:none;" />
              </div>
            `;
            const renderTree = (parentId = '', depth = 0) => {
              const items = folders.filter((f) => (f.parentFolderId || '') === parentId);
              return items.map((f) => {
                const c = countIn(f.id);
                const isOpen = expandedFolders.has(f.id);
                const isActive = resDropzoneOpen && resFolderId === f.id;
                const directFiles = allBucketRes.filter((r) => (r.folderId || '') === f.id);
                return `
                  <div class="ios-tree-row ${isActive ? 'is-selected' : ''}" style="--tree-depth:${depth};" data-res-folder="${esc(f.id)}">
                    ${c.total > 0 ? `<button type="button" class="ios-tree-chev" data-toggle-tree="${esc(f.id)}" aria-label="${isOpen ? 'Contraer' : 'Expandir'}">${isOpen ? '⌄' : '›'}</button>` : '<span class="ios-tree-chev is-empty"></span>'}
                    ${folderIconSvg}
                    <div class="ios-tree-meta">
                      <div class="ios-tree-name">${esc(f.name)}</div>
                      <div class="ios-tree-sub">${c.direct} archivo${c.direct === 1 ? '' : 's'}${c.kids > 0 ? ` · ${c.kids} subcarpeta${c.kids === 1 ? '' : 's'}` : ''}</div>
                    </div>
                    <div class="ios-tree-actions">
                      <button type="button" class="ios-tree-act" data-add-subfolder="${esc(f.id)}" title="Crear subcarpeta">+</button>
                      <button type="button" class="ios-tree-act is-del" data-del-folder="${esc(f.id)}" title="Eliminar carpeta">×</button>
                    </div>
                  </div>
                  ${isActive ? `<div style="--tree-depth:${depth + 1};padding:0.45rem 0.65rem 0.45rem calc(0.65rem + ${(depth + 1)} * 1rem);border-bottom:1px solid var(--border);background:var(--surface-muted);">${renderDropHtml(f.name)}</div>` : ''}
                  ${isOpen ? `${directFiles.map((r) => renderFileRow(r, depth + 1)).join('')}${renderTree(f.id, depth + 1)}` : ''}
                `;
              }).join('');
            };
            const rootCount = countIn('');
            const rootOpen = expandedFolders.has('__root__');
            const rootActive = resDropzoneOpen && !resFolderId;
            const rootFiles = allBucketRes.filter((r) => !r.folderId);
            return `
              <div class="ios-folder-tree">
                <div class="ios-tree-row ${rootActive ? 'is-selected' : ''}" style="--tree-depth:0;" data-res-folder="">
                  ${rootCount.total > 0 ? `<button type="button" class="ios-tree-chev" data-toggle-tree="__root__" aria-label="${rootOpen ? 'Contraer' : 'Expandir'}">${rootOpen ? '⌄' : '›'}</button>` : '<span class="ios-tree-chev is-empty"></span>'}
                  ${folderIconSvg}
                  <div class="ios-tree-meta">
                    <div class="ios-tree-name">Carpeta principal</div>
                    <div class="ios-tree-sub">${rootCount.direct} archivo${rootCount.direct === 1 ? '' : 's'} · ${rootCount.kids} carpeta${rootCount.kids === 1 ? '' : 's'}</div>
                  </div>
                  <div class="ios-tree-actions">
                    <span style="font-size:0.7rem;color:var(--text-muted);">${rootActive ? 'Subiendo aquí' : 'Toca para subir'}</span>
                  </div>
                </div>
                ${rootActive ? `<div style="padding:0.45rem 0.65rem;border-bottom:1px solid var(--border);background:var(--surface-muted);">${renderDropHtml('Carpeta principal')}</div>` : ''}
                ${rootOpen ? `${rootFiles.map((r) => renderFileRow(r, 1)).join('')}${renderTree('', 1)}` : ''}
              </div>
              ${allBucketRes.length === 0 && folders.length === 0 && global.__goClassTourActive ? `
                <div style="margin-top:0.5rem;"><span class="badge badge-primary">Vista previa de ejemplo · Solo visible durante la guía</span></div>
              ` : ''}
            `;
          })() : ''}

          ${isAnnouncementCat ? `
            <form id="res-announcement-form" style="border:1px solid var(--border);border-radius:14px;padding:0.8rem;margin-bottom:0.85rem;background:var(--surface-muted);">
              <div class="grid-2" style="gap:0.5rem;margin-bottom:0.5rem;">
                <div class="field" style="margin-bottom:0;">
                  <label for="ann-title" style="font-size:0.82rem;">Título</label>
                  <input id="ann-title" class="input" placeholder="ej. Enlace de la clase / Aviso importante" required />
                </div>
                <div class="field" style="margin-bottom:0;">
                  <label for="ann-unit" style="font-size:0.82rem;">Unidad</label>
                  <select id="ann-unit" class="select">
                    ${schoolUnits.map((u) => `<option value="${u}" ${activeResUnit === u ? 'selected' : ''}>${esc(db.getUnitLabel(u))}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div class="field" style="margin-bottom:0.5rem;">
                <label for="ann-body" style="font-size:0.82rem;">Mensaje (puedes pegar enlaces aquí; se volverán clicables)</label>
                <textarea id="ann-body" class="textarea" rows="3" placeholder="Escribe un aviso, instrucciones o pega enlaces para tus estudiantes..." required></textarea>
              </div>
              <div class="field" style="margin-bottom:0.55rem;">
                <label for="ann-url" style="font-size:0.82rem;">Enlace directo opcional</label>
                <input id="ann-url" type="url" class="input" placeholder="https://..." />
              </div>
              <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;margin-bottom:0.6rem;">
                ${sections.filter((s) => s.grade === activeSection.grade).map((s) => `
                  <label style="display:inline-flex;align-items:center;gap:0.3rem;padding:0.25rem 0.58rem;border:1px solid var(--border);border-radius:999px;font-size:0.8rem;cursor:pointer;background:var(--surface);">
                    <input type="checkbox" class="ann-sec-check" value="${esc(s.section)}" checked /> Secc. ${esc(s.section)}
                  </label>
                `).join('')}
                <label style="display:inline-flex;align-items:center;gap:0.35rem;font-size:0.82rem;font-weight:700;cursor:pointer;margin-left:0.3rem;">
                  <input id="ann-visible-students" type="checkbox" /> Visible para alumnos
                </label>
              </div>
              <button type="submit" class="btn btn-sm btn-primary">Publicar</button>
            </form>
            ${resList.length === 0 ? `<div class="empty-state">No hay anuncios en ${esc(db.getUnitLabel(activeResUnit))}.</div>` : `
              <div style="display:flex;flex-direction:column;gap:0.45rem;">
                ${resList.map((r, rIdx) => {
                  const isOnlySec = Boolean(r.targetSection || (Array.isArray(r.targetSections) && r.targetSections.length > 0 && r.targetSections.length < gradeSections.length));
                  const isStudentVisible = r.visibleToStudents === true;
                  return `<div class="student-row ${isStudentVisible ? 'res-row-public' : 'res-row-private'}" data-res-row-id="${esc(r.id)}" style="padding:0.55rem 0.75rem;align-items:flex-start;">
                    <div style="min-width:0;flex:1;">
                      <div style="display:flex;align-items:center;gap:0.35rem;flex-wrap:wrap;">
                        <strong>📢 ${esc(r.title)}</strong>
                        <button type="button" class="badge ${isStudentVisible ? 'badge-success res-vis-pill-on' : 'badge-neutral'}" data-toggle-res-visible="${esc(r.id)}" style="font-size:0.68rem;border:none;cursor:pointer;font-weight:800;">
                          ${isStudentVisible ? '👁️ VISIBLE PARA ALUMNOS' : '🔒 Solo docente'}
                        </button>
                        <button type="button" class="badge ${isOnlySec ? 'badge-warning' : 'badge-neutral'}" data-toggle-res-scope="${esc(r.id)}" style="font-size:0.66rem;border:none;cursor:pointer;">
                          ${isOnlySec ? esc(formatResScope(r)) : `📌 ${esc(formatResScope(r))}`}
                        </button>
                      </div>
                      ${r.body ? `<div style="font-size:0.84rem;margin-top:0.35rem;white-space:pre-wrap;word-break:break-word;line-height:1.45;">${linkifyEsc(r.body)}</div>` : ''}
                      ${r.externalUrl ? `<div style="margin-top:0.35rem;"><a href="${esc(r.externalUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary" style="text-decoration:none;">Abrir enlace ↗</a></div>` : ''}
                    </div>
                    <button type="button" class="btn btn-sm btn-danger" data-del-res="${esc(r.id)}">×</button>
                  </div>`;
                }).join('')}
              </div>
            `}
          ` : ''}
        </section>
      `;
      }
    } else if (teacherTab === 'cuadros') {
      if (!hasAssignedClassHere) {
        tabBody = `<section class="card"><div class="empty-state">🔒 No tienes clases asignadas en <strong>${esc(activeSection.grade)} · ${esc(activeSection.section)}</strong>. Solo puedes ver y subir cuadros de tus materias asignadas.</div></section>`;
      } else {
      tabBody = `
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">📊 Cuadros y Plan de Mejora</h3>
            <span class="badge badge-neutral">${sectionActivities.length} actividades</span>
          </div>
          <form id="gb-new-activity-form" style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:flex-end;margin-bottom:0.85rem;">
            <div style="flex:2;min-width:170px;">
              <label class="mini-label" for="gb-title">Nueva actividad</label>
              <input id="gb-title" class="input" placeholder="ej. Hoja de trabajo #1" required />
            </div>
            <div style="width:140px;">
              <label class="mini-label" for="gb-due">Entrega</label>
              <input id="gb-due" type="date" class="input" required />
            </div>
            <div style="width:85px;">
              <label class="mini-label" for="gb-max">Pts</label>
              <input id="gb-max" type="number" min="1" max="100" value="100" class="input" required />
            </div>
            <button type="submit" class="btn btn-primary btn-sm" style="min-height:40px;">+ Agregar</button>
          </form>

          ${sectionActivities.length > 0 ? `
            <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;margin-bottom:0.75rem;">
              <select id="gb-select-activity" class="select" style="width:auto;min-width:220px;">
                ${sectionActivities.map((a) => `<option value="${esc(a.id)}" ${a.id === activeGradebookId ? 'selected' : ''}>${a.isImprovementPlan ? '🛟 ' : ''}${esc(a.title)} (${esc(a.dueDate)})</option>`).join('')}
              </select>
              ${activeActivity ? `<button type="button" id="gb-del-activity" class="btn btn-sm btn-danger">Eliminar</button>` : ''}
            </div>
            ${activeActivity && sectionStudents.length > 0 ? `
              <div style="display:flex;flex-direction:column;gap:0.35rem;">
                ${(activeActivity.targetStudentId ? sectionStudents.filter((s) => s.id === activeActivity.targetStudentId) : sectionStudents).map((st) => {
                  const val = activeActivity.scores?.[st.id];
                  const hasVal = val !== undefined && val !== null;
                  const pct = hasVal ? Math.round((Number(val) / (activeActivity.maxScore || 100)) * 100) : null;
                  const needsPlan = pct !== null && pct < 60 && !activeActivity.isImprovementPlan;
                  return `<div class="student-row" style="padding:0.42rem 0.65rem;">
                    <div>
                      <strong>${esc(st.fullName)}</strong>
                      ${needsPlan ? '<span class="badge badge-danger" style="margin-left:0.35rem;">&lt; 60%</span>' : ''}
                    </div>
                    <div style="display:flex;align-items:center;gap:0.35rem;">
                      <input type="number" min="0" max="${activeActivity.maxScore || 100}" class="input gb-score-input" data-gb-act="${esc(activeActivity.id)}" data-gb-st="${esc(st.id)}" value="${hasVal ? esc(val) : ''}" placeholder="—" style="width:72px;padding:0.3rem 0.45rem;text-align:center;font-weight:700;" />
                      <span style="font-size:0.75rem;color:var(--text-muted);">/${activeActivity.maxScore || 100}</span>
                      ${needsPlan ? `<button type="button" class="btn btn-sm btn-warning" data-quick-recovery="${esc(st.id)}" data-rec-sub="${esc(activeActivity.subject)}" style="min-height:28px;font-size:0.72rem;">+ Plan Mejora</button>` : ''}
                    </div>
                  </div>`;
                }).join('')}
              </div>
            ` : ''}
          ` : (global.__goClassTourActive ? `
            <div style="margin-bottom:0.55rem;"><span class="badge badge-primary">Vista previa de ejemplo · Solo visible durante la guía</span></div>
            <div style="display:flex;flex-direction:column;gap:0.35rem;">
              <div class="student-row" style="padding:0.42rem 0.65rem;border-style:dashed;">
                <strong>Ana Sofía Morales</strong>
                <div style="display:flex;align-items:center;gap:0.35rem;"><span class="badge badge-success">92 / 100</span></div>
              </div>
              <div class="student-row" style="padding:0.42rem 0.65rem;border-style:dashed;">
                <strong>Carlos Daniel Pérez</strong>
                <div style="display:flex;align-items:center;gap:0.35rem;"><span class="badge badge-neutral">78 / 100</span></div>
              </div>
              <div class="student-row" style="padding:0.42rem 0.65rem;border-style:dashed;border-color:rgba(239,68,68,0.45);">
                <div><strong>María José López</strong> <span class="badge badge-danger" style="margin-left:0.3rem;">&lt; 60%</span></div>
                <div style="display:flex;align-items:center;gap:0.35rem;"><span class="badge badge-danger">48 / 100</span><span class="badge badge-warning">+ Plan Mejora</span></div>
              </div>
            </div>
          ` : '<div class="empty-state">Agrega tu primera actividad para llevar notas y alertas de Plan de Mejora.</div>')}
        </section>
      `;
      }
    } else {
      tabBody = `
        <div class="grid-2">
          <section class="card">
            <div class="card-header">
              <h3 class="card-title">📝 Publicar Tarea</h3>
              <span class="badge ${periodStatus.recessProtected ? 'badge-danger' : 'badge-success'}">${periodStatus.recessProtected ? `Recreo ${esc(recessRange)}` : 'Listo'}</span>
            </div>
            <form id="teacher-task-form">
              <div class="grid-2">
                <div class="field">
                  <label for="tk-kind">Tipo</label>
                  <select id="tk-kind" class="select" ${periodStatus.recessProtected ? 'disabled' : ''}>
                    <option value="tarea">Tarea</option>
                    <option value="evaluacion">Evaluación</option>
                    <option value="bitacora">Aviso</option>
                  </select>
                </div>
                <div class="field">
                  <label for="tk-due">Entrega</label>
                  <input id="tk-due" type="date" class="input" ${periodStatus.recessProtected ? 'disabled' : ''} />
                </div>
              </div>
              <div class="field">
                <label for="tk-title">Título</label>
                <input id="tk-title" class="input" placeholder="ej. Guía #3" ${periodStatus.recessProtected ? 'disabled' : ''} required />
              </div>
              <div class="field">
                <label for="tk-desc">Indicaciones</label>
                <textarea id="tk-desc" class="textarea" rows="2" placeholder="Detalles breves..." ${periodStatus.recessProtected ? 'disabled' : ''}></textarea>
              </div>
              <div class="field">
                <label for="tk-classroom">Google Classroom (opcional)</label>
                <input id="tk-classroom" type="url" class="input" placeholder="https://classroom.google.com/..." ${periodStatus.recessProtected ? 'disabled' : ''} />
              </div>
              <button type="submit" class="btn btn-primary" ${periodStatus.recessProtected ? 'disabled' : ''}>Publicar</button>
            </form>
          </section>

          <section class="card">
            <div class="card-header">
              <h3 class="card-title">🤖 Asistente IA (Gemini)</h3>
              <span class="badge badge-primary">Privacidad ON</span>
            </div>
            <form id="teacher-ai-form">
              <div class="field">
                <label for="teacher-ai-topic">Tema a resumir o reforzar</label>
                <input id="teacher-ai-topic" class="input" placeholder="ej. Historia de la computadora" required />
              </div>
              <button type="submit" class="btn btn-primary" id="teacher-ai-btn">Generar Resumen</button>
            </form>
            ${lastAiReply ? `
              <div class="alert-banner alert-info" style="margin-top:0.85rem;white-space:pre-line;flex-direction:column;">
                <strong>${esc(lastAiReply.source)}</strong>
                <span>${esc(lastAiReply.reply)}</span>
              </div>
            ` : ''}
          </section>
        </div>
      `;
    }

    const tileResCount = hasAssignedClassHere
      ? (state.resources || []).filter((r) => canSeeRes(r) && r.grade === activeSection.grade && String(r.subject || '').toLowerCase() === selectedSubject.toLowerCase()).length
      : 0;
    const tileTasksCount = (state.logs || []).filter(
      (a) => canSeeRes(a) && a.grade === activeSection.grade && a.section === activeSection.section && (!hasAssignedClassHere || String(a.subject || '').toLowerCase() === selectedSubject.toLowerCase())
    ).length;
    const tileClassVal = topics.length > 0 ? `${Math.min(progress.currentTopicIndex + 1, topics.length)}/${topics.length}` : `${activeResUnit}`;

    container.innerHTML = `
      <div class="card grade-banner" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};display:flex;align-items:center;justify-content:space-between;gap:0.65rem;flex-wrap:wrap;padding:0.75rem 1rem;">
        <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
          <button type="button" id="tc-back-home" class="btn btn-sm">← Inicio</button>
          <strong style="font-size:1rem;">${esc(activeSection.grade)} · ${esc(activeSection.section)}</strong>
          ${sectionSubjects.length > 1 ? `
            <select id="teacher-subject-select" class="select" style="width:auto;padding:0.28rem 0.55rem;font-size:0.82rem;">
              ${sectionSubjects.map((s) => `<option value="${esc(s)}" ${s === selectedSubject ? 'selected' : ''}>${esc(s)}</option>`).join('')}
            </select>
          ` : `<span class="badge ${hasAssignedClassHere ? 'badge-primary' : 'badge-neutral'}">${esc(selectedSubject || 'Sin clase asignada')}</span>`}
        </div>
        <div style="display:flex;gap:0.35rem;flex-wrap:wrap;align-items:center;">
          ${isOtherDayPeriod ? `<span class="badge badge-neutral">📅 ${esc(t.getDayLabel(enteredFromDayKey))}</span>` : ''}
          ${activeRoom ? `<span class="badge badge-neutral">${esc(activeRoom)}</span>` : ''}
          ${!isOtherDayPeriod && periodStatus.currentPeriod ? `<span class="badge badge-success">${formatCountdown(periodStatus.remainingMinutes)} restantes</span>` : ''}
          <button type="button" id="open-classroom-tools-btn" class="btn btn-sm btn-primary">${global.GoClassIcons ? global.GoClassIcons.icon('sliders', 14) : ''} Herramientas</button>
        </div>
      </div>

      <div class="tc-tabs tc-stat-tiles" role="tablist" style="grid-template-columns:repeat(${isOtherDayPeriod ? 3 : 4}, minmax(0, 1fr));">
        <button type="button" class="tc-tab-btn ${teacherTab === 'clase' ? 'is-active' : ''}" data-tc-tab="clase">
          <span class="tc-tile-label">${global.GoClassIcons ? global.GoClassIcons.icon('book', 13) : ''} Clase</span>
          <span class="tc-tile-num">${esc(tileClassVal)}</span>
          <span class="tc-tile-sub">${topics.length > 0 ? 'Temas' : 'Unidad actual'}</span>
          ${pendingReminders.length ? '<span class="tc-tab-dot"></span>' : ''}
        </button>
        ${!isOtherDayPeriod ? `
        <button type="button" class="tc-tab-btn ${teacherTab === 'lista' ? 'is-active' : ''} ${!dailyAttStatus.complete && sectionStudents.length ? 'is-urgent' : ''}" data-tc-tab="lista">
          <span class="tc-tile-label">${global.GoClassIcons ? global.GoClassIcons.icon('checkSquare', 13) : ''} Lista</span>
          <span class="tc-tile-num">${dailyAttStatus.count}/${sectionStudents.length}</span>
          <span class="tc-tile-sub">${dailyAttStatus.complete ? 'Completa' : 'Pasar asistencia'}</span>
        </button>
        ` : ''}
        <button type="button" class="tc-tab-btn ${teacherTab === 'recursos' ? 'is-active' : ''}" data-tc-tab="recursos">
          <span class="tc-tile-label">${global.GoClassIcons ? global.GoClassIcons.icon('folder', 13) : ''} Recursos</span>
          <span class="tc-tile-num">${tileResCount}</span>
          <span class="tc-tile-sub">Archivos</span>
        </button>
        <button type="button" class="tc-tab-btn ${teacherTab === 'tareas' ? 'is-active' : ''}" data-tc-tab="tareas">
          <span class="tc-tile-label">${global.GoClassIcons ? global.GoClassIcons.icon('edit', 13) : ''} Tareas</span>
          <span class="tc-tile-num">${tileTasksCount}</span>
          <span class="tc-tile-sub">Activas</span>
        </button>
      </div>

      ${!isOtherDayPeriod ? (() => {
        const prevAbs = db.getPreviousClassAbsences(activeSection.grade, activeSection.section);
        if (!prevAbs.items.length) return '';
        const nowD = t.getCurrentDate();
        const yest = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() - 1);
        const pad2 = (n) => String(n).padStart(2, '0');
        const yestStr = `${yest.getFullYear()}-${pad2(yest.getMonth() + 1)}-${pad2(yest.getDate())}`;
        let dateLabel = prevAbs.date;
        if (prevAbs.date === yestStr) {
          dateLabel = 'Ayer';
        } else {
          const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(prevAbs.date);
          if (m) {
            const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
            const dk = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'][dt.getDay()];
            dateLabel = `${t.getDayLabel(dk).slice(0, 3)} ${m[3]}/${m[2]}`;
          }
        }
        return `
          <div class="alert-banner alert-warning" style="margin-bottom:0.85rem;font-size:0.82rem;align-items:flex-start;border-left:4px solid #f59e0b;">
            <span>📋</span>
            <div style="display:flex;flex-direction:column;gap:0.2rem;">
              <strong>No asistieron en la clase anterior (${esc(dateLabel)})</strong>
              ${prevAbs.items.map((it) => `<div><strong>${esc(it.student.fullName)}</strong> · ${it.status === 'absent_excused' ? 'Permiso' : 'Falta'}</div>`).join('')}
            </div>
          </div>
        `;
      })() : ''}

      ${tabBody}
    `;

    // ---------- Handlers de Pantalla 2 ----------
    container.querySelector('#tc-back-home').addEventListener('click', () => {
      if (ctx.sound) ctx.sound.tap();
      teacherScreen = 'home';
      ctx.render();
    });
    const subSel = container.querySelector('#teacher-subject-select');
    if (subSel) {
      subSel.addEventListener('change', () => {
        selectedSubject = subSel.value;
        ctx.render();
      });
    }
    container.querySelectorAll('[data-tc-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        teacherTab = b.dataset.tcTab;
        ctx.render();
      });
    });

    // Herramientas de Aula (Ruleta, Equipos, Puntos, Conducta)
    const toolsBtn = container.querySelector('#open-classroom-tools-btn');
    if (toolsBtn) {
      toolsBtn.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        let activeTool = 'ruleta'; // 'ruleta' | 'equipos' | 'puntos' | 'conducta'
        const presentStudents = sectionStudents.filter((st) => {
          const s = attMap.get(st.id)?.status;
          return s !== 'absent' && s !== 'absent_excused';
        });
        const secKey = activeSection.key;
        if (!roulettePickedBySection.has(secKey)) roulettePickedBySection.set(secKey, new Set());
        let lastWinner = null;
        let lastTeams = [];

        function renderToolsModal() {
          const pickedSet = roulettePickedBySection.get(secKey);
          const remaining = presentStudents.filter((st) => !pickedSet.has(st.id));
          let body = '';

          if (activeTool === 'ruleta') {
            body = `
              <p style="font-size:0.82rem;color:var(--text-muted);margin:0 0 0.7rem;">
                Participantes presentes hoy: <strong>${presentStudents.length}</strong> · Faltan por pasar: <strong>${remaining.length}</strong>
              </p>
              <div style="padding:1.1rem;border-radius:14px;background:var(--surface-muted);border:2px dashed var(--brand-primary);text-align:center;margin-bottom:0.8rem;">
                <div style="font-size:1.35rem;font-weight:900;color:var(--brand-primary-dark);">
                  ${lastWinner ? `🎉 ${esc(lastWinner.fullName)}` : 'Toca Girar para elegir al azar'}
                </div>
                ${lastWinner ? `<div style="margin-top:0.55rem;"><button type="button" id="tool-winner-star" class="btn btn-sm btn-warning">⭐ +1 Participación (${db.getStudentPoints(lastWinner.id)} pts)</button></div>` : ''}
              </div>
              <div style="display:flex;gap:0.45rem;justify-content:center;flex-wrap:wrap;">
                <button type="button" id="tool-spin-btn" class="btn btn-primary" ${presentStudents.length === 0 ? 'disabled' : ''}>🎲 Girar Ruleta</button>
                <button type="button" id="tool-reset-roulette" class="btn btn-sm">Reiniciar lista</button>
              </div>
            `;
          } else if (activeTool === 'equipos') {
            body = `
              <div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;margin-bottom:0.75rem;">
                <span style="font-size:0.82rem;font-weight:700;">Armar grupos de:</span>
                ${[2, 3, 4, 5].map((n) => `<button type="button" class="btn btn-sm btn-primary" data-make-teams="${n}">${n}</button>`).join('')}
                <span style="font-size:0.76rem;color:var(--text-muted);">(${presentStudents.length} presentes)</span>
              </div>
              ${lastTeams.length ? `
                <div class="grid-2" style="max-height:260px;overflow-y:auto;">
                  ${lastTeams.map((grp, idx) => `<div class="check-tile">
                    <strong style="font-size:0.82rem;color:var(--brand-primary);">Equipo ${idx + 1}</strong>
                    ${grp.map((st) => `<span style="font-size:0.8rem;">• ${esc(st.fullName)}</span>`).join('')}
                  </div>`).join('')}
                </div>
              ` : '<div class="empty-state" style="padding:0.8rem;">Elige el tamaño del grupo para mezclar a los presentes al azar.</div>'}
            `;
          } else if (activeTool === 'puntos') {
            body = `
              <div style="display:flex;flex-direction:column;gap:0.35rem;max-height:290px;overflow-y:auto;">
                ${sectionStudents.map((st) => `
                  <div class="student-row" style="padding:0.4rem 0.65rem;">
                    <strong>${esc(st.fullName)}</strong>
                    <div style="display:flex;align-items:center;gap:0.35rem;">
                      <button type="button" class="btn btn-sm" data-pt-st="${esc(st.id)}" data-pt-d="-1" style="min-height:28px;">−</button>
                      <span class="badge badge-warning" style="min-width:56px;justify-content:center;">⭐ ${db.getStudentPoints(st.id)}</span>
                      <button type="button" class="btn btn-sm btn-primary" data-pt-st="${esc(st.id)}" data-pt-d="1" style="min-height:28px;">+1</button>
                    </div>
                  </div>
                `).join('')}
              </div>
            `;
          } else {
            const bLogs = db.getSectionBehaviorLogs(activeSection.grade, activeSection.section).slice(0, 8);
            body = `
              <form id="tool-beh-form" style="margin-bottom:0.8rem;">
                <div class="grid-2">
                  <div class="field"><label class="mini-label">Estudiante</label><select id="tb-st" class="select" required>${sectionStudents.map((st) => `<option value="${esc(st.id)}">${esc(st.fullName)}</option>`).join('')}</select></div>
                  <div class="field"><label class="mini-label">Tipo</label><select id="tb-kind" class="select"><option value="positivo">🌟 Reconocimiento</option><option value="atencion">⚠️ Llamado de atención</option></select></div>
                </div>
                <div class="field"><label class="mini-label">Nota breve</label><input id="tb-note" class="input" placeholder="ej. Excelente apoyo en laboratorio / Uso de celular" required /></div>
                <button type="submit" class="btn btn-primary btn-sm">Guardar registro</button>
              </form>
              ${bLogs.length ? `
                <div style="display:flex;flex-direction:column;gap:0.3rem;max-height:150px;overflow-y:auto;">
                  ${bLogs.map((bl) => {
                    const st = state.students.find((x) => x.id === bl.studentId);
                    return `<div class="student-row" style="padding:0.35rem 0.6rem;font-size:0.78rem;">
                      <span>${bl.kind === 'positivo' ? '🌟' : '⚠️'} <strong>${esc(st ? st.fullName : 'Estudiante')}:</strong> ${esc(bl.note)}</span>
                      <span style="color:var(--text-muted);">${esc(bl.date)}</span>
                    </div>`;
                  }).join('')}
                </div>
              ` : ''}
            `;
          }

          ctx.openModal(`
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.65rem;">
              <h3 style="margin:0;">🧰 Herramientas · ${esc(activeSection.grade)} ${esc(activeSection.section)}</h3>
              <button type="button" class="btn btn-sm" data-close-modal>Cerrar</button>
            </div>
            <div class="tc-tabs" style="grid-template-columns:repeat(4,1fr);margin-bottom:0.8rem;">
              <button type="button" class="tc-tab-btn ${activeTool === 'ruleta' ? 'is-active' : ''}" data-tool-tab="ruleta">🎲 Ruleta</button>
              <button type="button" class="tc-tab-btn ${activeTool === 'equipos' ? 'is-active' : ''}" data-tool-tab="equipos">👥 Equipos</button>
              <button type="button" class="tc-tab-btn ${activeTool === 'puntos' ? 'is-active' : ''}" data-tool-tab="puntos">⭐ Puntos</button>
              <button type="button" class="tc-tab-btn ${activeTool === 'conducta' ? 'is-active' : ''}" data-tool-tab="conducta">📝 Conducta</button>
            </div>
            ${body}
          `, (modal) => {
            modal.querySelectorAll('[data-tool-tab]').forEach((b) => {
              b.addEventListener('click', () => { if (ctx.sound) ctx.sound.tap(); activeTool = b.dataset.toolTab; renderToolsModal(); });
            });
            const spinBtn = modal.querySelector('#tool-spin-btn');
            if (spinBtn) {
              spinBtn.addEventListener('click', () => {
                let pool = presentStudents.filter((st) => !pickedSet.has(st.id));
                if (pool.length === 0) {
                  pickedSet.clear();
                  pool = [...presentStudents];
                }
                const chosen = pool[Math.floor(Math.random() * pool.length)];
                if (chosen) {
                  pickedSet.add(chosen.id);
                  lastWinner = chosen;
                  if (ctx.sound) ctx.sound.celebrate();
                  renderToolsModal();
                }
              });
            }
            const winStar = modal.querySelector('#tool-winner-star');
            if (winStar && lastWinner) {
              winStar.addEventListener('click', () => {
                db.addStudentPoint(lastWinner.id, 1);
                if (ctx.sound) ctx.sound.success();
                renderToolsModal();
              });
            }
            const rstRoulette = modal.querySelector('#tool-reset-roulette');
            if (rstRoulette) {
              rstRoulette.addEventListener('click', () => {
                pickedSet.clear();
                lastWinner = null;
                renderToolsModal();
              });
            }
            modal.querySelectorAll('[data-make-teams]').forEach((b) => {
              b.addEventListener('click', () => {
                const sz = Number(b.dataset.makeTeams) || 2;
                const shuffled = [...presentStudents].sort(() => Math.random() - 0.5);
                lastTeams = [];
                for (let i = 0; i < shuffled.length; i += sz) {
                  lastTeams.push(shuffled.slice(i, i + sz));
                }
                if (ctx.sound) ctx.sound.success();
                renderToolsModal();
              });
            });
            modal.querySelectorAll('[data-pt-st]').forEach((b) => {
              b.addEventListener('click', () => {
                db.addStudentPoint(b.dataset.ptSt, Number(b.dataset.ptD));
                if (ctx.sound) ctx.sound.tap();
                renderToolsModal();
              });
            });
            const bForm = modal.querySelector('#tool-beh-form');
            if (bForm) {
              bForm.addEventListener('submit', (e) => {
                e.preventDefault();
                try {
                  db.addBehaviorLog({
                    studentId: modal.querySelector('#tb-st').value,
                    teacherId: activeTeacher?.id || '',
                    grade: activeSection.grade,
                    section: activeSection.section,
                    kind: modal.querySelector('#tb-kind').value,
                    note: modal.querySelector('#tb-note').value
                  });
                  if (ctx.sound) ctx.sound.success();
                  renderToolsModal();
                } catch (err) { ctx.toast(err.message); }
              });
            }
          });
        }
        renderToolsModal();
      });
    }

    // Biblioteca de Recursos (Contenidos / Actividades + Carpetas + Arrastrar y Soltar + Visor integrado PDF/Word)
    async function processDroppedFiles(fileList) {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      const curTabObj = db.getResourceTabs(activeSection.grade, selectedSubject).find((tb) => tb.id === resCategory);
      const isMat = Boolean(curTabObj && curTabObj.keepRawFormat && curTabObj.kind !== 'anuncio');
      let savedCount = 0;
      let docxCount = 0;
      let cloudCount = 0;
      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (!isMat && !lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
          ctx.toast(`"${file.name}" omitido: sube PDF o Word (.docx). Para otros formatos usa la pestaña Material.`);
          continue;
        }
        if (file.size > global.GoClassFiles.MAX_FILE_BYTES) {
          ctx.toast(`"${file.name}" supera 5 MB. Usa enlace de Google Drive.`);
          continue;
        }
        try {
          const blobId = `BLOB-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          const baseTitle = isMat ? file.name.replace(/\.[^/.]+$/, '') : file.name.replace(/\.(pdf|docx)$/i, '');
          let fileToStore = file;
          let finalName = file.name;
          let storedType = isMat ? 'file' : 'pdf';
          if (!isMat && lower.endsWith('.docx')) {
            fileToStore = await global.GoClassFiles.convertDocxToPdfBlob(file, baseTitle);
            finalName = `${baseTitle}.pdf`;
            docxCount++;
          }
          const uploadRes = await global.GoClassFiles.saveBlob(blobId, fileToStore);
          if (uploadRes && uploadRes.cloudSynced) cloudCount++;
          db.addResource({
            teacherId: activeTeacher?.id || '',
            grade: activeSection.grade,
            subject: selectedSubject,
            unit: activeResUnit,
            category: resCategory,
            folderId: resFolderId,
            title: baseTitle,
            fileType: storedType,
            fileName: finalName,
            fileSize: fileToStore.size,
            blobId,
            externalUrl: '',
            pinnedToUnit: true,
            visibleToStudents: false
          });
          savedCount++;
        } catch (err) {
          ctx.toast(err.message);
        }
      }
      if (savedCount > 0) {
        if (ctx.sound) ctx.sound.success();
        const cloudNote = cloudCount === savedCount ? ' Disponible en la nube.' : ' Guardado en este dispositivo (sin nube).';
        ctx.toast((isMat
          ? `${savedCount} material(es) guardado(s) en su formato original (🔒 Solo docente).`
          : docxCount > 0
            ? `${savedCount} archivo(s) guardado(s). Word convertido solo texto: si tenía tablas o imágenes, súbelo como PDF.`
            : `${savedCount} archivo(s) agregado(s) en formato PDF.`) + cloudNote);
        ctx.render();
      }
    }

    const dropzone = container.querySelector('#res-dropzone');
    const dropInput = container.querySelector('#res-drop-input');
    if (dropzone && dropInput) {
      dropzone.addEventListener('click', () => dropInput.click());
      dropInput.addEventListener('change', () => {
        processDroppedFiles(dropInput.files);
        dropInput.value = '';
      });
      ['dragenter', 'dragover'].forEach((evName) => {
        dropzone.addEventListener(evName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.classList.add('is-dragover');
        });
      });
      ['dragleave', 'drop'].forEach((evName) => {
        dropzone.addEventListener(evName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.classList.remove('is-dragover');
        });
      });
      dropzone.addEventListener('drop', (e) => {
        processDroppedFiles(e.dataTransfer?.files);
      });
    }

    const resUnitSel = container.querySelector('#res-unit-select');
    if (resUnitSel) {
      resUnitSel.addEventListener('change', () => { resUnit = Number(resUnitSel.value) || 1; resFolderId = ''; ctx.render(); });
    }
    container.querySelectorAll('[data-res-cat]').forEach((b) => {
      b.addEventListener('click', () => { if (ctx.sound) ctx.sound.tap(); resCategory = b.dataset.resCat; resFolderId = ''; ctx.render(); });
    });
    container.querySelectorAll('[data-edit-res-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        const curTab = db.getResourceTabs(activeSection.grade, selectedSubject).find((tb) => tb.id === b.dataset.editResTab);
        if (!curTab) return;
        const iconChoices = ['📘', '📝', '🧰', '📢', '📁', '📚', '🧪', '🎥', '📄', '💡', '🎯', '🛠️', '🏆', '📎'];
        ctx.openModal(`
          <h3 style="margin-top:0;">✏️ Editar pestaña</h3>
          <form id="edit-res-tab-form">
            <div class="field">
              <label for="ert-label">Nombre</label>
              <input id="ert-label" class="input" value="${esc(curTab.label)}" required />
            </div>
            <div class="field">
              <label for="ert-icon">Ícono</label>
              <select id="ert-icon" class="select">
                ${iconChoices.map((ic) => `<option value="${ic}" ${curTab.icon === ic ? 'selected' : ''}>${ic}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="ert-kind">Tipo de espacio</label>
              <select id="ert-kind" class="select">
                <option value="files" ${curTab.kind !== 'anuncio' ? 'selected' : ''}>Archivos y enlaces (con carpetas)</option>
                <option value="anuncio" ${curTab.kind === 'anuncio' ? 'selected' : ''}>Anuncios / cuadro de texto con enlaces</option>
              </select>
            </div>
            <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.84rem;font-weight:700;margin-bottom:0.85rem;cursor:pointer;">
              <input id="ert-raw" type="checkbox" ${curTab.keepRawFormat ? 'checked' : ''} /> Conservar formato original al subir archivos
            </label>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Guardar cambios</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#edit-res-tab-form').addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              db.updateResourceTab({
                grade: activeSection.grade,
                subject: selectedSubject,
                id: curTab.id,
                label: modal.querySelector('#ert-label').value,
                icon: modal.querySelector('#ert-icon').value,
                kind: modal.querySelector('#ert-kind').value,
                keepRawFormat: modal.querySelector('#ert-raw').checked
              });
              if (ctx.sound) ctx.sound.success();
              ctx.closeModal();
              ctx.render();
            } catch (err) { ctx.toast(err.message); }
          });
        });
      });
    });
    container.querySelectorAll('[data-del-res-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!confirm('¿Eliminar esta pestaña de tu materia? Los archivos ya guardados seguirán en el sistema.')) return;
        db.deleteResourceTab(b.dataset.delResTab, activeSection.grade, selectedSubject);
        const rem = db.getResourceTabs(activeSection.grade, selectedSubject);
        resCategory = rem[0]?.id || '';
        resFolderId = '';
        ctx.render();
      });
    });
    const addTabBtn = container.querySelector('#res-add-tab-btn');
    if (addTabBtn) {
      addTabBtn.addEventListener('click', () => {
        const iconChoices = ['📁', '📚', '🧪', '🎥', '📄', '💡', '🎯', '🛠️', '🏆', '📎'];
        ctx.openModal(`
          <h3 style="margin-top:0;">➕ Nueva pestaña en ${esc(selectedSubject)}</h3>
          <form id="new-res-tab-form">
            <div class="field">
              <label for="nrt-label">Nombre</label>
              <input id="nrt-label" class="input" placeholder="ej. Laboratorios, Videos, Guías..." required />
            </div>
            <div class="field">
              <label for="nrt-icon">Ícono</label>
              <select id="nrt-icon" class="select">
                ${iconChoices.map((ic) => `<option value="${ic}">${ic}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="nrt-kind">Tipo de espacio</label>
              <select id="nrt-kind" class="select">
                <option value="files">Archivos y enlaces (con carpetas)</option>
                <option value="anuncio">Anuncios / cuadro de texto con enlaces</option>
              </select>
            </div>
            <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.84rem;font-weight:700;margin-bottom:0.85rem;cursor:pointer;">
              <input id="nrt-raw" type="checkbox" checked /> Conservar formato original al subir archivos
            </label>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Crear pestaña</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#new-res-tab-form').addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              const created = db.addResourceTab({
                grade: activeSection.grade,
                subject: selectedSubject,
                label: modal.querySelector('#nrt-label').value,
                icon: modal.querySelector('#nrt-icon').value,
                kind: modal.querySelector('#nrt-kind').value,
                keepRawFormat: modal.querySelector('#nrt-raw').checked
              });
              resCategory = created.id;
              resFolderId = '';
              if (ctx.sound) ctx.sound.success();
              ctx.closeModal();
              ctx.render();
            } catch (err) { ctx.toast(err.message); }
          });
        });
      });
    }
    container.querySelectorAll('[data-toggle-tree]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const fid = b.dataset.toggleTree;
        if (expandedFolders.has(fid)) expandedFolders.delete(fid);
        else expandedFolders.add(fid);
        ctx.render();
      });
    });
    container.querySelectorAll('[data-add-subfolder]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const parentId = b.dataset.addSubfolder;
        ctx.openModal(`
          <h3 style="margin-top:0;">📁 Nueva Subcarpeta</h3>
          <form id="new-subfolder-form">
            <div class="field"><label for="nsf-name">Nombre de subcarpeta</label><input id="nsf-name" class="input" placeholder="ej. Ejercicios / Guías" required /></div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Crear</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#new-subfolder-form').addEventListener('submit', (ev) => {
            ev.preventDefault();
            try {
              const created = db.addResourceFolder({
                teacherId: activeTeacher?.id || '',
                grade: activeSection.grade,
                subject: selectedSubject,
                unit: activeResUnit,
                category: resCategory,
                parentFolderId: parentId,
                name: modal.querySelector('#nsf-name').value
              });
              expandedFolders.add(parentId);
              resFolderId = created.id;
              if (ctx.sound) ctx.sound.success();
              ctx.closeModal();
              ctx.render();
            } catch (err) { ctx.toast(err.message); }
          });
        });
      });
    });
    container.querySelectorAll('[data-res-folder]').forEach((b) => {
      b.addEventListener('click', () => {
        const fid = b.dataset.resFolder;
        const treeKey = fid || '__root__';
        if (resFolderId === fid && resDropzoneOpen) {
          if (expandedFolders.has(treeKey)) expandedFolders.delete(treeKey);
          else expandedFolders.add(treeKey);
          resDropzoneOpen = false;
        } else {
          resFolderId = fid;
          expandedFolders.add(treeKey);
          resDropzoneOpen = true;
        }
        ctx.render();
      });
    });
    container.querySelectorAll('[data-move-to-folder]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = (state.resources || []).find((x) => x.id === b.dataset.moveToFolder);
        if (!r) return;
        const allF = (state.resourceFolders || []).filter(
          (f) => f.grade === activeSection.grade && f.subject.toLowerCase() === selectedSubject.toLowerCase() && Number(f.unit) === activeResUnit && f.category === resCategory
        );
        ctx.openModal(`
          <h3 style="margin-top:0;">📁 Mover archivo</h3>
          <p style="font-size:0.84rem;color:var(--text-muted);margin-top:-0.3rem;">${esc(r.title)}</p>
          <form id="move-file-folder-form">
            <div class="field">
              <label for="mf-dest">Carpeta destino</label>
              <select id="mf-dest" class="select">
                <option value="" ${!r.folderId ? 'selected' : ''}>Carpeta principal</option>
                ${allF.map((f) => `<option value="${esc(f.id)}" ${r.folderId === f.id ? 'selected' : ''}>📁 ${esc(f.name)}</option>`).join('')}
              </select>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Mover</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#move-file-folder-form').addEventListener('submit', (ev) => {
            ev.preventDefault();
            const dest = modal.querySelector('#mf-dest').value;
            db.updateResource(r.id, { folderId: dest });
            expandedFolders.add(dest || '__root__');
            if (ctx.sound) ctx.sound.success();
            ctx.closeModal();
            ctx.render();
          });
        });
      });
    });
    container.querySelectorAll('[data-del-folder]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        db.deleteResourceFolder(b.dataset.delFolder);
        resFolderId = '';
        ctx.render();
      });
    });
    const addFolderBtn = container.querySelector('#res-add-folder-btn');
    if (addFolderBtn) {
      addFolderBtn.addEventListener('click', () => {
        const curTab = db.getResourceTabs(activeSection.grade, selectedSubject).find((tb) => tb.id === resCategory);
        const isSub = Boolean(resFolderId);
        ctx.openModal(`
          <h3 style="margin-top:0;">📁 ${isSub ? 'Nueva Subcarpeta' : `Nueva Carpeta (${esc(curTab ? curTab.label : 'Recursos')})`}</h3>
          <form id="new-folder-form">
            <div class="field"><label for="nf-name">Nombre de ${isSub ? 'subcarpeta' : 'carpeta'}</label><input id="nf-name" class="input" placeholder="ej. Semana 1 / Guías de Lab" required /></div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Crear</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#new-folder-form').addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              db.addResourceFolder({
                teacherId: activeTeacher?.id || '',
                grade: activeSection.grade,
                subject: selectedSubject,
                unit: activeResUnit,
                category: resCategory,
                parentFolderId: isSub ? resFolderId : '',
                name: modal.querySelector('#nf-name').value
              });
              if (ctx.sound) ctx.sound.success();
              ctx.closeModal();
              ctx.render();
            } catch (err) { ctx.toast(err.message); }
          });
        });
      });
    }
    const annForm = container.querySelector('#res-announcement-form');
    if (annForm) {
      annForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const title = container.querySelector('#ann-title').value.trim();
        const body = container.querySelector('#ann-body').value.trim();
        const url = container.querySelector('#ann-url').value.trim();
        const targetUnit = Number(container.querySelector('#ann-unit')?.value) || activeResUnit;
        const allGradeSecs = sections.filter((s) => s.grade === activeSection.grade).map((s) => s.section);
        const pickedSecs = Array.from(container.querySelectorAll('.ann-sec-check:checked')).map((el) => el.value);
        if (!pickedSecs.length) return ctx.toast('Marca al menos una sección.');
        const allPicked = pickedSecs.length >= allGradeSecs.length;
        const visibleToStudents = Boolean(container.querySelector('#ann-visible-students')?.checked);
        try {
          db.addResource({
            teacherId: activeTeacher?.id || '',
            grade: activeSection.grade,
            subject: selectedSubject,
            unit: targetUnit,
            category: resCategory,
            title,
            body,
            fileType: 'anuncio',
            externalUrl: url,
            pinnedToUnit: allPicked,
            targetSection: allPicked ? '' : (pickedSecs.length === 1 ? pickedSecs[0] : ''),
            targetSections: allPicked ? null : pickedSecs,
            visibleToStudents
          });
          resUnit = targetUnit;
          if (ctx.sound) ctx.sound.success();
          ctx.toast(visibleToStudents ? 'Publicado para alumnos.' : 'Guardado (🔒 Solo docente).');
          ctx.render();
        } catch (err) { ctx.toast(err.message); }
      });
    }
    container.querySelectorAll('[data-dl-res]').forEach((b) => {
      b.addEventListener('click', async () => {
        const r = (state.resources || []).find((x) => x.id === b.dataset.dlRes);
        if (!r || !r.blobId) return;
        const blob = await global.GoClassFiles.getBlob(r.blobId);
        if (!blob) return ctx.toast('Archivo no disponible en la nube ni en este dispositivo.');
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = r.fileName || r.title || 'archivo';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2500);
      });
    });
    const addFileBtn = container.querySelector('#res-add-file-btn');
    if (addFileBtn) {
      addFileBtn.addEventListener('click', () => {
        const folders = (state.resourceFolders || []).filter(
          (f) => f.grade === activeSection.grade && f.subject.toLowerCase() === selectedSubject.toLowerCase() && Number(f.unit) === activeResUnit && f.category === resCategory
        );
        ctx.openModal(`
          <h3 style="margin-top:0;">➕ Agregar ${resCategory === 'contenido' ? 'Contenido' : 'Actividad'} · ${esc(db.getUnitLabel(activeResUnit))}</h3>
          <form id="new-res-form">
            <div class="field"><label for="nr-title">Título</label><input id="nr-title" class="input" placeholder="ej. Guía 1 - Historia de la Computadora" required /></div>
            <div class="field">
              <label for="nr-unit">Unidad</label>
              <select id="nr-unit" class="select">
                ${db.getSchoolUnits().map((u) => `<option value="${u}" ${activeResUnit === u ? 'selected' : ''}>${esc(db.getUnitLabel(u))}</option>`).join('')}
              </select>
            </div>
            ${folders.length ? `
              <div class="field">
                <label for="nr-folder">Carpeta (opcional)</label>
                <select id="nr-folder" class="select">
                  <option value="">Sin carpeta</option>
                  ${folders.map((f) => `<option value="${esc(f.id)}" ${f.id === resFolderId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}
                </select>
              </div>
            ` : ''}
            <div class="field">
              <label for="nr-file">${resCategory === 'material' ? 'Subir archivo (formato original, sin convertir) — Máximo 5 MB' : 'Subir archivo PDF o Word (.docx) — Máximo 5 MB'}</label>
              <input id="nr-file" type="file" ${resCategory === 'material' ? '' : 'accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"'} class="input" />
              <div style="font-size:0.74rem;color:var(--text-muted);margin-top:0.25rem;line-height:1.4;">${resCategory === 'material' ? 'Se conserva tal cual para que el estudiante lo descargue en su formato original.' : 'En Word solo se conserva el texto. Si tu documento tiene tablas, imágenes o gráficos, súbelo como PDF. <a href="https://www.ilovepdf.com/es/word_a_pdf" target="_blank" rel="noopener noreferrer" style="color:var(--brand-primary);font-weight:700;">Convertir Word a PDF ↗</a>'}</div>
            </div>
            <div class="field">
              <label for="nr-url">O pegar enlace de Google Drive / Docs (para archivos mayores a 5 MB)</label>
              <input id="nr-url" type="url" class="input" placeholder="https://drive.google.com/..." />
            </div>
            <div class="field">
              <label>Disponible en secciones de ${esc(activeSection.grade)}</label>
              <div style="display:flex;gap:0.45rem;flex-wrap:wrap;margin-top:0.25rem;">
                ${sections.filter((s) => s.grade === activeSection.grade).map((s) => `
                  <label style="display:inline-flex;align-items:center;gap:0.3rem;padding:0.28rem 0.6rem;border:1px solid var(--border);border-radius:999px;font-size:0.82rem;cursor:pointer;background:var(--surface-muted);">
                    <input type="checkbox" class="nr-sec-check" value="${esc(s.section)}" checked /> Sección ${esc(s.section)}
                  </label>
                `).join('')}
              </div>
            </div>
            <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.86rem;font-weight:700;margin-bottom:0.85rem;cursor:pointer;">
              <input id="nr-visible-students" type="checkbox" /> Visible para estudiantes (si no marcas, solo lo verás tú)
            </label>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Guardar</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#new-res-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const title = modal.querySelector('#nr-title').value.trim();
            const targetUnit = Number(modal.querySelector('#nr-unit')?.value) || activeResUnit;
            const folderId = modal.querySelector('#nr-folder')?.value || '';
            const file = modal.querySelector('#nr-file').files?.[0] || null;
            const url = modal.querySelector('#nr-url').value.trim();
            const allGradeSecs = sections.filter((s) => s.grade === activeSection.grade).map((s) => s.section);
            const checkedSecs = Array.from(modal.querySelectorAll('.nr-sec-check:checked')).map((el) => el.value);
            if (!checkedSecs.length) return ctx.toast('Marca al menos una sección.');
            const isAllSecs = checkedSecs.length >= allGradeSecs.length;
            const targetSection = isAllSecs ? '' : (checkedSecs.length === 1 ? checkedSecs[0] : '');
            const targetSections = isAllSecs ? null : checkedSecs;
            const visibleToStudents = Boolean(modal.querySelector('#nr-visible-students')?.checked);
            const pinnedToUnit = isAllSecs;
            if (!file && !url) return ctx.toast('Sube un archivo PDF/Word o pega un enlace.');

            const curTabModal = db.getResourceTabs(activeSection.grade, selectedSubject).find((tb) => tb.id === resCategory);
            const isMatModal = Boolean(curTabModal && curTabModal.keepRawFormat && curTabModal.kind !== 'anuncio');
            try {
              let blobId = '';
              let fileType = 'link';
              let fileName = '';
              let fileSize = 0;
              let wasDocx = false;
              let cloudSynced = false;
              if (file) {
                const isMat = isMatModal;
                const lower = file.name.toLowerCase();
                if (!isMat && !lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
                  return ctx.toast('Solo se admiten archivos PDF, Word (.docx) o enlaces. Para otros formatos usa Material.');
                }
                if (file.size > global.GoClassFiles.MAX_FILE_BYTES) {
                  return ctx.toast('El archivo supera el límite de 5 MB. Usa un enlace de Google Drive.');
                }
                blobId = `BLOB-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
                let fileToStore = file;
                let finalName = file.name;
                if (!isMat && lower.endsWith('.docx')) {
                  fileToStore = await global.GoClassFiles.convertDocxToPdfBlob(file, title);
                  finalName = file.name.replace(/\.docx$/i, '.pdf');
                  wasDocx = true;
                }
                const uploadRes = await global.GoClassFiles.saveBlob(blobId, fileToStore);
                cloudSynced = Boolean(uploadRes && uploadRes.cloudSynced);
                fileType = isMat ? 'file' : 'pdf';
                fileName = finalName;
                fileSize = fileToStore.size;
              }
              db.addResource({
                teacherId: activeTeacher?.id || '',
                grade: activeSection.grade,
                subject: selectedSubject,
                unit: targetUnit,
                category: resCategory,
                folderId,
                title,
                fileType,
                fileName,
                fileSize,
                blobId,
                externalUrl: url,
                pinnedToUnit,
                targetSection,
                targetSections,
                visibleToStudents
              });
              if (ctx.sound) ctx.sound.success();
              if (wasDocx) {
                ctx.toast('Word convertido (solo texto). Si tenía tablas, imágenes o gráficos, súbelo como PDF.');
              }
              ctx.closeModal();
              ctx.render();
              ctx.toast(file ? (cloudSynced ? 'Subido y disponible en la nube.' : 'Guardado solo en este dispositivo (sin nube).') : 'Enlace guardado.');
            } catch (err) {
              ctx.toast(err.message);
            }
          });
        });
      });
    }
    container.querySelectorAll('[data-del-res]').forEach((b) => {
      b.addEventListener('click', () => { db.deleteResource(b.dataset.delRes); ctx.render(); });
    });
    container.querySelectorAll('[data-toggle-res-visible]').forEach((b) => {
      b.addEventListener('click', () => {
        const r = (state.resources || []).find((x) => x.id === b.dataset.toggleResVisible);
        if (!r) return;
        const nextVis = r.visibleToStudents !== true;
        db.updateResource(r.id, { visibleToStudents: nextVis });
        if (ctx.sound) ctx.sound.tap();
        ctx.toast(nextVis ? 'Recurso visible para estudiantes.' : 'Recurso oculto (solo visible para docente).');
        ctx.render();
      });
    });
    container.querySelectorAll('[data-toggle-res-scope]').forEach((b) => {
      b.addEventListener('click', () => {
        const r = (state.resources || []).find((x) => x.id === b.dataset.toggleResScope);
        if (!r) return;
        const gSecs = sections.filter((s) => s.grade === activeSection.grade).map((s) => s.section);
        const curSet = new Set(
          Array.isArray(r.targetSections) && r.targetSections.length > 0
            ? r.targetSections
            : (r.targetSection ? [r.targetSection] : gSecs)
        );
        ctx.openModal(`
          <h3 style="margin-top:0;">📌 Secciones disponibles</h3>
          <p style="font-size:0.84rem;color:var(--text-muted);margin-top:-0.3rem;">${esc(r.title)}</p>
          <form id="res-scope-form">
            <div style="display:flex;gap:0.45rem;flex-wrap:wrap;margin:0.8rem 0 1rem;">
              ${gSecs.map((sn) => `
                <label style="display:inline-flex;align-items:center;gap:0.35rem;padding:0.35rem 0.7rem;border:1px solid var(--border);border-radius:999px;font-size:0.86rem;cursor:pointer;background:var(--surface-muted);">
                  <input type="checkbox" class="rs-check" value="${esc(sn)}" ${curSet.has(sn) ? 'checked' : ''} /> Sección ${esc(sn)}
                </label>
              `).join('')}
            </div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Guardar</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#res-scope-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const picked = Array.from(modal.querySelectorAll('.rs-check:checked')).map((el) => el.value);
            if (!picked.length) return ctx.toast('Marca al menos una sección.');
            const allPicked = picked.length >= gSecs.length;
            db.updateResource(r.id, {
              targetSection: allPicked ? '' : (picked.length === 1 ? picked[0] : ''),
              targetSections: allPicked ? null : picked,
              pinnedToUnit: allPicked
            });
            if (ctx.sound) ctx.sound.success();
            ctx.closeModal();
            ctx.render();
          });
        });
      });
    });
    container.querySelectorAll('[data-move-res]').forEach((b) => {
      b.addEventListener('click', () => {
        const visibleIds = Array.from(container.querySelectorAll('[data-res-row-id]')).map((el) => el.dataset.resRowId);
        db.moveResourceOrder(visibleIds, b.dataset.moveRes, Number(b.dataset.moveD));
        if (ctx.sound) ctx.sound.tap();
        ctx.render();
      });
    });

    // Arrastrar y soltar en vivo para reordenar documentos (sin zonas muertas)
    const sortList = container.querySelector('#res-sortable-list');
    if (sortList) {
      let draggingEl = null;
      let orderChanged = false;

      sortList.querySelectorAll('[data-res-row-id]').forEach((rowEl) => {
        rowEl.addEventListener('dragstart', (e) => {
          draggingEl = rowEl;
          orderChanged = false;
          rowEl.classList.add('is-dragging');
          e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', rowEl.dataset.resRowId || ''); } catch (_) {}
        });
        rowEl.addEventListener('dragend', () => {
          if (draggingEl) draggingEl.classList.remove('is-dragging');
          if (orderChanged) {
            const ids = Array.from(sortList.querySelectorAll('[data-res-row-id]')).map((el) => el.dataset.resRowId);
            db.reorderResourcesByIds(ids);
            if (ctx.sound) ctx.sound.tap();
            ctx.render();
          }
          draggingEl = null;
          orderChanged = false;
        });
      });

      sortList.addEventListener('dragover', (e) => {
        if (!draggingEl) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const siblings = Array.from(sortList.querySelectorAll('[data-res-row-id]:not(.is-dragging)'));
        let nextSibling = null;
        for (const sib of siblings) {
          const rect = sib.getBoundingClientRect();
          if (e.clientY < rect.top + rect.height / 2) {
            nextSibling = sib;
            break;
          }
        }
        if (nextSibling) {
          if (draggingEl.nextElementSibling !== nextSibling) {
            sortList.insertBefore(draggingEl, nextSibling);
            orderChanged = true;
          }
        } else if (sortList.lastElementChild !== draggingEl) {
          sortList.appendChild(draggingEl);
          orderChanged = true;
        }
      });

      sortList.addEventListener('drop', (e) => {
        if (!draggingEl) return;
        e.preventDefault();
        e.stopPropagation();
      });
    }
    container.querySelectorAll('[data-view-res]').forEach((b) => {
      b.addEventListener('click', async () => {
        const r = (state.resources || []).find((x) => x.id === b.dataset.viewRes);
        if (!r) return;
        let objUrl = '';
        try {
          let viewerHtml = '';
          if (r.blobId) {
            const blob = await global.GoClassFiles.getBlob(r.blobId);
            if (!blob) return ctx.toast('Archivo no disponible en la nube ni en este dispositivo.');
            objUrl = URL.createObjectURL(blob);
            if (r.fileType === 'pdf') {
              viewerHtml = `<iframe src="${objUrl}" class="doc-viewer-frame" title="${esc(r.title)}"></iframe>`;
            } else {
              const docHtml = await global.GoClassFiles.extractDocxHtml(blob);
              viewerHtml = `<div class="doc-viewer-paper">${docHtml}</div>`;
            }
          } else if (r.externalUrl) {
            const embed = global.GoClassFiles.toEmbedUrl(r.externalUrl);
            viewerHtml = `<iframe src="${esc(embed)}" class="doc-viewer-frame" title="${esc(r.title)}"></iframe>`;
          }
          ctx.openModal(`
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.65rem;">
              <h3 style="margin:0;font-size:1rem;">${esc(r.title)}</h3>
              <div style="display:flex;gap:0.35rem;">
                ${objUrl ? `<a href="${objUrl}" download="${esc(r.fileName || r.title)}" class="btn btn-sm" style="text-decoration:none;">⬇️ Descargar</a>` : ''}
                ${r.externalUrl ? `<a href="${esc(r.externalUrl)}" target="_blank" rel="noopener" class="btn btn-sm" style="text-decoration:none;">Abrir aparte ↗</a>` : ''}
                <button type="button" id="close-doc-viewer" class="btn btn-sm btn-primary">Cerrar</button>
              </div>
            </div>
            ${viewerHtml}
          `, (modal) => {
            const card = modal.querySelector('.modal-card');
            if (card) card.style.maxWidth = '860px';
            modal.querySelector('#close-doc-viewer').addEventListener('click', () => {
              if (objUrl) URL.revokeObjectURL(objUrl);
              ctx.closeModal();
            });
          }, { onClose: () => { if (objUrl) URL.revokeObjectURL(objUrl); } });
        } catch (err) {
          ctx.toast(err.message);
        }
      });
    });

    const goPassAtt = container.querySelector('#go-pass-att-btn');
    if (goPassAtt) {
      goPassAtt.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        teacherTab = 'lista';
        ctx.render();
      });
    }
    const clearPrevBtn = container.querySelector('#clear-prev-pending-btn');
    if (clearPrevBtn) {
      clearPrevBtn.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.success();
        db.updateSectionProgress(activeSection.grade, activeSection.section, selectedSubject, {
          whereWeLeftOff: '',
          nextClassPending: ''
        }, activeTeacher?.id || '');
        ctx.toast('✓ Pendiente de clase anterior marcado como atendido.');
        ctx.render();
      });
    }

    // Recordatorios
    const addRemBtn = container.querySelector('#add-reminder-btn');
    if (addRemBtn) {
      addRemBtn.addEventListener('click', () => {
        ctx.openModal(`
          <h3 style="margin-top:0;">📌 Nuevo Recordatorio · ${esc(activeSection.grade)} ${esc(activeSection.section)}</h3>
          <form id="rem-modal-form">
            <div class="field">
              <label for="rem-student">Estudiante (opcional)</label>
              <select id="rem-student" class="select">
                <option value="">Toda la sección</option>
                ${sectionStudents.map((st) => `<option value="${esc(st.id)}">${esc(st.fullName)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="rem-text">Recordatorio</label>
              <textarea id="rem-text" class="textarea" rows="3" placeholder="ej. Reforzar diagramas de flujo" required></textarea>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Guardar</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#rem-modal-form').addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              db.addTeacherReminder({
                teacherId: activeTeacher?.id || '',
                grade: activeSection.grade,
                section: activeSection.section,
                subject: selectedSubject,
                studentId: modal.querySelector('#rem-student').value,
                text: modal.querySelector('#rem-text').value
              });
              if (ctx.sound) ctx.sound.success();
              ctx.closeModal();
              ctx.render();
              ctx.toast('📌 Recordatorio guardado.');
            } catch (err) { ctx.toast(err.message); }
          });
        });
      });
    }
    container.querySelectorAll('[data-done-rem]').forEach((b) => {
      b.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.success();
        db.toggleTeacherReminder(b.dataset.doneRem);
        ctx.render();
      });
    });

    // Temas
    const planBtn = container.querySelector('#open-plan-topics-btn');
    if (planBtn) {
      planBtn.addEventListener('click', () => {
        const currentList = db.getLessonTopics(activeSection.grade, selectedSubject, activeTeacher?.id || '');
        ctx.openModal(`
          <h3 style="margin-top:0;">🧭 Plan de Temas · ${esc(selectedSubject)}</h3>
          <form id="topic-add-form" style="margin-bottom:0.85rem;">
            <div class="field"><label for="tp-title">Tema</label><input id="tp-title" class="input" placeholder="ej. Tema 1: Historia de la computadora" required /></div>
            <div class="field"><label for="tp-mat">Materiales (por coma)</label><input id="tp-mat" class="input" placeholder="ej. Cañonera, Guía, Cuaderno" /></div>
            <div class="field"><label for="tp-steps">Orden (1 paso por línea)</label><textarea id="tp-steps" class="textarea" rows="3" placeholder="Repaso (5m)&#10;Explicación (15m)&#10;Práctica (10m)"></textarea></div>
            <button type="submit" class="btn btn-primary btn-sm">+ Agregar Tema</button>
          </form>
          ${currentList.length ? `
            <div style="display:flex;flex-direction:column;gap:0.35rem;max-height:170px;overflow-y:auto;margin-bottom:0.75rem;">
              ${currentList.map((tp, idx) => `<div class="student-row" style="padding:0.4rem 0.65rem;">
                <span><strong>${idx + 1}. ${esc(tp.title)}</strong></span>
                <button type="button" class="btn btn-sm btn-danger" data-del-topic="${esc(tp.id)}">×</button>
              </div>`).join('')}
            </div>
          ` : ''}
          <div style="display:flex;justify-content:flex-end;"><button type="button" class="btn" data-close-modal>Cerrar</button></div>
        `, (modal) => {
          modal.querySelector('#topic-add-form').addEventListener('submit', (e) => {
            e.preventDefault();
            try {
              db.addLessonTopic({
                teacherId: activeTeacher?.id || '',
                grade: activeSection.grade,
                subject: selectedSubject,
                title: modal.querySelector('#tp-title').value,
                materials: modal.querySelector('#tp-mat').value,
                steps: modal.querySelector('#tp-steps').value
              });
              if (ctx.sound) ctx.sound.success();
              ctx.closeModal();
              ctx.render();
            } catch (err) { ctx.toast(err.message); }
          });
          modal.querySelectorAll('[data-del-topic]').forEach((b) => {
            b.addEventListener('click', () => {
              db.deleteLessonTopic(b.dataset.delTopic);
              ctx.closeModal();
              ctx.render();
            });
          });
        });
      });
    }

    const closeForm = container.querySelector('#quick-close-class-form');
    if (closeForm) {
      closeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const w = container.querySelector('#qc-where').value.trim();
        const p = container.querySelector('#qc-pending').value.trim();
        if (!w && !p) return ctx.toast('Escribe dónde se quedaron o un pendiente.');
        db.updateSectionProgress(activeSection.grade, activeSection.section, selectedSubject, {
          whereWeLeftOff: w,
          nextClassPending: p,
          savedDayLabel: t.getDayLabel(todayKey)
        }, activeTeacher?.id || '');
        if (ctx.sound) ctx.sound.success();
        ctx.toast(`Guardado (${t.getDayLabel(todayKey)}) para recordar la próxima clase.`);
        ctx.render();
      });
    }
    const finishBtn = container.querySelector('#finish-topic-btn');
    if (finishBtn) {
      finishBtn.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.celebrate();
        db.updateSectionProgress(activeSection.grade, activeSection.section, selectedSubject, {
          currentTopicIndex: progress.currentTopicIndex + 1,
          whereWeLeftOff: '',
          nextClassPending: container.querySelector('#qc-pending')?.value.trim() || '',
          savedDayLabel: t.getDayLabel(todayKey)
        }, activeTeacher?.id || '');
        ctx.toast(`✓ Tema completado en ${activeSection.section}.`);
        ctx.render();
      });
    }

    // Asistencia diaria única + Escáner QR con cámara
    const unlockBtn = container.querySelector('#toggle-att-unlock');
    if (unlockBtn) {
      unlockBtn.addEventListener('click', () => {
        unlockAttendanceEdit = !unlockAttendanceEdit;
        ctx.render();
      });
    }
    container.querySelectorAll('[data-mark-att]').forEach((b) => {
      b.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        let nextStatus = b.dataset.val;
        if (nextStatus === 'present' && db.getTodayOfficeLateSet().has(b.dataset.markAtt)) {
          nextStatus = 'late_office';
          ctx.toast('Este estudiante llegó tarde por Dirección (se mantiene Tarde en Dirección).');
        }
        db.setAttendanceStatus({
          studentId: b.dataset.markAtt,
          status: nextStatus,
          sourceRole: 'teacher',
          checkType: 'daily',
          periodId: 'daily',
          takenByTeacherId: activeTeacher?.id || ''
        });
        ctx.render();
      });
    });

    const qrBtn = container.querySelector('#open-qr-scanner-btn');
    if (qrBtn) {
      qrBtn.addEventListener('click', () => {
        let stream = null;
        let scanning = true;
        let flashTimer = null;
        let currentFacing = 'environment';
        let scanTimer = null;
        const recentScans = new Map();

        function stopCamera() {
          scanning = false;
          if (flashTimer) clearTimeout(flashTimer);
          if (scanTimer) clearTimeout(scanTimer);
          if (stream) {
            stream.getTracks().forEach((tr) => tr.stop());
            stream = null;
          }
        }

        ctx.openModal(`
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.6rem;gap:0.5rem;">
            <h3 style="margin:0;">Escáner QR · ${esc(activeSection.grade)} ${esc(activeSection.section)}</h3>
            <button type="button" id="qr-close-btn" class="btn btn-sm">Cerrar</button>
          </div>
          <div class="tc-tabs" style="grid-template-columns:1fr 1fr;margin-bottom:0.65rem;">
            <button type="button" class="tc-tab-btn is-active" data-qr-facing="environment">Cámara Trasera</button>
            <button type="button" class="tc-tab-btn" data-qr-facing="user">Cámara Frontal</button>
          </div>
          <div id="qr-verify-banner" style="display:none;padding:0.7rem 0.9rem;border-radius:12px;text-align:center;margin-bottom:0.65rem;font-weight:800;"></div>
          <div class="qr-cam-stage">
            <video id="qr-video" playsinline muted autoplay style="width:100%;height:100%;object-fit:cover;"></video>
            <div class="qr-guide-box"></div>
            <div id="qr-scan-overlay" class="qr-scan-overlay">
              <div id="qr-scan-card" class="qr-scan-card"></div>
            </div>
            <div id="qr-cam-status" style="position:absolute;bottom:8px;left:8px;right:8px;text-align:center;font-size:0.78rem;color:#fff;background:rgba(15,23,42,0.74);padding:0.3rem 0.55rem;border-radius:8px;z-index:3;">
              Iniciando cámara…
            </div>
          </div>
          <div class="qr-pending-box">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
              <strong id="qr-pending-title" style="font-size:0.82rem;">Faltan por llegar</strong>
              <span id="qr-pending-count" class="badge badge-neutral">0</span>
            </div>
            <div id="qr-pending-list" class="qr-pending-list"></div>
          </div>
          <form id="qr-manual-form" style="display:flex;gap:0.45rem;">
            <input id="qr-manual-input" class="input" placeholder="O ingresa el código QR del carné..." />
            <button type="submit" class="btn btn-primary btn-sm">Marcar</button>
          </form>
        `, (modal) => {
          const videoEl = modal.querySelector('#qr-video');
          const statusEl = modal.querySelector('#qr-cam-status');
          const bannerEl = modal.querySelector('#qr-verify-banner');
          const overlayEl = modal.querySelector('#qr-scan-overlay');
          const cardEl = modal.querySelector('#qr-scan-card');
          const pendingTitleEl = modal.querySelector('#qr-pending-title');
          const pendingCountEl = modal.querySelector('#qr-pending-count');
          const pendingListEl = modal.querySelector('#qr-pending-list');

          function renderPendingStudents() {
            const liveMap = db.getTodayAttendanceMap('daily', 'daily');
            const missing = sectionStudents.filter((st) => {
              const rec = liveMap.get(st.id);
              return !rec || !rec.status;
            });
            pendingCountEl.textContent = String(missing.length);
            pendingCountEl.className = `badge ${missing.length === 0 ? 'badge-success' : 'badge-warning'}`;
            pendingTitleEl.textContent = missing.length === 0 ? 'Asistencia completa' : 'Faltan por llegar';
            if (missing.length === 0) {
              pendingListEl.innerHTML = '<span style="font-size:0.8rem;color:var(--success);font-weight:700;">Todos los estudiantes tienen asistencia registrada hoy.</span>';
            } else {
              pendingListEl.innerHTML = missing.map((st) => `<span class="qr-pending-chip">${esc(st.fullName)}</span>`).join('');
            }
          }
          renderPendingStudents();

          function showBanner(bg, color, text, cardHtml = '', tone = 'ok') {
            bannerEl.style.display = 'block';
            bannerEl.style.background = bg;
            bannerEl.style.color = color;
            bannerEl.innerHTML = text;
            if (cardHtml && overlayEl && cardEl) {
              cardEl.innerHTML = cardHtml;
              overlayEl.classList.remove('is-visible', 'is-ok', 'is-error');
              void overlayEl.offsetWidth;
              overlayEl.classList.add('is-visible', tone === 'error' ? 'is-error' : 'is-ok');
            }
            if (flashTimer) clearTimeout(flashTimer);
            flashTimer = setTimeout(() => {
              bannerEl.style.display = 'none';
              if (overlayEl) overlayEl.classList.remove('is-visible', 'is-ok', 'is-error');
            }, 1550);
          }

          function handleQrCode(rawVal) {
            const code = String(rawVal || '').trim();
            if (!code) return;
            const now = Date.now();
            if (recentScans.has(code) && now - recentScans.get(code) < 2800) return;
            recentScans.set(code, now);

            const st = db.findStudentByQr(code);
            if (!st) {
              if (ctx.sound) ctx.sound.warning();
              showBanner(
                '#fef2f2',
                '#b91c1c',
                `<div style="font-size:1.05rem;">Código no reconocido</div>`,
                `<div style="width:54px;height:54px;border-radius:999px;background:#dc2626;color:#fff;display:grid;place-items:center;margin:0 auto 0.5rem;font-size:1.75rem;font-weight:900;">✕</div>
                 <div style="font-size:1.3rem;font-weight:900;color:#b91c1c;">No reconocido</div>
                 <div style="font-size:0.86rem;color:#7f1d1d;font-weight:700;margin-top:0.2rem;">Este QR no pertenece a ningún estudiante</div>`,
                'error'
              );
              return;
            }
            const sameSec = st.grade === activeSection.grade && st.section === activeSection.section;
            if (!sameSec) {
              if (ctx.sound) ctx.sound.warning();
              showBanner(
                '#fef2f2',
                '#b91c1c',
                `<div style="font-size:1.05rem;">${esc(st.fullName)} no pertenece a esta clase</div>`,
                `<div style="width:54px;height:54px;border-radius:999px;background:#dc2626;color:#fff;display:grid;place-items:center;margin:0 auto 0.5rem;font-size:1.75rem;font-weight:900;">✕</div>
                 <div style="font-size:1.35rem;font-weight:900;color:#0f172a;line-height:1.15;">${esc(st.fullName)}</div>
                 <div style="font-size:0.88rem;color:#dc2626;font-weight:800;margin-top:0.3rem;">No es de esta clase (${esc(st.grade)} · ${esc(st.section)})</div>`,
                'error'
              );
              return;
            }
            const isLateDir = db.getTodayOfficeLateSet().has(st.id);
            db.setAttendanceStatus({
              studentId: st.id,
              status: isLateDir ? 'late_office' : 'present',
              sourceRole: 'teacher',
              checkType: 'daily',
              periodId: 'daily',
              takenByTeacherId: activeTeacher?.id || ''
            });
            if (ctx.sound) ctx.sound.success();
            renderPendingStudents();
            const badgeColor = isLateDir ? '#d97706' : '#16a34a';
            showBanner(
              isLateDir ? '#fffbeb' : '#dcfce7',
              isLateDir ? '#92400e' : '#166534',
              `<div style="font-size:1.05rem;">${esc(st.fullName)} · ${isLateDir ? 'Tarde en Dirección' : 'Presente'}</div>`,
              `<div style="width:56px;height:56px;border-radius:999px;background:${badgeColor};color:#fff;display:grid;place-items:center;margin:0 auto 0.55rem;font-size:1.85rem;font-weight:900;">✓</div>
               <div style="font-size:1.45rem;font-weight:900;line-height:1.15;color:#0f172a;">${esc(st.fullName)}</div>
               <div style="font-size:0.9rem;color:${badgeColor};font-weight:800;margin-top:0.3rem;">${isLateDir ? 'Tarde en Dirección' : 'Presente · Asistencia registrada'}</div>`,
              'ok'
            );
          }

          modal.querySelector('#qr-close-btn').addEventListener('click', () => {
            stopCamera();
            ctx.closeModal();
            ctx.render();
          });

          modal.querySelector('#qr-manual-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const inp = modal.querySelector('#qr-manual-input');
            handleQrCode(inp.value);
            inp.value = '';
          });

          const canvasEl = document.createElement('canvas');
          const canvasCtx = canvasEl.getContext('2d', { willReadFrequently: true });
          const nativeDetector = ('BarcodeDetector' in window) ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;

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
                statusEl.textContent = 'Apunta el carné QR del estudiante dentro del recuadro';
                scanFrame();
              })
              .catch(() => {
                statusEl.textContent = 'No se pudo abrir esta cámara · prueba cambiar de cámara o usa el campo abajo';
              });
          }

          modal.querySelectorAll('[data-qr-facing]').forEach((btn) => {
            btn.addEventListener('click', () => {
              if (ctx.sound) ctx.sound.tap();
              modal.querySelectorAll('[data-qr-facing]').forEach((b) => b.classList.remove('is-active'));
              btn.classList.add('is-active');
              startCamera(btn.dataset.qrFacing);
            });
          });

          startCamera(currentFacing);
        }, { onClose: stopCamera });
      });
    }

    // Cuadros
    const gbForm = container.querySelector('#gb-new-activity-form');
    if (gbForm) {
      gbForm.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          const created = db.addGradebookActivity({
            grade: activeSection.grade,
            section: activeSection.section,
            subject: selectedSubject,
            title: container.querySelector('#gb-title').value,
            dueDate: container.querySelector('#gb-due').value,
            maxScore: container.querySelector('#gb-max').value
          });
          activeGradebookId = created.id;
          if (ctx.sound) ctx.sound.success();
          ctx.render();
        } catch (err) { ctx.toast(err.message); }
      });
    }
    const gbSel = container.querySelector('#gb-select-activity');
    if (gbSel) gbSel.addEventListener('change', () => { activeGradebookId = gbSel.value; ctx.render(); });
    const gbDel = container.querySelector('#gb-del-activity');
    if (gbDel && activeActivity) gbDel.addEventListener('click', () => { db.deleteGradebookActivity(activeActivity.id); activeGradebookId = ''; ctx.render(); });
    container.querySelectorAll('.gb-score-input').forEach((inp) => {
      inp.addEventListener('change', () => { db.setActivityScore(inp.dataset.gbAct, inp.dataset.gbSt, inp.value); ctx.render(); });
    });
    container.querySelectorAll('[data-quick-recovery]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = state.students.find((s) => s.id === btn.dataset.quickRecovery);
        if (!st) return;
        const recSub = btn.dataset.recSub || selectedSubject;
        ctx.openModal(`
          <h3 style="margin-top:0;">🛟 Plan de Mejora · ${esc(st.fullName)}</h3>
          <form id="rec-modal-form">
            <div class="field"><label for="rec-title">Actividad de recuperación (${esc(recSub)})</label><input id="rec-title" class="input" placeholder="ej. Hoja de refuerzo" required /></div>
            <div class="field"><label for="rec-due">Entrega</label><input id="rec-due" type="date" class="input" required /></div>
            <div class="field"><label for="rec-desc">Indicaciones</label><textarea id="rec-desc" class="textarea" rows="2"></textarea></div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Asignar</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#rec-modal-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const title = modal.querySelector('#rec-title').value.trim();
            const dueDate = modal.querySelector('#rec-due').value;
            const desc = modal.querySelector('#rec-desc').value.trim();
            db.addGradebookActivity({ grade: activeSection.grade, section: activeSection.section, subject: recSub, title: `Plan de Mejora: ${title}`, dueDate, maxScore: 100, isImprovementPlan: true, targetStudentId: st.id });
            try { db.createTaskLog({ teacherId: activeTeacher?.id || 'docente', subject: recSub, grade: activeSection.grade, section: activeSection.section, kind: 'plan_mejora', title: `Plan de Mejora: ${title}`, description: desc, dueDate, targetStudentId: st.id }); } catch (_) {}
            if (ctx.sound) ctx.sound.success();
            ctx.closeModal();
            ctx.render();
            ctx.toast(`🛟 Plan de Mejora asignado a ${st.fullName}.`);
          });
        });
      });
    });

    // Tareas e IA
    const taskForm = container.querySelector('#teacher-task-form');
    if (taskForm) {
      taskForm.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          db.createTaskLog({
            teacherId: activeTeacher?.id || 'docente',
            subject: selectedSubject,
            grade: activeSection.grade,
            section: activeSection.section,
            kind: container.querySelector('#tk-kind').value,
            title: container.querySelector('#tk-title').value,
            description: container.querySelector('#tk-desc').value,
            dueDate: container.querySelector('#tk-due').value,
            classroomUrl: container.querySelector('#tk-classroom').value
          });
          if (ctx.sound) ctx.sound.success();
          ctx.toast('Actividad publicada.');
          ctx.render();
        } catch (err) { ctx.toast(err.message); }
      });
    }
    const aiForm = container.querySelector('#teacher-ai-form');
    if (aiForm) {
      aiForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = container.querySelector('#teacher-ai-btn');
        btn.disabled = true;
        btn.textContent = 'Consultando…';
        try {
          lastAiReply = await global.GoClassGemini.askAcademicAssistant({
            topic: container.querySelector('#teacher-ai-topic').value,
            mode: 'summary',
            meta: db.meta,
            knownStudents: state.students
          });
          if (ctx.sound) ctx.sound.success();
          ctx.render();
        } catch (err) {
          ctx.toast(err.message);
          btn.disabled = false;
          btn.textContent = 'Generar Resumen';
        }
      });
    }
  }

  function goHome() {
    if (teacherScreen === 'home') return false;
    teacherScreen = 'home';
    enteredFromDayKey = '';
    unlockAttendanceEdit = false;
    return true;
  }

  global.GoClassTeacherView = { renderTeacherView, goHome };
})(window);
