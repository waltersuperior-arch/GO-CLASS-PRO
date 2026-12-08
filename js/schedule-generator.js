(function (global) {
  'use strict';

  const DEFAULT_DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'];

  function slotSpanAvailable(db, { grade, section, teacherId, subject, day, startTime, endTime, allowDouble = true, forbidRepeatSameDay = true }) {
    const t = global.GoClassTime;
    const startMin = t.parseHHMM(startTime);
    const endMin = t.parseHHMM(endTime);
    if (startMin === null || endMin === null || endMin <= startMin) return false;

    // Regla estricta: una sección no puede recibir la misma materia dos veces separadas el mismo día
    if (forbidRepeatSameDay) {
      const cleanSub = subject.trim().toLowerCase();
      const alreadyToday = db.state.schedules.some(
        (sc) =>
          !sc.isFree &&
          sc.grade === grade &&
          sc.section === section &&
          (sc.dayOfWeek || 'lunes') === day &&
          sc.subject.trim().toLowerCase() === cleanSub
      );
      if (alreadyToday) return false;
    }

    // Regla estricta: no colocar 2 períodos dobles de la misma materia en Jueves y Viernes para la misma sección
    if (forbidRepeatSameDay && (day === 'jueves' || day === 'viernes') && (endMin - startMin) >= (Number(db.state.settings.defaultPeriodMinutes) || 30) * 2) {
      const otherDay = day === 'jueves' ? 'viernes' : 'jueves';
      const cleanSub = subject.trim().toLowerCase();
      const baseMinCheck = Number(db.state.settings.defaultPeriodMinutes) || 30;
      const doubleOnOther = db.state.schedules.some((sc) => {
        if (sc.isFree || sc.grade !== grade || sc.section !== section) return false;
        if ((sc.dayOfWeek || 'lunes') !== otherDay) return false;
        if (sc.subject.trim().toLowerCase() !== cleanSub) return false;
        const s = t.parseHHMM(sc.startTime) ?? 0;
        const e = t.parseHHMM(sc.endTime) ?? 0;
        return (e - s) >= baseMinCheck * 2;
      });
      if (doubleOnOther) return false;
    }

    // Sección libre
    const sectionBusy = db.state.schedules.some((sc) => {
      if (sc.grade !== grade || sc.section !== section || (sc.dayOfWeek || 'lunes') !== day) return false;
      const s = t.parseHHMM(sc.startTime) ?? 0;
      const e = t.parseHHMM(sc.endTime) ?? 0;
      return startMin < e && endMin > s;
    });
    if (sectionBusy) return false;

    // Si la materia NO permite dobles, jamás pegarla a otro bloque de la misma materia ese día;
    // si SÍ permite dobles, respetar máximo de 2 franjas base seguidas.
    const baseMin = Number(db.state.settings.defaultPeriodMinutes) || 30;
    const maxAllowedMin = allowDouble ? baseMin * 2 : baseMin;
    const cleanSubDouble = subject.trim().toLowerCase();
    const wouldExceedDouble = db.state.schedules.some((sc) => {
      if (sc.isFree || sc.grade !== grade || sc.section !== section || (sc.dayOfWeek || 'lunes') !== day) return false;
      if (sc.teacherId !== teacherId) return false;
      if (sc.subject.trim().toLowerCase() !== cleanSubDouble) return false;
      const s = t.parseHHMM(sc.startTime) ?? 0;
      const e = t.parseHHMM(sc.endTime) ?? 0;
      if (!allowDouble && (e === startMin || s === endMin)) return true;
      if (e === startMin) return (endMin - s) > maxAllowedMin;
      if (s === endMin) return (e - startMin) > maxAllowedMin;
      return false;
    });
    if (wouldExceedDouble) return false;

    // Docente libre
    if (db.getTeacherConflict({ teacherId, dayOfWeek: day, startTime, endTime, ignoreGrade: grade, ignoreSection: section })) {
      return false;
    }

    // Espacio especial libre
    if (db.getSpecialSpaceConflict({ subjectName: subject, dayOfWeek: day, startTime, endTime, ignoreGrade: grade, ignoreSection: section })) {
      return false;
    }

    // Tope semanal del docente
    const tc = db.state.teachers.find((x) => x.id === teacherId);
    if (tc && tc.maxWeeklyPeriods) {
      const current = db.getTeacherWeeklyPeriods(teacherId);
      const adding = db.getPeriodUnits(startTime, endTime);
      if (current + adding > Number(tc.maxWeeklyPeriods)) return false;
    }

    return true;
  }

  function countEmptySlotsBefore(db, { grade, section, day, teachingSlots, slotIdx }) {
    const t = global.GoClassTime;
    let gaps = 0;
    for (let k = 0; k < slotIdx; k++) {
      const sl = teachingSlots[k];
      const occupied = db.state.schedules.some((sc) => {
        if (sc.grade !== grade || sc.section !== section || (sc.dayOfWeek || 'lunes') !== day) return false;
        const s = t.parseHHMM(sc.startTime) ?? 0;
        const e = t.parseHHMM(sc.endTime) ?? 0;
        return sl.startMin < e && sl.endMin > s;
      });
      if (!occupied) gaps++;
    }
    return gaps;
  }

  function scoreCandidate(db, { grade, section, teacher, teacherTotalTarget, activeDaysCount, subject, day, slotIdx, teachingSlots, totalSlots, startTime }) {
    const t = global.GoClassTime;
    let score = 100;

    // 0. REGLA CRÍTICA: Sin períodos libres intermedios (solo al final del día)
    //    Penalización muy fuerte si hay huecos vacíos antes de esta franja en la sección,
    //    y prioridad a compactar desde el inicio de la jornada (dejando libres las últimas horas como 17:30-18:00).
    const gapsBefore = countEmptySlotsBefore(db, { grade, section, day, teachingSlots, slotIdx });
    score -= gapsBefore * 600;
    score -= slotIdx * 5;

    // 1. Evitar repetir la misma materia el mismo día en la misma sección
    //    (ej. 5 períodos con "Dobles" => 2 días con período doble de 60m + 1 día con período de 30m)
    const sameSubjectToday = db.state.schedules.filter(
      (sc) => !sc.isFree && sc.grade === grade && sc.section === section && sc.subject === subject && (sc.dayOfWeek || 'lunes') === day
    ).length;
    score -= sameSubjectToday * 65;

    // 1b. Balance semanal por sección y evitar acumular la misma materia en Jueves y Viernes
    const sectionDayUnits = db.state.schedules
      .filter((sc) => !sc.isFree && sc.grade === grade && sc.section === section && (sc.dayOfWeek || 'lunes') === day)
      .reduce((sum, sc) => sum + db.getPeriodUnits(sc.startTime, sc.endTime), 0);
    score -= sectionDayUnits * 14;

    if (day === 'jueves' || day === 'viernes') {
      const otherDay = day === 'jueves' ? 'viernes' : 'jueves';
      const hasSameOnOtherThuFri = db.state.schedules.some(
        (sc) => !sc.isFree && sc.grade === grade && sc.section === section &&
          (sc.dayOfWeek || 'lunes') === otherDay &&
          sc.subject.trim().toLowerCase() === subject.trim().toLowerCase()
      );
      if (hasSameOnOtherThuFri) score -= 45;
    }

    // 2. Presencia diaria según carga del docente:
    //    - Si tiene suficientes períodos (>= días activos): prioridad fuerte (+55) a cubrir TODOS los días antes de cargar uno ya ocupado.
    //    - Si tiene pocos períodos (< días activos): agrupar en menos días para no hacerlo ir toda la semana por 1 período.
    const teacherDayCount = db.state.schedules.filter(
      (sc) => !sc.isFree && sc.teacherId === teacher.id && (sc.dayOfWeek || 'lunes') === day
    ).length;

    if (teacherTotalTarget >= Math.max(2, activeDaysCount)) {
      if (teacherDayCount === 0) score += 95;
      else score -= teacherDayCount * 12;
    } else {
      if (teacherDayCount > 0) score += 22;
    }

    // 3. Preferencias suaves del docente (configurables por Dirección)
    const prefs = teacher.preferences || {};
    const isThuFri = day === 'jueves' || day === 'viernes';
    const isLateSlot = slotIdx >= Math.max(1, totalSlots - 2);

    if (prefs.avoidLateThuFri && isThuFri && isLateSlot) {
      score -= 32;
    }
    if (prefs.avoidFirstPeriod && slotIdx === 0) {
      score -= 26;
    }
    if (prefs.avoidAfterTime) {
      const limitMin = t.parseHHMM(prefs.avoidAfterTime);
      const startMin = t.parseHHMM(startTime);
      if (limitMin !== null && startMin !== null && startMin >= limitMin) {
        score -= 34;
      }
    }

    // 4. Prioridad pedagógica alta de la materia
    if (db.isSubjectHighPriority(subject)) {
      if (isThuFri && isLateSlot) score -= 22;
      else if (slotIdx <= 2) score += 10;
    }

    // Pequeña variación determinista para no apilar todo idéntico
    score -= (slotIdx * 0.5);
    return score;
  }

  function buildDemandsFromCatalog(db, { preferDouble = true } = {}) {
    const sections = db.getAllSections();
    const subjects = db.state.subjects || [];
    const manualCurriculum = db.state.curriculum || [];
    const manualMap = new Map();
    for (const c of manualCurriculum) {
      manualMap.set(`${c.grade}|||${c.section}|||${c.subject.toLowerCase()}`, c);
    }

    const projectedLoad = new Map();
    for (const tc of db.state.teachers) {
      projectedLoad.set(tc.id, 0);
    }

    const combined = [];
    const warnings = [];

    for (const p of sections) {
      const gradeSubs = subjects.filter((s) => {
        const gs = s.grades || [];
        return gs.length === 0 || gs.some((g) => g.toLowerCase() === p.grade.toLowerCase());
      });

      for (const sub of gradeSubs) {
        const key = `${p.grade}|||${p.section}|||${sub.name.toLowerCase()}`;
        const manual = manualMap.get(key);
        if (manual) {
          combined.push(manual);
          projectedLoad.set(manual.teacherId, (projectedLoad.get(manual.teacherId) || 0) + (Number(manual.periodsPerWeek) || 1));
          continue;
        }

        const perWeek = Number(sub.weeklyPeriods) || 0;
        if (perWeek <= 0) {
          warnings.push(`${p.grade} ${p.section} · ${sub.name}: sin períodos/sem definidos en Materias`);
          continue;
        }

        const { explicit } = db.getTeachersForSubject(sub.name);
        if (explicit.length === 0) {
          warnings.push(`${p.grade} ${p.section} · ${sub.name}: sin docente asignado`);
          continue;
        }

        // Elegir al docente asignado con más margen disponible (reparte secciones equitativamente si hay 2+ docentes)
        const bestTeacher = [...explicit].sort((a, b) => {
          const loadA = projectedLoad.get(a.id) || 0;
          const loadB = projectedLoad.get(b.id) || 0;
          const capA = a.maxWeeklyPeriods ? Number(a.maxWeeklyPeriods) : 999;
          const capB = b.maxWeeklyPeriods ? Number(b.maxWeeklyPeriods) : 999;
          const fitsA = loadA + perWeek <= capA ? 0 : 1;
          const fitsB = loadB + perWeek <= capB ? 0 : 1;
          if (fitsA !== fitsB) return fitsA - fitsB;
          return loadA - loadB;
        })[0];

        combined.push({
          grade: p.grade,
          section: p.section,
          subject: sub.name,
          teacherId: bestTeacher.id,
          periodsPerWeek: perWeek,
          preferDouble: Boolean(preferDouble) && sub.allowDouble !== false && perWeek >= 2
        });
        projectedLoad.set(bestTeacher.id, (projectedLoad.get(bestTeacher.id) || 0) + perWeek);
      }
    }

    return { combined, warnings };
  }

  function generateAutoSchedule(db, { clearExisting = false, days = null, preferDouble = true, useCatalogDirect = true, maxClassEndTime = '' } = {}) {
    const activeDays = Array.isArray(days) && days.length > 0
      ? days
      : global.GoClassTime.getActiveSchoolDays(db.state.settings).map((d) => d.key);

    let curriculum = db.state.curriculum || [];
    let catalogWarnings = [];
    if (useCatalogDirect) {
      const built = buildDemandsFromCatalog(db, { preferDouble });
      curriculum = built.combined;
      catalogWarnings = built.warnings;
    }

    if (curriculum.length === 0) {
      throw new Error(
        catalogWarnings.length
          ? `Faltan datos para generar: ${catalogWarnings[0]}`
          : 'Asegúrate de tener secciones, materias (con períodos/sem) y docentes asignados.'
      );
    }

    const baseSchedules = clearExisting
      ? []
      : (db.state.schedules || []).map((sc) => ({ ...sc }));

    const slots = global.GoClassTime.generateTimeSlots(db.state.settings);
    const maxEndMin = maxClassEndTime ? global.GoClassTime.parseHHMM(maxClassEndTime) : null;
    const teachingSlots = slots
      .map((sl, idx) => ({ ...sl, idx }))
      .filter((sl) => !sl.isRecess && (maxEndMin === null || sl.endMin <= maxEndMin));

    if (teachingSlots.length === 0) {
      throw new Error('No hay franjas disponibles dentro del horario del establecimiento.');
    }

    const origPersist = db._persist;
    db._persist = () => {};

    let bestOutcome = null;
    const MAX_ATTEMPTS = 12;

    try {
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        db.state.schedules = baseSchedules.map((sc) => ({ ...sc }));

        // Ordenar demandas más difíciles primero (espacios especiales -> dobles -> alta prioridad -> carga docente)
        const demands = curriculum.map((c) => {
          const already = db.state.schedules
            .filter((sc) => !sc.isFree && sc.grade === c.grade && sc.section === c.section && sc.subject === c.subject)
            .reduce((sum, sc) => sum + db.getPeriodUnits(sc.startTime, sc.endTime), 0);
          return {
            ...c,
            remaining: Math.max(0, (Number(c.periodsPerWeek) || 1) - already),
            usesSpecial: Boolean(db.getSpecialSpaceForSubject(c.subject)),
            highPriority: db.isSubjectHighPriority(c.subject),
            jitter: attempt === 0 ? 0 : Math.random()
          };
        }).filter((d) => d.remaining > 0);

        // Calcular carga total semanal objetivo por docente (ya asignados + pendientes)
        const teacherTotalTargets = new Map();
        for (const tc of db.state.teachers) {
          const existingLoad = db.getTeacherWeeklyPeriods(tc.id);
          const pendingLoad = demands
            .filter((d) => d.teacherId === tc.id)
            .reduce((acc, d) => acc + d.remaining, 0);
          teacherTotalTargets.set(tc.id, existingLoad + pendingLoad);
        }

        demands.sort((a, b) => {
          if (a.usesSpecial !== b.usesSpecial) return a.usesSpecial ? -1 : 1;
          if (a.preferDouble !== b.preferDouble) return a.preferDouble ? -1 : 1;
          if (a.highPriority !== b.highPriority) return a.highPriority ? -1 : 1;
          const tDiff = (teacherTotalTargets.get(b.teacherId) || 0) - (teacherTotalTargets.get(a.teacherId) || 0);
          if (attempt === 0 && tDiff !== 0) return tDiff;
          if (attempt > 0 && Math.abs(a.jitter - b.jitter) > 0.15) return a.jitter - b.jitter;
          return b.remaining - a.remaining;
        });

        // Intercalar secciones equitativamente dentro de cada nivel de prioridad (rotando inicio según intento)
        const interleavedDemands = [];
        const tierBuckets = new Map();
        for (const d of demands) {
          const tierKey = `${d.usesSpecial ? 1 : 0}|${d.preferDouble ? 1 : 0}|${d.highPriority ? 1 : 0}`;
          if (!tierBuckets.has(tierKey)) tierBuckets.set(tierKey, []);
          tierBuckets.get(tierKey).push(d);
        }
        for (const tierList of tierBuckets.values()) {
          const bySec = new Map();
          for (const d of tierList) {
            const sk = `${d.grade}|||${d.section}`;
            if (!bySec.has(sk)) bySec.set(sk, []);
            bySec.get(sk).push(d);
          }
          const queues = Array.from(bySec.values());
          if (queues.length > 1 && attempt > 0) {
            const rot = attempt % queues.length;
            queues.push(...queues.splice(0, rot));
          }
          let added = true;
          while (added) {
            added = false;
            for (const q of queues) {
              if (q.length > 0) {
                interleavedDemands.push(q.shift());
                added = true;
              }
            }
          }
        }
        demands.length = 0;
        demands.push(...interleavedDemands);

        let placedBlocks = 0;
        let placedPeriods = 0;
        const unplaced = [];
        const dayOrder = attempt === 0
          ? activeDays
          : [...activeDays.slice(attempt % activeDays.length), ...activeDays.slice(0, attempt % activeDays.length)];

        for (const dem of demands) {
          const teacher = db.state.teachers.find((t) => t.id === dem.teacherId);
          if (!teacher) {
            unplaced.push(`${dem.grade} ${dem.section} · ${dem.subject}: docente no encontrado`);
            continue;
          }

          let rem = dem.remaining;
          let guard = 0;
          while (rem > 0 && guard < 40) {
            guard++;
            const wantDouble = dem.preferDouble && rem >= 2;
            let best = null;

            const trySize = (spanSize) => {
              let zeroGapBest = null;
              let fallbackBest = null;
              for (const day of dayOrder) {
                for (let i = 0; i <= teachingSlots.length - spanSize; i++) {
                  const first = teachingSlots[i];
                  const last = teachingSlots[i + spanSize - 1];
                  if (spanSize === 2 && first.endMin !== last.startMin) continue;

                  const ok = slotSpanAvailable(db, {
                    grade: dem.grade,
                    section: dem.section,
                    teacherId: dem.teacherId,
                    subject: dem.subject,
                    day,
                    startTime: first.startTime,
                    endTime: last.endTime,
                    allowDouble: Boolean(dem.preferDouble),
                    forbidRepeatSameDay: activeDays.length > 1
                  });
                  if (!ok) continue;

                  const gapsBefore = countEmptySlotsBefore(db, {
                    grade: dem.grade,
                    section: dem.section,
                    day,
                    teachingSlots,
                    slotIdx: i
                  });

                  let sc = scoreCandidate(db, {
                    grade: dem.grade,
                    section: dem.section,
                    teacher,
                    teacherTotalTarget: teacherTotalTargets.get(teacher.id) || 0,
                    activeDaysCount: activeDays.length,
                    subject: dem.subject,
                    day,
                    slotIdx: i,
                    teachingSlots,
                    totalSlots: teachingSlots.length,
                    startTime: first.startTime
                  });
                  if (attempt > 0) sc += (Math.random() - 0.5) * 18;

                  const cand = { day, startTime: first.startTime, endTime: last.endTime, units: spanSize, score: sc };
                  if (gapsBefore === 0) {
                    if (!zeroGapBest || sc > zeroGapBest.score) zeroGapBest = cand;
                  } else {
                    if (!fallbackBest || sc > fallbackBest.score) fallbackBest = cand;
                  }
                }
              }
              return zeroGapBest || fallbackBest;
            };

            if (wantDouble) {
              best = trySize(2);
            } else {
              best = trySize(1);
            }

            if (!best) {
              const spanSize = wantDouble ? 2 : 1;
              const tUtil = global.GoClassTime;
              const emptySlots = [];
              for (const d of dayOrder) {
                const occD = buildDayOccupancy(db, dem.grade, dem.section, d, teachingSlots);
                for (let i = 0; i <= teachingSlots.length - spanSize; i++) {
                  let free = true;
                  for (let u = 0; u < spanSize; u++) {
                    if (occD[i + u] !== null) { free = false; break; }
                  }
                  if (!free) continue;
                  if (spanSize === 2 && teachingSlots[i].endMin !== teachingSlots[i + 1].startMin) continue;
                  emptySlots.push({ day: d, startTime: teachingSlots[i].startTime, endTime: teachingSlots[i + spanSize - 1].endTime, startMin: teachingSlots[i].startMin, endMin: teachingSlots[i + spanSize - 1].endMin });
                }
              }

              const secOwnBlocks = db.state.schedules.filter(
                (sc) => !sc.isFree && sc.grade === dem.grade && sc.section === dem.section && db.getPeriodUnits(sc.startTime, sc.endTime) === spanSize
              );
              for (const blk of secOwnBlocks) {
                const origDay = blk.dayOfWeek || 'lunes';
                const origStart = blk.startTime;
                const origEnd = blk.endTime;
                blk.dayOfWeek = '__swap__';
                const demFitsHere = slotSpanAvailable(db, {
                  grade: dem.grade,
                  section: dem.section,
                  teacherId: dem.teacherId,
                  subject: dem.subject,
                  day: origDay,
                  startTime: origStart,
                  endTime: origEnd,
                  allowDouble: Boolean(dem.preferDouble),
                  forbidRepeatSameDay: activeDays.length > 1
                });
                if (demFitsHere) {
                  for (const es of emptySlots) {
                    if (canMoveBlockTo(db, blk, { day: es.day, startTime: es.startTime, endTime: es.endTime, activeDaysCount: activeDays.length })) {
                      blk.dayOfWeek = es.day;
                      blk.startTime = es.startTime;
                      blk.endTime = es.endTime;
                      best = { day: origDay, startTime: origStart, endTime: origEnd, units: spanSize };
                      break;
                    }
                  }
                }
                if (best) break;
                blk.dayOfWeek = origDay;
                blk.startTime = origStart;
                blk.endTime = origEnd;
              }

              if (!best) {
                for (const es of emptySlots) {
                  const blocker = db.state.schedules.find((sc) => {
                    if (sc.isFree || sc.teacherId !== dem.teacherId || (sc.dayOfWeek || 'lunes') !== es.day) return false;
                    const s = tUtil.parseHHMM(sc.startTime) ?? 0;
                    const e = tUtil.parseHHMM(sc.endTime) ?? 0;
                    return es.startMin < e && es.endMin > s;
                  });
                  if (!blocker || db.getPeriodUnits(blocker.startTime, blocker.endTime) !== spanSize) continue;
                  const peers = db.state.schedules.filter(
                    (sc) => !sc.isFree && sc.id !== blocker.id && sc.grade === blocker.grade && sc.section === blocker.section && (sc.dayOfWeek || 'lunes') === es.day && db.getPeriodUnits(sc.startTime, sc.endTime) === spanSize
                  );
                  for (const peer of peers) {
                    const bStart = blocker.startTime;
                    const bEnd = blocker.endTime;
                    const pStart = peer.startTime;
                    const pEnd = peer.endTime;
                    blocker.dayOfWeek = '__swap__';
                    peer.dayOfWeek = '__swap__';
                    const ok1 = canMoveBlockTo(db, blocker, { day: es.day, startTime: pStart, endTime: pEnd, activeDaysCount: activeDays.length });
                    const ok2 = ok1 && canMoveBlockTo(db, peer, { day: es.day, startTime: bStart, endTime: bEnd, activeDaysCount: activeDays.length });
                    if (ok1 && ok2) {
                      blocker.dayOfWeek = es.day;
                      blocker.startTime = pStart;
                      blocker.endTime = pEnd;
                      peer.dayOfWeek = es.day;
                      peer.startTime = bStart;
                      peer.endTime = bEnd;
                      if (slotSpanAvailable(db, {
                        grade: dem.grade,
                        section: dem.section,
                        teacherId: dem.teacherId,
                        subject: dem.subject,
                        day: es.day,
                        startTime: es.startTime,
                        endTime: es.endTime,
                        allowDouble: Boolean(dem.preferDouble),
                        forbidRepeatSameDay: activeDays.length > 1
                      })) {
                        best = { day: es.day, startTime: es.startTime, endTime: es.endTime, units: spanSize };
                        break;
                      }
                    }
                    blocker.dayOfWeek = es.day;
                    blocker.startTime = bStart;
                    blocker.endTime = bEnd;
                    peer.dayOfWeek = es.day;
                    peer.startTime = pStart;
                    peer.endTime = pEnd;
                  }
                  if (best) break;
                }
              }
            }

            if (!best) {
              unplaced.push(
                wantDouble
                  ? `${dem.grade} ${dem.section} · ${dem.subject} (no hubo espacio contiguo para período doble; faltaron ${rem})`
                  : `${dem.grade} ${dem.section} · ${dem.subject} (faltaron ${rem} período(s) por tope o disponibilidad)`
              );
              break;
            }

            try {
              db.assignSchedule({
                teacherId: dem.teacherId,
                subject: dem.subject,
                grade: dem.grade,
                section: dem.section,
                dayOfWeek: best.day,
                startTime: best.startTime,
                endTime: best.endTime,
                isFree: false
              });
              placedBlocks++;
              placedPeriods += best.units;
              rem -= best.units;
            } catch (err) {
              unplaced.push(`${dem.grade} ${dem.section} · ${dem.subject}: ${err.message}`);
              break;
            }
          }
        }

        const gapNotices = compactMidDayGaps(db, activeDays, teachingSlots);

        const dayCoverageNotices = [];
        if (activeDays.length > 1) {
          const t = global.GoClassTime;
          for (const tc of db.state.teachers) {
            const tcScheds = db.state.schedules.filter((sc) => !sc.isFree && sc.teacherId === tc.id);
            const totalUnits = tcScheds.reduce((sum, sc) => sum + db.getPeriodUnits(sc.startTime, sc.endTime), 0);
            if (totalUnits < activeDays.length) continue;
            const coveredDays = new Set(tcScheds.map((sc) => sc.dayOfWeek || 'lunes'));
            const emptyDays = activeDays.filter((d) => !coveredDays.has(d));
            if (emptyDays.length > 0) {
              dayCoverageNotices.push(
                `${tc.fullName}: quedó sin clases el ${emptyDays.map((d) => t.getDayLabel(d)).join(', ')}`
              );
            }
          }
        }

        const penalty = unplaced.length * 10000 + gapNotices.length * 1000 + dayCoverageNotices.length * 50;
        if (!bestOutcome || penalty < bestOutcome.penalty) {
          bestOutcome = {
            penalty,
            schedules: db.state.schedules.map((sc) => ({ ...sc })),
            placedBlocks,
            placedPeriods,
            unplaced: [...catalogWarnings, ...unplaced, ...gapNotices, ...dayCoverageNotices]
          };
        }
        if (penalty === 0) break;
      }
    } finally {
      db._persist = origPersist;
    }

    if (bestOutcome) {
      db.state.schedules = bestOutcome.schedules;
      db._persist('auto-generate-schedule');
      return {
        placedBlocks: bestOutcome.placedBlocks,
        placedPeriods: bestOutcome.placedPeriods,
        unplaced: bestOutcome.unplaced
      };
    }

    return { placedBlocks: 0, placedPeriods: 0, unplaced: catalogWarnings };
  }

  function canMoveBlockTo(db, blk, { day, startTime, endTime, activeDaysCount }) {
    const t = global.GoClassTime;
    const startMin = t.parseHHMM(startTime);
    const endMin = t.parseHHMM(endTime);
    if (startMin === null || endMin === null || endMin <= startMin) return false;

    const baseMin = Number(db.state.settings.defaultPeriodMinutes) || 30;
    const cleanSub = (blk.subject || '').trim().toLowerCase();
    const subObj = db.getSubjectObj(blk.subject);
    const allowDouble = subObj ? subObj.allowDouble !== false : true;
    const changingDay = (blk.dayOfWeek || 'lunes') !== day;

    if (changingDay && activeDaysCount > 1) {
      // No repetir misma materia el mismo día
      const alreadyToday = db.state.schedules.some(
        (sc) =>
          sc.id !== blk.id &&
          !sc.isFree &&
          sc.grade === blk.grade &&
          sc.section === blk.section &&
          (sc.dayOfWeek || 'lunes') === day &&
          sc.subject.trim().toLowerCase() === cleanSub
      );
      if (alreadyToday) return false;

      // No 2 dobles de la misma materia en Jueves y Viernes
      if ((day === 'jueves' || day === 'viernes') && (endMin - startMin) >= baseMin * 2) {
        const otherDay = day === 'jueves' ? 'viernes' : 'jueves';
        const doubleOnOther = db.state.schedules.some((sc) => {
          if (sc.id === blk.id || sc.isFree || sc.grade !== blk.grade || sc.section !== blk.section) return false;
          if ((sc.dayOfWeek || 'lunes') !== otherDay) return false;
          if (sc.subject.trim().toLowerCase() !== cleanSub) return false;
          const s = t.parseHHMM(sc.startTime) ?? 0;
          const e = t.parseHHMM(sc.endTime) ?? 0;
          return (e - s) >= baseMin * 2;
        });
        if (doubleOnOther) return false;
      }
    }

    // Sección libre (ignorando el bloque que se mueve)
    const sectionBusy = db.state.schedules.some((sc) => {
      if (sc.id === blk.id || sc.grade !== blk.grade || sc.section !== blk.section || (sc.dayOfWeek || 'lunes') !== day) return false;
      const s = t.parseHHMM(sc.startTime) ?? 0;
      const e = t.parseHHMM(sc.endTime) ?? 0;
      return startMin < e && endMin > s;
    });
    if (sectionBusy) return false;

    // Respetar límite de bloques contiguos del mismo docente/materia
    const maxAllowedMin = allowDouble ? baseMin * 2 : baseMin;
    const wouldExceedDouble = db.state.schedules.some((sc) => {
      if (sc.id === blk.id || sc.isFree || sc.grade !== blk.grade || sc.section !== blk.section || (sc.dayOfWeek || 'lunes') !== day) return false;
      if (sc.teacherId !== blk.teacherId) return false;
      if (sc.subject.trim().toLowerCase() !== cleanSub) return false;
      const s = t.parseHHMM(sc.startTime) ?? 0;
      const e = t.parseHHMM(sc.endTime) ?? 0;
      if (!allowDouble && (e === startMin || s === endMin)) return true;
      if (e === startMin) return (endMin - s) > maxAllowedMin;
      if (s === endMin) return (e - startMin) > maxAllowedMin;
      return false;
    });
    if (wouldExceedDouble) return false;

    // Docente libre en todas las secciones (ignorando este bloque)
    const teacherBusy = db.state.schedules.some((sc) => {
      if (sc.id === blk.id || sc.isFree || sc.teacherId !== blk.teacherId) return false;
      if ((sc.dayOfWeek || 'lunes') !== day) return false;
      const s = t.parseHHMM(sc.startTime) ?? 0;
      const e = t.parseHHMM(sc.endTime) ?? 0;
      return startMin < e && endMin > s;
    });
    if (teacherBusy) return false;

    // Espacio especial libre (ignorando este bloque)
    if (db.getSpecialSpaceConflict({
      subjectName: blk.subject,
      dayOfWeek: day,
      startTime,
      endTime,
      ignoreGrade: blk.grade,
      ignoreSection: blk.section,
      ignoreScheduleId: blk.id
    })) {
      return false;
    }

    return true;
  }

  function buildDayOccupancy(db, grade, section, day, teachingSlots) {
    const t = global.GoClassTime;
    const occ = new Array(teachingSlots.length).fill(null);
    const dayBlocks = db.state.schedules.filter(
      (sc) => !sc.isFree && sc.grade === grade && sc.section === section && (sc.dayOfWeek || 'lunes') === day
    );
    for (const blk of dayBlocks) {
      const sMin = t.parseHHMM(blk.startTime) ?? 0;
      const eMin = t.parseHHMM(blk.endTime) ?? 0;
      for (let k = 0; k < teachingSlots.length; k++) {
        if (teachingSlots[k].startMin < eMin && teachingSlots[k].endMin > sMin) {
          occ[k] = blk;
        }
      }
    }
    return occ;
  }

  function compactMidDayGaps(db, activeDays, teachingSlots) {
    const sections = db.getAllSections();
    const t = global.GoClassTime;
    let anyChanged = false;

    for (let pass = 0; pass < 8; pass++) {
      let passChanged = false;

      for (const p of sections) {
        for (const day of activeDays) {
          let guard = 0;
          while (guard < 12) {
            guard++;
            const occ = buildDayOccupancy(db, p.grade, p.section, day, teachingSlots);
            let lastOcc = -1;
            for (let k = occ.length - 1; k >= 0; k--) {
              if (occ[k]) { lastOcc = k; break; }
            }
            if (lastOcc <= 0) break;

            let gapIdx = -1;
            for (let k = 0; k < lastOcc; k++) {
              if (!occ[k]) { gapIdx = k; break; }
            }
            if (gapIdx === -1) break;

            let closed = false;

            // Estrategia 1: Traer un bloque posterior del mismo día (desde el último hacia atrás) al hueco
            const seenIds = new Set();
            const laterBlocks = [];
            for (let k = lastOcc; k > gapIdx; k--) {
              const blk = occ[k];
              if (blk && !seenIds.has(blk.id)) {
                seenIds.add(blk.id);
                laterBlocks.push(blk);
              }
            }
            for (const blk of laterBlocks) {
              const span = db.getPeriodUnits(blk.startTime, blk.endTime);
              if (gapIdx + span > teachingSlots.length) continue;
              let slotsFree = true;
              for (let u = 0; u < span; u++) {
                if (occ[gapIdx + u] !== null) { slotsFree = false; break; }
              }
              if (!slotsFree) continue;
              if (span === 2 && teachingSlots[gapIdx].endMin !== teachingSlots[gapIdx + 1].startMin) continue;
              const startTime = teachingSlots[gapIdx].startTime;
              const endTime = teachingSlots[gapIdx + span - 1].endTime;
              if (canMoveBlockTo(db, blk, { day, startTime, endTime, activeDaysCount: activeDays.length })) {
                blk.startTime = startTime;
                blk.endTime = endTime;
                closed = true;
                break;
              }
            }

            // Estrategia 2: Deslizar hacia arriba el bloque inmediato después del hueco (empuja el hueco hacia el final)
            if (!closed && occ[gapIdx + 1]) {
              const blkNext = occ[gapIdx + 1];
              const span = db.getPeriodUnits(blkNext.startTime, blkNext.endTime);
              const contiguousOk = span === 1 || (gapIdx + 1 < teachingSlots.length && teachingSlots[gapIdx].endMin === teachingSlots[gapIdx + 1].startMin);
              if (contiguousOk && gapIdx + span <= teachingSlots.length) {
                const startTime = teachingSlots[gapIdx].startTime;
                const endTime = teachingSlots[gapIdx + span - 1].endTime;
                if (canMoveBlockTo(db, blkNext, { day, startTime, endTime, activeDaysCount: activeDays.length })) {
                  blkNext.startTime = startTime;
                  blkNext.endTime = endTime;
                  closed = true;
                }
              }
            }

            // Estrategia 3: Traer un bloque compatible desde otro día (empezando por los últimos de ese día) para llenar el hueco
            if (!closed && activeDays.length > 1) {
              for (const otherDay of activeDays) {
                if (otherDay === day) continue;
                const otherOcc = buildDayOccupancy(db, p.grade, p.section, otherDay, teachingSlots);
                const seenOther = new Set();
                const otherCandidates = [];
                for (let k = otherOcc.length - 1; k >= 0; k--) {
                  const b = otherOcc[k];
                  if (b && !seenOther.has(b.id)) {
                    seenOther.add(b.id);
                    otherCandidates.push(b);
                  }
                }
                for (const blkOther of otherCandidates) {
                  const span = db.getPeriodUnits(blkOther.startTime, blkOther.endTime);
                  if (gapIdx + span > teachingSlots.length) continue;
                  let slotsFree = true;
                  for (let u = 0; u < span; u++) {
                    if (occ[gapIdx + u] !== null) { slotsFree = false; break; }
                  }
                  if (!slotsFree) continue;
                  if (span === 2 && teachingSlots[gapIdx].endMin !== teachingSlots[gapIdx + 1].startMin) continue;
                  const startTime = teachingSlots[gapIdx].startTime;
                  const endTime = teachingSlots[gapIdx + span - 1].endTime;
                  if (canMoveBlockTo(db, blkOther, { day, startTime, endTime, activeDaysCount: activeDays.length })) {
                    blkOther.dayOfWeek = day;
                    blkOther.startTime = startTime;
                    blkOther.endTime = endTime;
                    closed = true;
                    break;
                  }
                }
                if (closed) break;
              }
            }

            // Estrategia 4: Intercambiar un bloque posterior de este día con uno compatible de otro día para cerrar el hueco
            if (!closed && activeDays.length > 1 && occ[lastOcc]) {
              const blkLate = occ[lastOcc];
              const lateSpan = db.getPeriodUnits(blkLate.startTime, blkLate.endTime);
              if (gapIdx + lateSpan <= teachingSlots.length) {
                let gapFreeForLate = true;
                for (let u = 0; u < lateSpan; u++) {
                  if (occ[gapIdx + u] !== null) { gapFreeForLate = false; break; }
                }
                const contigOk = lateSpan === 1 || (gapIdx + 1 < teachingSlots.length && teachingSlots[gapIdx].endMin === teachingSlots[gapIdx + 1].startMin);
                if (gapFreeForLate && contigOk) {
                  const gapStart = teachingSlots[gapIdx].startTime;
                  const gapEnd = teachingSlots[gapIdx + lateSpan - 1].endTime;
                  for (const otherDay of activeDays) {
                    if (otherDay === day) continue;
                    const otherOcc = buildDayOccupancy(db, p.grade, p.section, otherDay, teachingSlots);
                    const seenOther = new Set();
                    for (let k = 0; k < otherOcc.length; k++) {
                      const blkOther = otherOcc[k];
                      if (!blkOther || seenOther.has(blkOther.id)) continue;
                      seenOther.add(blkOther.id);
                      if (db.getPeriodUnits(blkOther.startTime, blkOther.endTime) !== lateSpan) continue;
                      const oDay = blkOther.dayOfWeek;
                      const oStart = blkOther.startTime;
                      const oEnd = blkOther.endTime;
                      const lDay = blkLate.dayOfWeek;
                      const lStart = blkLate.startTime;
                      const lEnd = blkLate.endTime;
                      blkOther.dayOfWeek = '__swap__';
                      blkLate.dayOfWeek = '__swap__';
                      const okOtherToGap = canMoveBlockTo(db, blkOther, { day, startTime: gapStart, endTime: gapEnd, activeDaysCount: activeDays.length });
                      const okLateToOther = okOtherToGap && canMoveBlockTo(db, blkLate, { day: oDay, startTime: oStart, endTime: oEnd, activeDaysCount: activeDays.length });
                      if (okOtherToGap && okLateToOther) {
                        blkOther.dayOfWeek = day;
                        blkOther.startTime = gapStart;
                        blkOther.endTime = gapEnd;
                        blkLate.dayOfWeek = oDay;
                        blkLate.startTime = oStart;
                        blkLate.endTime = oEnd;
                        closed = true;
                        break;
                      }
                      blkOther.dayOfWeek = oDay;
                      blkOther.startTime = oStart;
                      blkOther.endTime = oEnd;
                      blkLate.dayOfWeek = lDay;
                      blkLate.startTime = lStart;
                      blkLate.endTime = lEnd;
                    }
                    if (closed) break;
                  }
                }
              }
            }

            // Estrategia 5: Mover el último bloque (después del hueco) al final limpio de otro día sin crear huecos
            if (!closed && activeDays.length > 1 && occ[lastOcc]) {
              const blkLate = occ[lastOcc];
              const span = db.getPeriodUnits(blkLate.startTime, blkLate.endTime);
              for (const otherDay of activeDays) {
                if (otherDay === day) continue;
                const otherOcc = buildDayOccupancy(db, p.grade, p.section, otherDay, teachingSlots);
                let otherLast = -1;
                for (let k = otherOcc.length - 1; k >= 0; k--) {
                  if (otherOcc[k]) { otherLast = k; break; }
                }
                const targetIdx = otherLast + 1;
                if (targetIdx + span > teachingSlots.length) continue;
                let hasEmptyBefore = false;
                for (let k = 0; k < targetIdx; k++) {
                  if (!otherOcc[k]) { hasEmptyBefore = true; break; }
                }
                if (hasEmptyBefore) continue;
                if (span === 2 && teachingSlots[targetIdx].endMin !== teachingSlots[targetIdx + 1].startMin) continue;
                const startTime = teachingSlots[targetIdx].startTime;
                const endTime = teachingSlots[targetIdx + span - 1].endTime;
                if (canMoveBlockTo(db, blkLate, { day: otherDay, startTime, endTime, activeDaysCount: activeDays.length })) {
                  blkLate.dayOfWeek = otherDay;
                  blkLate.startTime = startTime;
                  blkLate.endTime = endTime;
                  closed = true;
                  break;
                }
              }
            }

            // Estrategia 6: Intercambiar 2 bloques del mismo día en otra sección para liberar al docente bloqueado en gapIdx
            if (!closed && occ[lastOcc]) {
              const blkLate = occ[lastOcc];
              const lateSpan = db.getPeriodUnits(blkLate.startTime, blkLate.endTime);
              if (gapIdx + lateSpan <= teachingSlots.length) {
                let gapFree = true;
                for (let u = 0; u < lateSpan; u++) {
                  if (occ[gapIdx + u] !== null) { gapFree = false; break; }
                }
                const contigOk = lateSpan === 1 || (gapIdx + 1 < teachingSlots.length && teachingSlots[gapIdx].endMin === teachingSlots[gapIdx + 1].startMin);
                if (gapFree && contigOk) {
                  const gapStart = teachingSlots[gapIdx].startTime;
                  const gapEnd = teachingSlots[gapIdx + lateSpan - 1].endTime;
                  const gapSMin = teachingSlots[gapIdx].startMin;
                  const gapEMin = teachingSlots[gapIdx + lateSpan - 1].endMin;
                  const blockers = db.state.schedules.filter((sc) => {
                    if (sc.isFree || (sc.dayOfWeek || 'lunes') !== day) return false;
                    if (sc.grade === p.grade && sc.section === p.section) return false;
                    const s = t.parseHHMM(sc.startTime) ?? 0;
                    const e = t.parseHHMM(sc.endTime) ?? 0;
                    return gapSMin < e && gapEMin > s;
                  });
                  for (const blkConf of blockers) {
                    const confSpan = db.getPeriodUnits(blkConf.startTime, blkConf.endTime);
                    if (confSpan !== lateSpan) continue;
                    const secBlocks = db.state.schedules.filter(
                      (sc) => !sc.isFree && sc.id !== blkConf.id && sc.grade === blkConf.grade && sc.section === blkConf.section && (sc.dayOfWeek || 'lunes') === day
                    );
                    for (const blkPeer of secBlocks) {
                      if (db.getPeriodUnits(blkPeer.startTime, blkPeer.endTime) !== confSpan) continue;
                      const cStart = blkConf.startTime;
                      const cEnd = blkConf.endTime;
                      const pStart = blkPeer.startTime;
                      const pEnd = blkPeer.endTime;
                      const lStart = blkLate.startTime;
                      const lEnd = blkLate.endTime;
                      blkConf.dayOfWeek = '__swap__';
                      blkPeer.dayOfWeek = '__swap__';
                      const okConfToPeer = canMoveBlockTo(db, blkConf, { day, startTime: pStart, endTime: pEnd, activeDaysCount: activeDays.length });
                      const okPeerToConf = okConfToPeer && canMoveBlockTo(db, blkPeer, { day, startTime: cStart, endTime: cEnd, activeDaysCount: activeDays.length });
                      if (okConfToPeer && okPeerToConf) {
                        blkConf.dayOfWeek = day;
                        blkConf.startTime = pStart;
                        blkConf.endTime = pEnd;
                        blkPeer.dayOfWeek = day;
                        blkPeer.startTime = cStart;
                        blkPeer.endTime = cEnd;
                        if (canMoveBlockTo(db, blkLate, { day, startTime: gapStart, endTime: gapEnd, activeDaysCount: activeDays.length })) {
                          blkLate.startTime = gapStart;
                          blkLate.endTime = gapEnd;
                          closed = true;
                          break;
                        }
                      }
                      blkConf.dayOfWeek = day;
                      blkConf.startTime = cStart;
                      blkConf.endTime = cEnd;
                      blkPeer.dayOfWeek = day;
                      blkPeer.startTime = pStart;
                      blkPeer.endTime = pEnd;
                      blkLate.startTime = lStart;
                      blkLate.endTime = lEnd;
                    }
                    if (closed) break;
                  }
                }
              }
            }

            if (closed) {
              passChanged = true;
              anyChanged = true;
            } else {
              break;
            }
          }
        }
      }

      if (!passChanged) break;
    }

    if (anyChanged) {
      db._persist('auto-compact-gaps');
    }

    // Reportar si aún quedó algún hueco intermedio imposible de cerrar por disponibilidad docente
    const notices = [];
    for (const p of sections) {
      for (const day of activeDays) {
        const occ = buildDayOccupancy(db, p.grade, p.section, day, teachingSlots);
        let lastOcc = -1;
        for (let k = occ.length - 1; k >= 0; k--) {
          if (occ[k]) { lastOcc = k; break; }
        }
        for (let k = 0; k < lastOcc; k++) {
          if (!occ[k]) {
            notices.push(`${p.grade} ${p.section} · ${t.getDayLabel(day)} ${teachingSlots[k].startTime}–${teachingSlots[k].endTime}: período libre intermedio (docentes ocupados en esa hora)`);
          }
        }
      }
    }
    return notices;
  }

  global.GoClassGenerator = {
    buildDemandsFromCatalog,
    generateAutoSchedule
  };
})(window);
