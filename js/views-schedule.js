(function (global) {
  'use strict';

  // Módulo de Horarios: Constructor General (horas × todas las secciones) + Tablero del Ciclo + Impresión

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

  const FEMALE_PREFIXES = new Set(['profa', 'maestra', 'licda', 'licenciada', 'sra', 'srta', 'dra', 'doctora', 'miss', 'seno', 'sor', 'madre']);
  const MALE_PREFIXES = new Set(['profe', 'profesor', 'maestro', 'licdo', 'licenciado', 'sr', 'dr', 'doctor', 'don', 'padre', 'hno', 'hermano']);
  const NEUTRAL_PREFIXES = new Set(['lic', 'prof', 'ing', 'pem', 'arq', 'msc', 'phd', 'mr', 'ms']);
  const FEMALE_EXCEPTIONS = new Set([
    'carmen', 'belen', 'raquel', 'isabel', 'esther', 'ester', 'ruth', 'rut', 'judith', 'judit', 'edith', 'beatriz',
    'ines', 'mercedes', 'dolores', 'pilar', 'rocio', 'rosario', 'consuelo', 'amparo', 'milagros', 'luz', 'paz', 'flor',
    'marisol', 'maribel', 'maricel', 'aracely', 'araceli', 'magaly', 'magali', 'lesly', 'leslie', 'wendy', 'cindy',
    'nancy', 'jenny', 'karen', 'katherine', 'stephanie', 'stephany', 'estefany', 'estefani', 'kimberly', 'emily', 'ashley',
    'evelyn', 'evelin', 'jocelyn', 'joselin', 'yosselin', 'helen', 'ellen', 'miriam', 'myriam', 'ingrid', 'astrid',
    'heidy', 'heidi', 'gladis', 'gladys', 'iris', 'doris', 'isis', 'lissette', 'lisette', 'lizbeth', 'elizabeth',
    'elisabeth', 'janeth', 'janet', 'yaneli', 'nayeli', 'mayeli', 'abigail', 'noemi', 'naomi', 'sarai', 'sarahi',
    'anahi', 'marleny', 'marleni', 'sindy', 'sujey', 'sugey', 'mabel', 'gretel', 'celeste', 'irene', 'ivonne', 'yvonne',
    'denisse', 'denise', 'nicole', 'michelle', 'rachel', 'jacqueline', 'jaqueline', 'jackeline', 'madeline', 'katerin',
    'katherin', 'damaris', 'lourdes', 'soledad', 'trinidad', 'natividad', 'asuncion', 'concepcion', 'nieves', 'angeles'
  ]);
  const MALE_EXCEPTIONS = new Set([
    'josue', 'jose', 'jesus', 'luca', 'borja', 'ventura', 'elias', 'isaias', 'jeremias', 'matias', 'tobias',
    'nicolas', 'tomas', 'jonas', 'joshua', 'noah', 'ezra', 'walfred', 'walter'
  ]);

  function detectTeacherGender(fullName, manualGender) {
    if (manualGender === 'female' || manualGender === 'male') return manualGender;
    const clean = String(fullName || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[.,;:()]/g, ' ')
      .trim();
    if (!clean) return 'male';
    const tokens = clean.split(/\s+/).filter(Boolean);
    if (tokens.length > 0) {
      if (FEMALE_PREFIXES.has(tokens[0])) return 'female';
      if (MALE_PREFIXES.has(tokens[0])) return 'male';
    }
    let idx = 0;
    while (idx < tokens.length && (NEUTRAL_PREFIXES.has(tokens[idx]) || FEMALE_PREFIXES.has(tokens[idx]) || MALE_PREFIXES.has(tokens[idx]))) {
      idx++;
    }
    const firstName = tokens[idx] || tokens[0] || '';
    if (FEMALE_EXCEPTIONS.has(firstName)) return 'female';
    if (MALE_EXCEPTIONS.has(firstName)) return 'male';
    return firstName.endsWith('a') ? 'female' : 'male';
  }

  const WEEKDAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'];
  const GRADE_SUGGESTIONS = ['1ro Básico', '2do Básico', '3ro Básico', '4to Bachillerato', '5to Bachillerato', '4to Perito', '5to Perito', '6to Perito'];

  let annualEditMode = false;
  let configSubView = ''; // '' (iOS Settings menu) | 'sections' | 'subjects' | 'teachers' | 'rooms' | 'hours' | 'schedule'
  let scheduleCreateMode = 'auto'; // 'auto' | 'manual'
  let roomsSubTab = 'salones'; // 'salones' | 'espacios'
  let teachersSubTab = 'lista'; // 'lista' | 'agregar'
  let subjectsSubTab = 'lista'; // 'lista' | 'agregar'
  let builderDay = 'lunes';
  let brush = { subject: '', teacherId: '' };
  let gridScrollLeft = 0;
  let subjectGradeFilter = '__ALL__';
  let lastGenReport = null;
  let doublePickerOpen = false;
  let autoPreferDouble = true;
  const openEditorPanels = new Set();

  let boardMode = 'general'; // 'general' | 'section' | 'teacher'
  let boardDay = '';
  let boardPairKey = '';
  let boardTeacherId = '';

  function openAnnualEditor() {
    annualEditMode = true;
  }

  function openConfigSection(subView = 'schedule') {
    configSubView = subView || 'schedule';
  }

  function gradePill(grade, section) {
    const gt = global.GoClassDB.getGradeTheme(grade);
    return `<span class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};">${esc(grade)}${section ? ` · ${esc(section)}` : ''}</span>`;
  }

  function sectionHeaderHtml(db, p) {
    const gt = db.getGradeTheme(p.grade);
    const room = db.getSectionRoom(p.grade, p.section);
    return `<div class="sg-head" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};background:linear-gradient(180deg,${gt.soft},transparent);padding:0.35rem 0.35rem 0.2rem;border-radius:8px;">
      <span class="grade-pill">${esc(p.grade)}</span>
      <strong>${esc(p.section)}</strong>
      ${room ? `<span class="sg-room">📍 ${esc(room)}</span>` : ''}
    </div>`;
  }

  function isBrushActive() {
    return Boolean(brush.subject && (brush.subject === '__LIBRE__' || brush.teacherId));
  }

  function buildTeacherOptionsHtml(db, subjectName, selectedId = '', formatOpt = null) {
    const renderOne = (tc) => {
      if (typeof formatOpt === 'function') return formatOpt(tc, selectedId);
      return `<option value="${esc(tc.id)}" ${selectedId === tc.id ? 'selected' : ''}>${esc(tc.fullName)}</option>`;
    };
    const { explicit, others } = db.getTeachersForSubject(subjectName === '__LIBRE__' ? '' : subjectName);
    if (explicit.length > 0) {
      let out = `<optgroup label="★ Asignados a ${esc(subjectName)}">${explicit.map(renderOne).join('')}</optgroup>`;
      if (others.length > 0) {
        out += `<optgroup label="Otros docentes">${others.map(renderOne).join('')}</optgroup>`;
      }
      return out;
    }
    return others.map(renderOne).join('');
  }

  function buildSubjectOptionsHtml(db, teacherId, selectedSubject = '', formatOpt = null) {
    const renderOne = (s) => {
      if (typeof formatOpt === 'function') return formatOpt(s, selectedSubject);
      return `<option value="${esc(s.name)}" ${selectedSubject === s.name ? 'selected' : ''}>${esc(s.name)}</option>`;
    };
    const sortAlpha = (arr) => arr.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
    const renderGrouped = (list, prefix = '') => {
      const groups = groupSubjectsByGrade(db, list);
      if (!groups.length) return '';
      return groups.map((g) => `<optgroup label="${esc(prefix ? `${prefix}${g.label}` : g.label)}">${sortAlpha(g.items).map(renderOne).join('')}</optgroup>`).join('');
    };
    const { assigned, others, teacher } = db.getSubjectsForTeacher(teacherId);
    if (assigned.length > 0) {
      let out = `<optgroup label="★ Materias de ${esc(teacher ? teacher.fullName : 'este docente')}">${sortAlpha(assigned).map(renderOne).join('')}</optgroup>`;
      if (others.length > 0) {
        out += renderGrouped(others, 'Otras · ');
      }
      return out;
    }
    return renderGrouped(others);
  }

  function groupSubjectsByGrade(db, subjectList = null) {
    const list = subjectList || db.state.subjects || [];
    const gradesOrdered = [...new Set(db.getAllSections().map((p) => p.grade))];
    const bySingleGrade = new Map();
    for (const g of gradesOrdered) {
      bySingleGrade.set(g.toLowerCase(), { label: g, items: [] });
    }
    const multiGrade = [];
    const noGrade = [];

    for (const sub of list) {
      const gs = (sub.grades || []).filter(Boolean);
      if (gs.length === 0) {
        noGrade.push(sub);
      } else if (gs.length === 1) {
        const key = gs[0].toLowerCase();
        if (!bySingleGrade.has(key)) {
          bySingleGrade.set(key, { label: gs[0], items: [] });
        }
        bySingleGrade.get(key).items.push(sub);
      } else {
        multiGrade.push(sub);
      }
    }

    const groups = [];
    for (const [, entry] of bySingleGrade.entries()) {
      if (!entry.items.length) continue;
      const gt = db.getGradeTheme(entry.label);
      groups.push({
        key: `grade:${entry.label.toLowerCase()}`,
        label: entry.label,
        color: gt.color,
        soft: gt.soft,
        border: gt.border,
        items: entry.items
      });
    }
    if (multiGrade.length) {
      groups.push({
        key: 'multi',
        label: 'Varios grados',
        color: '#2563eb',
        soft: 'rgba(37, 99, 235, 0.1)',
        border: 'rgba(37, 99, 235, 0.3)',
        items: multiGrade
      });
    }
    if (noGrade.length) {
      groups.push({
        key: 'none',
        label: 'Sin grado',
        color: '#64748b',
        soft: 'rgba(100, 116, 139, 0.1)',
        border: 'rgba(100, 116, 139, 0.3)',
        items: noGrade
      });
    }
    return groups;
  }

  function renderSubjectsGroupedByGradePicker(db, { inputName, selectedSet = new Set(), maxHeight = '240px', highlightUnassigned = true } = {}) {
    const subjects = db.state.subjects || [];
    if (!subjects.length) return '';
    const teachers = db.state.teachers || [];
    const isUnassigned = (name) => !teachers.some((t) => (t.subjects || []).some((s) => s.toLowerCase() === name.toLowerCase()));
    const groups = groupSubjectsByGrade(db, subjects);
    const hasAnySelected = selectedSet.size > 0;

    return `<div class="sub-grade-picker" data-sub-picker>
      ${subjects.length >= 8 ? '<input type="search" class="input sub-picker-search" data-sub-picker-search placeholder="🔍 Buscar materia..." />' : ''}
      <div class="sub-grade-groups" style="max-height:${maxHeight};">
        ${groups.map((grp, idx) => {
          const sorted = [...grp.items].sort((a, b) => {
            if (highlightUnassigned) {
              const aUn = isUnassigned(a.name) ? 0 : 1;
              const bUn = isUnassigned(b.name) ? 0 : 1;
              if (aUn !== bUn) return aUn - bUn;
            }
            return a.name.localeCompare(b.name, 'es');
          });
          const selCount = sorted.filter((s) => selectedSet.has(s.name.toLowerCase())).length;
          const unCount = highlightUnassigned ? sorted.filter((s) => isUnassigned(s.name)).length : 0;
          const shouldOpen = groups.length <= 2 || selCount > 0 || (!hasAnySelected && idx === 0);
          return `<details class="sub-grade-group" data-sub-group style="--grade-color:${grp.color};--grade-soft:${grp.soft};--grade-border:${grp.border};" ${shouldOpen ? 'open' : ''}>
            <summary>
              <span style="display:inline-flex;align-items:center;gap:0.35rem;flex-wrap:wrap;">
                <span style="color:${grp.color};">${esc(grp.label)}</span>
                <span class="badge badge-neutral" style="font-size:0.68rem;">${sorted.length}</span>
                <span class="badge badge-primary" data-grp-sel-badge style="font-size:0.68rem;${selCount ? '' : 'display:none;'}">${selCount} elegida${selCount === 1 ? '' : 's'}</span>
                ${unCount > 0 ? `<span class="badge badge-warning" style="font-size:0.68rem;">${unCount} sin docente</span>` : ''}
              </span>
              <span style="font-size:0.72rem;color:var(--text-muted);">▾</span>
            </summary>
            <div class="sub-grade-group-body">
              ${sorted.map((sub) => {
                const col = db.getSubjectColor(sub.name);
                const unassigned = highlightUnassigned && isUnassigned(sub.name);
                const checked = selectedSet.has(sub.name.toLowerCase());
                const gradeTip = (sub.grades || []).length > 1 ? ` title="${esc(sub.grades.join(', '))}"` : '';
                return `<label class="sub-grade-chip ${unassigned ? 'pulse-attention' : ''}" data-sub-chip="${esc(sub.name.toLowerCase())}" style="border-left:3px solid ${col};"${gradeTip}><input type="checkbox" name="${esc(inputName)}" value="${esc(sub.name)}" ${checked ? 'checked' : ''} /> ${esc(sub.name)}</label>`;
              }).join('')}
            </div>
          </details>`;
        }).join('')}
      </div>
    </div>`;
  }

  function bindSubjectPickerEvents(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('[data-sub-picker]').forEach((picker) => {
      const searchInput = picker.querySelector('[data-sub-picker-search]');
      const groups = Array.from(picker.querySelectorAll('[data-sub-group]'));

      const updateGroupCounts = () => {
        groups.forEach((grp) => {
          const cnt = grp.querySelectorAll('input[type="checkbox"]:checked').length;
          const badge = grp.querySelector('[data-grp-sel-badge]');
          if (badge) {
            badge.textContent = `${cnt} elegida${cnt === 1 ? '' : 's'}`;
            badge.style.display = cnt > 0 ? '' : 'none';
          }
        });
      };

      picker.addEventListener('change', (ev) => {
        if (ev.target && ev.target.type === 'checkbox') updateGroupCounts();
      });

      if (searchInput) {
        searchInput.addEventListener('input', () => {
          const q = searchInput.value.trim().toLowerCase();
          groups.forEach((grp) => {
            const chips = Array.from(grp.querySelectorAll('[data-sub-chip]'));
            let visible = 0;
            chips.forEach((chip) => {
              const match = !q || (chip.dataset.subChip || '').includes(q);
              chip.style.display = match ? '' : 'none';
              if (match) visible++;
            });
            grp.style.display = visible > 0 ? '' : 'none';
            if (q && visible > 0) grp.open = true;
          });
        });
      }
    });
  }

  function renderTeacherSubjectsGrouped(db, subjectNames) {
    const names = subjectNames || [];
    if (!names.length) {
      return '<span style="font-size:0.74rem;color:var(--text-muted);">Sin materias asignadas</span>';
    }
    const allSubjects = db.state.subjects || [];
    const resolved = names.map((sName) => {
      const found = allSubjects.find((s) => s.name.toLowerCase() === sName.toLowerCase());
      return found || { name: sName, grades: [] };
    });
    const groups = groupSubjectsByGrade(db, resolved);
    if (groups.length === 1 && groups[0].key === 'none') {
      const sorted = [...groups[0].items].sort((a, b) => a.name.localeCompare(b.name, 'es'));
      return `<div class="teacher-sub-row" style="margin-top:0.25rem;">
        ${sorted.map((s) => `<span class="badge badge-neutral" style="border-left:3px solid ${db.getSubjectColor(s.name)};">${esc(s.name)}</span>`).join('')}
      </div>`;
    }
    return `<div class="teacher-sub-groups">
      ${groups.map((grp) => {
        const sorted = [...grp.items].sort((a, b) => a.name.localeCompare(b.name, 'es'));
        return `<div class="teacher-sub-row">
          <span class="teacher-sub-grade-tag" style="--grade-color:${grp.color};--grade-soft:${grp.soft};--grade-border:${grp.border};">${esc(grp.label)}</span>
          ${sorted.map((s) => `<span class="badge badge-neutral" style="border-left:3px solid ${db.getSubjectColor(s.name)};">${esc(s.name)}</span>`).join('')}
        </div>`;
      }).join('')}
    </div>`;
  }

  function blockHtml(db, sc, editable, displayStart = '', displayEnd = '', readOnly = false) {
    const tc = db.state.teachers.find((x) => x.id === sc.teacherId);
    const attrs = editable
      ? `data-block-id="${esc(sc.id)}" title="Toca para editar o quitar"`
      : (!readOnly && !sc.isFree ? `data-cov-sched="${esc(sc.id)}" title="Toca para asignar suplente"` : '');
    const sTime = displayStart || sc.startTime;
    const eTime = displayEnd || sc.endTime;
    if (sc.isFree) {
      return `<div class="sg-block is-free" ${attrs}>
        <div class="sg-block-title">🕊️ Libre</div>
        <div class="sg-block-meta">${esc(sTime)}–${esc(eTime)}</div>
      </div>`;
    }
    const col = db.getSubjectColor(sc.subject);
    const special = db.getSpecialSpaceForSubject(sc.subject);
    const highlight = editable && brush.teacherId && sc.teacherId === brush.teacherId;
    const todayCov = !editable ? db.getTodayCoverages().find((cv) => cv.scheduleId === sc.id) : null;
    const covTc = todayCov ? db.state.teachers.find((x) => x.id === todayCov.coverTeacherId) : null;
    return `<div class="sg-block ${highlight ? 'is-highlight' : ''}" style="--block-color:${col};--block-soft:${hexToRgba(col, 0.13)};${!editable && !readOnly ? 'cursor:pointer;' : ''}" ${attrs}>
      <div class="sg-block-title">${esc(sc.subject)}</div>
      <div class="sg-block-meta">${esc(tc ? tc.fullName : 'Docente')}</div>
      ${covTc ? `<div class="sg-block-meta" style="color:var(--warning);font-weight:800;">🔄 Suplente: ${esc(covTc.fullName)}</div>` : ''}
      ${special ? `<div class="sg-block-meta">📍 ${esc(special.name)}</div>` : ''}
      <div class="sg-block-meta">${esc(sTime)}–${esc(eTime)} ${sc.isDoublePeriod ? '<span class="sg-dbl">⚡ Doble</span>' : ''}</div>
    </div>`;
  }

  // Cuadrícula: filas = franjas horarias, columnas = todas las secciones del ciclo
  function renderDayGrid(db, dayKey, { editable }) {
    const state = db.state;
    const t = global.GoClassTime;
    const sections = db.getAllSections();
    let slots = editable ? t.generateTimeSlots(state.settings) : t.getDisplayTimeSlots(state.settings, dayKey);
    const cols = sections.map((p) => ({
      p,
      items: state.schedules.filter(
        (sc) => sc.grade === p.grade && sc.section === p.section && (sc.dayOfWeek || 'lunes') === dayKey
      )
    }));

    // En día reducido (vista lectura), extender la actividad/libre final para cubrir también franjas finales vacías
    if (!editable && t.isReducedActiveForDay(state.settings, dayKey)) {
      const actIdx = slots.findIndex((sl) => sl.isActivityRow);
      if (actIdx > 0) {
        const tempMaps = cols.map((c) => global.GoClassPrint.computeCellMap(c.items, slots));
        let trimFrom = actIdx;
        while (trimFrom > 0) {
          const prev = slots[trimFrom - 1];
          if (prev.isRecess) break;
          const anyOccupied = tempMaps.some((m) => Boolean(m.map[trimFrom - 1]));
          if (anyOccupied) break;
          trimFrom--;
        }
        if (trimFrom < actIdx) {
          const act = slots[actIdx];
          const newStartMin = slots[trimFrom].displayStartMin;
          slots = [
            ...slots.slice(0, trimFrom),
            {
              ...act,
              startMin: newStartMin,
              startTime: t.formatMinutes(newStartMin),
              displayStartMin: newStartMin,
              displayStart: t.formatMinutes(newStartMin)
            }
          ];
        }
      }
    }

    const maps = cols.map((c) => global.GoClassPrint.computeCellMap(c.items, slots));
    const brushActive = editable && isBrushActive();

    let html = `<div class="sg-wrap"><table class="sg-table"><thead><tr><th class="sg-time">Hora</th>${cols
      .map((c) => `<th>${sectionHeaderHtml(db, c.p)}</th>`)
      .join('')}</tr></thead><tbody>`;

    slots.forEach((sl, i) => {
      const rowStart = sl.displayStart || sl.startTime;
      const rowEnd = sl.displayEnd || sl.endTime;
      if (sl.isRecess) {
        html += `<tr class="sg-recess"><td class="sg-time">${esc(rowStart)}<br><span>${esc(rowEnd)}</span></td><td colspan="${cols.length}">☕ Recreo · ${esc(rowStart)} – ${esc(rowEnd)}</td></tr>`;
        return;
      }
      if (sl.isActivityRow) {
        const isNamed = Boolean(state.settings.reducedActivityName && state.settings.reducedActivityName.trim());
        const durMin = Math.max(15, (sl.displayEndMin || 0) - (sl.displayStartMin || 0));
        const unitMin = Number(state.settings.reducedPeriodMinutes) || 15;
        const heightPx = Math.min(200, Math.max(64, Math.round((durMin / unitMin) * 34)));
        html += `<tr><td class="sg-time" style="vertical-align:middle;">${esc(rowStart)}<br><span>${esc(rowEnd)}</span></td><td colspan="${cols.length}" style="vertical-align:middle;text-align:center;font-weight:750;height:${heightPx}px;background:${isNamed ? 'var(--brand-primary-soft)' : '#f0f9ff'};color:${isNamed ? 'var(--brand-primary-dark)' : '#0369a1'};">${isNamed ? '🎯' : '🕊️'} ${esc(sl.activityLabel)} · ${esc(rowStart)} – ${esc(rowEnd)}</td></tr>`;
        return;
      }
      html += `<tr><td class="sg-time">${esc(rowStart)}<br><span>${esc(rowEnd)}</span></td>`;
      cols.forEach((c, ci) => {
        const cell = maps[ci].map[i];
        if (cell && cell.type === 'covered') return;
        if (cell && cell.type === 'start') {
          const endSlot = slots[i + cell.span - 1] || sl;
          const bStart = editable ? cell.sc.startTime : (sl.displayStart || sl.startTime);
          const bEnd = editable ? cell.sc.endTime : (endSlot.displayEnd || endSlot.endTime);
          html += `<td rowspan="${cell.span}" style="--span:${cell.span};">${blockHtml(db, cell.sc, editable, bStart, bEnd)}</td>`;
          return;
        }
        if (!editable) {
          html += '<td></td>';
          return;
        }
        let busyReason = '';
        if (brushActive && brush.subject !== '__LIBRE__') {
          const busyTeacher = db.getTeacherConflict({
            teacherId: brush.teacherId,
            dayOfWeek: dayKey,
            startTime: sl.startTime,
            endTime: sl.endTime,
            ignoreGrade: c.p.grade,
            ignoreSection: c.p.section
          });
          if (busyTeacher) {
            busyReason = `${busyTeacher.grade} ${busyTeacher.section}`;
          } else {
            const busySpace = db.getSpecialSpaceConflict({
              subjectName: brush.subject,
              dayOfWeek: dayKey,
              startTime: sl.startTime,
              endTime: sl.endTime,
              ignoreGrade: c.p.grade,
              ignoreSection: c.p.section
            });
            if (busySpace) {
              busyReason = `${busySpace.space.name} ocupado`;
            }
          }
        }
        html += `<td><button type="button" class="sg-empty ${busyReason ? 'is-busy' : ''} ${brushActive && !busyReason ? 'is-paint' : ''}" data-cell-slot="${i}" data-cell-pair="${esc(c.p.key)}" ${busyReason ? `disabled title="No disponible: ${esc(busyReason)}"` : ''}>${busyReason ? `Ocupado<br><small>${esc(busyReason)}</small>` : brushActive ? '🖌️' : '+'}</button></td>`;
      });
      html += '</tr>';
    });
    html += '</tbody></table></div>';

    const extras = maps.flatMap((m, ci) => m.extras.map((sc) => ({ sc, p: cols[ci].p })));
    if (extras.length) {
      html += `<div style="margin-top:0.75rem;display:flex;flex-direction:column;gap:0.4rem;">
        <div class="mini-label">Bloques con horas personalizadas fuera de las franjas estándar:</div>
        ${extras
          .map(
            ({ sc, p }) => `<div class="student-row" style="padding:0.5rem 0.7rem;">
              <div style="display:flex;gap:0.4rem;align-items:center;flex-wrap:wrap;">${gradePill(p.grade, p.section)}<strong>${sc.isFree ? '🕊️ Libre' : esc(sc.subject)}</strong><span class="badge badge-neutral">${esc(sc.startTime)}–${esc(sc.endTime)}</span></div>
              ${editable ? `<button type="button" class="btn btn-sm" data-block-id="${esc(sc.id)}">Editar</button>` : ''}
            </div>`
          )
          .join('')}
      </div>`;
    }
    return html;
  }

  // Cuadrícula semanal por Grado y Sección (filas = horas, columnas = días activos)
  // Compartida entre Dirección (Por Grado y Sección) y Portal Estudiante
  function renderSectionWeekGrid(db, grade, section, options = {}) {
    const state = db.state;
    const t = global.GoClassTime;
    const P = global.GoClassPrint;
    const settings = state.settings;
    const days = t.getActiveSchoolDays(settings);
    const todayKey = t.getCurrentDayKey();
    const baseSlots = t.generateTimeSlots(settings);

    const dayCols = days.map((day) => {
      const raw = state.schedules.filter(
        (sc) => sc.grade === grade && sc.section === section && (sc.dayOfWeek || 'lunes') === day.key
      );
      const effective = t.resolveEffectiveSchedule(raw, settings, day.key);
      const effById = new Map(effective.map((e) => [e.id, e]));
      const dayReduced = t.isReducedActiveForDay(settings, day.key);
      return {
        day,
        raw,
        effById,
        dayReduced,
        cellMap: P.computeCellMap(raw, baseSlots)
      };
    });

    const hasAny = dayCols.some((c) => c.raw.length > 0);
    if (!hasAny) {
      return `<div class="empty-state">No hay clases registradas aún para ${esc(grade)} · ${esc(section)}.</div>`;
    }

    const reducedCol = dayCols.find((c) => c.dayReduced);
    const reducedSlots = reducedCol ? t.getDisplayTimeSlots(settings, reducedCol.day.key) : [];
    const reducedByBaseStart = new Map(
      reducedSlots
        .filter((rs) => !rs.isRecess && !rs.isActivity)
        .map((rs) => [rs.startTime, rs])
    );
    const reducedActivitySlot = reducedSlots.find((rs) => rs.isActivity) || null;

    let html = `<div class="sg-wrap"><table class="sg-table"><thead><tr><th class="sg-time">Hora</th>${dayCols
      .map((c) => {
        const isToday = c.day.key === todayKey;
        return `<th style="${isToday ? 'background:var(--brand-primary-soft);' : ''}">
          <div style="display:flex;flex-direction:column;align-items:center;gap:0.15rem;">
            <strong>${esc(c.day.label)}</strong>
            ${isToday ? '<span class="badge badge-primary" style="font-size:0.64rem;padding:0 0.4rem;">Hoy</span>' : ''}
            ${c.dayReduced ? `<span class="badge badge-warning" style="font-size:0.64rem;padding:0 0.4rem;">⏱️ ${settings.reducedPeriodMinutes}m</span>` : ''}
          </div>
        </th>`;
      })
      .join('')}</tr></thead><tbody>`;

    baseSlots.forEach((sl, i) => {
      if (sl.isRecess) {
        const reducedCol = dayCols.find((c) => c.dayReduced);
        const redRecNote = (reducedCol && settings.reducedRecessStart && settings.reducedRecessEnd)
          ? ` <span class="badge badge-warning" style="font-size:0.66rem;margin-left:0.35rem;">${esc(reducedCol.day.label)}: ${esc(settings.reducedRecessStart)} – ${esc(settings.reducedRecessEnd)}</span>`
          : '';
        html += `<tr class="sg-recess"><td class="sg-time">${esc(sl.startTime)}<br><span>${esc(sl.endTime)}</span></td><td colspan="${dayCols.length}">☕ Recreo · ${esc(sl.startTime)} – ${esc(sl.endTime)}${redRecNote}</td></tr>`;
        return;
      }
      const rSl = reducedCol ? reducedByBaseStart.get(sl.startTime) : null;
      const redTimeNote = (rSl && (rSl.displayStart !== sl.startTime || rSl.displayEnd !== sl.endTime))
        ? `<div style="margin-top:0.2rem;font-size:0.64rem;font-weight:800;color:#b45309;background:rgba(245,158,11,0.14);border-radius:4px;padding:0.06rem 0.25rem;white-space:nowrap;">${esc(reducedCol.day.label.slice(0, 3))}: ${esc(rSl.displayStart)}–${esc(rSl.displayEnd)}</div>`
        : '';
      html += `<tr><td class="sg-time">${esc(sl.startTime)}<br><span>${esc(sl.endTime)}</span>${redTimeNote}</td>`;
      dayCols.forEach((c) => {
        const cell = c.cellMap.map[i];
        if (cell && cell.type === 'covered') return;
        if (cell && cell.type === 'start') {
          const eff = c.effById.get(cell.sc.id);
          const bStart = eff ? eff.effectiveStart : cell.sc.startTime;
          const bEnd = eff ? eff.effectiveEnd : cell.sc.endTime;
          html += `<td rowspan="${cell.span}" style="--span:${cell.span};">${blockHtml(db, cell.sc, false, bStart, bEnd, Boolean(options.readOnly))}</td>`;
          return;
        }
        html += '<td></td>';
      });
      html += '</tr>';
    });

    if (reducedActivitySlot && reducedCol) {
      html += `<tr class="sg-recess"><td class="sg-time">${esc(reducedActivitySlot.displayStart)}<br><span>${esc(reducedActivitySlot.displayEnd)}</span></td><td colspan="${dayCols.length}">⏱️ ${esc(reducedCol.day.label)}: ${esc(reducedActivitySlot.activityLabel || 'Período libre')} (${esc(reducedActivitySlot.displayStart)} – ${esc(reducedActivitySlot.displayEnd)})</td></tr>`;
    }

    html += '</tbody></table></div>';
    return html;
  }

  function weeklyColumnsHtml(db, filterFn, { showSection }) {
    const t = global.GoClassTime;
    const state = db.state;
    const settings = state.settings;
    const days = t.getActiveSchoolDays(settings);
    const todayKey = t.getCurrentDayKey();
    const recessStart = t.parseHHMM(settings.recessStartTime) ?? 15 * 60;

    return `<div class="creative-board">${days
      .map((day) => {
        const raw = state.schedules.filter((sc) => filterFn(sc) && (sc.dayOfWeek || 'lunes') === day.key);
        const items = [...t.resolveEffectiveSchedule(raw, settings, day.key)];
        const dayReduced = t.isReducedActiveForDay(settings, day.key);
        const dayRecStartStr = (dayReduced && settings.reducedRecessStart) || settings.recessStartTime;
        const dayRecEndStr = (dayReduced && settings.reducedRecessEnd) || settings.recessEndTime;
        const dayRecStartMin = t.parseHHMM(dayRecStartStr) ?? recessStart;
        if (items.length) {
          items.push({
            isRecess: true,
            effectiveStart: dayRecStartStr,
            effectiveEnd: dayRecEndStr,
            effectiveStartMin: dayRecStartMin
          });
          if (dayReduced) {
            const actSlot = t.getDisplayTimeSlots(settings, day.key).find((sl) => sl.isActivityRow);
            if (actSlot) {
              items.push({
                isFree: !settings.reducedActivityName,
                isActivityCard: Boolean(settings.reducedActivityName),
                subject: actSlot.activityLabel,
                effectiveStart: actSlot.displayStart,
                effectiveEnd: actSlot.displayEnd,
                effectiveStartMin: actSlot.displayStartMin
              });
            }
          }
          items.sort((a, b) => a.effectiveStartMin - b.effectiveStartMin);
        }
        return `<div class="day-column ${day.key === todayKey ? 'is-today' : ''}">
          <div class="day-column-header">
            <span>${esc(day.label)}</span>
            ${day.key === todayKey ? '<span class="badge badge-primary">Hoy</span>' : `<span style="font-size:0.74rem;color:var(--text-muted);">${raw.length}</span>`}
          </div>
          ${
            items.length === 0
              ? '<div style="font-size:0.78rem;color:var(--text-muted);padding:0.75rem 0.25rem;text-align:center;">Sin bloques</div>'
              : items
                  .map((it) => {
                    if (it.isRecess) {
                      return `<div class="schedule-block is-recess"><div class="schedule-block-time"><span>${esc(it.effectiveStart)} – ${esc(it.effectiveEnd)}</span><span>☕</span></div><div class="schedule-block-title">Recreo</div></div>`;
                    }
                    if (it.isActivityCard) {
                      return `<div class="schedule-block" style="--block-color:var(--brand-primary);background:var(--brand-primary-soft);"><div class="schedule-block-time"><span>${esc(it.effectiveStart)} – ${esc(it.effectiveEnd)}</span><span>🎯</span></div><div class="schedule-block-title">${esc(it.subject)}</div></div>`;
                    }
                    if (it.isFree) {
                      return `<div class="schedule-block is-free"><div class="schedule-block-time"><span>${esc(it.effectiveStart)} – ${esc(it.effectiveEnd)}</span><span>🕊️</span></div><div class="schedule-block-title">Libre</div></div>`;
                    }
                    const col = db.getSubjectColor(it.subject);
                    const tc = state.teachers.find((x) => x.id === it.teacherId);
                    const room = db.getResolvedRoom(it.grade, it.section, it.subject, it.room);
                    const todayCov = db.getTodayCoverages().find((cv) => cv.scheduleId === it.id);
                    const covTc = todayCov ? state.teachers.find((x) => x.id === todayCov.coverTeacherId) : null;
                    return `<div class="schedule-block ${it.isDoublePeriod ? 'is-double' : ''}" data-cov-sched="${esc(it.id)}" title="Toca para asignar suplente" style="--block-color:${col};cursor:pointer;">
                      <div class="schedule-block-time"><span>${esc(it.effectiveStart)} – ${esc(it.effectiveEnd)}</span>${it.isDoublePeriod ? '<span class="sg-dbl">⚡ Doble</span>' : ''}</div>
                      <div class="schedule-block-title" style="color:${col};">${esc(it.subject)}</div>
                      ${showSection ? `<div style="margin-top:0.2rem;">${gradePill(it.grade, it.section)}</div>` : `<div class="schedule-block-teacher">${esc(tc ? tc.fullName : 'Docente')}</div>`}
                      ${covTc ? `<div style="font-size:0.74rem;color:var(--warning);font-weight:800;margin-top:0.15rem;">🔄 Suplente: ${esc(covTc.fullName)}</div>` : ''}
                      ${room ? `<div style="font-size:0.72rem;color:var(--text-muted);margin-top:0.15rem;">📍 ${esc(room)}</div>` : ''}
                    </div>`;
                  })
                  .join('')
          }
        </div>`;
      })
      .join('')}</div>`;
  }

  // ================= TABLERO DEL CICLO (vista principal una vez creado) =================
  function renderBoard(container, ctx) {
    const db = global.GoClassDB;
    const t = global.GoClassTime;
    const P = global.GoClassPrint;
    const state = db.state;
    const settings = state.settings;
    const sections = db.getAllSections();
    const teachers = state.teachers;
    const hasRooms = (state.rooms || []).length > 0;

    const activeDays = t.getActiveSchoolDays(settings);
    if (!boardDay || !activeDays.some((d) => d.key === boardDay)) {
      const k = t.getCurrentDayKey();
      boardDay = activeDays.some((d) => d.key === k) ? k : activeDays[0].key;
    }
    if (!boardPairKey || !sections.some((p) => p.key === boardPairKey)) boardPairKey = sections[0]?.key || '';
    if (!boardTeacherId || !teachers.some((x) => x.id === boardTeacherId)) boardTeacherId = teachers[0]?.id || '';
    const [bg, bs] = boardPairKey.split('|||');

    let printBar = '';
    let content = '';

    if (boardMode === 'general') {
      printBar = `
        <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
          ${activeDays.map((d) => `<button type="button" class="btn btn-sm ${boardDay === d.key ? 'btn-primary' : ''}" data-board-day="${d.key}">${esc(d.label)}</button>`).join('')}
        </div>
        <span style="flex:1;"></span>
        <button type="button" class="btn btn-sm" id="pr-day">🖨️ Imprimir ${esc(t.getDayLabel(boardDay))}</button>
        <button type="button" class="btn btn-sm" id="pr-week">🖨️ Semana completa</button>
        <button type="button" class="btn btn-sm" id="csv-day">⬇️ Excel</button>`;
      content = renderDayGrid(db, boardDay, { editable: false });
    } else if (boardMode === 'week') {
      printBar = `
        <span style="font-size:0.82rem;font-weight:700;color:var(--text-muted);">Semana resumida (Día › Grado › Sección · formato Oficio Horizontal)</span>
        <span style="flex:1;"></span>
        <button type="button" class="btn btn-sm btn-primary" id="pr-week">🖨️ Imprimir Oficio Horizontal</button>
        <button type="button" class="btn btn-sm" id="pr-week-days">🖨️ 1 hoja por día</button>
        <button type="button" class="btn btn-sm" id="csv-week">⬇️ Excel</button>`;
      content = `<div class="wm-wrap">${P.buildWeekMasterTable(db, { forPrint: false })}</div>`;
    } else if (boardMode === 'section') {
      printBar = `
        <select id="board-pair-select" class="select" style="width:auto;min-width:210px;">
          ${sections.map((p) => `<option value="${esc(p.key)}" ${p.key === boardPairKey ? 'selected' : ''}>${esc(p.grade)} · ${esc(p.section)}</option>`).join('')}
        </select>
        ${bg ? gradePill(bg, bs) : ''}
        ${bg && db.getSectionRoom(bg, bs) ? `<span class="badge badge-neutral">📍 ${esc(db.getSectionRoom(bg, bs))}</span>` : ''}
        <span style="flex:1;"></span>
        <button type="button" class="btn btn-sm" id="pr-section">🖨️ Imprimir sección</button>
        <button type="button" class="btn btn-sm" id="csv-section">⬇️ Excel</button>
        <button type="button" class="btn btn-sm" id="pr-all-sections">🖨️ Todas las secciones</button>`;
      content = bg
        ? renderSectionWeekGrid(db, bg, bs)
        : '<div class="empty-state">Sin secciones registradas.</div>';
    } else {
      printBar = `
        <select id="board-teacher-select" class="select" style="width:auto;min-width:210px;">
          ${teachers.map((tc) => `<option value="${esc(tc.id)}" ${tc.id === boardTeacherId ? 'selected' : ''}>${esc(tc.fullName)}</option>`).join('')}
        </select>
        <span style="flex:1;"></span>
        <button type="button" class="btn btn-sm" id="pr-teacher">🖨️ Imprimir docente</button>
        <button type="button" class="btn btn-sm" id="csv-teacher">⬇️ Excel</button>
        <button type="button" class="btn btn-sm" id="pr-all-teachers">🖨️ Todos los docentes</button>`;
      content = boardTeacherId
        ? weeklyColumnsHtml(db, (sc) => !sc.isFree && sc.teacherId === boardTeacherId, { showSection: true })
        : '<div class="empty-state">Sin docentes registrados.</div>';
    }

    container.innerHTML = `
      <details class="micro-guide" open>
        <summary>💡 Guía Rápida · Horario del Ciclo <span>▾</span></summary>
        <p>Consulta el horario general de todas las secciones por día, o filtra por sección o por docente. Usa los botones de impresión para generar PDF o descargar en Excel.</p>
      </details>

      <section class="card ${boardMode === 'section' && bg ? 'grade-banner' : ''}" ${boardMode === 'section' && bg ? `style="--grade-color:${db.getGradeTheme(bg).color};--grade-soft:${db.getGradeTheme(bg).soft};--grade-border:${db.getGradeTheme(bg).border};"` : ''}>
        <div class="card-header">
          <div>
            <h3 class="card-title">🎨 Horario del Ciclo</h3>
            <span style="font-size:0.78rem;color:var(--text-muted);">
              ${sections.length} secciones · Jornada ${esc(settings.schoolStartTime)}–${esc(settings.schoolEndTime)} · Recreo ${esc(settings.recessStartTime)}–${esc(settings.recessEndTime)}${hasRooms ? ` · ${esc(db.getUnitLabel())}` : ''}${settings.reducedPeriodMinutes ? ` · <strong style="color:var(--warning);">⏱️ ${esc(t.getDayLabel(settings.reducedPeriodDay || t.getCurrentDayKey()))}: ${settings.reducedPeriodMinutes} min</strong>` : ''}
            </span>
          </div>
          <div style="display:flex;gap:0.35rem;flex-wrap:wrap;align-items:center;">
            <button type="button" class="btn btn-sm ${boardMode === 'general' ? 'btn-primary' : ''}" data-board-mode="general">Por Día</button>
            <button type="button" class="btn btn-sm ${boardMode === 'week' ? 'btn-primary' : ''}" data-board-mode="week">Semana Completa</button>
            <button type="button" class="btn btn-sm ${boardMode === 'section' ? 'btn-primary' : ''}" data-board-mode="section">Por Grado y Sección</button>
            <button type="button" class="btn btn-sm ${boardMode === 'teacher' ? 'btn-primary' : ''}" data-board-mode="teacher">Por Docente</button>
            <button type="button" class="btn btn-sm btn-primary" id="open-schedule-editor-btn" style="margin-left:0.25rem;">Editar horario</button>
          </div>
        </div>
        <div class="print-bar">${printBar}</div>
        ${content}
      </section>
    `;

    container.querySelectorAll('[data-board-mode]').forEach((b) =>
      b.addEventListener('click', () => {
        boardMode = b.dataset.boardMode;
        ctx.render();
      })
    );
    container.querySelectorAll('[data-board-day]').forEach((b) =>
      b.addEventListener('click', () => {
        boardDay = b.dataset.boardDay;
        ctx.render();
      })
    );

    const on = (id, fn) => {
      const el = container.querySelector(id);
      if (el) el.addEventListener('click', fn);
    };
    on('#open-schedule-editor-btn', () => {
      configSubView = 'schedule';
      ctx.session.activeTab = 'director-config';
      ctx.render();
    });
    on('#pr-day', () => P.printDayGeneral(db, boardDay));
    on('#pr-week', () => P.printWeekMasterLegal(db));
    on('#pr-week-days', () => P.printWeekGeneralByDay(db));
    on('#csv-week', () => P.downloadWeekMasterCsv(db));
    on('#csv-day', () => P.downloadDayGeneralCsv(db, boardDay));
    on('#pr-section', () => bg && P.printSectionWeek(db, bg, bs));
    on('#csv-section', () => bg && P.downloadSectionWeekCsv(db, bg, bs));
    on('#pr-all-sections', () => P.printAllSections(db));
    on('#pr-teacher', () => boardTeacherId && P.printTeacherWeek(db, boardTeacherId));
    on('#csv-teacher', () => boardTeacherId && P.downloadTeacherWeekCsv(db, boardTeacherId));
    on('#pr-all-teachers', () => P.printAllTeachers(db));
    on('#enter-annual-edit', () => {
      annualEditMode = true;
      ctx.render();
    });

    const pairSel = container.querySelector('#board-pair-select');
    if (pairSel) pairSel.addEventListener('change', () => { boardPairKey = pairSel.value; ctx.render(); });
    const tSel = container.querySelector('#board-teacher-select');
    if (tSel) tSel.addEventListener('change', () => { boardTeacherId = tSel.value; ctx.render(); });

    container.querySelectorAll('[data-cov-sched]').forEach((el) => {
      el.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        openCoverageModal(ctx, el.dataset.covSched);
      });
    });
  }

  function openCoverageModal(ctx, scheduleId) {
    const db = global.GoClassDB;
    const t = global.GoClassTime;
    const sc = db.state.schedules.find((x) => x.id === scheduleId);
    if (!sc || sc.isFree) return;

    const origTeacher = db.state.teachers.find((x) => x.id === sc.teacherId);
    const activeCov = db.getTodayCoverages().find((cv) => cv.scheduleId === sc.id);
    const activeCovTeacher = activeCov ? db.state.teachers.find((x) => x.id === activeCov.coverTeacherId) : null;
    const suggestions = db.suggestSubstituteTeachers({
      dayOfWeek: sc.dayOfWeek || 'lunes',
      startTime: sc.startTime,
      endTime: sc.endTime,
      grade: sc.grade,
      subject: sc.subject,
      originalTeacherId: sc.teacherId
    });

    ctx.openModal(`
      <h3 style="margin-top:0;">🔄 Asignar Suplente</h3>
      <div class="card" style="padding:0.75rem 0.9rem;margin-bottom:0.85rem;background:var(--surface-muted);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;">
          <strong>${esc(sc.subject)}</strong>
          ${gradePill(sc.grade, sc.section)}
        </div>
        <div style="font-size:0.82rem;color:var(--text-muted);margin-top:0.25rem;">
          ${esc(t.getDayLabel(sc.dayOfWeek || 'lunes'))} · ${esc(sc.startTime)}–${esc(sc.endTime)} · Titular: <strong>${esc(origTeacher ? origTeacher.fullName : 'Docente')}</strong>
        </div>
      </div>

      ${activeCov ? `
        <div class="alert-banner alert-warning" style="justify-content:space-between;align-items:center;margin-bottom:0.85rem;">
          <span>Suplente actual hoy: <strong>${esc(activeCovTeacher ? activeCovTeacher.fullName : 'Docente')}</strong></span>
          <button type="button" id="cov-modal-remove" class="btn btn-sm btn-danger">Quitar</button>
        </div>
      ` : ''}

      <div style="font-size:0.82rem;font-weight:750;margin-bottom:0.45rem;color:var(--text-muted);">
        Docentes disponibles (ordenados por disponibilidad):
      </div>

      ${suggestions.length === 0 ? `
        <div class="empty-state" style="padding:0.9rem;">No hay docentes libres en esta hora.</div>
      ` : `
        <div style="display:flex;flex-direction:column;gap:0.45rem;max-height:320px;overflow-y:auto;">
          ${suggestions.map((s, idx) => `
            <div class="student-row" style="padding:0.55rem 0.75rem;${idx === 0 ? 'border-color:var(--success);background:var(--success-soft);' : ''}">
              <div style="min-width:0;">
                <strong>${idx === 0 ? '⭐ ' : ''}${esc(s.teacher.fullName)}</strong>
                <div style="display:flex;gap:0.28rem;flex-wrap:wrap;margin-top:0.22rem;">
                  ${s.reasons.map((r) => `<span class="badge badge-neutral" style="font-size:0.68rem;">${esc(r)}</span>`).join('')}
                </div>
              </div>
              <button type="button" class="btn btn-sm btn-primary" data-pick-cov="${esc(s.teacher.id)}">Asignar</button>
            </div>
          `).join('')}
        </div>
      `}
      <div style="display:flex;justify-content:flex-end;margin-top:0.85rem;">
        <button type="button" class="btn btn-sm" data-close-modal>Cerrar</button>
      </div>
    `, (modal) => {
      const remBtn = modal.querySelector('#cov-modal-remove');
      if (remBtn && activeCov) {
        remBtn.addEventListener('click', () => {
          db.deleteCoverage(activeCov.id);
          ctx.closeModal();
          ctx.render();
          ctx.toast('Suplencia quitada.');
        });
      }
      modal.querySelectorAll('[data-pick-cov]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (activeCov) db.deleteCoverage(activeCov.id);
          db.assignCoverage({
            scheduleId: sc.id,
            dayOfWeek: sc.dayOfWeek || 'lunes',
            startTime: sc.startTime,
            endTime: sc.endTime,
            grade: sc.grade,
            section: sc.section,
            subject: sc.subject,
            originalTeacherId: sc.teacherId,
            coverTeacherId: btn.dataset.pickCov
          });
          ctx.closeModal();
          ctx.render();
          ctx.toast('Suplente asignado y sincronizado.');
        });
      });
    });
  }

  // ================= CONSTRUCTOR ANUAL =================
  function renderEditor(container, ctx) {
    const db = global.GoClassDB;
    const t = global.GoClassTime;
    const P = global.GoClassPrint;
    const state = db.state;
    const settings = state.settings;
    const subjects = state.subjects || [];
    const rooms = state.rooms || [];
    const specialSpaces = state.specialSpaces || [];
    const curriculum = state.curriculum || [];
    const teachers = state.teachers;
    const classSections = state.classSections || [];
    const sections = db.getAllSections();
    const gradesOrdered = [...new Set(sections.map((p) => p.grade))];
    const activeUnit = Number(settings.activeUnit || 1);
    const slots = t.generateTimeSlots(settings);
    const brushActive = isBrushActive();
    const activeDays = t.getActiveSchoolDays(settings);
    if (!activeDays.some((d) => d.key === builderDay)) {
      builderDay = activeDays[0].key;
    }
    const dayLabel = t.getDayLabel(builderDay);
    const daySchedCount = state.schedules.filter((sc) => (sc.dayOfWeek || 'lunes') === builderDay).length;

    const brushLabel = brush.subject === '__LIBRE__'
      ? '🕊️ Libre'
      : `${brush.subject}${brush.teacherId ? ` · ${(teachers.find((x) => x.id === brush.teacherId) || {}).fullName || ''}` : ''}`;

    container.innerHTML = `
      <details class="micro-guide" open>
        <summary>💡 Guía Rápida · Configuración Anual del Horario <span>▾</span></summary>
        <p>1) Registra los grados y cuántas secciones tiene cada uno este ciclo. 2) Materias y docentes. 3) En el constructor aparecen todas las secciones a la vez: usa el <strong>pincel</strong> (materia + docente) y toca las celdas para llenar rápido. El salón se toma automáticamente de la sección.</p>
      </details>

      <div class="alert-banner alert-info" style="justify-content:space-between;align-items:center;flex-wrap:wrap;">
        <div>
          <div style="font-size:0.75rem;font-weight:800;opacity:0.85;margin-bottom:0.15rem;">📍 Ruta: Menú → 🗓️ Horarios y Doc. → Configuración Anual</div>
          <span>Para volver aquí otro día, entra en <strong>🗓️ Horarios y Doc.</strong> (o desde <strong>Dirección → ⚙️ Ajustes Anuales</strong>).</span>
        </div>
        <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
          <button type="button" id="open-wizard-from-editor" class="btn btn-sm">🧙 Asistente Guiado</button>
          ${state.schedules.length > 0 ? '<button type="button" id="exit-annual-edit-btn" class="btn btn-primary btn-sm">✓ Ver Horario del Ciclo</button>' : ''}
        </div>
      </div>

      <!-- 1. Grados y Secciones del Ciclo -->
      <details class="card" data-panel-id="sections" ${sections.length === 0 || openEditorPanels.has('sections') ? 'open' : ''}>
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:750;list-style:none;">
          <span>🏷️ Grados y Secciones del Ciclo (${sections.length} secciones)</span>
          <span class="badge ${sections.length === 0 ? 'badge-warning pulse-attention' : 'badge-neutral'}">${sections.length === 0 ? 'Pendiente (1ra vez)' : 'Expandir / Agregar ▾'}</span>
        </summary>
        <div style="margin-top:0.9rem;border-top:1px solid var(--border);padding-top:0.9rem;">
          <form id="class-sections-form" style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:flex-end;">
            <div style="flex:1;min-width:200px;">
              <label class="mini-label" for="cs-grade">Grado</label>
              <input id="cs-grade" class="input" list="cs-grade-list" placeholder="ej. 4to Bachillerato" required />
              <datalist id="cs-grade-list">
                ${GRADE_SUGGESTIONS.map((g) => `<option value="${esc(g)}"></option>`).join('')}
              </datalist>
            </div>
            <div style="width:170px;">
              <label class="mini-label" for="cs-count">Número de secciones</label>
              <select id="cs-count" class="select">
                ${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}" ${n === 2 ? 'selected' : ''}>${n} (A${n > 1 ? `–${'ABCDEFGH'[n - 1]}` : ''})</option>`).join('')}
              </select>
            </div>
            <button type="submit" class="btn btn-primary btn-sm" style="min-height:40px;">Agregar</button>
          </form>
          <div style="display:flex;flex-direction:column;gap:0.5rem;margin-top:0.8rem;">
            ${gradesOrdered.map((g) => {
              const gt = db.getGradeTheme(g);
              const secs = sections.filter((p) => p.grade === g);
              return `<div class="student-row grade-banner" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};padding:0.55rem 0.75rem;">
                <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                  <input type="color" data-grade-color="${esc(g)}" value="${esc(gt.color)}" title="Color de ${esc(g)}" style="width:26px;height:24px;border:none;padding:0;background:none;cursor:pointer;" />
                  <strong style="color:${gt.color};">${esc(g)}</strong>
                  ${secs.map((p) => {
                    return `<span class="grade-pill" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};">${esc(p.section)} <button type="button" data-del-section-pair="${esc(p.key)}" style="border:none;background:none;cursor:pointer;font-weight:800;padding:0;color:inherit;" title="Eliminar sección">×</button></span>`;
                  }).join('')}
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </details>

      <!-- 2. Materias y Períodos (2 pestañas limpias + filas agrupadas por grado) -->
      <details class="card" data-panel-id="subjects" ${subjects.length === 0 || openEditorPanels.has('subjects') ? 'open' : ''}>
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:750;list-style:none;">
          <span>📚 Materias y Períodos (${subjects.length})</span>
          <span class="badge ${subjects.length === 0 ? 'badge-warning pulse-attention' : 'badge-neutral'}">${subjects.length === 0 ? 'Pendiente' : 'Abrir ▾'}</span>
        </summary>
        <div style="margin-top:0.85rem;border-top:1px solid var(--border);padding-top:0.85rem;">
          ${(() => {
            const activeSubTab = subjects.length === 0 ? 'agregar' : subjectsSubTab;
            const teachingPerDay = slots.filter((sl) => !sl.isRecess).length;
            const weeklyAvailable = teachingPerDay * activeDays.length;
            const grouped = groupSubjectsByGrade(db, subjects);

            return `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:0.6rem;flex-wrap:wrap;margin-bottom:0.9rem;">
                <div class="tc-tabs" style="grid-template-columns:1fr 1fr;min-width:270px;margin-bottom:0;">
                  <button type="button" class="tc-tab-btn ${activeSubTab === 'lista' ? 'is-active' : ''}" data-subjects-tab="lista">Materias (${subjects.length})</button>
                  <button type="button" class="tc-tab-btn ${activeSubTab === 'agregar' ? 'is-active' : ''}" data-subjects-tab="agregar">+ Agregar materias</button>
                </div>
                ${activeSubTab === 'lista' && subjects.length > 0 ? `
                  <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                    <button type="button" id="reassign-colors-btn" class="btn btn-sm" title="Asignar colores distintos">🎨 Colores</button>
                    <button type="button" id="batch-periods-btn" class="btn btn-sm btn-primary">⚡ Períodos en lote</button>
                  </div>
                ` : ''}
              </div>

              <div style="display:${activeSubTab === 'agregar' ? 'block' : 'none'};">
                <form id="subjects-bulk-form">
                  ${gradesOrdered.length ? `
                    <div class="field">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                        <label>Grado(s)</label>
                        <button type="button" id="sub-check-all-grades" class="btn btn-sm" style="min-height:26px;font-size:0.72rem;padding:0.15rem 0.5rem;">Marcar todos</button>
                      </div>
                      <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                        ${gradesOrdered.map((g) => `<label style="display:inline-flex;align-items:center;gap:0.3rem;font-size:0.82rem;background:var(--surface-muted);padding:0.22rem 0.5rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="sub-grades" value="${esc(g)}" /> ${esc(g)}</label>`).join('')}
                      </div>
                    </div>
                  ` : ''}
                  <div class="field">
                    <label for="sub-bulk-input">Materias (1 por línea · opcional: <code>Nombre, períodos/sem</code>)</label>
                    <textarea id="sub-bulk-input" class="textarea" rows="4" placeholder="Matemática, 5&#10;Lenguaje, 5&#10;Inglés, 3"></textarea>
                  </div>
                  <button type="submit" class="btn btn-primary btn-sm">Guardar Materias</button>
                </form>
              </div>

              <div style="display:${activeSubTab === 'lista' ? 'block' : 'none'};">
                ${subjects.length === 0 ? '<div class="empty-state">Aún no hay materias registradas.</div>' : `
                  <div style="display:flex;flex-direction:column;gap:0.7rem;">
                    ${grouped.map((grp, idx) => {
                      const sorted = [...grp.items].sort((a, b) => {
                        const aPend = (!a.weeklyPeriods || (teachers.length > 0 && !teachers.some((tc) => (tc.subjects || []).some((s) => s.toLowerCase() === a.name.toLowerCase())))) ? 0 : 1;
                        const bPend = (!b.weeklyPeriods || (teachers.length > 0 && !teachers.some((tc) => (tc.subjects || []).some((s) => s.toLowerCase() === b.name.toLowerCase())))) ? 0 : 1;
                        return aPend - bPend || a.name.localeCompare(b.name, 'es');
                      });
                      const sumPer = sorted.reduce((acc, s) => acc + (Number(s.weeklyPeriods) || 0), 0);
                      const pendCount = sorted.filter((s) => !s.weeklyPeriods || (teachers.length > 0 && !teachers.some((tc) => (tc.subjects || []).some((x) => x.toLowerCase() === s.name.toLowerCase())))).length;
                      const isGradeGrp = grp.key.startsWith('grade:');
                      const over = isGradeGrp && sumPer > weeklyAvailable;

                      return `<details class="ios-settings-group" style="margin-bottom:0;border-left:4px solid ${grp.color};" ${grouped.length <= 2 || idx === 0 ? 'open' : ''}>
                        <summary style="cursor:pointer;padding:0.75rem 1rem;display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;list-style:none;">
                          <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                            <strong style="color:${grp.color};font-size:0.96rem;">${esc(grp.label)}</strong>
                            <span class="badge badge-neutral">${sorted.length} materias</span>
                            ${isGradeGrp ? `<span class="badge ${over ? 'badge-danger' : 'badge-neutral'}">${sumPer}/${weeklyAvailable} p/s</span>` : ''}
                            ${pendCount > 0 ? `<span class="badge badge-warning">${pendCount} incompleta${pendCount === 1 ? '' : 's'}</span>` : ''}
                          </div>
                          <span style="font-size:0.78rem;color:var(--text-muted);font-weight:700;">Ver ▾</span>
                        </summary>
                        <div style="padding:0 1rem 0.45rem;border-top:1px solid var(--glass-hairline);">
                          <div class="ios-list">
                            ${sorted.map((sub) => {
                              const col = db.getSubjectColor(sub.name);
                              const assignedT = teachers.filter((tc) => (tc.subjects || []).some((s) => s.toLowerCase() === sub.name.toLowerCase()));
                              const missingPer = !sub.weeklyPeriods;
                              const missingT = teachers.length > 0 && assignedT.length === 0;
                              const metaParts = [
                                missingPer ? '<span style="color:var(--warning);font-weight:700;">Sin p/s</span>' : `${sub.weeklyPeriods} p/s`,
                                teachers.length > 0
                                  ? (missingT ? '<span style="color:var(--warning);font-weight:700;">Sin docente</span>' : esc(assignedT.map((t) => t.fullName).join(', ')))
                                  : ''
                              ].filter(Boolean);
                              return `<div class="ios-row">
                                <div style="display:flex;align-items:center;gap:0.65rem;min-width:0;flex:1;">
                                  <span style="width:14px;height:14px;border-radius:5px;background:${col};flex-shrink:0;"></span>
                                  <div style="min-width:0;">
                                    <div style="font-weight:750;font-size:0.92rem;">${esc(sub.name)}${sub.highPriority ? ' <span title="Alta prioridad">⭐</span>' : ''}</div>
                                    <div style="font-size:0.78rem;color:var(--text-muted);">${metaParts.join(' · ')}</div>
                                  </div>
                                </div>
                                <button type="button" class="ios-pill-btn" data-edit-subject-full="${esc(sub.id)}">Editar</button>
                              </div>`;
                            }).join('')}
                          </div>
                        </div>
                      </details>`;
                    }).join('')}
                  </div>
                `}
              </div>
            `;
          })()}
        </div>
      </details>

      <!-- 3. Docentes (2 pestañas claras: Registrados | Agregar) -->
      <details class="card" data-panel-id="teachers" ${teachers.length === 0 || openEditorPanels.has('teachers') ? 'open' : ''}>
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:750;list-style:none;">
          <span>👩‍🏫 Docentes (${teachers.length})</span>
          <span class="badge ${teachers.length === 0 ? 'badge-warning pulse-attention' : 'badge-neutral'}">${teachers.length === 0 ? 'Pendiente' : 'Abrir ▾'}</span>
        </summary>
        <div style="margin-top:0.85rem;border-top:1px solid var(--border);padding-top:0.85rem;">
          ${(() => {
            const activeTcTab = teachers.length === 0 ? 'agregar' : teachersSubTab;
            return `
              <div class="tc-tabs" style="grid-template-columns:1fr 1fr;max-width:420px;margin-bottom:0.9rem;">
                <button type="button" class="tc-tab-btn ${activeTcTab === 'lista' ? 'is-active' : ''}" data-teachers-tab="lista">Registrados (${teachers.length})</button>
                <button type="button" class="tc-tab-btn ${activeTcTab === 'agregar' ? 'is-active' : ''}" data-teachers-tab="agregar">+ Agregar docentes</button>
              </div>

              <div style="display:${activeTcTab === 'agregar' ? 'block' : 'none'};">
                <div class="grid-2">
                  <form id="teacher-single-form">
                    <div class="field">
                      <label for="tc-name">Nombre completo</label>
                      <input id="tc-name" class="input" placeholder="ej. Lic. Roberto Juárez" required />
                    </div>
                    <div class="grid-2">
                      <div class="field">
                        <label for="tc-email">Correo</label>
                        <input id="tc-email" type="email" class="input" placeholder="nombre@gmail.com" />
                      </div>
                      <div class="field">
                        <label for="tc-spec">Especialidad</label>
                        <input id="tc-spec" class="input" placeholder="Matemáticas" />
                      </div>
                    </div>
                    <div class="field">
                      <label for="tc-max">Tope períodos/semana (opcional)</label>
                      <input id="tc-max" type="number" min="1" max="60" class="input" placeholder="${(settings.educationLevel || 'medio') === 'medio' ? 'ej. 30 ó 25' : 'Sin límite'}" />
                    </div>
                    ${subjects.length ? `
                      <div class="field">
                        <label>Materias que imparte (por grado)</label>
                        ${renderSubjectsGroupedByGradePicker(db, { inputName: 'tc-subjects', maxHeight: '200px' })}
                      </div>
                    ` : ''}
                    <button type="submit" class="btn btn-primary btn-sm">Registrar Docente</button>
                  </form>
                  <form id="teacher-bulk-form">
                    <div class="field">
                      <label for="tc-bulk">Carga masiva (Nombre, Correo, Especialidad, Tope)</label>
                      <textarea id="tc-bulk" class="textarea" rows="5" placeholder="Profa. Sofía Morales, sofia@gmail.com, Lenguaje, 25"></textarea>
                    </div>
                    <button type="submit" class="btn btn-sm">Cargar Lista</button>
                  </form>
                </div>
              </div>

              <div style="display:${activeTcTab === 'lista' ? 'block' : 'none'};">
                ${teachers.length ? `
                  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:0.75rem;">
                    ${[...teachers]
                      .sort((a, b) => {
                        const aPending = subjects.length > 0 && (a.subjects || []).length === 0 ? 0 : 1;
                        const bPending = subjects.length > 0 && (b.subjects || []).length === 0 ? 0 : 1;
                        return aPending - bPending || a.fullName.localeCompare(b.fullName, 'es');
                      })
                      .map((tc, idx) => {
                      const load = db.getTeacherWeeklyPeriods(tc.id);
                      const over = tc.maxWeeklyPeriods && load >= tc.maxWeeklyPeriods;
                      const prefs = tc.preferences || {};
                      const hasPrefs = prefs.avoidLateThuFri || prefs.avoidFirstPeriod || prefs.avoidAfterTime;
                      const tcSubs = tc.subjects || [];
                      const palette = ['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#0ea5e9', '#ec4899', '#6366f1', '#14b8a6'];
                      const tCol = palette[idx % palette.length];
                      const gender = detectTeacherGender(tc.fullName, tc.gender);
                      const userIcon = global.GoClassIcons ? global.GoClassIcons.icon(gender === 'female' ? 'userFemale' : 'userMale', 20) : '';
                      return `<div class="card" style="padding:0.85rem 0.95rem;border-left:4px solid ${tCol};display:flex;flex-direction:column;justify-content:space-between;gap:0.65rem;">
                        <div>
                          <div style="display:flex;align-items:center;gap:0.7rem;">
                            <span class="ios-settings-icon" style="background:${tCol};width:40px;height:40px;border-radius:11px;">${userIcon}</span>
                            <div style="min-width:0;flex:1;">
                              <div style="font-weight:800;font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(tc.fullName)}</div>
                              <div style="display:flex;gap:0.3rem;align-items:center;flex-wrap:wrap;margin-top:0.15rem;">
                                ${hasPrefs ? '<span class="badge badge-primary" style="font-size:0.7rem;">Prefs</span>' : ''}
                                ${tcSubs.length === 0 && subjects.length > 0 ? '<span class="badge badge-warning" style="font-size:0.7rem;">Sin materias</span>' : ''}
                              </div>
                            </div>
                          </div>
                          <div style="margin-top:0.55rem;padding-top:0.5rem;border-top:1px solid var(--glass-hairline);">
                            ${renderTeacherSubjectsGrouped(db, tcSubs)}
                          </div>
                        </div>
                        <div style="display:flex;justify-content:flex-end;gap:0.35rem;flex-wrap:wrap;">
                          <button type="button" class="ios-pill-btn ${tcSubs.length === 0 && subjects.length > 0 ? 'pulse-attention' : ''}" data-teacher-prefs="${esc(tc.id)}">${tcSubs.length === 0 && subjects.length > 0 ? 'Asignar materias' : 'Editar'}</button>
                          <button type="button" class="btn btn-sm btn-danger" data-del-teacher="${esc(tc.id)}" style="min-height:30px;font-size:0.74rem;">Eliminar</button>
                        </div>
                      </div>`;
                    }).join('')}
                  </div>
                ` : '<div class="empty-state">Aún no hay docentes registrados.</div>'}
              </div>
            `;
          })()}
        </div>
      </details>

      <!-- 4. Salones y Espacios Especiales (2 pestañas limpias) -->
      <details class="card" data-panel-id="rooms" ${openEditorPanels.has('rooms') ? 'open' : ''}>
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:700;list-style:none;">
          <span>🏫 Salones y Espacios Especiales (${esc(db.getUnitLabel(activeUnit))})</span>
          <span class="badge badge-neutral">Abrir ▾</span>
        </summary>
        <div style="margin-top:0.85rem;border-top:1px solid var(--border);padding-top:0.85rem;">
          <div class="tc-tabs" style="grid-template-columns:1fr 1fr;max-width:420px;margin-bottom:0.9rem;">
            <button type="button" class="tc-tab-btn ${roomsSubTab === 'salones' ? 'is-active' : ''}" data-rooms-tab="salones">Salones (${rooms.length})</button>
            <button type="button" class="tc-tab-btn ${roomsSubTab === 'espacios' ? 'is-active' : ''}" data-rooms-tab="espacios">Espacios Especiales (${specialSpaces.length})</button>
          </div>

          <div style="display:${roomsSubTab === 'salones' ? 'block' : 'none'};">
            <form id="rooms-add-form" style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.85rem;">
              <input id="rooms-input" class="input" style="flex:1;min-width:220px;" placeholder="Agregar salones (ej. Salón 1, Salón 2, Salón 3)" />
              <button type="submit" class="btn btn-primary btn-sm">+ Agregar</button>
            </form>
            ${rooms.length > 0 ? `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:0.65rem;flex-wrap:wrap;margin-bottom:0.75rem;">
                <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                  ${[1, 2, 3, 4].map((u) => `<button type="button" class="btn btn-sm ${activeUnit === u ? 'btn-primary' : ''}" data-unit-btn="${u}">${esc(db.getUnitLabel(u))}</button>`).join('')}
                </div>
                <button type="button" id="rotate-rooms-btn" class="btn btn-sm btn-warning">🔄 Rotar unidad</button>
              </div>
              <div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.85rem;">
                ${rooms.map((r) => `<span class="badge badge-neutral" style="padding:0.3rem 0.6rem;gap:0.35rem;">📍 ${esc(r.name)} <button type="button" data-del-room="${esc(r.id)}" style="border:none;background:none;cursor:pointer;font-weight:800;padding:0;" title="Quitar">×</button></span>`).join('')}
              </div>
              <div class="grid-2">
                ${[...sections]
                  .sort((a, b) => {
                    const aEmpty = db.getSectionRoom(a.grade, a.section, activeUnit) ? 1 : 0;
                    const bEmpty = db.getSectionRoom(b.grade, b.section, activeUnit) ? 1 : 0;
                    return aEmpty - bEmpty;
                  })
                  .map((p) => {
                  const assigned = db.getSectionRoom(p.grade, p.section, activeUnit);
                  const gt = db.getGradeTheme(p.grade);
                  return `<div class="student-row grade-banner ${!assigned ? 'pulse-attention' : ''}" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};padding:0.5rem 0.7rem;">
                    <div>${gradePill(p.grade, p.section)}</div>
                    <select class="select section-room-select" data-pair-grade="${esc(p.grade)}" data-pair-section="${esc(p.section)}" style="width:auto;min-width:150px;">
                      <option value="">Sin salón</option>
                      ${rooms.map((r) => `<option value="${esc(r.name)}" ${assigned === r.name ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
                    </select>
                  </div>`;
                }).join('')}
              </div>
            ` : '<div class="empty-state" style="padding:0.85rem;">Agrega tus salones arriba para asignarlos por sección y rotarlos cada unidad.</div>'}
          </div>

          <div style="display:${roomsSubTab === 'espacios' ? 'block' : 'none'};">
            <p style="margin:0 0 0.75rem;font-size:0.84rem;color:var(--text-muted);">
              Lugares compartidos como <strong>Laboratorio</strong> o <strong>Capilla</strong> que no cambian de unidad.
            </p>
            ${specialSpaces.length ? `
              <div style="display:flex;flex-direction:column;gap:0.45rem;margin-bottom:0.85rem;">
                ${specialSpaces.map((sp) => `
                  <div class="student-row" style="padding:0.55rem 0.75rem;">
                    <div>
                      <strong>${esc(sp.name)}</strong> <span class="badge badge-neutral">Cap: ${sp.capacity}</span>
                      <div style="font-size:0.78rem;color:var(--text-muted);">${(sp.subjectNames || []).length ? esc(sp.subjectNames.join(', ')) : 'Sin materias'}</div>
                    </div>
                    <button type="button" class="btn btn-sm btn-danger" data-del-special-space="${esc(sp.id)}">Quitar</button>
                  </div>
                `).join('')}
              </div>
            ` : ''}
            <details style="padding:0.6rem 0.75rem;border-radius:12px;background:var(--surface-muted);border:1px solid var(--border);" ${specialSpaces.length === 0 ? 'open' : ''}>
              <summary style="cursor:pointer;font-size:0.84rem;font-weight:750;list-style:none;display:flex;justify-content:space-between;align-items:center;">
                <span>➕ Agregar espacio especial</span>
                <span style="font-size:0.76rem;color:var(--text-muted);">Abrir ▾</span>
              </summary>
              <form id="special-space-form" style="margin-top:0.75rem;">
                <div class="grid-2">
                  <div class="field"><label for="sp-name">Nombre</label><input id="sp-name" class="input" placeholder="ej. Laboratorio de Computación" required /></div>
                  <div class="field"><label for="sp-cap">Secciones a la vez</label><input id="sp-cap" type="number" min="1" max="10" class="input" value="1" required /></div>
                </div>
                ${subjects.length ? `
                  <div class="field">
                    <label>Materias que usan este espacio (por grado)</label>
                    ${renderSubjectsGroupedByGradePicker(db, { inputName: 'sp-subjects', maxHeight: '190px', highlightUnassigned: false })}
                  </div>
                ` : ''}
                <button type="submit" class="btn btn-primary btn-sm">Guardar Espacio</button>
              </form>
            </details>
          </div>
        </div>
      </details>

      <!-- 5. Generador Automático de Horarios (Directo en 1 clic) -->
      <details class="card" data-panel-id="generator" ${openEditorPanels.has('generator') ? 'open' : ''}>
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:700;list-style:none;">
          <span>✨ Generador Automático de Horarios (Directo en 1 clic)</span>
          <span class="badge badge-primary">Auto-armar ▾</span>
        </summary>
        <div style="margin-top:0.9rem;border-top:1px solid var(--border);padding-top:0.9rem;">
          <p style="margin:0 0 0.75rem;font-size:0.83rem;color:var(--text-muted);">
            Genera la semana completa usando tus secciones, materias, docentes y espacios configurados.
          </p>

          ${sections.length && subjects.length && teachers.length ? `
            <div style="display:flex;flex-direction:column;gap:0.75rem;margin-bottom:0.85rem;padding:0.85rem;border-radius:14px;background:var(--surface-muted);border:1px solid var(--border);">
              <div style="display:flex;gap:0.75rem;flex-wrap:wrap;align-items:center;">
                <label style="display:inline-flex;align-items:center;gap:0.35rem;font-size:0.8rem;color:var(--text-muted);">
                  <span>Última clase hasta:</span>
                  <input type="time" id="auto-max-end" class="input" value="${esc(settings.schoolEndTime === '18:00' ? '17:30' : settings.schoolEndTime)}" style="width:112px;padding:0.25rem 0.45rem;font-size:0.82rem;" title="Reserva la última franja sin clases (ej. 17:30)" />
                </label>
              </div>

              <details id="double-picker-details" style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:0.7rem 0.85rem;" ${doublePickerOpen ? 'open' : ''}>
                <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:0.65rem;">
                  <div style="min-width:0;">
                    <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                      <strong style="font-size:0.88rem;">⚡ Materias con período doble</strong>
                      <span class="badge badge-primary" style="font-size:0.7rem;">${subjects.filter((s) => s.allowDouble !== false).length}/${subjects.length}</span>
                    </div>
                    <div style="font-size:0.76rem;color:var(--text-muted);margin-top:0.15rem;">Elige qué materias pueden ir en bloque doble</div>
                  </div>
                  <span class="badge badge-neutral" style="flex-shrink:0;">Elegir ▾</span>
                </summary>
                <div style="margin-top:0.65rem;padding-top:0.65rem;border-top:1px solid var(--border);">
                  <div style="display:flex;gap:0.3rem;margin-bottom:0.45rem;">
                    <button type="button" id="double-all-on" class="btn btn-sm" style="min-height:24px;font-size:0.7rem;padding:0.1rem 0.45rem;">Todas</button>
                    <button type="button" id="double-all-off" class="btn btn-sm" style="min-height:24px;font-size:0.7rem;padding:0.1rem 0.45rem;">Ninguna</button>
                  </div>
                  <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                    ${subjects.map((sub) => {
                      const allowed = sub.allowDouble !== false;
                      return `<label style="display:inline-flex;align-items:center;gap:0.28rem;font-size:0.78rem;background:var(--surface-muted);padding:0.22rem 0.52rem;border-radius:8px;border:1.5px solid ${allowed ? db.getSubjectColor(sub.name) : 'var(--border)'};opacity:${allowed ? '1' : '0.6'};cursor:pointer;">
                        <input type="checkbox" data-sub-allow-double="${esc(sub.id)}" ${allowed ? 'checked' : ''} /> ${esc(sub.name)}
                      </label>`;
                    }).join('')}
                  </div>
                </div>
              </details>

              <details style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:0.7rem 0.85rem;">
                <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:0.65rem;">
                  <div style="min-width:0;">
                    <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                      <strong style="font-size:0.88rem;">⚙️ Docente fijo por sección</strong>
                      <span class="badge ${curriculum.length ? 'badge-primary' : 'badge-neutral'}" style="font-size:0.7rem;">${curriculum.length}</span>
                    </div>
                    <div style="font-size:0.76rem;color:var(--text-muted);margin-top:0.15rem;">Opcional: fija un docente específico en una sección antes de generar</div>
                  </div>
                  <span class="badge badge-neutral" style="flex-shrink:0;">Configurar ▾</span>
                </summary>
                <div style="margin-top:0.7rem;padding-top:0.7rem;border-top:1px solid var(--border);">
                  <form id="curriculum-form" style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:flex-end;margin-bottom:0.85rem;">
                    <div style="min-width:190px;flex:1;">
                      <label class="mini-label">Grado o Sección</label>
                      <select id="cur-pair" class="select" required>
                        <optgroup label="⚡ Aplicar a todo el grado (todas sus secciones)">
                          ${gradesOrdered.map((g) => {
                            const cnt = sections.filter((p) => p.grade === g).length;
                            return `<option value="${esc(g)}|||__ALL_GRADE__">✨ Todo ${esc(g)} (${cnt} secc.)</option>`;
                          }).join('')}
                        </optgroup>
                        <optgroup label="Sección específica">
                          ${sections.map((p) => `<option value="${esc(p.key)}">${esc(p.grade)} · ${esc(p.section)}</option>`).join('')}
                        </optgroup>
                      </select>
                    </div>
                    <div style="min-width:150px;flex:1;">
                      <label class="mini-label">Materia</label>
                      <select id="cur-subject" class="select" required>
                        <option value="">Selecciona materia…</option>
                        ${subjects.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('')}
                      </select>
                    </div>
                    <div style="min-width:165px;flex:1;">
                      <label class="mini-label">Docente</label>
                      <select id="cur-teacher" class="select" required>
                        <option value="">Selecciona docente…</option>
                        ${teachers.map((tc) => `<option value="${esc(tc.id)}">${esc(tc.fullName)}</option>`).join('')}
                      </select>
                    </div>
                    <div style="width:92px;">
                      <label class="mini-label">Per./sem</label>
                      <input id="cur-periods" type="number" min="1" max="15" placeholder="ej. 5" class="input" required />
                    </div>
                    <label style="display:inline-flex;align-items:center;gap:0.3rem;font-size:0.82rem;min-height:40px;">
                      <input type="checkbox" id="cur-double" checked /> Dobles
                    </label>
                    <button type="submit" class="btn btn-primary btn-sm" style="min-height:40px;">+ Regla</button>
                  </form>

                  ${curriculum.length ? `
                    <div style="display:flex;flex-direction:column;gap:0.5rem;">
                      ${(() => {
                        const groups = new Map();
                        for (const c of curriculum) {
                          const key = `${c.grade}|||${c.section}`;
                          if (!groups.has(key)) groups.set(key, { grade: c.grade, section: c.section, items: [] });
                          groups.get(key).items.push(c);
                        }
                        return Array.from(groups.values()).map((grp) => {
                          const totalPer = grp.items.reduce((acc, x) => acc + (Number(x.periodsPerWeek) || 0), 0);
                          const weeklyAvailable = slots.filter((sl) => !sl.isRecess).length * activeDays.length;
                          const exceedsWeek = totalPer > weeklyAvailable;
                          const gt = db.getGradeTheme(grp.grade);
                          return `<details class="grade-banner" style="--grade-color:${gt.color};--grade-soft:${gt.soft};--grade-border:${gt.border};border:1px solid var(--border);border-left:4px solid ${gt.color};border-radius:12px;padding:0.55rem 0.75rem;">
                            <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;list-style:none;">
                              <div style="display:flex;gap:0.4rem;align-items:center;flex-wrap:wrap;">
                                ${gradePill(grp.grade, grp.section)}
                                <span class="badge ${exceedsWeek ? 'badge-danger' : 'badge-neutral'}">${totalPer} / ${weeklyAvailable} per/sem</span>
                              </div>
                              <span style="font-size:0.76rem;color:var(--text-muted);font-weight:700;">Ver ▾</span>
                            </summary>
                            <div style="display:flex;flex-direction:column;gap:0.35rem;margin-top:0.55rem;">
                              ${grp.items.map((c) => {
                                const tc = teachers.find((x) => x.id === c.teacherId);
                                const placedBlocks = state.schedules.filter(
                                  (sc) => !sc.isFree && sc.grade === c.grade && sc.section === c.section && sc.subject === c.subject
                                );
                                const placedUnits = placedBlocks.reduce((sum, sc) => sum + db.getPeriodUnits(sc.startTime, sc.endTime), 0);
                                const isComplete = placedUnits >= c.periodsPerWeek;
                                return `<div class="student-row" style="padding:0.45rem 0.65rem;">
                                  <div style="display:flex;gap:0.4rem;align-items:center;flex-wrap:wrap;">
                                    <strong>${esc(c.subject)}</strong>
                                    <span class="badge ${isComplete ? 'badge-success' : 'badge-warning'}">${placedUnits}/${c.periodsPerWeek}</span>
                                    <span style="font-size:0.78rem;color:var(--text-muted);">${esc(tc ? tc.fullName : 'Docente')}</span>
                                  </div>
                                  <button type="button" class="btn btn-sm btn-danger" data-del-cur="${esc(c.id)}">×</button>
                                </div>`;
                              }).join('')}
                            </div>
                          </details>`;
                        }).join('');
                      })()}
                    </div>
                  ` : ''}
                </div>
              </details>

              <div style="display:flex;gap:0.55rem;flex-wrap:wrap;padding-top:0.15rem;">
                <button type="button" id="run-auto-fill" class="btn btn-primary" style="flex:1;min-width:200px;justify-content:center;">✨ Generar / Completar Horario</button>
                <button type="button" id="run-auto-reset" class="btn btn-warning" style="flex:1;min-width:180px;justify-content:center;">🔄 Regenerar desde cero</button>
              </div>
            </div>
          ` : '<div class="empty-state" style="padding:0.9rem;margin-bottom:0.8rem;">Agrega primero secciones, materias (con períodos/sem) y docentes para generar el horario en 1 clic.</div>'}

          ${lastGenReport ? `
            <div class="alert-banner ${lastGenReport.unplaced.length ? 'alert-warning' : 'alert-info'}" style="margin-bottom:0.85rem;flex-direction:column;gap:0.35rem;font-size:0.82rem;">
              <strong>✨ Última generación: ${lastGenReport.placedPeriods} período(s) colocados (${lastGenReport.placedBlocks} bloques)</strong>
              ${lastGenReport.unplaced.length ? `
                <div><strong>Pendientes / avisos (${lastGenReport.unplaced.length}):</strong></div>
                <ul style="margin:0;padding-left:1.2rem;max-height:130px;overflow-y:auto;">
                  ${lastGenReport.unplaced.map((u) => `<li>${esc(u)}</li>`).join('')}
                </ul>
              ` : '<span>Todos los períodos quedaron ubicados correctamente en la semana.</span>'}
            </div>
          ` : ''}
        </div>
      </details>

      <!-- 5. Horario del Establecimiento -->
      <details class="card" data-panel-id="hours" ${openEditorPanels.has('hours') ? 'open' : ''}>
        <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:700;list-style:none;">
          <span>🕒 Jornada (${esc(settings.schoolStartTime)} – ${esc(settings.schoolEndTime)} · ${activeDays.map((d) => d.label.slice(0, 3)).join(', ')} · Recreo ${esc(settings.recessStartTime)}–${esc(settings.recessEndTime)})</span>
          <span class="badge badge-neutral">Ajustar ▾</span>
        </summary>
        <form id="dir-est-hours-form" style="margin-top:0.9rem;border-top:1px solid var(--border);padding-top:0.9rem;">
          <div class="field">
            <label for="dir-edu-level">Nivel educativo del establecimiento</label>
            <select id="dir-edu-level" class="select">
              <option value="medio" ${(settings.educationLevel || 'medio') === 'medio' ? 'selected' : ''}>Nivel Medio (Básico / Diversificado)</option>
              <option value="primaria" ${settings.educationLevel === 'primaria' ? 'selected' : ''}>Nivel Primario</option>
              <option value="otro" ${settings.educationLevel === 'otro' ? 'selected' : ''}>Preprimaria / Otro</option>
            </select>
          </div>
          <div class="field">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
              <label>Días en que funciona el establecimiento</label>
              <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm" data-days-preset="lun-vie" style="min-height:26px;font-size:0.72rem;padding:0.15rem 0.5rem;">Lun–Vie</button>
                <button type="button" class="btn btn-sm" data-days-preset="sabado" style="min-height:26px;font-size:0.72rem;padding:0.15rem 0.5rem;">Solo Sábados</button>
                <button type="button" class="btn btn-sm" data-days-preset="finde" style="min-height:26px;font-size:0.72rem;padding:0.15rem 0.5rem;">Fin de semana</button>
              </div>
            </div>
            <div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-top:0.25rem;">
              ${t.SCHOOL_DAYS.map((d) => {
                const checked = activeDays.some((ad) => ad.key === d.key);
                return `<label style="display:inline-flex;align-items:center;gap:0.28rem;font-size:0.82rem;background:var(--surface-muted);padding:0.24rem 0.55rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="dir-school-days" value="${d.key}" ${checked ? 'checked' : ''} /> ${esc(d.label)}</label>`;
              }).join('')}
            </div>
          </div>
          <div class="grid-3">
            <div class="field"><label for="dir-est-start">Hora apertura</label><input id="dir-est-start" type="time" class="input" value="${esc(settings.schoolStartTime)}" required /></div>
            <div class="field"><label for="dir-est-end">Hora cierre</label><input id="dir-est-end" type="time" class="input" value="${esc(settings.schoolEndTime)}" required /></div>
            <div class="field"><label for="dir-est-step">Período sugerido (min)</label><input id="dir-est-step" type="number" min="15" max="90" step="5" class="input" value="${esc(settings.defaultPeriodMinutes || 30)}" required /></div>
          </div>
          <div class="grid-2">
            <div class="field"><label for="dir-rec-start">Recreo inicio</label><input id="dir-rec-start" type="time" class="input" value="${esc(settings.recessStartTime)}" required /></div>
            <div class="field"><label for="dir-rec-end">Recreo fin</label><input id="dir-rec-end" type="time" class="input" value="${esc(settings.recessEndTime)}" required /></div>
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Guardar Jornada</button>
        </form>
      </details>

      <!-- 6. Constructor de Horario General -->
      <section class="card" id="schedule-builder-card">
        <div class="card-header">
          <div>
            <h3 class="card-title">🗓️ Constructor de Horario General</h3>
            <span style="font-size:0.78rem;color:var(--text-muted);">Todas las secciones del ciclo a la vez · Docentes ocupados se bloquean automáticamente · Mismo docente seguido = ⚡ Período Doble</span>
          </div>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
            <button type="button" id="copy-day-btn" class="btn btn-sm" ${daySchedCount ? '' : 'disabled'}>📋 Copiar ${esc(dayLabel)} a…</button>
            <button type="button" id="print-day-btn" class="btn btn-sm" ${daySchedCount ? '' : 'disabled'}>🖨️ Imprimir ${esc(dayLabel)}</button>
          </div>
        </div>

        <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-bottom:0.85rem;">
          ${activeDays.map((d) => {
            const count = state.schedules.filter((sc) => (sc.dayOfWeek || 'lunes') === d.key).length;
            return `<button type="button" class="btn btn-sm ${builderDay === d.key ? 'btn-primary' : ''}" data-builder-day="${d.key}">${esc(d.label)}${count ? ` <span class="badge ${builderDay === d.key ? '' : 'badge-neutral'}" style="padding:0 0.4rem;${builderDay === d.key ? 'background:rgba(255,255,255,0.25);color:#fff;' : ''}">${count}</span>` : ''}</button>`;
          }).join('')}
        </div>

        ${sections.length === 0 ? `
          <div class="empty-state"><strong>Primero registra los Grados y Secciones del ciclo</strong> (paso 1 arriba). Cada sección aparecerá como una columna del horario.</div>
        ` : subjects.length === 0 || teachers.length === 0 ? `
          <div class="empty-state"><strong>Agrega al menos 1 materia y 1 docente</strong> para empezar a llenar el horario.</div>
        ` : `
          <div class="brush-bar">
            <div style="flex:1;min-width:170px;">
              <label class="mini-label" for="brush-subject">🖌️ Pincel · Materia</label>
              <select id="brush-subject" class="select">
                <option value="">Sin pincel (celda por celda)</option>
                <option value="__LIBRE__" ${brush.subject === '__LIBRE__' ? 'selected' : ''}>🕊️ Libre</option>
                ${buildSubjectOptionsHtml(db, brush.teacherId, brush.subject)}
              </select>
            </div>
              <div style="flex:1;min-width:170px;">
                <label class="mini-label" for="brush-teacher">Docente</label>
                <select id="brush-teacher" class="select" ${brush.subject === '__LIBRE__' ? 'disabled' : ''}>
                  <option value="">Selecciona docente…</option>
                  ${buildTeacherOptionsHtml(db, brush.subject, brush.teacherId)}
                </select>
              </div>
            ${brush.subject || brush.teacherId ? '<button type="button" id="brush-clear" class="btn btn-sm" style="min-height:40px;">Quitar pincel</button>' : ''}
            <div style="width:100%;font-size:0.78rem;color:var(--text-muted);">
              ${brushActive
                ? `Pincel activo: <strong>${esc(brushLabel)}</strong>. Toca las celdas 🖌️ para pintar. Las rayadas indican que el docente ya está ocupado a esa hora.`
                : 'Tip: elige materia y docente en el pincel para llenar varias secciones rápido, o toca cualquier celda “+” para asignarla con detalle.'}
            </div>
          </div>
          ${renderDayGrid(db, builderDay, { editable: true })}
        `}
      </section>
    `;

    // Recordar qué paneles desplegables tiene abiertos el usuario al re-renderizar
    container.querySelectorAll('details[data-panel-id]').forEach((det) => {
      det.addEventListener('toggle', () => {
        const id = det.dataset.panelId;
        if (det.open) openEditorPanels.add(id);
        else openEditorPanels.delete(id);
      });
    });
    bindSubjectPickerEvents(container);

    // Restaurar scroll horizontal de la cuadrícula
    const wrap = container.querySelector('.sg-wrap');
    if (wrap) {
      wrap.scrollLeft = gridScrollLeft;
      wrap.addEventListener('scroll', () => { gridScrollLeft = wrap.scrollLeft; });
    }

    // ---------- Handlers ----------
    const wizEditorBtn = container.querySelector('#open-wizard-from-editor');
    if (wizEditorBtn) wizEditorBtn.addEventListener('click', () => global.GoClassWizard.openSetupWizard(ctx, 0));
    const exitBtn = container.querySelector('#exit-annual-edit-btn');
    if (exitBtn) exitBtn.addEventListener('click', () => { annualEditMode = false; ctx.session.activeTab = 'director-teachers'; ctx.render(); });

    // Secciones
    container.querySelector('#class-sections-form').addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const created = db.addClassSections(
          container.querySelector('#cs-grade').value,
          container.querySelector('#cs-count').value
        );
        ctx.toast(`${created.length} sección(es) agregada(s).`);
        ctx.render();
      } catch (err) {
        ctx.toast(err.message);
      }
    });
    container.querySelectorAll('[data-del-section-pair]').forEach((b) =>
      b.addEventListener('click', () => {
        const [g, s] = b.dataset.delSectionPair.split('|||');
        const hasStudents = state.students.some((st) => st.grade === g && st.section === s);
        const schedCount = state.schedules.filter((sc) => sc.grade === g && sc.section === s).length;
        if (hasStudents) {
          ctx.toast(`No se puede quitar ${g} · ${s} porque tiene estudiantes registrados.`);
          return;
        }
        ctx.confirmHold({
          title: `Eliminar ${g} · ${s}`,
          message: schedCount > 0
            ? `Se eliminará la sección ${g} · ${s}, sus ${schedCount} bloque(s) de horario, su carga académica y su salón asignado.`
            : `Se eliminará la sección ${g} · ${s} del ciclo escolar.`,
          holdLabel: 'Sostener para eliminar sección',
          onConfirm: () => {
            db.deleteSectionByPair(g, s);
            ctx.toast(`Sección ${g} · ${s} eliminada.`);
            ctx.render();
          }
        });
      })
    );
    container.querySelectorAll('[data-grade-color]').forEach((inp) =>
      inp.addEventListener('change', () => {
        db.setGradeColor(inp.dataset.gradeColor, inp.value);
        ctx.render();
      })
    );

    // Materias
    container.querySelectorAll('[data-subjects-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        subjectsSubTab = b.dataset.subjectsTab;
        ctx.render();
      })
    );
    container.querySelectorAll('[data-edit-subject-full]').forEach((b) =>
      b.addEventListener('click', () => {
        const sub = subjects.find((x) => x.id === b.dataset.editSubjectFull);
        if (!sub) return;
        const col = db.getSubjectColor(sub.name);
        const curGrades = new Set((sub.grades || []).map((g) => g.toLowerCase()));
        const lowerName = sub.name.toLowerCase();
        ctx.openModal(`
          <h3 style="margin-top:0;">Editar materia · ${esc(sub.name)}</h3>
          <form id="sub-unified-form">
            <div class="grid-2">
              <div class="field">
                <label for="su-periods">Períodos / semana (por sección)</label>
                <input id="su-periods" type="number" min="1" max="20" class="input" value="${esc(sub.weeklyPeriods || '')}" placeholder="ej. 5" />
              </div>
              <div class="field">
                <label for="su-color">Color</label>
                <input id="su-color" type="color" class="input" style="height:42px;padding:0.2rem;" value="${esc(col)}" />
              </div>
            </div>
            ${gradesOrdered.length ? `
              <div class="field">
                <label>Grado(s)</label>
                <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                  ${gradesOrdered.map((g) => `<label style="display:inline-flex;align-items:center;gap:0.3rem;font-size:0.82rem;background:var(--surface-muted);padding:0.25rem 0.55rem;border-radius:8px;border:1px solid var(--border);"><input type="checkbox" name="su-grades" value="${esc(g)}" ${curGrades.has(g.toLowerCase()) ? 'checked' : ''} /> ${esc(g)}</label>`).join('')}
                </div>
              </div>
            ` : ''}
            ${teachers.length ? `
              <div class="field">
                <label>Docente(s) que la imparten</label>
                <div style="display:flex;flex-direction:column;gap:0.3rem;max-height:150px;overflow-y:auto;">
                  ${teachers.map((tc) => {
                    const hasIt = (tc.subjects || []).some((s) => s.toLowerCase() === lowerName);
                    return `<label class="student-row" style="padding:0.38rem 0.6rem;cursor:pointer;">
                      <span style="display:inline-flex;align-items:center;gap:0.4rem;"><input type="checkbox" name="su-teachers" value="${esc(tc.id)}" ${hasIt ? 'checked' : ''} /> <strong>${esc(tc.fullName)}</strong></span>
                    </label>`;
                  }).join('')}
                </div>
              </div>
            ` : ''}
            <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.86rem;margin-bottom:0.9rem;">
              <input type="checkbox" id="su-priority" ${sub.highPriority ? 'checked' : ''} /> ⭐ Prioridad académica alta
            </label>
            <div style="display:flex;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;">
              <button type="button" id="su-delete" class="btn btn-sm btn-danger">Eliminar</button>
              <div style="display:flex;gap:0.45rem;">
                <button type="button" class="btn btn-sm" data-close-modal>Cancelar</button>
                <button type="submit" class="btn btn-sm btn-primary">Guardar</button>
              </div>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#su-delete').addEventListener('click', () => {
            ctx.closeModal();
            ctx.confirmHold({
              title: `Eliminar materia "${sub.name}"`,
              message: `Se quitará "${sub.name}" del catálogo de materias.`,
              holdLabel: 'Sostener para eliminar',
              onConfirm: () => {
                db.deleteSubject(sub.id);
                ctx.toast(`Materia "${sub.name}" eliminada.`);
                ctx.render();
              }
            });
          });
          modal.querySelector('#sub-unified-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const per = modal.querySelector('#su-periods').value;
            db.setSubjectWeeklyRule(sub.id, { weeklyPeriods: per ? Number(per) : null, agreementRef: '' });
            db.setSubjectColor(sub.id, modal.querySelector('#su-color').value);
            db.setSubjectPriority(sub.id, modal.querySelector('#su-priority').checked);
            if (gradesOrdered.length) {
              const pickedG = Array.from(modal.querySelectorAll('input[name="su-grades"]:checked')).map((i) => i.value);
              if (pickedG.length) db.setSubjectGrades(sub.id, pickedG);
            }
            if (teachers.length) {
              const pickedT = Array.from(modal.querySelectorAll('input[name="su-teachers"]:checked')).map((i) => i.value);
              db.setTeachersForSubject(sub.name, pickedT);
            }
            if (ctx.sound) ctx.sound.success();
            ctx.closeModal();
            ctx.render();
            ctx.toast(`Materia "${sub.name}" actualizada.`);
          });
        });
      })
    );
    container.querySelectorAll('[data-sub-filter]').forEach((b) =>
      b.addEventListener('click', () => { subjectGradeFilter = b.dataset.subFilter; ctx.render(); })
    );
    const batchPerBtn = container.querySelector('#batch-periods-btn');
    if (batchPerBtn) {
      batchPerBtn.addEventListener('click', () => openBatchPeriodsModal(ctx, subjectGradeFilter));
    }
    const reassignColorsBtn = container.querySelector('#reassign-colors-btn');
    if (reassignColorsBtn) {
      reassignColorsBtn.addEventListener('click', () => {
        db.reassignUniqueSubjectColors();
        ctx.render();
        ctx.toast('🎨 Colores distintos reasignados a todas las materias.');
      });
    }
    const checkAllGradesBtn = container.querySelector('#sub-check-all-grades');
    if (checkAllGradesBtn) {
      checkAllGradesBtn.addEventListener('click', () => {
        container.querySelectorAll('input[name="sub-grades"]').forEach((cb) => { cb.checked = true; });
      });
    }
    container.querySelector('#subjects-bulk-form').addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const checkedGrades = Array.from(container.querySelectorAll('input[name="sub-grades"]:checked')).map((i) => i.value);
        if (gradesOrdered.length > 0 && checkedGrades.length === 0) {
          ctx.toast('Selecciona al menos un grado para estas materias (o presiona "Marcar todos").');
          return;
        }
        const res = db.addSubjects(container.querySelector('#sub-bulk-input').value, checkedGrades);
        subjectsSubTab = 'lista';
        const msg = res.created.length
          ? `${res.created.length} materia(s) agregada(s)${res.updatedCount ? ` y ${res.updatedCount} vinculada(s)` : ''}.`
          : `${res.updatedCount} materia(s) vinculada(s) al grado.`;
        ctx.toast(msg);
        ctx.render();
      } catch (err) {
        ctx.toast(err.message);
      }
    });
    container.querySelectorAll('[data-subject-grades]').forEach((b) =>
      b.addEventListener('click', () => {
        const sub = subjects.find((x) => x.id === b.dataset.subjectGrades);
        if (!sub) return;
        const current = new Set((sub.grades || []).map((g) => g.toLowerCase()));
        ctx.openModal(`
          <h3 style="margin-top:0;">🏷️ Grados para "${esc(sub.name)}"</h3>
          <form id="sub-grades-modal-form">
            <div style="display:flex;gap:0.45rem;flex-wrap:wrap;margin-bottom:0.9rem;">
              ${gradesOrdered.map((g) => `<label style="display:inline-flex;align-items:center;gap:0.35rem;background:var(--surface-muted);padding:0.35rem 0.65rem;border-radius:10px;border:1px solid var(--border);"><input type="checkbox" name="sg-modal-grades" value="${esc(g)}" ${current.has(g.toLowerCase()) ? 'checked' : ''} /> ${esc(g)}</label>`).join('')}
            </div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Guardar Grados</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#sub-grades-modal-form').addEventListener('submit', (ev) => {
            ev.preventDefault();
            const picked = Array.from(modal.querySelectorAll('input[name="sg-modal-grades"]:checked')).map((i) => i.value);
            if (gradesOrdered.length > 0 && picked.length === 0) {
              ctx.toast('Marca al menos un grado.');
              return;
            }
            db.setSubjectGrades(sub.id, picked);
            ctx.closeModal();
            ctx.render();
            ctx.toast(`Grados actualizados para "${sub.name}".`);
          });
        });
      })
    );
    container.querySelectorAll('[data-subject-rule]').forEach((b) =>
      b.addEventListener('click', () => {
        const sub = subjects.find((x) => x.id === b.dataset.subjectRule);
        if (!sub) return;
        const isMedio = (settings.educationLevel || 'medio') === 'medio';
        ctx.openModal(`
          <h3 style="margin-top:0;">📘 Períodos Sugeridos · ${esc(sub.name)}</h3>
          <p style="font-size:0.84rem;color:var(--text-muted);">${isMedio
            ? 'Sugerencia opcional: en nivel medio suele basarse en el <strong>Acuerdo Ministerial (MINEDUC)</strong> de tu carrera para pre-llenar el generador y avisar si se excede.'
            : 'Sugerencia opcional de períodos por semana para pre-llenar el generador y llevar control en el horario.'}</p>
          <form id="sub-rule-form">
            <div class="field">
              <label for="sr-periods">Períodos sugeridos / semana (opcional)</label>
              <input id="sr-periods" type="number" min="1" max="20" class="input" value="${esc(sub.weeklyPeriods || '')}" placeholder="ej. 5 (vacío = sin límite)" />
            </div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Guardar</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#sub-rule-form').addEventListener('submit', (ev) => {
            ev.preventDefault();
            const per = modal.querySelector('#sr-periods').value;
            db.setSubjectWeeklyRule(sub.id, {
              weeklyPeriods: per ? Number(per) : null,
              agreementRef: ''
            });
            ctx.closeModal();
            ctx.render();
            ctx.toast(`Períodos sugeridos actualizados para "${sub.name}".`);
          });
        });
      })
    );
    container.querySelectorAll('[data-subject-teachers]').forEach((b) =>
      b.addEventListener('click', () => {
        const sub = subjects.find((x) => x.id === b.dataset.subjectTeachers);
        if (!sub) return;
        const lower = sub.name.toLowerCase();
        ctx.openModal(`
          <h3 style="margin-top:0;">👩‍🏫 Docentes para "${esc(sub.name)}"</h3>
          <p style="font-size:0.84rem;color:var(--text-muted);">Marca uno o varios docentes que imparten esta materia.</p>
          <form id="sub-teachers-modal-form">
            <div style="display:flex;flex-direction:column;gap:0.45rem;max-height:260px;overflow-y:auto;margin-bottom:0.9rem;">
              ${teachers.map((tc) => {
                const hasIt = (tc.subjects || []).some((s) => s.toLowerCase() === lower);
                const load = db.getTeacherWeeklyPeriods(tc.id);
                return `<label class="student-row" style="padding:0.5rem 0.7rem;cursor:pointer;">
                  <span style="display:inline-flex;align-items:center;gap:0.45rem;">
                    <input type="checkbox" name="st-modal-teachers" value="${esc(tc.id)}" ${hasIt ? 'checked' : ''} />
                    <strong>${esc(tc.fullName)}</strong>
                  </span>
                  <span class="badge badge-neutral">${load}${tc.maxWeeklyPeriods ? `/${tc.maxWeeklyPeriods}` : ''} per.</span>
                </label>`;
              }).join('')}
            </div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="submit" class="btn btn-primary">Guardar Docentes</button>
            </div>
          </form>
        `, (modal) => {
          modal.querySelector('#sub-teachers-modal-form').addEventListener('submit', (ev) => {
            ev.preventDefault();
            const ids = Array.from(modal.querySelectorAll('input[name="st-modal-teachers"]:checked')).map((i) => i.value);
            db.setTeachersForSubject(sub.name, ids);
            ctx.closeModal();
            ctx.render();
            ctx.toast(`Docentes actualizados para "${sub.name}".`);
          });
        });
      })
    );
    container.querySelectorAll('[data-subject-color]').forEach((inp) =>
      inp.addEventListener('change', () => { db.setSubjectColor(inp.dataset.subjectColor, inp.value); ctx.render(); })
    );
    container.querySelectorAll('[data-subject-priority]').forEach((b) =>
      b.addEventListener('click', () => {
        const sub = subjects.find((x) => x.id === b.dataset.subjectPriority);
        if (sub) {
          db.setSubjectPriority(sub.id, !sub.highPriority);
          ctx.render();
          ctx.toast(sub.highPriority ? 'Prioridad normal.' : `⭐ ${sub.name} marcada como alta prioridad académica.`);
        }
      })
    );
    container.querySelectorAll('[data-del-subject]').forEach((b) =>
      b.addEventListener('click', () => {
        const sub = subjects.find((x) => x.id === b.dataset.delSubject);
        if (!sub) return;
        ctx.confirmHold({
          title: `Eliminar materia "${sub.name}"`,
          message: `Se quitará "${sub.name}" del catálogo de materias.`,
          holdLabel: 'Sostener para eliminar',
          onConfirm: () => {
            db.deleteSubject(sub.id);
            ctx.toast(`Materia "${sub.name}" eliminada.`);
            ctx.render();
          }
        });
      })
    );

    // Docentes
    container.querySelectorAll('[data-teachers-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        teachersSubTab = b.dataset.teachersTab;
        ctx.render();
      })
    );
    container.querySelector('#teacher-single-form').addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const maxVal = container.querySelector('#tc-max').value;
        const checkedSubs = Array.from(container.querySelectorAll('input[name="tc-subjects"]:checked')).map((i) => i.value);
        db.addTeachersBulkOrSingle([{
          fullName: container.querySelector('#tc-name').value,
          email: container.querySelector('#tc-email').value,
          specialty: container.querySelector('#tc-spec').value,
          subjects: checkedSubs,
          maxWeeklyPeriods: maxVal ? Number(maxVal) : null
        }]);
        teachersSubTab = 'lista';
        ctx.toast('Docente registrado.');
        ctx.render();
      } catch (err) {
        ctx.toast(err.message);
      }
    });
    container.querySelector('#teacher-bulk-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const entries = container.querySelector('#tc-bulk').value
        .split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
        .map((line) => {
          const [fullName, email = '', specialty = 'General', maxStr = ''] = line.split(',').map((p) => p.trim());
          return { fullName, email, specialty, maxWeeklyPeriods: maxStr ? Number(maxStr) : null };
        })
        .filter((x) => x.fullName);
      if (!entries.length) return ctx.toast('Ingresa al menos un docente.');
      try {
        db.addTeachersBulkOrSingle(entries);
        teachersSubTab = 'lista';
        ctx.toast(`${entries.length} docente(s) cargados.`);
        ctx.render();
      } catch (err) {
        ctx.toast(err.message);
      }
    });
    container.querySelectorAll('[data-teacher-prefs]').forEach((b) =>
      b.addEventListener('click', () => {
        const tc = teachers.find((x) => x.id === b.dataset.teacherPrefs);
        if (tc) openTeacherPrefsModal(ctx, tc);
      })
    );
    container.querySelectorAll('[data-del-teacher]').forEach((b) =>
      b.addEventListener('click', () => {
        const tc = teachers.find((x) => x.id === b.dataset.delTeacher);
        if (!tc) return;
        const load = db.getTeacherWeeklyPeriods(tc.id);
        ctx.confirmHold({
          title: `Eliminar docente "${tc.fullName}"`,
          message: load > 0
            ? `Se eliminará a ${tc.fullName} junto con sus ${load} período(s) asignados en el horario y su carga académica.`
            : `Se eliminará a ${tc.fullName} de la lista de docentes.`,
          holdLabel: 'Sostener para eliminar docente',
          onConfirm: () => {
            db.deleteTeacher(tc.id);
            ctx.toast(`Docente ${tc.fullName} eliminado.`);
            ctx.render();
          }
        });
      })
    );

    // Espacios Especiales
    container.querySelector('#special-space-form').addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const checked = Array.from(container.querySelectorAll('input[name="sp-subjects"]:checked')).map((i) => i.value);
        db.addSpecialSpace({
          name: container.querySelector('#sp-name').value,
          capacity: container.querySelector('#sp-cap').value,
          subjectNames: checked
        });
        ctx.toast('Espacio especial agregado.');
        ctx.render();
      } catch (err) {
        ctx.toast(err.message);
      }
    });
    container.querySelectorAll('[data-del-special-space]').forEach((b) =>
      b.addEventListener('click', () => {
        const sp = specialSpaces.find((x) => x.id === b.dataset.delSpecialSpace);
        if (!sp) return;
        ctx.confirmHold({
          title: `Quitar espacio "${sp.name}"`,
          message: `Se eliminará el espacio especial "${sp.name}" y dejará de validar choques para sus materias vinculadas.`,
          holdLabel: 'Sostener para quitar',
          onConfirm: () => {
            db.deleteSpecialSpace(sp.id);
            ctx.toast(`Espacio "${sp.name}" eliminado.`);
            ctx.render();
          }
        });
      })
    );

    // Carga Académica y Generador Automático (limita materias al grado elegido + agrupado ★ docente)
    const curForm = container.querySelector('#curriculum-form');
    if (curForm) {
      const curPairSel = container.querySelector('#cur-pair');
      const curSubSel = container.querySelector('#cur-subject');
      const curTchSel = container.querySelector('#cur-teacher');

      function getSelectedCurGrade() {
        return (curPairSel.value || '').split('|||')[0] || '';
      }

      function renderCurSubjectOptions(teacherId = '', keepSelected = '') {
        const grade = getSelectedCurGrade();
        const gradeSubs = db.getSubjectsForGrade(grade).matched;
        const allowedNames = new Set(gradeSubs.map((s) => s.name.toLowerCase()));

        if (teacherId) {
          const { assigned, teacher } = db.getSubjectsForTeacher(teacherId);
          const assignedInGrade = assigned.filter((s) => allowedNames.has(s.name.toLowerCase()));
          const restInGrade = gradeSubs.filter((s) => !assignedInGrade.some((a) => a.name === s.name));
          if (assignedInGrade.length > 0) {
            curSubSel.innerHTML = `<option value="">Selecciona materia…</option>` +
              `<optgroup label="★ Materias de ${esc(teacher ? teacher.fullName : 'docente')} en ${esc(grade)}">${assignedInGrade.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('')}</optgroup>` +
              (restInGrade.length ? `<optgroup label="Otras materias de ${esc(grade)}">${restInGrade.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('')}</optgroup>` : '');
          } else {
            curSubSel.innerHTML = `<option value="">Selecciona materia de ${esc(grade)}…</option>` +
              gradeSubs.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('');
          }
        } else {
          curSubSel.innerHTML = `<option value="">Selecciona materia de ${esc(grade)}…</option>` +
            gradeSubs.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('');
        }

        if (keepSelected && allowedNames.has(keepSelected.toLowerCase())) {
          curSubSel.value = keepSelected;
        } else {
          curSubSel.value = '';
        }
      }

      function syncCurFromSubject() {
        const sub = curSubSel.value;
        const subObj = db.getSubjectObj(sub);
        const curPerInput = container.querySelector('#cur-periods');
        if (curPerInput && subObj && subObj.weeklyPeriods) {
          curPerInput.value = String(subObj.weeklyPeriods);
        }
        const prevT = curTchSel.value;
        const { explicit } = db.getTeachersForSubject(sub);
        let nextT = prevT;
        if (explicit.length === 1) {
          nextT = explicit[0].id;
        } else if (prevT) {
          const prevObj = teachers.find((x) => x.id === prevT);
          if (prevObj && (prevObj.subjects || []).length > 0 && !explicit.some((x) => x.id === prevT)) {
            nextT = '';
          }
        }
        curTchSel.innerHTML = `<option value="">Selecciona docente…</option>${buildTeacherOptionsHtml(db, sub, nextT)}`;
        curTchSel.value = nextT;
      }

      function syncCurFromTeacher() {
        const tid = curTchSel.value;
        const prevS = curSubSel.value;
        const grade = getSelectedCurGrade();
        const gradeSubs = db.getSubjectsForGrade(grade).matched;
        const { assigned } = db.getSubjectsForTeacher(tid);
        const assignedInGrade = assigned.filter((a) => gradeSubs.some((g) => g.name.toLowerCase() === a.name.toLowerCase()));
        let nextS = prevS;
        if (assignedInGrade.length === 1) {
          nextS = assignedInGrade[0].name;
        } else if (assignedInGrade.length > 0 && prevS && !assignedInGrade.some((s) => s.name === prevS)) {
          nextS = '';
        }
        renderCurSubjectOptions(tid, nextS);
      }

      curPairSel.addEventListener('change', () => {
        renderCurSubjectOptions(curTchSel.value, curSubSel.value);
        syncCurFromSubject();
      });
      curSubSel.addEventListener('change', syncCurFromSubject);
      curTchSel.addEventListener('change', syncCurFromTeacher);

      // Aplicar filtro inicial según el grado seleccionado por defecto
      renderCurSubjectOptions('', '');

      curForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const [g, s] = container.querySelector('#cur-pair').value.split('|||');
        const subjectVal = container.querySelector('#cur-subject').value;
        const teacherIdVal = container.querySelector('#cur-teacher').value;
        const periodsVal = Number(container.querySelector('#cur-periods').value) || 1;
        const preferDoubleVal = container.querySelector('#cur-double').checked;

        if (!g || !s || !subjectVal || !teacherIdVal) {
          return ctx.toast('Completa grado/sección, materia y docente.');
        }

        const commitSave = () => {
          try {
            const saved = db.upsertCurriculumItem({
              grade: g,
              section: s,
              subject: subjectVal,
              teacherId: teacherIdVal,
              periodsPerWeek: periodsVal,
              preferDouble: preferDoubleVal
            });
            ctx.toast(
              saved.length > 1
                ? `⚡ Carga aplicada automáticamente a las ${saved.length} secciones de ${g}.`
                : 'Carga académica guardada.'
            );
            ctx.render();
          } catch (err) {
            ctx.toast(err.message);
          }
        };

        const tc = teachers.find((x) => x.id === teacherIdVal);
        const targetSecs = s === '__ALL_GRADE__'
          ? sections.filter((p) => p.grade === g).map((p) => p.section)
          : [s];
        const targetSecSet = new Set(targetSecs);
        const isSameTarget = (item) =>
          item.grade === g && targetSecSet.has(item.section) && item.subject.toLowerCase() === subjectVal.toLowerCase();

        // Contar ÚNICAMENTE períodos del docente en OTRAS clases/secciones (sin sumar lo que se está reemplazando)
        const otherCurMap = new Map();
        for (const c of (state.curriculum || [])) {
          if (c.teacherId !== teacherIdVal || isSameTarget(c)) continue;
          otherCurMap.set(`${c.grade}|||${c.section}|||${c.subject.toLowerCase()}`, Number(c.periodsPerWeek) || 0);
        }
        const otherSchedMap = new Map();
        for (const sc of state.schedules) {
          if (sc.isFree || sc.teacherId !== teacherIdVal || isSameTarget(sc)) continue;
          const k = `${sc.grade}|||${sc.section}|||${sc.subject.toLowerCase()}`;
          otherSchedMap.set(k, (otherSchedMap.get(k) || 0) + db.getPeriodUnits(sc.startTime, sc.endTime));
        }
        for (const [k, units] of otherSchedMap.entries()) {
          otherCurMap.set(k, Math.max(otherCurMap.get(k) || 0, units));
        }
        const otherLoad = Array.from(otherCurMap.values()).reduce((a, b) => a + b, 0);
        const addingPeriods = periodsVal * targetSecs.length;
        const projected = otherLoad + addingPeriods;

        const subObj = db.getSubjectObj(subjectVal);
        const maybeOfferSaveRule = (afterDone) => {
          if (subObj && !subObj.weeklyPeriods) {
            ctx.openModal(`
              <h3 style="margin-top:0;">📘 Guardar períodos semanales en "${esc(subObj.name)}"</h3>
              <p style="font-size:0.88rem;color:var(--text-muted);line-height:1.45;">
                <strong>${esc(subObj.name)}</strong> todavía no tiene registrados sus períodos por semana en el catálogo de materias.
              </p>
              <p style="font-size:0.86rem;color:var(--text-muted);">
                ¿Deseas guardar <strong>${periodsVal} período(s) por semana</strong> (por sección) en esta materia para usarla como referencia en <strong>${esc(g)}</strong>?
              </p>
              <div style="display:flex;justify-content:flex-end;gap:0.5rem;flex-wrap:wrap;margin-top:0.9rem;">
                <button type="button" id="cur-rule-only-load" class="btn">Solo para esta carga</button>
                <button type="button" id="cur-rule-save-both" class="btn btn-primary">Sí, guardar ${periodsVal} p/s en la materia</button>
              </div>
            `, (modal) => {
              modal.querySelector('#cur-rule-only-load').addEventListener('click', () => {
                ctx.closeModal();
                afterDone();
              });
              modal.querySelector('#cur-rule-save-both').addEventListener('click', () => {
                db.setSubjectWeeklyRule(subObj.id, { weeklyPeriods: periodsVal, agreementRef: '' });
                ctx.closeModal();
                afterDone();
              });
            });
            return;
          }
          afterDone();
        };

        // Solo pedir confirmación si realmente supera el tope semanal configurado del docente
        if (tc && tc.maxWeeklyPeriods && projected > Number(tc.maxWeeklyPeriods)) {
          ctx.openModal(`
            <h3 style="margin-top:0;color:var(--warning);">⚠️ Supera el tope semanal del docente</h3>
            <p style="font-size:0.88rem;color:var(--text-muted);line-height:1.45;">
              <strong>${esc(tc.fullName)}</strong> tiene <strong>${otherLoad} período(s)</strong> en otras clases y estás asignando <strong>${addingPeriods} período(s)</strong> de <em>${esc(subjectVal)}</em> (${targetSecs.length} secc.).
            </p>
            <p style="font-size:0.86rem;color:var(--danger);font-weight:700;">
              Total resultante: ${projected} / ${tc.maxWeeklyPeriods} períodos por semana.
            </p>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;margin-top:0.9rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="button" id="confirm-cur-add" class="btn btn-primary">Guardar de todas formas</button>
            </div>
          `, (modal) => {
            modal.querySelector('#confirm-cur-add').addEventListener('click', () => {
              ctx.closeModal();
              maybeOfferSaveRule(commitSave);
            });
          });
          return;
        }

        maybeOfferSaveRule(commitSave);
      });
    }
    container.querySelectorAll('[data-del-cur]').forEach((b) =>
      b.addEventListener('click', () => { db.deleteCurriculumItem(b.dataset.delCur); ctx.render(); })
    );
    const runAuto = (clearExisting) => {
      try {
        const preferDouble = true;
        const maxClassEndTime = container.querySelector('#auto-max-end')?.value || '';
        const built = global.GoClassGenerator.buildDemandsFromCatalog(db, { preferDouble });
        const curTeacherIds = new Set((db.state.curriculum || []).map((c) => c.teacherId).filter(Boolean));
        const schedTeacherIdsPre = new Set((db.state.schedules || []).filter((sc) => !sc.isFree && sc.teacherId).map((sc) => sc.teacherId));
        const teachersNoSubs = (db.state.teachers || []).filter((tc) => {
          const hasSubs = Array.isArray(tc.subjects) && tc.subjects.some(Boolean);
          return !hasSubs && !curTeacherIds.has(tc.id) && !schedTeacherIdsPre.has(tc.id);
        });
        if (teachersNoSubs.length > 0 || (built.warnings && built.warnings.length > 0)) {
          const parts = [];
          if (teachersNoSubs.length > 0) {
            parts.push(`Docentes sin materias (quedarán sin horario): ${teachersNoSubs.map((tc) => tc.fullName).join(', ')}`);
          }
          if (built.warnings && built.warnings.length > 0) {
            const wSample = built.warnings.slice(0, 5).join('\n• ');
            parts.push(`Avisos de configuración (${built.warnings.length}):\n• ${wSample}${built.warnings.length > 5 ? `\n…y ${built.warnings.length - 5} más` : ''}`);
          }
          if (!confirm(`⚠️ Se detectaron detalles antes de generar:\n\n${parts.join('\n\n')}\n\n¿Deseas continuar de todos modos?`)) {
            return;
          }
        }
        const maxEndMin = maxClassEndTime ? t.parseHHMM(maxClassEndTime) : null;
        const weeklyCap = slots.filter((sl) => !sl.isRecess && (maxEndMin === null || sl.endMin <= maxEndMin)).length * activeDays.length;
        const perSecMap = new Map();
        for (const c of built.combined) {
          const k = `${c.grade} · ${c.section}`;
          perSecMap.set(k, (perSecMap.get(k) || 0) + (Number(c.periodsPerWeek) || 0));
        }
        const overloaded = Array.from(perSecMap.entries()).filter(([, tot]) => tot > weeklyCap);
        if (overloaded.length > 0) {
          const detail = overloaded.map(([k, tot]) => `${k} (${tot}/${weeklyCap})`).join(', ');
          if (!confirm(`⚠️ Algunas secciones superan los ${weeklyCap} períodos semanales disponibles hasta ${maxClassEndTime || settings.schoolEndTime}:\n${detail}\n\nLos períodos sobrantes quedarán sin ubicar. ¿Deseas continuar?`)) {
            return;
          }
        }
        const res = global.GoClassGenerator.generateAutoSchedule(db, { clearExisting, preferDouble, useCatalogDirect: true, maxClassEndTime });
        if (!Array.isArray(res.unplaced)) res.unplaced = [];
        const assignedAfterIds = new Set((db.state.schedules || []).filter((sc) => !sc.isFree && sc.teacherId).map((sc) => sc.teacherId));
        for (const tc of (db.state.teachers || [])) {
          if (!assignedAfterIds.has(tc.id)) {
            const hasSubs = Array.isArray(tc.subjects) && tc.subjects.some(Boolean);
            res.unplaced.push(
              hasSubs
                ? `Docente sin horario: ${tc.fullName} (sus materias ya están cubiertas; asigna en Horario Manual o usa Regenerar desde cero)`
                : `Docente sin horario: ${tc.fullName} (sin materias asignadas — agrégalas en Configuración → Docentes)`
            );
          }
        }
        lastGenReport = res;
        ctx.render();
        ctx.toast(
          res.unplaced.length
            ? `✨ ${res.placedPeriods} períodos colocados. Revisa ${res.unplaced.length} aviso(s) en el reporte.`
            : `✨ ¡Listo! ${res.placedPeriods} períodos distribuidos respetando todas las reglas.`
        );
      } catch (err) {
        ctx.toast(err.message);
      }
    };
    const dpd = container.querySelector('#double-picker-details');
    if (dpd) {
      dpd.addEventListener('toggle', () => {
        doublePickerOpen = dpd.open;
      });
    }
    container.querySelectorAll('[data-sub-allow-double]').forEach((cb) => {
      cb.addEventListener('change', () => {
        doublePickerOpen = true;
        db.setSubjectAllowDouble(cb.dataset.subAllowDouble, cb.checked);
        ctx.render();
      });
    });
    const doubleAllOn = container.querySelector('#double-all-on');
    if (doubleAllOn) {
      doubleAllOn.addEventListener('click', () => {
        doublePickerOpen = true;
        subjects.forEach((s) => db.setSubjectAllowDouble(s.id, true));
        ctx.render();
      });
    }
    const doubleAllOff = container.querySelector('#double-all-off');
    if (doubleAllOff) {
      doubleAllOff.addEventListener('click', () => {
        doublePickerOpen = true;
        subjects.forEach((s) => db.setSubjectAllowDouble(s.id, false));
        ctx.render();
      });
    }
    const autoFillBtn = container.querySelector('#run-auto-fill');
    if (autoFillBtn) {
      autoFillBtn.addEventListener('click', () => {
        const busyTeachers = teachers
          .map((tc) => ({ tc, load: db.getTeacherWeeklyPeriods(tc.id) }))
          .filter((x) => x.load > 0);
        if (busyTeachers.length > 0) {
          ctx.openModal(`
            <h3 style="margin-top:0;">ℹ️ Períodos ya asignados detectados</h3>
            <p style="font-size:0.86rem;color:var(--text-muted);">Los siguientes docentes ya tienen períodos en el horario actual. El generador los respetará y solo completará los faltantes:</p>
            <div style="display:flex;flex-direction:column;gap:0.35rem;max-height:180px;overflow-y:auto;margin-bottom:0.9rem;">
              ${busyTeachers.map(({ tc, load }) => `<div class="student-row" style="padding:0.45rem 0.65rem;">
                <strong>${esc(tc.fullName)}</strong>
                <span class="badge badge-primary">${load}${tc.maxWeeklyPeriods ? ` / ${tc.maxWeeklyPeriods}` : ''} per. ya asignados</span>
              </div>`).join('')}
            </div>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" class="btn" data-close-modal>Cancelar</button>
              <button type="button" id="confirm-auto-fill" class="btn btn-primary">Sí, completar horario</button>
            </div>
          `, (modal) => {
            modal.querySelector('#confirm-auto-fill').addEventListener('click', () => {
              ctx.closeModal();
              runAuto(false);
            });
          });
        } else {
          runAuto(false);
        }
      });
    }
    const autoResetBtn = container.querySelector('#run-auto-reset');
    if (autoResetBtn) {
      autoResetBtn.addEventListener('click', () => {
        ctx.confirmHold({
          title: 'Regenerar toda la semana desde cero',
          message: 'Se borrarán todos los bloques actuales del horario y se volverán a distribuir automáticamente desde la Carga Académica.',
          holdLabel: 'Sostener para regenerar todo',
          holdMs: 1600,
          onConfirm: () => runAuto(true)
        });
      });
    }

    // Salones / Unidades
    container.querySelectorAll('[data-rooms-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        roomsSubTab = b.dataset.roomsTab;
        ctx.render();
      })
    );
    container.querySelectorAll('[data-unit-btn]').forEach((b) =>
      b.addEventListener('click', () => { db.setActiveUnit(Number(b.dataset.unitBtn)); ctx.render(); })
    );
    const rotBtn = container.querySelector('#rotate-rooms-btn');
    if (rotBtn) {
      rotBtn.addEventListener('click', () => {
        const res = db.rotateSectionRoomsToNextUnit();
        ctx.render();
        ctx.toast(res.rotatedCount > 0
          ? `🔄 ${db.getUnitLabel(res.nextUnit)}: ${res.rotatedCount} secciones rotaron de salón.`
          : `Avanzado a ${db.getUnitLabel(res.nextUnit)}.`);
      });
    }
    container.querySelector('#rooms-add-form').addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const added = db.addRooms(container.querySelector('#rooms-input').value);
        ctx.toast(`${added.length} salón(es) agregado(s).`);
        ctx.render();
      } catch (err) {
        ctx.toast(err.message);
      }
    });
    container.querySelectorAll('[data-del-room]').forEach((b) =>
      b.addEventListener('click', () => { db.deleteRoom(b.dataset.delRoom); ctx.render(); })
    );
    container.querySelectorAll('.section-room-select').forEach((sel) =>
      sel.addEventListener('change', () => {
        db.setSectionRoom(sel.dataset.pairGrade, sel.dataset.pairSection, sel.value, activeUnit);
        ctx.render();
      })
    );

    // Jornada
    container.querySelectorAll('[data-days-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetMap = {
          'lun-vie': ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'],
          'sabado': ['sabado'],
          'finde': ['sabado', 'domingo']
        };
        const set = new Set(presetMap[btn.dataset.daysPreset] || []);
        container.querySelectorAll('input[name="dir-school-days"]').forEach((cb) => {
          cb.checked = set.has(cb.value);
        });
      });
    });
    container.querySelector('#dir-est-hours-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const start = container.querySelector('#dir-est-start').value;
      const end = container.querySelector('#dir-est-end').value;
      const pickedDays = Array.from(container.querySelectorAll('input[name="dir-school-days"]:checked')).map((i) => i.value);
      if (pickedDays.length === 0) {
        return ctx.toast('Marca al menos un día de funcionamiento.');
      }
      if ((t.parseHHMM(end) || 0) <= (t.parseHHMM(start) || 0)) {
        return ctx.toast('La hora de cierre debe ser mayor a la de apertura.');
      }
      try {
        db.updateSettings({
          educationLevel: container.querySelector('#dir-edu-level')?.value || 'medio',
          schoolDays: pickedDays,
          schoolStartTime: start,
          schoolEndTime: end,
          defaultPeriodMinutes: Math.max(15, Number(container.querySelector('#dir-est-step').value) || 30),
          recessStartTime: container.querySelector('#dir-rec-start').value,
          recessEndTime: container.querySelector('#dir-rec-end').value
        });
        ctx.toast('Jornada y días de funcionamiento actualizados.');
        ctx.render();
      } catch (err) {
        ctx.toast(err.message);
      }
    });

    // Días
    container.querySelectorAll('[data-builder-day]').forEach((b) =>
      b.addEventListener('click', () => { builderDay = b.dataset.builderDay; ctx.render(); })
    );

    const printBtn = container.querySelector('#print-day-btn');
    if (printBtn) printBtn.addEventListener('click', () => P.printDayGeneral(db, builderDay));

    const copyBtn = container.querySelector('#copy-day-btn');
    if (copyBtn) copyBtn.addEventListener('click', () => openCopyDayModal(ctx));

    // Pincel
    const brushSubject = container.querySelector('#brush-subject');
    const brushTeacher = container.querySelector('#brush-teacher');
    if (brushSubject) {
      brushSubject.addEventListener('change', () => {
        brush.subject = brushSubject.value;
        if (!brush.subject || brush.subject === '__LIBRE__') {
          brush.teacherId = '';
        } else {
          const { explicit } = db.getTeachersForSubject(brush.subject);
          if (explicit.length === 1) {
            brush.teacherId = explicit[0].id;
          } else if (brush.teacherId) {
            const curT = teachers.find((x) => x.id === brush.teacherId);
            if (curT && (curT.subjects || []).length > 0 && !explicit.some((x) => x.id === brush.teacherId)) {
              brush.teacherId = '';
            }
          }
        }
        ctx.render();
      });
    }
    if (brushTeacher) {
      brushTeacher.addEventListener('change', () => {
        brush.teacherId = brushTeacher.value;
        if (brush.teacherId) {
          const { assigned } = db.getSubjectsForTeacher(brush.teacherId);
          if (assigned.length === 1) {
            brush.subject = assigned[0].name;
          } else if (assigned.length > 0 && brush.subject && brush.subject !== '__LIBRE__' && !assigned.some((s) => s.name === brush.subject)) {
            brush.subject = '';
          }
        }
        ctx.render();
      });
    }
    const brushClear = container.querySelector('#brush-clear');
    if (brushClear) brushClear.addEventListener('click', () => { brush = { subject: '', teacherId: '' }; ctx.render(); });

    // Celdas vacías
    container.querySelectorAll('[data-cell-slot]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const slot = slots[Number(btn.dataset.cellSlot)];
        const [grade, section] = btn.dataset.cellPair.split('|||');
        if (isBrushActive()) {
          try {
            const result = assignOne(db, { grade, section, dayOfWeek: builderDay, startTime: slot.startTime, endTime: slot.endTime, subject: brush.subject, teacherId: brush.teacherId });
            if (result.mergedDouble) ctx.toast(`⚡ Período doble: ${result.item.startTime}–${result.item.endTime}`);
          } catch (err) {
            ctx.toast(err.message);
          }
          ctx.render();
        } else {
          openAssignModal(ctx, { grade, section, slot });
        }
      })
    );

    // Bloques existentes
    container.querySelectorAll('[data-block-id]').forEach((el) =>
      el.addEventListener('click', () => {
        const sc = state.schedules.find((x) => x.id === el.dataset.blockId);
        if (sc) openBlockModal(ctx, sc);
      })
    );
  }

  function assignOne(db, { grade, section, dayOfWeek, startTime, endTime, subject, teacherId }) {
    const isLibre = subject === '__LIBRE__';
    return db.assignSchedule({
      teacherId: isLibre ? '' : teacherId,
      subject: isLibre ? 'Libre' : subject,
      grade,
      section,
      dayOfWeek,
      startTime,
      endTime,
      isFree: isLibre
    });
  }

  function openAssignModal(ctx, { grade, section, slot }) {
    const db = global.GoClassDB;
    const t = global.GoClassTime;
    const { subjects = [], teachers } = db.state;
    const room = db.getSectionRoom(grade, section);

    const formatAssignSubOpt = (s, selSub) => {
      const spConflict = db.getSpecialSpaceConflict({ subjectName: s.name, dayOfWeek: builderDay, startTime: slot.startTime, endTime: slot.endTime, ignoreGrade: grade, ignoreSection: section });
      const sp = db.getSpecialSpaceForSubject(s.name);
      const curUnits = db.getSectionSubjectWeeklyUnits(grade, section, s.name);
      const limitTag = s.weeklyPeriods
        ? (curUnits < s.weeklyPeriods ? ` (faltan ${s.weeklyPeriods - curUnits} · ${curUnits}/${s.weeklyPeriods})` : ` (${curUnits}/${s.weeklyPeriods} ✓)`)
        : '';
      return `<option value="${esc(s.name)}" ${selSub === s.name && !spConflict ? 'selected' : ''} ${spConflict ? 'disabled' : ''}>${esc(s.name)}${limitTag}${sp ? ` [${esc(sp.name)}]` : ''}${spConflict ? ` — ocupado por ${esc(spConflict.overlapping[0].grade)} ${esc(spConflict.overlapping[0].section)}` : ''}</option>`;
    };

    const buildAssignSubjectOptionsHtml = (selSub = '', filterTeacherId = '') => {
      const { matched, others, isFiltered } = db.getSubjectsForGrade(grade);
      const gradePool = (isFiltered && matched.length > 0) ? matched : subjects;
      const otherPool = (isFiltered && matched.length > 0) ? others : [];
      const teacherAssignedSet = filterTeacherId
        ? new Set(db.getSubjectsForTeacher(filterTeacherId).assigned.map((s) => s.name.toLowerCase()))
        : null;
      const sortByPendingAndTeacher = (arr) => arr.slice().sort((a, b) => {
        if (teacherAssignedSet) {
          const aT = teacherAssignedSet.has(a.name.toLowerCase()) ? 0 : 1;
          const bT = teacherAssignedSet.has(b.name.toLowerCase()) ? 0 : 1;
          if (aT !== bT) return aT - bT;
        }
        return String(a.name).localeCompare(String(b.name), 'es');
      });
      const pending = sortByPendingAndTeacher(gradePool.filter((s) => s.weeklyPeriods && db.getSectionSubjectWeeklyUnits(grade, section, s.name) < s.weeklyPeriods));
      const complete = sortByPendingAndTeacher(gradePool.filter((s) => !s.weeklyPeriods || db.getSectionSubjectWeeklyUnits(grade, section, s.name) >= s.weeklyPeriods));
      let html = '';
      if (pending.length) html += `<optgroup label="⏳ Pendientes en ${esc(grade)} · ${esc(section)}">${pending.map((s) => formatAssignSubOpt(s, selSub)).join('')}</optgroup>`;
      if (complete.length) html += `<optgroup label="✓ Completas en ${esc(grade)} · ${esc(section)}">${complete.map((s) => formatAssignSubOpt(s, selSub)).join('')}</optgroup>`;
      if (otherPool.length) html += `<optgroup label="Otras materias">${sortByPendingAndTeacher(otherPool).map((s) => formatAssignSubOpt(s, selSub)).join('')}</optgroup>`;
      return html;
    };

    const formatAssignTeacherOpt = (tc, selId) => {
      const conflict = db.getTeacherConflict({ teacherId: tc.id, dayOfWeek: builderDay, startTime: slot.startTime, endTime: slot.endTime, ignoreGrade: grade, ignoreSection: section });
      const load = db.getTeacherWeeklyPeriods(tc.id);
      const atCap = tc.maxWeeklyPeriods && load >= tc.maxWeeklyPeriods;
      const disabled = Boolean(conflict || atCap);
      const zeroTag = load === 0 ? ' · Pendiente sin horario' : '';
      return `<option value="${esc(tc.id)}" ${selId === tc.id && !disabled ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${esc(tc.fullName)} (${load}${tc.maxWeeklyPeriods ? `/${tc.maxWeeklyPeriods}` : ''})${zeroTag}${conflict ? ` — ocupado en ${esc(conflict.grade)} ${esc(conflict.section)}` : atCap ? ' — tope alcanzado' : ''}</option>`;
    };

    const buildAssignTeacherOptionsHtml = (subName = '', selId = '') => {
      const { explicit } = db.getTeachersForSubject(subName === '__LIBRE__' ? '' : subName);
      const explicitIds = new Set(explicit.map((x) => x.id));
      const suggested = [];
      const rest = [];
      for (const tc of teachers) {
        const load = db.getTeacherWeeklyPeriods(tc.id);
        if (load === 0 || explicitIds.has(tc.id)) suggested.push(tc);
        else rest.push(tc);
      }
      suggested.sort((a, b) => {
        const la = db.getTeacherWeeklyPeriods(a.id);
        const lb = db.getTeacherWeeklyPeriods(b.id);
        if ((la === 0) !== (lb === 0)) return la === 0 ? -1 : 1;
        const ea = explicitIds.has(a.id) ? 0 : 1;
        const eb = explicitIds.has(b.id) ? 0 : 1;
        if (ea !== eb) return ea - eb;
        return String(a.fullName).localeCompare(String(b.fullName), 'es');
      });
      let html = '';
      if (suggested.length) html += `<optgroup label="⏳ Pendientes / Sugeridos">${suggested.map((tc) => formatAssignTeacherOpt(tc, selId)).join('')}</optgroup>`;
      if (rest.length) html += `<optgroup label="Otros docentes">${rest.map((tc) => formatAssignTeacherOpt(tc, selId)).join('')}</optgroup>`;
      return html;
    };

    ctx.openModal(`
      <h3 style="margin-top:0;">Asignar período</h3>
      <div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.85rem;">
        ${gradePill(grade, section)}
        <span class="badge badge-neutral">${esc(t.getDayLabel(builderDay))} · ${esc(slot.startTime)}–${esc(slot.endTime)}</span>
        ${room ? `<span class="badge badge-neutral">📍 ${esc(room)}</span>` : ''}
      </div>
      <form id="assign-cell-form">
        <div class="field">
          <label for="ac-subject">Materia</label>
          <select id="ac-subject" class="select" required>
            <option value="">Selecciona materia…</option>
            <option value="__LIBRE__">🕊️ Libre (sin clase)</option>
            ${buildAssignSubjectOptionsHtml()}
          </select>
        </div>
        <div class="field">
          <label for="ac-teacher">Docente disponible</label>
          <select id="ac-teacher" class="select">
            <option value="">Selecciona docente…</option>
            ${buildAssignTeacherOptionsHtml()}
          </select>
        </div>
        <details style="margin-bottom:0.75rem;">
          <summary style="cursor:pointer;font-size:0.82rem;font-weight:700;color:var(--text-muted);">✎ Personalizar horas</summary>
          <div class="grid-2" style="margin-top:0.5rem;">
            <div class="field"><label for="ac-start">Inicio</label><input id="ac-start" type="time" class="input" value="${esc(slot.startTime)}" /></div>
            <div class="field"><label for="ac-end">Fin</label><input id="ac-end" type="time" class="input" value="${esc(slot.endTime)}" /></div>
          </div>
        </details>
        <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.86rem;margin-bottom:0.75rem;">
          <input type="checkbox" id="ac-repeat" /> Repetir esta clase de lunes a viernes a la misma hora
        </label>
        <div id="ac-warn-box" style="margin-bottom:0.75rem;"></div>
        <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
          <button type="button" class="btn" data-close-modal>Cancelar</button>
          <button type="submit" class="btn btn-primary">Asignar</button>
        </div>
      </form>
    `, (modal) => {
      const subSel = modal.querySelector('#ac-subject');
      const tchSel = modal.querySelector('#ac-teacher');
      const startIn = modal.querySelector('#ac-start');
      const endIn = modal.querySelector('#ac-end');
      const repeatChk = modal.querySelector('#ac-repeat');
      const warnBox = modal.querySelector('#ac-warn-box');

      function updateAssignWarnings() {
        const warns = [];
        const subName = subSel.value;
        const tid = tchSel.value;
        if (subName && subName !== '__LIBRE__') {
          const otherTeachers = Array.from(new Set(
            db.state.schedules
              .filter((x) => !x.isFree && x.grade === grade && x.section === section && String(x.subject || '').toLowerCase() === subName.toLowerCase() && x.teacherId && x.teacherId !== tid)
              .map((x) => teachers.find((y) => y.id === x.teacherId)?.fullName)
              .filter(Boolean)
          ));
          if (otherTeachers.length) {
            warns.push(`Ya hay otro docente en <strong>${esc(subName)}</strong> (${esc(grade)} ${esc(section)}): <strong>${esc(otherTeachers.join(', '))}</strong>.`);
          }
          const subObj = db.getSubjectObj(subName);
          if (subObj && subObj.weeklyPeriods) {
            const curUnits = db.getSectionSubjectWeeklyUnits(grade, section, subObj.name);
            const daysCount = repeatChk.checked ? t.getActiveSchoolDays(db.state.settings).length : 1;
            const adding = db.getPeriodUnits(startIn.value, endIn.value) * daysCount;
            if (curUnits + adding > subObj.weeklyPeriods) {
              warns.push(`Superará los <strong>${subObj.weeklyPeriods} per/sem</strong> de ${esc(subObj.name)} (lleva ${curUnits}, sumarías ${adding}).`);
            }
          }
        }
        warnBox.innerHTML = warns.length
          ? `<div class="alert-banner alert-warning" style="padding:0.55rem 0.75rem;font-size:0.78rem;flex-direction:column;gap:0.2rem;margin:0;">${warns.map((w) => `<span>⚠️ ${w}</span>`).join('')}</div>`
          : '';
      }

      function refreshModalTeachers() {
        const val = subSel.value;
        if (val === '__LIBRE__') {
          tchSel.disabled = true;
          tchSel.value = '';
          updateAssignWarnings();
          return;
        }
        tchSel.disabled = false;
        const prevT = tchSel.value;
        const { explicit } = db.getTeachersForSubject(val);
        let nextT = prevT;
        if (explicit.length === 1) {
          const only = explicit[0];
          const conflict = db.getTeacherConflict({ teacherId: only.id, dayOfWeek: builderDay, startTime: slot.startTime, endTime: slot.endTime, ignoreGrade: grade, ignoreSection: section });
          const atCap = only.maxWeeklyPeriods && db.getTeacherWeeklyPeriods(only.id) >= only.maxWeeklyPeriods;
          nextT = (!conflict && !atCap) ? only.id : '';
        } else if (prevT) {
          const prevObj = teachers.find((x) => x.id === prevT);
          if (prevObj && (prevObj.subjects || []).length > 0 && !explicit.some((x) => x.id === prevT)) {
            nextT = '';
          }
        }
        tchSel.innerHTML = `<option value="">Selecciona docente…</option>${buildAssignTeacherOptionsHtml(val, nextT)}`;
        tchSel.value = nextT;
        updateAssignWarnings();
      }

      function refreshModalSubjects() {
        const tid = tchSel.value;
        const prevSub = subSel.value;
        const { assigned } = db.getSubjectsForTeacher(tid);
        let nextSub = prevSub;
        if (assigned.length === 1) {
          nextSub = assigned[0].name;
        } else if (assigned.length > 0 && prevSub && prevSub !== '__LIBRE__' && !assigned.some((s) => s.name === prevSub)) {
          nextSub = '';
        }
        subSel.innerHTML = `<option value="">Selecciona materia…</option><option value="__LIBRE__" ${nextSub === '__LIBRE__' ? 'selected' : ''}>🕊️ Libre (sin clase)</option>${buildAssignSubjectOptionsHtml(nextSub, tid)}`;
        subSel.value = nextSub;
        updateAssignWarnings();
      }

      subSel.addEventListener('change', refreshModalTeachers);
      tchSel.addEventListener('change', refreshModalSubjects);
      startIn.addEventListener('change', updateAssignWarnings);
      endIn.addEventListener('change', updateAssignWarnings);
      repeatChk.addEventListener('change', updateAssignWarnings);
      updateAssignWarnings();
      modal.querySelector('#assign-cell-form').addEventListener('submit', (e) => {
        e.preventDefault();
        if (subSel.value !== '__LIBRE__' && !tchSel.value) {
          ctx.toast('Selecciona un docente o elige Libre.');
          return;
        }
        const subObj = subSel.value !== '__LIBRE__' ? db.getSubjectObj(subSel.value) : null;
        const days = modal.querySelector('#ac-repeat').checked
          ? t.getActiveSchoolDays(db.state.settings).map((d) => d.key)
          : [builderDay];
        if (subObj && subObj.weeklyPeriods) {
          const curUnits = db.getSectionSubjectWeeklyUnits(grade, section, subObj.name);
          const adding = db.getPeriodUnits(modal.querySelector('#ac-start').value, modal.querySelector('#ac-end').value) * days.length;
          if (curUnits + adding > subObj.weeklyPeriods) {
            const note = (db.state.settings.educationLevel || 'medio') === 'medio' ? ' (sugerido según Acuerdo Ministerial)' : ' (sugerido)';
            if (!confirm(`${subObj.name} tiene ${subObj.weeklyPeriods} períodos/sem${note} y ya lleva ${curUnits}. ¿Deseas asignar ${adding} adicional(es)?`)) {
              return;
            }
          }
        }
        let ok = 0;
        const errors = [];
        for (const day of days) {
          try {
            assignOne(db, {
              grade,
              section,
              dayOfWeek: day,
              startTime: modal.querySelector('#ac-start').value,
              endTime: modal.querySelector('#ac-end').value,
              subject: subSel.value,
              teacherId: tchSel.value
            });
            ok++;
          } catch (err) {
            errors.push(`${t.getDayLabel(day)}: ${err.message}`);
          }
        }
        ctx.closeModal();
        ctx.render();
        if (errors.length && ok === 0) ctx.toast(errors[0]);
        else if (errors.length) ctx.toast(`Asignado en ${ok} día(s). Omitido: ${errors[0]}`);
        else ctx.toast(days.length > 1 ? `Asignado de lunes a viernes.` : 'Período asignado.');
      });
    });
  }

  function openBlockModal(ctx, sc) {
    const db = global.GoClassDB;
    const t = global.GoClassTime;
    const teachers = db.state.teachers || [];
    const tc = teachers.find((x) => x.id === sc.teacherId);
    const settings = db.state.settings;
    const scDay = sc.dayOfWeek || 'lunes';

    const buildEditTeacherOptions = (startVal, endVal, selTid) => {
      const { explicit } = db.getTeachersForSubject(sc.subject || '');
      const explicitIds = new Set(explicit.map((x) => x.id));
      const suggested = [];
      const rest = [];
      for (const item of teachers) {
        const load = db.getTeacherWeeklyPeriods(item.id);
        if (item.id === sc.teacherId || load === 0 || explicitIds.has(item.id)) suggested.push(item);
        else rest.push(item);
      }
      suggested.sort((a, b) => {
        const la = db.getTeacherWeeklyPeriods(a.id);
        const lb = db.getTeacherWeeklyPeriods(b.id);
        if ((la === 0) !== (lb === 0)) return la === 0 ? -1 : 1;
        if ((a.id === selTid) !== (b.id === selTid)) return a.id === selTid ? -1 : 1;
        return String(a.fullName).localeCompare(String(b.fullName), 'es');
      });
      const renderOpt = (item) => {
        const load = db.getTeacherWeeklyPeriods(item.id);
        const conflict = db.state.schedules.find((other) => {
          if (other.id === sc.id || other.isFree || other.teacherId !== item.id) return false;
          if ((other.dayOfWeek || 'lunes') !== scDay) return false;
          if (other.grade === sc.grade && other.section === sc.section) return false;
          const s1 = t.parseHHMM(startVal) ?? 0;
          const e1 = t.parseHHMM(endVal) ?? 0;
          const s2 = t.parseHHMM(other.startTime) ?? 0;
          const e2 = t.parseHHMM(other.endTime) ?? 0;
          return s1 < e2 && e1 > s2;
        });
        const zeroTag = load === 0 ? ' · Pendiente' : '';
        const confTag = conflict ? ` — ocupado en ${esc(conflict.grade)} ${esc(conflict.section)}` : '';
        return `<option value="${esc(item.id)}" ${item.id === selTid ? 'selected' : ''}>${esc(item.fullName)} (${load}${item.maxWeeklyPeriods ? `/${item.maxWeeklyPeriods}` : ''})${zeroTag}${confTag}</option>`;
      };
      let html = '';
      if (suggested.length) html += `<optgroup label="⏳ Pendientes / Sugeridos para ${esc(sc.subject)}">${suggested.map(renderOpt).join('')}</optgroup>`;
      if (rest.length) html += `<optgroup label="Otros docentes">${rest.map(renderOpt).join('')}</optgroup>`;
      return html;
    };

    ctx.openModal(`
      <h3 style="margin-top:0;">${sc.isFree ? '🕊️ Período Libre' : esc(sc.subject)}</h3>
      <div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.85rem;">
        ${gradePill(sc.grade, sc.section)}
        <span class="badge badge-neutral">${esc(t.getDayLabel(scDay))}</span>
        ${tc ? `<span class="badge badge-neutral">👩‍🏫 ${esc(tc.fullName)}</span>` : ''}
        ${sc.isDoublePeriod ? '<span class="badge badge-warning">⚡ Período Doble</span>' : ''}
      </div>
      <form id="block-edit-form">
        ${!sc.isFree ? `
          <div class="field">
            <label for="be-teacher">Docente asignado</label>
            <select id="be-teacher" class="select" required>
              ${buildEditTeacherOptions(sc.startTime, sc.endTime, sc.teacherId)}
            </select>
          </div>
        ` : ''}
        <div class="grid-2">
          <div class="field"><label>Hora inicio</label><input id="be-start" type="time" class="input" value="${esc(sc.startTime)}" min="${esc(settings.schoolStartTime)}" max="${esc(settings.schoolEndTime)}" required /></div>
          <div class="field"><label>Hora fin</label><input id="be-end" type="time" class="input" value="${esc(sc.endTime)}" min="${esc(settings.schoolStartTime)}" max="${esc(settings.schoolEndTime)}" required /></div>
        </div>
        <div id="be-warn-box" style="margin-bottom:0.75rem;"></div>
        <div style="display:flex;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;">
          <button type="button" id="be-delete" class="btn btn-danger">Quitar del horario</button>
          <div style="display:flex;gap:0.5rem;">
            <button type="button" class="btn" data-close-modal>Cancelar</button>
            <button type="submit" class="btn btn-primary">Guardar cambios</button>
          </div>
        </div>
      </form>
    `, (modal) => {
      const teacherSel = modal.querySelector('#be-teacher');
      const startEl = modal.querySelector('#be-start');
      const endEl = modal.querySelector('#be-end');
      const warnBox = modal.querySelector('#be-warn-box');

      const updateBlockWarnings = () => {
        const warns = [];
        const sVal = startEl.value;
        const eVal = endEl.value;
        const sMin = t.parseHHMM(sVal);
        const eMin = t.parseHHMM(eVal);
        const recS = t.parseHHMM(settings.recessStartTime);
        const recE = t.parseHHMM(settings.recessEndTime);
        if (sMin !== null && eMin !== null && eMin > sMin) {
          if (recS !== null && recE !== null && sMin < recE && eMin > recS) {
            warns.push(`Choca con el recreo (${esc(settings.recessStartTime)}–${esc(settings.recessEndTime)}).`);
          }
          const secOverlap = db.state.schedules.find((other) => {
            if (other.id === sc.id || other.grade !== sc.grade || other.section !== sc.section || (other.dayOfWeek || 'lunes') !== scDay) return false;
            const oS = t.parseHHMM(other.startTime) ?? 0;
            const oE = t.parseHHMM(other.endTime) ?? 0;
            return sMin < oE && eMin > oS;
          });
          if (secOverlap) {
            warns.push(`Choca en esta sección con <strong>${esc(secOverlap.subject)}</strong> (${esc(secOverlap.startTime)}–${esc(secOverlap.endTime)}).`);
          }
        }
        if (teacherSel) {
          const tid = teacherSel.value;
          const chosen = teachers.find((x) => x.id === tid);
          if (sMin !== null && eMin !== null && eMin > sMin) {
            const tConf = db.state.schedules.find((other) => {
              if (other.id === sc.id || other.isFree || other.teacherId !== tid || (other.dayOfWeek || 'lunes') !== scDay) return false;
              if (other.grade === sc.grade && other.section === sc.section) return false;
              const oS = t.parseHHMM(other.startTime) ?? 0;
              const oE = t.parseHHMM(other.endTime) ?? 0;
              return sMin < oE && eMin > oS;
            });
            if (tConf) {
              warns.push(`El docente ya tiene clase en <strong>${esc(tConf.grade)} · ${esc(tConf.section)}</strong> (${esc(tConf.startTime)}–${esc(tConf.endTime)}).`);
            }
          }
          if (chosen && chosen.maxWeeklyPeriods) {
            const oldUnits = sc.teacherId === tid ? db.getPeriodUnits(sc.startTime, sc.endTime) : 0;
            const curLoad = db.getTeacherWeeklyPeriods(tid) - oldUnits;
            const addUnits = db.getPeriodUnits(sVal, eVal);
            if (curLoad + addUnits > Number(chosen.maxWeeklyPeriods)) {
              warns.push(`Superará el tope semanal de ${esc(chosen.fullName)} (${curLoad + addUnits}/${chosen.maxWeeklyPeriods}).`);
            }
          }
          const otherSectionTeachers = Array.from(new Set(
            db.state.schedules
              .filter((other) => other.id !== sc.id && !other.isFree && other.grade === sc.grade && other.section === sc.section && String(other.subject || '').toLowerCase() === String(sc.subject || '').toLowerCase() && other.teacherId && other.teacherId !== tid)
              .map((other) => teachers.find((y) => y.id === other.teacherId)?.fullName)
              .filter(Boolean)
          ));
          if (otherSectionTeachers.length) {
            warns.push(`En otros días de esta misma clase sigue asignado: <strong>${esc(otherSectionTeachers.join(', '))}</strong>.`);
          }
        }
        warnBox.innerHTML = warns.length
          ? `<div class="alert-banner alert-warning" style="padding:0.55rem 0.75rem;font-size:0.78rem;flex-direction:column;gap:0.2rem;margin:0;">${warns.map((w) => `<span>⚠️ ${w}</span>`).join('')}</div>`
          : '';
      };

      if (teacherSel) {
        const refreshEditTeachers = () => {
          const curVal = teacherSel.value;
          teacherSel.innerHTML = buildEditTeacherOptions(startEl.value, endEl.value, curVal);
          teacherSel.value = curVal;
          updateBlockWarnings();
        };
        teacherSel.addEventListener('change', updateBlockWarnings);
        startEl.addEventListener('change', refreshEditTeachers);
        endEl.addEventListener('change', refreshEditTeachers);
      } else {
        startEl.addEventListener('change', updateBlockWarnings);
        endEl.addEventListener('change', updateBlockWarnings);
      }
      updateBlockWarnings();

      modal.querySelector('#be-delete').addEventListener('click', () => {
        db.deleteSchedule(sc.id);
        ctx.closeModal();
        ctx.render();
        ctx.toast('Bloque quitado.');
      });
      modal.querySelector('#block-edit-form').addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          db.updateScheduleHours(
            sc.id,
            startEl.value,
            endEl.value,
            teacherSel ? teacherSel.value : undefined
          );
          ctx.closeModal();
          ctx.render();
          ctx.toast('Bloque actualizado.');
        } catch (err) {
          ctx.toast(err.message);
        }
      });
    });
  }

  function openCopyDayModal(ctx) {
    const db = global.GoClassDB;
    const t = global.GoClassTime;
    const targets = t.getActiveSchoolDays(db.state.settings).filter((d) => d.key !== builderDay);
    if (targets.length === 0) {
      ctx.toast('Tu jornada solo tiene 1 día activo configurado.');
      return;
    }

    ctx.openModal(`
      <h3 style="margin-top:0;">📋 Copiar horario del ${esc(t.getDayLabel(builderDay))}</h3>
      <p style="font-size:0.85rem;color:var(--text-muted);">Se copiarán todos los bloques de todas las secciones a los días marcados. Las franjas que ya estén ocupadas o con docente en choque se omitirán.</p>
      <form id="copy-day-form">
        <div style="display:flex;flex-direction:column;gap:0.45rem;margin-bottom:0.9rem;">
          ${targets.map((d) => `<label style="display:flex;align-items:center;gap:0.45rem;"><input type="checkbox" value="${d.key}" checked /> ${esc(d.label)}</label>`).join('')}
        </div>
        <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
          <button type="button" class="btn" data-close-modal>Cancelar</button>
          <button type="submit" class="btn btn-primary">Copiar</button>
        </div>
      </form>
    `, (modal) => {
      modal.querySelector('#copy-day-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const days = Array.from(modal.querySelectorAll('input[type="checkbox"]:checked')).map((i) => i.value);
        if (!days.length) return ctx.toast('Marca al menos un día.');
        const res = db.copyDay(builderDay, days);
        ctx.closeModal();
        ctx.render();
        ctx.toast(`${res.copied} bloque(s) copiados${res.errors.length ? `, ${res.errors.length} omitidos por choque` : ''}.`);
      });
    });
  }

  function openBatchPeriodsModal(ctx, activeGradeFilter) {
    const db = global.GoClassDB;
    const t = global.GoClassTime;
    const allSubs = db.state.subjects || [];
    const list = allSubs
      .filter((s) => activeGradeFilter === '__ALL__' || (s.grades || []).some((g) => g.toLowerCase() === activeGradeFilter.toLowerCase()))
      .sort((a, b) => {
        const aMiss = !a.weeklyPeriods ? 0 : 1;
        const bMiss = !b.weeklyPeriods ? 0 : 1;
        return aMiss - bMiss || a.name.localeCompare(b.name, 'es');
      });

    const slots = t.generateTimeSlots(db.state.settings);
    const weeklyAvailable = slots.filter((sl) => !sl.isRecess).length * t.getActiveSchoolDays(db.state.settings).length;

    ctx.openModal(`
      <h3 style="margin-top:0;">⚡ Períodos semanales por materia${activeGradeFilter !== '__ALL__' ? ` · ${esc(activeGradeFilter)}` : ''}</h3>
      <p style="font-size:0.83rem;color:var(--text-muted);margin-top:0;">
        Escribe a la par de cada materia cuántos períodos por semana lleva (por sección) y pulsa <strong>Guardar todos</strong>.
      </p>

      <div id="bp-live-summary" class="student-row" style="padding:0.45rem 0.7rem;margin-bottom:0.75rem;font-size:0.8rem;background:var(--surface-muted);">
        <span>📊 ${activeGradeFilter !== '__ALL__' ? `Total ${esc(activeGradeFilter)}` : 'Total visible'}: <strong id="bp-total-num">0</strong> p/s${activeGradeFilter !== '__ALL__' ? ` <span style="color:var(--text-muted);">(máx. jornada: ${weeklyAvailable})</span>` : ''}</span>
        <span id="bp-status-badge" class="badge badge-success">✓ Cabe en la jornada</span>
      </div>

      <form id="bp-form">
        <div style="display:flex;flex-direction:column;gap:0.4rem;max-height:310px;overflow-y:auto;margin-bottom:0.9rem;padding-right:0.2rem;">
          ${list.map((s) => {
            const col = db.getSubjectColor(s.name);
            return `<div class="student-row" style="padding:0.4rem 0.65rem;border-left:4px solid ${col};">
              <div style="min-width:0;">
                <strong>${esc(s.name)}</strong>
                ${activeGradeFilter === '__ALL__' && (s.grades || []).length ? `<div style="font-size:0.72rem;color:var(--text-muted);">${esc(s.grades.join(', '))}</div>` : ''}
              </div>
              <div style="display:flex;align-items:center;gap:0.35rem;">
                <input type="number" min="0" max="20" class="input bp-per-input" data-sub-id="${esc(s.id)}" value="${esc(s.weeklyPeriods || '')}" placeholder="0" style="width:74px;padding:0.35rem 0.5rem;text-align:center;font-weight:700;" />
                <span style="font-size:0.75rem;color:var(--text-muted);">p/s</span>
              </div>
            </div>`;
          }).join('')}
        </div>
        <div style="display:flex;justify-content:flex-end;gap:0.5rem;flex-wrap:wrap;">
          <button type="button" class="btn" data-close-modal>Cancelar</button>
          <button type="submit" class="btn btn-primary">Guardar todos</button>
        </div>
      </form>
    `, (modal) => {
      const inputs = Array.from(modal.querySelectorAll('.bp-per-input'));
      const totalEl = modal.querySelector('#bp-total-num');
      const statusBadge = modal.querySelector('#bp-status-badge');

      function updateTotal() {
        const sum = inputs.reduce((acc, inp) => acc + (Math.max(0, Number(inp.value) || 0)), 0);
        totalEl.textContent = String(sum);
        if (activeGradeFilter !== '__ALL__' && sum > weeklyAvailable) {
          statusBadge.className = 'badge badge-danger';
          statusBadge.textContent = `⚠️ Supera la jornada por ${sum - weeklyAvailable}`;
        } else {
          statusBadge.className = 'badge badge-success';
          statusBadge.textContent = '✓ Cabe en la jornada';
        }
      }

      inputs.forEach((inp) => inp.addEventListener('input', updateTotal));
      updateTotal();

      modal.querySelector('#bp-form').addEventListener('submit', (e) => {
        e.preventDefault();
        for (const inp of inputs) {
          const val = Number(inp.value);
          db.setSubjectWeeklyRule(inp.dataset.subId, {
            weeklyPeriods: val > 0 ? Math.min(20, val) : null,
            agreementRef: ''
          });
        }
        ctx.closeModal();
        ctx.render();
        ctx.toast('✓ Períodos semanales guardados.');
      });
    });
  }

  function openTeacherPrefsModal(ctx, tc) {
    const db = global.GoClassDB;
    const prefs = tc.preferences || {};
    const subjects = db.state.subjects || [];
    const currentSubs = new Set((tc.subjects || []).map((s) => s.toLowerCase()));
    ctx.openModal(`
      <h3 style="margin-top:0;">Editar docente · ${esc(tc.fullName)}</h3>
      <form id="teacher-prefs-form">
        <div class="field">
          <label for="tp-fullname">Nombre completo</label>
          <input id="tp-fullname" class="input" maxlength="120" value="${esc(tc.fullName || '')}" required />
        </div>
        <div class="grid-2">
          <div class="field">
            <label for="tp-email">Correo de Google (opcional)</label>
            <input id="tp-email" type="email" class="input" value="${esc(tc.email || '')}" placeholder="docente@gmail.com" />
          </div>
          <div class="field">
            <label for="tp-specialty">Especialidad (opcional)</label>
            <input id="tp-specialty" class="input" value="${esc(tc.specialty || '')}" placeholder="General" />
          </div>
        </div>
        ${subjects.length ? `
          <div class="field">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.3rem;">
              <label style="margin:0;">Marca todas las materias que imparte</label>
              <span id="tp-selected-count" class="badge badge-primary">${currentSubs.size} seleccionada(s)</span>
            </div>
            ${renderSubjectsGroupedByGradePicker(db, { inputName: 'tp-subjects', selectedSet: currentSubs, maxHeight: '260px' })}
          </div>
        ` : ''}
        <div class="grid-2">
          <div class="field">
            <label for="tp-max">Máximo de períodos por semana (ej. 25 ó 30 para 021; vacío = sin límite)</label>
            <input id="tp-max" type="number" min="1" max="60" class="input" value="${esc(tc.maxWeeklyPeriods || '')}" placeholder="Sin límite" />
          </div>
          <div class="field">
            <label for="tp-gender">Silueta</label>
            <select id="tp-gender" class="select">
              <option value="" ${!tc.gender ? 'selected' : ''}>Automático (según nombre)</option>
              <option value="male" ${tc.gender === 'male' ? 'selected' : ''}>Masculino</option>
              <option value="female" ${tc.gender === 'female' ? 'selected' : ''}>Femenino</option>
            </select>
          </div>
        </div>
        <div style="border-top:1px solid var(--border);margin:0.75rem 0;padding-top:0.75rem;">
          <strong style="display:block;font-size:0.84rem;margin-bottom:0.45rem;">Preferencias suaves al autogenerar horario</strong>
          <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.86rem;margin-bottom:0.45rem;">
            <input type="checkbox" id="tp-late-tf" ${prefs.avoidLateThuFri ? 'checked' : ''} /> Reducir últimos períodos en Jueves y Viernes
          </label>
          <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.86rem;margin-bottom:0.55rem;">
            <input type="checkbox" id="tp-first" ${prefs.avoidFirstPeriod ? 'checked' : ''} /> Evitar primera hora
          </label>
          <div class="field">
            <label for="tp-after">Evitar asignar desde esta hora (opcional)</label>
            <input id="tp-after" type="time" class="input" value="${esc(prefs.avoidAfterTime || '')}" />
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
          <button type="button" class="btn" data-close-modal>Cancelar</button>
          <button type="submit" class="btn btn-primary">Guardar</button>
        </div>
      </form>
    `, (modal) => {
      bindSubjectPickerEvents(modal);
      const countBadge = modal.querySelector('#tp-selected-count');
      const updateSubCount = () => {
        if (!countBadge) return;
        const n = modal.querySelectorAll('input[name="tp-subjects"]:checked').length;
        countBadge.textContent = `${n} seleccionada(s)`;
      };
      modal.querySelectorAll('input[name="tp-subjects"]').forEach((cb) => cb.addEventListener('change', updateSubCount));
      modal.addEventListener('click', (ev) => {
        if (ev.target.closest('button')) setTimeout(updateSubCount, 0);
      });
      modal.querySelector('#teacher-prefs-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fullName = modal.querySelector('#tp-fullname').value.trim();
        if (!fullName) {
          ctx.toast('Ingresa el nombre del docente.');
          return;
        }
        const email = modal.querySelector('#tp-email').value.trim().toLowerCase();
        const specialty = modal.querySelector('#tp-specialty').value.trim() || 'General';
        const maxVal = modal.querySelector('#tp-max').value;
        const genderVal = modal.querySelector('#tp-gender').value || '';
        const checkedSubs = Array.from(modal.querySelectorAll('input[name="tp-subjects"]:checked')).map((i) => i.value);
        try {
          db.updateTeacher(tc.id, {
            fullName,
            email,
            specialty,
            gender: genderVal,
            subjects: checkedSubs,
            maxWeeklyPeriods: maxVal ? Number(maxVal) : null,
            preferences: {
              avoidLateThuFri: modal.querySelector('#tp-late-tf').checked,
              avoidFirstPeriod: modal.querySelector('#tp-first').checked,
              avoidAfterTime: modal.querySelector('#tp-after').value || ''
            }
          });
        } catch (err) {
          ctx.toast(err.message);
          return;
        }
        ctx.closeModal();
        ctx.render();
        ctx.toast('Docente actualizado.');
      });
    });
  }

  function renderScheduleModule(container, ctx) {
    const db = global.GoClassDB;
    if (db.state.schedules.length > 0 && !annualEditMode) {
      renderBoard(container, ctx);
    } else {
      renderEditor(container, ctx);
    }
  }

  function renderBoardOnly(container, ctx) {
    const db = global.GoClassDB;
    if (db.state.schedules.length === 0) {
      container.innerHTML = `
        <section class="card" style="text-align:center;padding:1.8rem 1rem;">
          <h3 style="margin:0 0 0.35rem;">Aún no hay horario creado</h3>
          <p style="margin:0 0 0.9rem;font-size:0.86rem;color:var(--text-muted);">Ve a <strong>Configuración</strong> para registrar secciones, materias, docentes y generar el horario.</p>
          <button type="button" id="go-config-from-board" class="btn btn-primary btn-sm">Ir a Configuración →</button>
        </section>
      `;
      container.querySelector('#go-config-from-board').addEventListener('click', () => {
        ctx.session.activeTab = 'director-config';
        ctx.render();
      });
      return;
    }
    renderBoard(container, ctx);
  }

  function renderConfigMenu(container, ctx) {
    const db = global.GoClassDB;
    const t = global.GoClassTime;
    const state = db.state;
    const settings = state.settings;
    const sections = db.getAllSections();
    const subjects = state.subjects || [];
    const teachers = state.teachers || [];
    const rooms = state.rooms || [];
    const activeDays = t.getActiveSchoolDays(settings);
    const ico = (name, size = 17) => (global.GoClassIcons ? global.GoClassIcons.icon(name, size) : '');

    const groups = [
      [
        { id: 'sections', label: 'Grados y Secciones', keywords: 'grados secciones ciclo letras colores', color: '#3b82f6', icon: 'building', val: `${sections.length} secc.`, warn: sections.length === 0 },
        { id: 'students', label: 'Estudiantes', keywords: 'estudiantes alumnos directorio carne qr carga masiva excel', color: '#ec4899', icon: 'users', val: `${(state.students || []).length} alum.`, warn: (state.students || []).length === 0 },
        { id: 'subjects', label: 'Materias y Períodos', keywords: 'materias cursos colores periodos semana dobles prioridad', color: '#8b5cf6', icon: 'book', val: `${subjects.length}`, warn: subjects.length === 0 },
        { id: 'teachers', label: 'Docentes', keywords: 'docentes profesores maestros catedraticos tope preferencias', color: '#10b981', icon: 'graduation', val: `${teachers.length}`, warn: teachers.length === 0 }
      ],
      [
        { id: 'rooms', label: 'Salones y Espacios Especiales', keywords: 'salones aulas rotacion unidad laboratorio capilla', color: '#f59e0b', icon: 'building', val: rooms.length ? `${rooms.length} · ${db.getUnitLabel()}` : db.getUnitLabel() },
        { id: 'hours', label: 'Jornada, Días y Recreo', keywords: 'jornada horario apertura cierre recreo dias sabado nivel', color: '#0ea5e9', icon: 'clock', val: `${settings.schoolStartTime}–${settings.schoolEndTime}` },
        { id: 'schedule', label: 'Crear Horario', keywords: 'crear horario automatico manual generador constructor pincel dobles bloques', color: '#6366f1', icon: 'calendar', val: state.schedules.length ? `${state.schedules.length} bloques` : 'Automático / Manual' }
      ]
    ];

    container.innerHTML = `
      <div class="ios-settings-shell">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.85rem;">
          <h2 style="margin:0;font-size:1.55rem;font-weight:850;letter-spacing:-0.02em;">Configuración</h2>
          <input type="search" id="ios-cfg-search" class="input ios-search-pill" style="max-width:380px;margin-bottom:0;" placeholder="Buscar ajuste..." />
        </div>

        <!-- Tarjeta principal del establecimiento -->
        <div class="ios-settings-group">
          <button type="button" id="ios-cfg-wizard" class="ios-settings-row">
            <div style="display:flex;align-items:center;gap:0.8rem;min-width:0;">
              <img src="${esc(state.branding.logoDataUrl || './assets/icon.svg')}" alt="Logo" style="width:46px;height:46px;border-radius:12px;object-fit:contain;background:var(--surface-muted);border:1px solid var(--border);flex-shrink:0;" />
              <div style="min-width:0;">
                <div style="font-weight:800;font-size:1rem;">${esc(state.branding.schoolName)}</div>
                <div style="font-size:0.78rem;color:var(--text-muted);">Asistente guiado · ${activeDays.length} días · ${esc(db.getUnitLabel())}</div>
              </div>
            </div>
            <span class="ios-settings-val">Asistente <span style="font-size:1.1rem;opacity:0.55;">›</span></span>
          </button>
        </div>

        <div id="ios-cfg-groups" class="ios-settings-grid">
          ${groups.map((grp) => `
            <div class="ios-settings-group" data-cfg-group>
              ${grp.map((item) => `
                <button type="button" class="ios-settings-row ${configSubView === item.id ? 'is-selected' : ''}" data-open-cfg="${item.id}" data-cfg-search="${esc((item.label + ' ' + item.keywords).toLowerCase())}" style="${configSubView === item.id ? 'background:var(--brand-primary-soft);' : ''}">
                  <div style="display:flex;align-items:center;gap:0.75rem;min-width:0;">
                    <span class="ios-settings-icon" style="background:${item.color};">${ico(item.icon, 16)}</span>
                    <strong style="font-size:0.93rem;">${esc(item.label)}</strong>
                  </div>
                  <span class="ios-settings-val">
                    ${item.warn ? '<span class="badge badge-warning" style="font-size:0.68rem;">Pendiente</span>' : esc(item.val)}
                    <span style="font-size:1.1rem;opacity:0.55;">›</span>
                  </span>
                </button>
              `).join('')}
            </div>
          `).join('')}
        </div>
      </div>
    `;

    container.querySelector('#ios-cfg-wizard').addEventListener('click', () => {
      if (ctx.sound) ctx.sound.tap();
      global.GoClassWizard.openSetupWizard(ctx, 0);
    });

    container.querySelectorAll('[data-open-cfg]').forEach((b) => {
      b.addEventListener('click', () => {
        if (ctx.sound) ctx.sound.tap();
        configSubView = b.dataset.openCfg;
        ctx.render();
      });
    });

    const searchEl = container.querySelector('#ios-cfg-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        const q = searchEl.value.trim().toLowerCase();
        container.querySelectorAll('[data-cfg-group]').forEach((grp) => {
          let visible = 0;
          grp.querySelectorAll('[data-open-cfg]').forEach((row) => {
            const match = !q || (row.dataset.cfgSearch || '').includes(q);
            row.style.display = match ? '' : 'none';
            if (match) visible++;
          });
          grp.style.display = visible > 0 ? '' : 'none';
        });
      });
    }
  }

  function renderConfigOnly(container, ctx) {
    const isDesktopMaster = window.innerWidth >= 1024;
    if (!configSubView && !isDesktopMaster) {
      global.__goClassConfigSubView = '';
      renderConfigMenu(container, ctx);
      return;
    }
    if (!configSubView && isDesktopMaster) {
      configSubView = 'sections';
    }
    global.__goClassConfigSubView = configSubView;
    const ico = (name, size = 15) => (global.GoClassIcons ? global.GoClassIcons.icon(name, size) : '');
    const labels = {
      sections: 'Grados y Secciones',
      students: 'Estudiantes',
      subjects: 'Materias y Períodos',
      teachers: 'Docentes',
      rooms: 'Salones y Espacios Especiales',
      hours: 'Jornada, Días y Recreo',
      schedule: 'Crear Horario'
    };

    const prepareDetailHost = (host, includeBackBtn) => {
      const backBar = document.createElement('div');
      backBar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:0.65rem;flex-wrap:wrap;margin-bottom:0.85rem;';
      backBar.innerHTML = `
        <div style="display:flex;align-items:center;gap:0.55rem;">
          ${includeBackBtn ? `<button type="button" id="ios-cfg-back" class="btn btn-sm">${ico('chevronLeft', 15)} Configuración</button>` : ''}
          <strong style="font-size:1.05rem;">${esc(labels[configSubView] || 'Configuración')}</strong>
        </div>
        ${configSubView === 'schedule' ? `
          <div class="tc-tabs" style="grid-template-columns:1fr 1fr;margin-bottom:0;min-width:290px;">
            <button type="button" class="tc-tab-btn ${scheduleCreateMode === 'auto' ? 'is-active' : ''}" data-sc-mode="auto">${ico('sparkles', 15)} Horario Automático</button>
            <button type="button" class="tc-tab-btn ${scheduleCreateMode === 'manual' ? 'is-active' : ''}" data-sc-mode="manual">${ico('calendar', 15)} Horario Manual</button>
          </div>
        ` : ''}
      `;

      if (configSubView === 'students') {
        host.innerHTML = '';
        host.appendChild(backBar);
        const embedBox = document.createElement('div');
        embedBox.id = 'cfg-students-embed';
        host.appendChild(embedBox);
        if (global.GoClassDirectorViews?.renderDirectorStudents) {
          global.GoClassDirectorViews.renderDirectorStudents(embedBox, ctx);
        }
        const backBtnSt = backBar.querySelector('#ios-cfg-back');
        if (backBtnSt) {
          backBtnSt.addEventListener('click', () => {
            if (ctx.sound) ctx.sound.tap();
            configSubView = '';
            ctx.render();
          });
        }
        return;
      }

      renderEditor(host, ctx);

      host.querySelectorAll(':scope > details.micro-guide, :scope > .alert-banner').forEach((el) => {
        el.style.display = 'none';
      });
      const targetPanel = configSubView === 'schedule'
        ? (scheduleCreateMode === 'auto' ? 'generator' : '__builder__')
        : configSubView;

      host.querySelectorAll(':scope > details[data-panel-id]').forEach((det) => {
        if (det.dataset.panelId === targetPanel) {
          det.open = true;
        } else {
          det.style.display = 'none';
        }
      });
      const builderCard = host.querySelector('#schedule-builder-card');
      if (builderCard) {
        builderCard.style.display = targetPanel === '__builder__' ? '' : 'none';
      }

      host.prepend(backBar);
      if (configSubView === 'schedule') {
        const cfgDb = global.GoClassDB;
        const cfgState = cfgDb?.state || {};
        const assignedIds = new Set(
          (cfgState.schedules || []).filter((sc) => !sc.isFree && sc.teacherId).map((sc) => sc.teacherId)
        );
        const pendingTeachers = (cfgState.teachers || []).filter((tc) => !assignedIds.has(tc.id));
        if (pendingTeachers.length > 0) {
          const pendingAlert = document.createElement('section');
          pendingAlert.className = 'alert-banner alert-warning';
          pendingAlert.style.cssText = 'margin-bottom:0.85rem;align-items:flex-start;flex-direction:column;gap:0.25rem;';
          const hasNoSubs = pendingTeachers.some((tc) => !Array.isArray(tc.subjects) || tc.subjects.length === 0);
          const namesTxt = pendingTeachers.slice(0, 4).map((tc) => {
            const subs = Array.isArray(tc.subjects) && tc.subjects.length ? ` (${tc.subjects.join(', ')})` : ' (sin materias asignadas)';
            return esc(tc.fullName + subs);
          }).join(' · ') + (pendingTeachers.length > 4 ? ` y ${pendingTeachers.length - 4} más` : '');
          pendingAlert.innerHTML = `
            <strong>${ico('calendar', 14)} ${pendingTeachers.length === 1 ? '1 docente pendiente de horario' : `${pendingTeachers.length} docentes pendientes de horario`}: ${namesTxt}</strong>
            <span style="font-size:0.8rem;opacity:0.9;">${hasNoSubs ? 'Agrega sus materias en <strong>Configuración → Docentes</strong> o usa <strong>Horario Manual</strong> para asignarles períodos.' : 'Usa <strong>Horario Manual</strong> para asignarles períodos o <strong>Horario Automático</strong> para redistribuir.'}</span>
          `;
          backBar.insertAdjacentElement('afterend', pendingAlert);
        }
      }
      const backBtn = backBar.querySelector('#ios-cfg-back');
      if (backBtn) {
        backBtn.addEventListener('click', () => {
          if (ctx.sound) ctx.sound.tap();
          configSubView = '';
          ctx.render();
        });
      }
      backBar.querySelectorAll('[data-sc-mode]').forEach((b) => {
        b.addEventListener('click', () => {
          if (ctx.sound) ctx.sound.tap();
          scheduleCreateMode = b.dataset.scMode;
          ctx.render();
        });
      });
    };

    if (isDesktopMaster) {
      container.innerHTML = `
        <div class="ios-settings-master">
          <aside class="ios-settings-master-nav"></aside>
          <div class="ios-settings-master-detail"></div>
        </div>
      `;
      const navAside = container.querySelector('.ios-settings-master-nav');
      const detailBox = container.querySelector('.ios-settings-master-detail');
      renderConfigMenu(navAside, ctx);
      prepareDetailHost(detailBox, false);
      return;
    }

    prepareDetailHost(container, true);
  }

  global.GoClassScheduleViews = {
    renderScheduleModule,
    renderBoardOnly,
    renderConfigOnly,
    openAnnualEditor,
    openConfigSection,
    renderSectionWeekGrid,
    renderSubjectsGroupedByGradePicker,
    bindSubjectPickerEvents,
    renderTeacherSubjectsGrouped
  };
})(window);
