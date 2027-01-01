'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

// Entorno mínimo en Node para cargar los módulos del navegador sin dependencias externas
const store = new Map();
global.window = global;
global.window.addEventListener = () => {};
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k)
};
global.document = { hidden: false, addEventListener: () => {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
if (!global.navigator) {
  Object.defineProperty(global, 'navigator', { value: { onLine: true }, configurable: true });
}
if (!global.crypto) {
  Object.defineProperty(global, 'crypto', { value: require('crypto').webcrypto, configurable: true });
}

let fetchCalls = [];
global.fetch = async (url, opts = {}) => {
  fetchCalls.push({ url, method: opts.method || 'GET', body: opts.body });
  return { ok: false, status: 503, json: async () => ({}) };
};

const root = path.resolve(__dirname, '..');
eval(fs.readFileSync(path.join(root, 'js/time-engine.js'), 'utf8'));
eval(fs.readFileSync(path.join(root, 'js/data-adapter.js'), 'utf8'));
eval(fs.readFileSync(path.join(root, 'js/schedule-generator.js'), 'utf8'));

async function main() {
  const db = global.GoClassDB;
  const gen = global.GoClassGenerator;
  assert(db && gen && typeof gen.generateAutoSchedule === 'function', 'Módulos GoClassDB y GoClassGenerator requeridos');

  // 1. Concurrencia 3-vías: dos docentes marcando asistencia al mismo tiempo
  const base1 = JSON.parse(JSON.stringify(db.state));
  const remote1 = JSON.parse(JSON.stringify(base1));
  remote1.attendance.push({ id: 'ASI-A', date: '2027-01-01', studentId: 'STU-1', checkType: 'daily', periodId: 'daily', status: 'present' });
  const local1 = JSON.parse(JSON.stringify(base1));
  local1.attendance.push({ id: 'ASI-B', date: '2027-01-01', studentId: 'STU-2', checkType: 'daily', periodId: 'daily', status: 'present' });
  const merged1 = db.mergeRemoteWithLocal(remote1, local1, base1, new Set(['attendance']));
  assert.strictEqual(merged1.attendance.length, 2, 'Test 1: Ambos registros de asistencia deben conservarse');
  console.log('✓ Test 1: Concurrencia 3-vías asistencia simultánea');

  // 2. Aislamiento: Director activa período reducido (20 min) mientras Docente marca asistencia
  const base2 = JSON.parse(JSON.stringify(base1));
  const remote2 = JSON.parse(JSON.stringify(base2));
  remote2.settings.reducedPeriodMinutes = 20;
  const local2 = JSON.parse(JSON.stringify(base2));
  local2.attendance.push({ id: 'ASI-C', date: '2027-01-01', studentId: 'STU-3', checkType: 'daily', periodId: 'daily', status: 'late_class' });
  const merged2 = db.mergeRemoteWithLocal(remote2, local2, base2, new Set(['attendance']));
  assert.strictEqual(merged2.settings.reducedPeriodMinutes, 20, 'Test 2: Período reducido remoto debe conservarse');
  assert.strictEqual(merged2.attendance.length, 1, 'Test 2: Asistencia local debe conservarse');
  console.log('✓ Test 2: Aislamiento de cambios Director vs Docente');

  // 3. Borrado concurrente: Director borra alumno en remoto mientras Docente agrega recurso
  const base3 = JSON.parse(JSON.stringify(base1));
  base3.students = [{ id: 'STU-DEL', fullName: 'Alumno Viejo' }, { id: 'STU-KEEP', fullName: 'Alumno Activo' }];
  const remote3 = JSON.parse(JSON.stringify(base3));
  remote3.students = [{ id: 'STU-KEEP', fullName: 'Alumno Activo' }];
  const local3 = JSON.parse(JSON.stringify(base3));
  local3.resources.push({ id: 'RES-1', title: 'Guía PDF' });
  const merged3 = db.mergeRemoteWithLocal(remote3, local3, base3, new Set(['resources']));
  assert.strictEqual(merged3.students.length, 1, 'Test 3: Alumno borrado en remoto debe seguir borrado');
  assert.strictEqual(merged3.resources.length, 1, 'Test 3: Recurso local debe conservarse');
  console.log('✓ Test 3: Borrado concurrente sin resurrección de datos');

  // 4. Blindaje de escritura Estudiante
  db.configureRoleSync('student');
  fetchCalls = [];
  db._dirtyKeys = new Set(['settings', 'attendance']);
  const blockedRes = await db._pushSupabaseSnapshotIfConfigured();
  assert.strictEqual(blockedRes, false, 'Test 4: Estudiante no debe poder empujar settings/attendance');
  assert.strictEqual(fetchCalls.filter((c) => c.method === 'POST').length, 0, 'Test 4: No debe ejecutar POST bloqueado');
  db._dirtyKeys = new Set(['notices']);
  await db._pushSupabaseSnapshotIfConfigured().catch(() => {});
  assert.strictEqual(fetchCalls.some((c) => c.method === 'POST'), true, 'Test 4: Estudiante sí puede empujar confirmación de aviso');
  db.configureRoleSync('director');
  db._dirtyKeys.clear();
  console.log('✓ Test 4: Blindaje de escritura en rol Estudiante');

  // 5. Sanitización getStudentSafeSnapshot
  db.resetTenantToZero();
  db.updateSettings({ directorAccessCode: '9999', directorEmails: ['admin@colegio.edu'] });
  const [t1] = db.addTeachersBulkOrSingle([{ fullName: 'Profe Walfred', email: 'walfred@gmail.com', subjects: ['Computación'] }]);
  const [s1, s2] = db.bulkAddStudents('Pedro Perez\nAna Lopez', '4to Bachillerato', 'A');
  db.setAttendanceStatus({ studentId: s1.id, status: 'present', sourceRole: 'teacher' });
  db.setAttendanceStatus({ studentId: s2.id, status: 'absent', sourceRole: 'teacher' });
  db.addStudentPoint(s2.id, 10);
  const act = db.addGradebookActivity({ grade: '4to Bachillerato', section: 'A', subject: 'Computación', title: 'Lab 1' });
  db.setActivityScore(act.id, s1.id, 95);
  db.setActivityScore(act.id, s2.id, 80);

  const safeSt = db.getStudentSafeSnapshot(s1.id);
  assert.strictEqual(safeSt.settings.directorAccessCode, undefined, 'Test 5: No debe exponer directorAccessCode');
  assert.strictEqual(safeSt.settings.directorEmails, undefined, 'Test 5: No debe exponer directorEmails');
  assert.strictEqual(safeSt.teachers[0].email, undefined, 'Test 5: No debe exponer correo del docente');
  const otherSt = safeSt.students.find((x) => x.id === s2.id);
  assert.strictEqual(otherSt.qrPayload, undefined, 'Test 5: No debe exponer qrPayload ajeno');
  assert.strictEqual(safeSt.attendance.length, 1, 'Test 5: Solo debe ver su propia asistencia');
  assert.strictEqual(safeSt.attendance[0].studentId, s1.id, 'Test 5: Asistencia debe corresponder al estudiante');
  assert.strictEqual(safeSt.studentPoints[s2.id], undefined, 'Test 5: No debe ver puntos de otro alumno');
  assert.strictEqual(safeSt.gradebookActivities[0].scores[s1.id], 95, 'Test 5: Debe ver su propia nota');
  assert.strictEqual(safeSt.gradebookActivities[0].scores[s2.id], undefined, 'Test 5: No debe ver nota ajena');
  db.setAttendanceStatus({ studentId: s1.id, status: 'absent_excused', sourceRole: 'director' });
  const mExcused = db.getStudentMetrics(s1.id);
  assert.strictEqual(mExcused.attendanceAvg, 100, 'Test 5: Permiso no debe bajar el porcentaje de asistencia');
  assert.strictEqual(mExcused.needsImprovementPlan, false, 'Test 5: Permiso no debe activar alerta de mejora');
  db.setAttendanceStatus({ studentId: s1.id, status: 'absent', sourceRole: 'teacher' });
  const mEarlyAbsent = db.getStudentMetrics(s1.id);
  assert.strictEqual(mEarlyAbsent.needsImprovementPlan, false, 'Test 5: 1 sola falta al inicio no debe activar alerta antes del mes');
  db.state.attendance.push({ id: 'ASI-PREV', tenantId: db.state.tenantId, studentId: s1.id, date: '2020-01-01', checkType: 'daily', periodId: 'daily', status: 'absent_excused', sourceRole: 'director' });
  const prevAbs = db.getPreviousClassAbsences('4to Bachillerato', 'A');
  assert.strictEqual(prevAbs.date, '2020-01-01', 'Test 5: Debe detectar fecha de clase anterior');
  assert.strictEqual(prevAbs.items.length, 1, 'Test 5: Debe listar estudiante con permiso en clase anterior');
  assert.strictEqual(prevAbs.items[0].status, 'absent_excused', 'Test 5: Debe conservar estado Permiso');
  console.log('✓ Test 5: Sanitización de privacidad y métricas en Portal Estudiante');

  // 6. Borrados en cascada
  db.addClassSections('4to Bachillerato', 1);
  const { created: [sub1] } = db.addSubjects('Computación', ['4to Bachillerato']);
  db.setSubjectWeeklyRule(sub1.id, { weeklyPeriods: 3 });
  db.setTeachersForSubject('Computación', [t1.id]);
  db.assignSchedule({
    day: 'lunes', grade: '4to Bachillerato', section: 'A',
    startTime: '13:00', endTime: '13:30', subject: 'Computación', teacherId: t1.id
  });
  db.deleteStudent(s2.id);
  assert.strictEqual(db.state.studentPoints[s2.id], undefined, 'Test 6: deleteStudent debe limpiar studentPoints');
  assert.strictEqual(db.state.gradebookActivities[0].scores[s2.id], undefined, 'Test 6: deleteStudent debe limpiar scores');
  db.deleteTeacher(t1.id);
  assert.strictEqual(db.state.schedules.length, 0, 'Test 6: deleteTeacher debe limpiar horarios del docente');
  db.deleteSubject(sub1.id);
  assert.strictEqual(db.state.subjects.length, 0, 'Test 6: deleteSubject debe limpiar materia');
  console.log('✓ Test 6: Borrados en cascada íntegros');

  // 7. Suplencias por fecha
  const [tOrig, tCov] = db.addTeachersBulkOrSingle([
    { fullName: 'Profe Titular', subjects: ['Matemática'] },
    { fullName: 'Profe Suplente', subjects: ['Matemática'] }
  ]);
  db.assignCoverage({
    date: '2027-02-10', day: 'miercoles', startTime: '13:00', endTime: '13:30',
    grade: '4to Bachillerato', section: 'A', subject: 'Matemática',
    originalTeacherId: tOrig.id, coverTeacherId: tCov.id
  });
  assert.strictEqual(db.getCoveragesForDate('2027-02-10').length, 1, 'Test 7: Debe encontrar suplencia en fecha exacta');
  assert.strictEqual(db.getCoveragesForDate('2027-02-11').length, 0, 'Test 7: No debe aparecer en otra fecha');
  console.log('✓ Test 7: Suplencias programadas por fecha');

  // 8. Generador automático de horarios (Matutina 5 días y Fin de Semana 1 día)
  db.resetTenantToZero();
  db.updateSettings({
    schoolDays: ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'],
    schoolStartTime: '07:30', schoolEndTime: '12:00',
    recessStartTime: '09:30', recessEndTime: '10:00',
    defaultPeriodMinutes: 30
  });
  db.addClassSections('1ro Básico', 2);
  const { created: subsGen } = db.addSubjects('Matemática\nLenguaje', ['1ro Básico']);
  subsGen.forEach((su) => db.setSubjectWeeklyRule(su.id, { weeklyPeriods: 4 }));
  const [gt1, gt2] = db.addTeachersBulkOrSingle([
    { fullName: 'Docente Mate', subjects: ['Matemática'] },
    { fullName: 'Docente Lenguaje', subjects: ['Lenguaje'] }
  ]);
  db.setTeachersForSubject('Matemática', [gt1.id]);
  db.setTeachersForSubject('Lenguaje', [gt2.id]);
  const resMorning = gen.generateAutoSchedule(db, { clearExisting: true, preferDouble: false });
  assert(resMorning.placedBlocks >= 8 && db.state.schedules.length >= 8, 'Test 8a: Jornada Matutina debe generar bloques');
  const slotSet = new Set();
  for (const a of db.state.schedules) {
    const dayKey = a.dayOfWeek || a.day;
    const key = `${a.teacherId}|${dayKey}|${a.startTime}`;
    assert(!slotSet.has(key), `Test 8a: Choque de docente detectado en ${key}`);
    slotSet.add(key);
  }

  db.updateSettings({
    schoolDays: ['sabado'],
    schoolStartTime: '08:00', schoolEndTime: '13:00',
    recessStartTime: '10:00', recessEndTime: '10:30',
    defaultPeriodMinutes: 30
  });
  const resWeekend = gen.generateAutoSchedule(db, { clearExisting: true, preferDouble: true });
  assert(resWeekend.placedBlocks > 0 && db.state.schedules.length > 0, 'Test 8b: Plan Fin de Semana debe generar bloques en sábado');
  assert(db.state.schedules.every((a) => (a.dayOfWeek || a.day) === 'sabado'), 'Test 8b: Todos los bloques deben caer en sábado');
  console.log('✓ Test 8: Generador automático Matutina y Fin de Semana sin choques');

  // 9. Auditoría estática de llamadas a métodos en todos los js/*.js
  for (const f of ['js/icons.js', 'js/qr.js', 'js/file-store.js', 'js/gemini-adapter.js', 'js/print-export.js', 'js/listen-mascot.js', 'js/views-wizard.js', 'js/views-schedule.js', 'js/views-director.js', 'js/views-teacher.js', 'js/views-student.js', 'js/views-admin.js']) {
    eval(fs.readFileSync(path.join(root, f), 'utf8'));
  }
  const getProps = (obj) => {
    const s = new Set();
    let cur = obj;
    while (cur && cur !== Object.prototype) {
      for (const k of Object.getOwnPropertyNames(cur)) s.add(k);
      cur = Object.getPrototypeOf(cur);
    }
    return s;
  };
  const apiMap = {
    GoClassDB: getProps(global.GoClassDB),
    GoClassTime: getProps(global.GoClassTime),
    GoClassFiles: getProps(global.GoClassFiles),
    GoClassPrint: getProps(global.GoClassPrint),
    GoClassIcons: getProps(global.GoClassIcons),
    GoClassListen: getProps(global.GoClassListen),
    GoClassGenerator: getProps(global.GoClassGenerator),
    GoClassWizard: getProps(global.GoClassWizard),
    GoClassScheduleViews: getProps(global.GoClassScheduleViews),
    GoClassTeacherView: getProps(global.GoClassTeacherView),
    GoClassDirectorView: getProps(global.GoClassDirectorView),
    GoClassStudentView: getProps(global.GoClassStudentView),
    GoClassAdminView: getProps(global.GoClassAdminView),
    GoClassQR: getProps(global.GoClassQR),
    GoClassGemini: getProps(global.GoClassGemini)
  };
  const ignoreStd = new Set(['find', 'filter', 'map', 'forEach', 'some', 'every', 'includes', 'slice', 'split', 'trim', 'toLowerCase', 'toUpperCase', 'replace', 'match', 'test', 'push', 'pop', 'join', 'sort', 'reduce', 'indexOf', 'startsWith', 'endsWith', 'has', 'get', 'set', 'delete', 'add', 'keys', 'values', 'entries', 'transaction', 'createObjectStore', 'objectStore', 'put', 'clear', 'close', 'toString', 'localeCompare', 'getState']);
  const aliasMod = { db: 'GoClassDB', t: 'GoClassTime', P: 'GoClassPrint', L: 'GoClassListen' };
  const validStateKeys = new Set([...Object.keys(db.state), 'resourceTabs', 'hiddenResourceTabs', 'subscription', 'planTier', 'planExpiresAt']);
  const brokenCalls = [];
  const invalidStateProps = [];
  for (const file of fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js') && f !== 'jsqr.min.js')) {
    const lines = fs.readFileSync(path.join(root, 'js', file), 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      let m;
      const reGlobal = /(?:global\.|window\.)?(GoClass[A-Za-z]+)\??\.([a-zA-Z0-9_]+)\s*\(/g;
      while ((m = reGlobal.exec(line))) {
        if (apiMap[m[1]] && !apiMap[m[1]].has(m[2])) brokenCalls.push(`${file}:${idx + 1} ${m[1]}.${m[2]}()`);
      }
      const reAlias = /\b(db|t|P|L)\??\.([a-zA-Z0-9_]+)\s*\(/g;
      while ((m = reAlias.exec(line))) {
        if (ignoreStd.has(m[2])) continue;
        const mod = aliasMod[m[1]];
        if (apiMap[mod] && !apiMap[mod].has(m[2])) brokenCalls.push(`${file}:${idx + 1} ${m[1]}.${m[2]}()`);
      }
      const reState = /\bstate\??\.([a-zA-Z0-9_]+)/g;
      while ((m = reState.exec(line))) {
        if (!validStateKeys.has(m[1])) invalidStateProps.push(`${file}:${idx + 1} state.${m[1]}`);
      }
    });
  }
  assert.strictEqual(brokenCalls.length, 0, `Test 9: Llamadas rotas detectadas:\n${brokenCalls.join('\n')}`);
  assert.strictEqual(invalidStateProps.length, 0, `Test 9: Propiedades state.* inválidas:\n${invalidStateProps.join('\n')}`);
  console.log('✓ Test 9: Auditoría estática de métodos y state.* (0 errores en js/)');

  // 10. Sincronización de reloj oficial desde servidor
  const tEng = global.GoClassTime;
  const twoHoursMs = 2 * 60 * 60 * 1000;
  tEng.setServerOffset(twoHoursMs);
  const diffApplied = tEng.getCurrentDate().getTime() - Date.now();
  assert(Math.abs(diffApplied - twoHoursMs) < 5000, 'Test 10: Offset de +2h debe corregir getCurrentDate()');
  tEng.setServerOffset(4000);
  assert.strictEqual(tEng.getServerOffset(), 0, 'Test 10: Desfase menor a 10s debe quedar en 0');
  tEng.setServerOffset(0);
  console.log('✓ Test 10: Sincronización de reloj oficial (desfase corregido)');

  // 11. Simulación Multi-Docente Simultánea (recursos, carpetas, tareas, avance, recordatorios, temas, asistencia)
  db.resetTenantToZero();
  db.addClassSections('5to Bachillerato', 1);
  const [stA, stB] = db.bulkAddStudents('Alumno Uno\nAlumno Dos', '5to Bachillerato', 'A');
  const [docA, docB] = db.addTeachersBulkOrSingle([
    { fullName: 'Docente Alfa', subjects: ['Matemática'] },
    { fullName: 'Docente Beta', subjects: ['Computación'] }
  ]);
  const baseMulti = JSON.parse(JSON.stringify(db.state));

  // Docente A trabaja en su navegador
  db.state = JSON.parse(JSON.stringify(baseMulti));
  const fA = db.addResourceFolder({ teacherId: docA.id, grade: '5to Bachillerato', subject: 'Matemática', unit: 1, category: 'contenido', name: 'Guías Mate' });
  db.addResource({ teacherId: docA.id, grade: '5to Bachillerato', subject: 'Matemática', unit: 1, category: 'contenido', folderId: fA.id, title: 'Álgebra 1', externalUrl: 'https://ejemplo.com/a' });
  db.createTaskLog({ teacherId: docA.id, subject: 'Matemática', grade: '5to Bachillerato', section: 'A', kind: 'tarea', title: 'Ejercicios 1', dueDate: '2027-02-01' });
  db.updateSectionProgress('5to Bachillerato', 'A', 'Matemática', { whereWeLeftOff: 'Página 12', nextClassPending: 'Revisar tarea' }, docA.id);
  db.addTeacherReminder({ teacherId: docA.id, grade: '5to Bachillerato', section: 'A', subject: 'Matemática', text: 'Traer calculadora' });
  db.setAttendanceStatus({ studentId: stA.id, status: 'present', sourceRole: 'teacher', takenByTeacherId: docA.id });
  const localDocA = JSON.parse(JSON.stringify(db.state));

  // Docente B trabaja al mismo tiempo en otro navegador
  db.state = JSON.parse(JSON.stringify(baseMulti));
  const fB = db.addResourceFolder({ teacherId: docB.id, grade: '5to Bachillerato', subject: 'Computación', unit: 1, category: 'contenido', name: 'Prácticas Compu' });
  db.addResource({ teacherId: docB.id, grade: '5to Bachillerato', subject: 'Computación', unit: 1, category: 'contenido', folderId: fB.id, title: 'Lab JS', externalUrl: 'https://ejemplo.com/b' });
  db.createTaskLog({ teacherId: docB.id, subject: 'Computación', grade: '5to Bachillerato', section: 'A', kind: 'tarea', title: 'Programa 1', dueDate: '2027-02-02' });
  db.updateSectionProgress('5to Bachillerato', 'A', 'Computación', { whereWeLeftOff: 'Bucles for', nextClassPending: '' }, docB.id);
  db.addLessonTopic({ teacherId: docB.id, grade: '5to Bachillerato', subject: 'Computación', title: 'Variables y Tipos' });
  db.setAttendanceStatus({ studentId: stB.id, status: 'late_class', sourceRole: 'teacher', takenByTeacherId: docB.id });
  const remoteDocB = JSON.parse(JSON.stringify(db.state));

  const mergedMulti = db.mergeRemoteWithLocal(
    remoteDocB,
    localDocA,
    baseMulti,
    new Set(['resourceFolders', 'resources', 'logs', 'sectionProgress', 'teacherReminders', 'attendance'])
  );
  assert.strictEqual(mergedMulti.resourceFolders.length, 2, 'Test 11: Carpetas de ambos docentes deben conservarse');
  assert.strictEqual(mergedMulti.resources.length, 2, 'Test 11: Recursos de ambos docentes deben conservarse');
  assert.strictEqual(mergedMulti.logs.length, 2, 'Test 11: Tareas de ambos docentes deben conservarse');
  assert.strictEqual(Object.keys(mergedMulti.sectionProgress).length, 2, 'Test 11: Avance de ambos docentes debe conservarse');
  assert.strictEqual(mergedMulti.teacherReminders.length, 1, 'Test 11: Recordatorio de Docente A debe conservarse');
  assert.strictEqual(mergedMulti.lessonPlans.length, 1, 'Test 11: Tema de Docente B debe conservarse');
  assert.strictEqual(mergedMulti.attendance.length, 2, 'Test 11: Asistencias simultáneas de ambos docentes deben conservarse');

  // Verificar aislamiento de temas y limpieza de pendiente por docente
  db.state = mergedMulti;
  assert.strictEqual(db.getLessonTopics('5to Bachillerato', 'Computación', docA.id).length, 0, 'Test 11: Temas de Docente B no deben mezclarse con Docente A');
  assert.strictEqual(db.getLessonTopics('5to Bachillerato', 'Computación', docB.id).length, 1, 'Test 11: Docente B debe ver su tema');
  db.updateSectionProgress('5to Bachillerato', 'A', 'Matemática', { whereWeLeftOff: '', nextClassPending: '' }, docA.id);
  const progA = db.getSectionProgress('5to Bachillerato', 'A', 'Matemática', docA.id);
  assert.strictEqual(progA.nextClassPending, '', 'Test 11: Limpiar pendiente con teacherId debe limpiarlo');
  console.log('✓ Test 11: Simulación Multi-Docente Simultánea (0 sobrescrituras, cátedra libre aislada)');

  // 12. Simulación de Hora Pico (Dirección + Docentes + 20 Estudiantes simultáneos)
  db.resetTenantToZero();
  db.addClassSections('4to Bachillerato', 1);
  const rawNames20 = Array.from({ length: 20 }, (_, i) => `Estudiante Pico ${i + 1}`).join('\n');
  const peakStudents = db.bulkAddStudents(rawNames20, '4to Bachillerato', 'A');
  const peakNotice = db.publishNotice({ title: 'Entrada Puntual', body: 'Aviso de entrada', audience: 'all' });
  const basePeak = JSON.parse(JSON.stringify(db.state));

  // Simular 20 estudiantes vinculando su correo y confirmando el aviso simultáneamente
  let cloudState = JSON.parse(JSON.stringify(basePeak));
  db.configureRoleSync('student');
  for (let i = 0; i < peakStudents.length; i++) {
    const st = peakStudents[i];
    db.state = JSON.parse(JSON.stringify(basePeak));
    db.updateStudent(st.id, { email: `st${i + 1}@gmail.com` });
    db.acknowledgeNotice(peakNotice.id, st.id);
    cloudState = db.mergeRemoteWithLocal(cloudState, db.state, basePeak, new Set(['students', 'notices']));
  }
  // Intento concurrente de reclamar el perfil de st1 ya vinculado
  db.state = JSON.parse(JSON.stringify(basePeak));
  db.updateStudent(peakStudents[0].id, { email: 'intruso@gmail.com' });
  cloudState = db.mergeRemoteWithLocal(cloudState, db.state, basePeak, new Set(['students']));
  assert.strictEqual(cloudState.students[0].email, 'st1@gmail.com', 'Test 12: Perfil ya reclamado no debe sobrescribirse');
  assert.strictEqual(cloudState.students.filter((s) => s.email).length, 20, 'Test 12: Los 20 correos deben quedar vinculados');
  assert.strictEqual(cloudState.notices[0].ackBy.length, 20, 'Test 12: Las 20 confirmaciones de lectura deben conservarse');

  // Dirección marca tardanzas/permisos mientras Docente marca presentes en paralelo
  db.configureRoleSync('director');
  db.state = JSON.parse(JSON.stringify(cloudState));
  db.setAttendanceStatus({ studentId: peakStudents[0].id, status: 'late_office', sourceRole: 'director' });
  db.setAttendanceStatus({ studentId: peakStudents[1].id, status: 'absent_excused', sourceRole: 'director' });
  const dirState = JSON.parse(JSON.stringify(db.state));

  db.configureRoleSync('teacher');
  db.state = JSON.parse(JSON.stringify(cloudState));
  for (let i = 2; i < 20; i++) {
    db.setAttendanceStatus({ studentId: peakStudents[i].id, status: 'present', sourceRole: 'teacher' });
  }
  const finalPeak = db.mergeRemoteWithLocal(dirState, db.state, cloudState, new Set(['attendance']));
  assert.strictEqual(finalPeak.attendance.length, 20, 'Test 12: Las 20 asistencias de hora pico deben conservarse');
  assert.strictEqual(finalPeak.attendance.find((a) => a.studentId === peakStudents[0].id).status, 'late_office', 'Test 12: Tardanza de Dirección conservada');
  assert.strictEqual(finalPeak.attendance.find((a) => a.studentId === peakStudents[1].id).status, 'absent_excused', 'Test 12: Permiso de Dirección conservado');
  console.log('✓ Test 12: Simulación Hora Pico (20 alumnos + Dirección + Docentes simultáneos)');

  console.log('\nALL 12 GO CLASS TESTS PASSED');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
