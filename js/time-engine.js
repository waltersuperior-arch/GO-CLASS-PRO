(function (global) {
  'use strict';

  const LAB_STORAGE_KEY = 'goclass_lab_clock';
  const DAYS_ORDER = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  const SCHOOL_DAYS = [
    { key: 'lunes', label: 'Lunes' },
    { key: 'martes', label: 'Martes' },
    { key: 'miercoles', label: 'Miércoles' },
    { key: 'jueves', label: 'Jueves' },
    { key: 'viernes', label: 'Viernes' },
    { key: 'sabado', label: 'Sábado' },
    { key: 'domingo', label: 'Domingo' }
  ];

  const DEFAULT_SCHOOL_DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'];

  function getActiveSchoolDays(settings) {
    const keys = Array.isArray(settings?.schoolDays) && settings.schoolDays.length > 0
      ? settings.schoolDays
      : DEFAULT_SCHOOL_DAYS;
    const set = new Set(keys);
    const list = SCHOOL_DAYS.filter((d) => set.has(d.key));
    return list.length > 0 ? list : SCHOOL_DAYS.slice(0, 5);
  }

  function parseHHMM(str) {
    if (!str || typeof str !== 'string') return null;
    const m = /^(\d{1,2}):(\d{2})$/.exec(str.trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  }

  function formatMinutes(totalMinutes) {
    const wrapped = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
    const h = String(Math.floor(wrapped / 60)).padStart(2, '0');
    const m = String(wrapped % 60).padStart(2, '0');
    return `${h}:${m}`;
  }

  function loadLabConfig() {
    try {
      const raw = localStorage.getItem(LAB_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return {
      enabled: false,
      simulatedTime: '13:25',
      simulatedDay: 'lunes',
      speedMultiplier: 1
    };
  }

  let labConfig = loadLabConfig();
  let simAnchorRealMs = Date.now();
  let simAnchorMinutes = parseHHMM(labConfig.simulatedTime) ?? 13 * 60 + 25;
  let serverOffsetMs = 0;

  function setServerOffset(offsetMs) {
    if (!Number.isFinite(offsetMs)) return;
    serverOffsetMs = Math.abs(offsetMs) < 10000 ? 0 : Math.round(offsetMs);
  }

  function syncServerTimeFromHeader(dateHeaderStr) {
    if (!dateHeaderStr) return false;
    const serverMs = Date.parse(dateHeaderStr);
    if (!Number.isFinite(serverMs) || serverMs < Date.UTC(2024, 0, 1)) return false;
    setServerOffset(serverMs - Date.now());
    return true;
  }

  async function syncServerTime() {
    try {
      if (typeof fetch !== 'function' || typeof location === 'undefined' || !String(location.protocol || '').startsWith('http')) {
        return false;
      }
      const res = await fetch('./manifest.webmanifest', { method: 'HEAD', cache: 'no-store' });
      const dateHeader = res && res.headers ? res.headers.get('date') : '';
      return syncServerTimeFromHeader(dateHeader);
    } catch (_) {
      return false;
    }
  }

  function saveLabConfig() {
    try {
      localStorage.setItem(LAB_STORAGE_KEY, JSON.stringify(labConfig));
    } catch (_) {}
  }

  function getCurrentDate() {
    const now = new Date(Date.now() + serverOffsetMs);
    if (!labConfig.enabled) return now;

    const elapsedMinutes = ((Date.now() - simAnchorRealMs) / 60000) * (labConfig.speedMultiplier || 1);
    const totalMins = (simAnchorMinutes + elapsedMinutes) % 1440;
    const d = new Date(now);
    if (labConfig.simulatedDay) {
      const targetIdx = DAYS_ORDER.indexOf(labConfig.simulatedDay);
      if (targetIdx >= 0) {
        const curIdx = d.getDay();
        const diffDays = targetIdx - curIdx;
        d.setDate(d.getDate() + diffDays);
      }
    }
    const h = Math.floor(totalMins / 60);
    const m = Math.floor(totalMins % 60);
    const s = Math.floor((totalMins * 60) % 60);
    d.setHours(h, m, s, 0);
    return d;
  }

  function getCurrentDayKey() {
    if (labConfig.enabled && labConfig.simulatedDay) {
      return labConfig.simulatedDay;
    }
    return DAYS_ORDER[getCurrentDate().getDay()];
  }

  function getDayLabel(key) {
    const found = SCHOOL_DAYS.find((d) => d.key === key);
    if (found) return found.label;
    return key === 'domingo' ? 'Domingo' : key;
  }

  function getMinutesOfDay(date = getCurrentDate()) {
    return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  }

  function isReducedActiveForDay(settings, dayKey = getCurrentDayKey()) {
    const reduced = Number(settings?.reducedPeriodMinutes) || 0;
    if (!reduced) return false;
    if (!settings?.reducedPeriodDay) return true;
    return settings.reducedPeriodDay === dayKey;
  }

  function isRecessProtected(date = getCurrentDate(), settings = null, dayKey = getCurrentDayKey()) {
    const mins = getMinutesOfDay(date);
    const useReduced = isReducedActiveForDay(settings, dayKey);
    const start = parseHHMM((useReduced && settings?.reducedRecessStart) || settings?.recessStartTime) ?? 15 * 60;
    const end = parseHHMM((useReduced && settings?.reducedRecessEnd) || settings?.recessEndTime) ?? 15 * 60 + 30;
    return mins >= start && mins < end;
  }

  function generateTimeSlots(settings = {}) {
    const startMin = parseHHMM(settings.schoolStartTime) ?? 13 * 60;
    const endMin = parseHHMM(settings.schoolEndTime) ?? 18 * 60;
    const step = Math.max(10, Number(settings.defaultPeriodMinutes) || 30);
    const recessStart = parseHHMM(settings.recessStartTime) ?? 15 * 60;
    const recessEnd = parseHHMM(settings.recessEndTime) ?? 15 * 60 + 30;

    const slots = [];
    let cursor = startMin;
    while (cursor < endMin) {
      // Si el cursor cae exactamente en el inicio del recreo, insertar franja de recreo
      if (cursor === recessStart && recessEnd > recessStart) {
        slots.push({
          startMin: recessStart,
          endMin: Math.min(recessEnd, endMin),
          startTime: formatMinutes(recessStart),
          endTime: formatMinutes(Math.min(recessEnd, endMin)),
          isRecess: true
        });
        cursor = recessEnd;
        continue;
      }

      let next = Math.min(cursor + step, endMin);
      // Ajustar si choca con inicio del recreo
      if (cursor < recessStart && next > recessStart) {
        next = recessStart;
      }

      const overlapsRecess = cursor >= recessStart && cursor < recessEnd;
      slots.push({
        startMin: cursor,
        endMin: next,
        startTime: formatMinutes(cursor),
        endTime: formatMinutes(next),
        isRecess: overlapsRecess
      });
      cursor = next;
    }
    return slots;
  }

  function getDisplayTimeSlots(settings = {}, dayKey = getCurrentDayKey()) {
    const base = generateTimeSlots(settings);
    const reduced = Number(settings?.reducedPeriodMinutes) || 0;
    if (!reduced || !isReducedActiveForDay(settings, dayKey)) {
      return base.map((sl) => ({
        ...sl,
        displayStartMin: sl.startMin,
        displayEndMin: sl.endMin,
        displayStart: sl.startTime,
        displayEnd: sl.endTime
      }));
    }

    const recStart = parseHHMM(settings.reducedRecessStart || settings.recessStartTime) ?? 15 * 60;
    const recEnd = parseHHMM(settings.reducedRecessEnd || settings.recessEndTime) ?? 15 * 60 + 30;
    const schoolEnd = parseHHMM(settings.schoolEndTime) ?? 18 * 60;

    let cursor = base[0]?.startMin ?? (parseHHMM(settings.schoolStartTime) ?? 13 * 60);
    const teachingMapped = [];
    let recessSlotBase = null;

    for (const sl of base) {
      if (sl.isRecess) {
        recessSlotBase = sl;
        continue;
      }
      if (cursor < recEnd && cursor + reduced > recStart) {
        cursor = recEnd;
      }
      const dStart = cursor;
      const dEnd = dStart + reduced;
      cursor = dEnd;
      teachingMapped.push({
        ...sl,
        displayStartMin: dStart,
        displayEndMin: dEnd,
        displayStart: formatMinutes(dStart),
        displayEnd: formatMinutes(dEnd)
      });
    }

    if (recessSlotBase) {
      teachingMapped.push({
        ...recessSlotBase,
        displayStartMin: recStart,
        displayEndMin: recEnd,
        displayStart: formatMinutes(recStart),
        displayEnd: formatMinutes(recEnd)
      });
    }

    teachingMapped.sort((a, b) => a.displayStartMin - b.displayStartMin);

    // Espacio restante hasta el cierre de la jornada: actividad especial o Período Libre
    const lastEnd = teachingMapped.length ? teachingMapped[teachingMapped.length - 1].displayEndMin : cursor;
    if (lastEnd < schoolEnd) {
      const actName = String(settings.reducedActivityName || '').trim();
      teachingMapped.push({
        startMin: lastEnd,
        endMin: schoolEnd,
        startTime: formatMinutes(lastEnd),
        endTime: formatMinutes(schoolEnd),
        displayStartMin: lastEnd,
        displayEndMin: schoolEnd,
        displayStart: formatMinutes(lastEnd),
        displayEnd: formatMinutes(schoolEnd),
        isRecess: false,
        isActivityRow: true,
        activityLabel: actName || 'Período Libre'
      });
    }

    return teachingMapped;
  }

  function resolveEffectiveSchedule(schedules, settings = {}, dayKey = getCurrentDayKey()) {
    const reducedPeriodMinutes = Number(settings?.reducedPeriodMinutes) || 0;
    const sorted = [...(schedules || [])].sort((a, b) => {
      return (parseHHMM(a.startTime) || 0) - (parseHHMM(b.startTime) || 0);
    });

    if (!reducedPeriodMinutes || !isReducedActiveForDay(settings, dayKey) || sorted.length === 0) {
      return sorted.map((item) => {
        const startMin = parseHHMM(item.startTime) ?? 0;
        const endMin = parseHHMM(item.endTime) ?? startMin + 30;
        return {
          ...item,
          effectiveStartMin: startMin,
          effectiveEndMin: Math.max(endMin, startMin + 5),
          effectiveStart: formatMinutes(startMin),
          effectiveEnd: formatMinutes(Math.max(endMin, startMin + 5))
        };
      });
    }

    const displaySlots = getDisplayTimeSlots(settings, dayKey);
    return sorted.map((item) => {
      const sMin = parseHHMM(item.startTime) ?? 0;
      const eMin = parseHHMM(item.endTime) ?? sMin + 30;
      const matched = displaySlots.filter((sl) => !sl.isRecess && !sl.isActivityRow && sl.startMin < eMin && sl.endMin > sMin);
      if (matched.length > 0) {
        const first = matched[0];
        const last = matched[matched.length - 1];
        return {
          ...item,
          effectiveStartMin: first.displayStartMin,
          effectiveEndMin: last.displayEndMin,
          effectiveStart: first.displayStart,
          effectiveEnd: last.displayEnd
        };
      }
      const startMin = sMin;
      const endMin = startMin + reducedPeriodMinutes * (item.isDoublePeriod ? 2 : 1);
      return {
        ...item,
        effectiveStartMin: startMin,
        effectiveEndMin: endMin,
        effectiveStart: formatMinutes(startMin),
        effectiveEnd: formatMinutes(endMin)
      };
    });
  }

  function getActivePeriodStatus(sectionSchedules, settings = {}) {
    const now = getCurrentDate();
    const nowMins = getMinutesOfDay(now);
    const dayKey = getCurrentDayKey();
    const todaySchedules = (sectionSchedules || []).filter((s) => !s.dayOfWeek || s.dayOfWeek === dayKey);
    const effective = resolveEffectiveSchedule(todaySchedules, settings);
    const recess = isRecessProtected(now, settings);

    if (effective.length === 0) {
      return {
        dayKey,
        dayLabel: getDayLabel(dayKey),
        state: recess ? 'recess' : 'idle',
        recessProtected: recess,
        currentPeriod: null,
        nextPeriod: null,
        remainingMinutes: 0,
        progressPct: 0,
        isFiveMinWarning: false,
        clockLabel: formatMinutes(nowMins),
        effectiveSchedule: effective
      };
    }

    const currentIdx = effective.findIndex(
      (p) => nowMins >= p.effectiveStartMin && nowMins < p.effectiveEndMin
    );

    if (currentIdx === -1) {
      const upcomingIdx = effective.findIndex((p) => p.effectiveStartMin > nowMins);
      return {
        dayKey,
        dayLabel: getDayLabel(dayKey),
        state: recess ? 'recess' : upcomingIdx >= 0 ? 'between' : 'finished',
        recessProtected: recess,
        currentPeriod: null,
        nextPeriod: upcomingIdx >= 0 ? effective[upcomingIdx] : null,
        remainingMinutes: upcomingIdx >= 0 ? Math.ceil(effective[upcomingIdx].effectiveStartMin - nowMins) : 0,
        progressPct: 0,
        isFiveMinWarning: false,
        clockLabel: formatMinutes(nowMins),
        effectiveSchedule: effective
      };
    }

    const current = effective[currentIdx];
    const next = currentIdx + 1 < effective.length ? effective[currentIdx + 1] : null;
    const duration = Math.max(1, current.effectiveEndMin - current.effectiveStartMin);
    const elapsed = Math.max(0, nowMins - current.effectiveStartMin);
    const remaining = Math.max(0, current.effectiveEndMin - nowMins);

    return {
      dayKey,
      dayLabel: getDayLabel(dayKey),
      state: recess ? 'recess' : remaining <= 5 ? 'soon' : 'active',
      recessProtected: recess,
      currentPeriod: current,
      nextPeriod: next,
      remainingMinutes: Math.ceil(remaining),
      elapsedMinutes: Math.floor(elapsed),
      progressPct: Math.min(100, Math.round((elapsed / duration) * 100)),
      isFiveMinWarning: remaining <= 5 && remaining > 0,
      clockLabel: formatMinutes(nowMins),
      effectiveSchedule: effective
    };
  }

  function setLabClock(partial) {
    labConfig = { ...labConfig, ...partial };
    if (partial.simulatedTime) {
      const parsed = parseHHMM(partial.simulatedTime);
      if (parsed !== null) {
        simAnchorMinutes = parsed;
        simAnchorRealMs = Date.now();
      }
    } else if (partial.enabled === true) {
      simAnchorMinutes = parseHHMM(labConfig.simulatedTime) ?? 13 * 60 + 25;
      simAnchorRealMs = Date.now();
    }
    saveLabConfig();
  }

  function getLabClock() {
    return { ...labConfig };
  }

  global.GoClassTime = {
    SCHOOL_DAYS,
    DEFAULT_SCHOOL_DAYS,
    getActiveSchoolDays,
    getCurrentDate,
    getCurrentDayKey,
    getDayLabel,
    getMinutesOfDay,
    formatMinutes,
    parseHHMM,
    isRecessProtected,
    isReducedActiveForDay,
    generateTimeSlots,
    getDisplayTimeSlots,
    resolveEffectiveSchedule,
    getActivePeriodStatus,
    setLabClock,
    getLabClock,
    setServerOffset,
    getServerOffset: () => serverOffsetMs,
    syncServerTimeFromHeader,
    syncServerTime
  };
})(window);
