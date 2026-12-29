(function (global) {
  'use strict';

  const LISTEN_CLIPS = {
    hey: './assets/listen.mp3',
    hola: './assets/listen-hola.mp3',
    escuchame: './assets/listen-escuchame.mp3',
    mira: './assets/listen-mira.mp3',
    listo: './assets/listen-listo.mp3',
    genial: './assets/listen-genial.mp3'
  };
  const audioPool = {};
  let currentAudio = null;
  let tapToggle = 0;

  function playListenVoice(clip = 'hey') {
    try {
      if (global.GoClassSound && typeof global.GoClassSound.isEnabled === 'function' && !global.GoClassSound.isEnabled()) {
        return;
      }
      const key = LISTEN_CLIPS[clip] ? clip : 'hey';
      if (currentAudio && currentAudio !== audioPool[key]) {
        try { currentAudio.pause(); currentAudio.currentTime = 0; } catch (_) {}
      }
      if (!audioPool[key]) {
        const a = new Audio(LISTEN_CLIPS[key]);
        a.preload = 'auto';
        a.volume = 0.78;
        audioPool[key] = a;
      }
      currentAudio = audioPool[key];
      currentAudio.currentTime = 0;
      const p = currentAudio.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Mascota oficial Listen: slime translúcido celeste con principios clásicos de animación
  // mood: 'hello' | 'teacher' | 'clipboard' | 'thinking' | 'celebrate' | 'alert'
  function render({ mood = 'hello', size = 128, speech = '', interactive = true, layout = 'center' } = {}) {
    const uid = `l_${Math.random().toString(36).slice(2, 7)}`;

    let eyesHtml = '';
    if (mood === 'hello' || mood === 'celebrate') {
      eyesHtml = `
        <path d="M46 66 Q54 57 62 66" stroke="#1e40af" stroke-width="3.6" stroke-linecap="round" fill="none"/>
        <path d="M98 66 Q106 57 114 66" stroke="#1e40af" stroke-width="3.6" stroke-linecap="round" fill="none"/>
        <path d="M74 72 Q80 78 86 72" stroke="#1e40af" stroke-width="2.8" stroke-linecap="round" fill="none"/>
      `;
    } else if (mood === 'thinking') {
      eyesHtml = `
        <g class="listen-eyes-blink">
          <ellipse cx="56" cy="64" rx="5.5" ry="6.5" fill="#1e3a8a"/>
          <circle cx="58" cy="61.5" r="2.2" fill="#ffffff"/>
          <ellipse cx="104" cy="64" rx="5.5" ry="6.5" fill="#1e3a8a"/>
          <circle cx="106" cy="61.5" r="2.2" fill="#ffffff"/>
        </g>
        <path d="M75 74 Q80 72 85 74" stroke="#1e40af" stroke-width="2.6" stroke-linecap="round" fill="none"/>
      `;
    } else {
      eyesHtml = `
        <g class="listen-eyes-blink">
          <ellipse cx="55" cy="65" rx="5.8" ry="6.8" fill="#1e3a8a"/>
          <circle cx="57" cy="62.5" r="2.3" fill="#ffffff"/>
          <ellipse cx="105" cy="65" rx="5.8" ry="6.8" fill="#1e3a8a"/>
          <circle cx="107" cy="62.5" r="2.3" fill="#ffffff"/>
        </g>
        <path d="M74 73 Q80 79 86 73" stroke="#1e40af" stroke-width="2.8" stroke-linecap="round" fill="none"/>
      `;
    }

    let propHtml = '';
    if (mood === 'teacher') {
      propHtml = `
        <g class="listen-prop listen-prop-hat">
          <path d="M80 6 L124 22 L80 36 L36 22 Z" fill="#1e293b" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>
          <path d="M55 29 V40 C66 46 94 46 105 40 V29" fill="#334155" stroke="#0f172a" stroke-width="1.8"/>
          <path d="M116 25 Q123 35 120 46" stroke="#f59e0b" stroke-width="2.6" stroke-linecap="round" fill="none"/>
          <circle cx="120" cy="48" r="3.6" fill="#f59e0b"/>
        </g>
      `;
    } else if (mood === 'celebrate') {
      propHtml = `
        <g class="listen-prop listen-prop-crown">
          <path d="M56 26 L62 10 L74 20 L80 6 L86 20 L98 10 L104 26 Z" fill="#facc15" stroke="#ca8a04" stroke-width="2" stroke-linejoin="round"/>
          <circle cx="24" cy="34" r="3.5" fill="#facc15"/>
          <circle cx="138" cy="30" r="4" fill="#38bdf8"/>
          <path d="M132 54 l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="#facc15"/>
        </g>
      `;
    } else if (mood === 'thinking') {
      propHtml = `
        <g class="listen-prop listen-prop-idea">
          <circle cx="132" cy="24" r="12" fill="#fef08a" stroke="#eab308" stroke-width="2"/>
          <path d="M128 36 h8" stroke="#ca8a04" stroke-width="2.5" stroke-linecap="round"/>
          <path d="M132 18 v7 m-3.5 -3.5 h7" stroke="#ca8a04" stroke-width="2" stroke-linecap="round"/>
        </g>
      `;
    } else if (mood === 'clipboard') {
      // Libreta/tablero de apuntes y lápiz amarillo (estilo Duolingo preguntando)
      propHtml = `
        <g class="listen-prop listen-prop-clipboard">
          <rect x="26" y="74" width="32" height="40" rx="5" transform="rotate(-10 26 74)" fill="#b45309" stroke="#78350f" stroke-width="2"/>
          <rect x="31" y="79" width="22" height="29" rx="2.5" transform="rotate(-10 31 79)" fill="#fef3c7"/>
          <path d="M35 86 h14 M36 93 h12 M37 100 h9" stroke="#d97706" stroke-width="2" stroke-linecap="round" transform="rotate(-10 35 86)"/>
          <g transform="rotate(-24 128 92)">
            <rect x="116" y="78" width="26" height="9" rx="3" fill="#facc15" stroke="#ca8a04" stroke-width="1.8"/>
            <polygon points="116,78 109,82.5 116,87" fill="#fde68a" stroke="#ca8a04" stroke-width="1.5"/>
            <circle cx="110" cy="82.5" r="1.4" fill="#1e293b"/>
          </g>
        </g>
      `;
    } else if (mood === 'alert') {
      propHtml = `
        <g class="listen-prop listen-prop-waves">
          <path d="M132 34 Q142 42 132 50" stroke="#0ea5e9" stroke-width="3" stroke-linecap="round" fill="none"/>
          <path d="M140 28 Q154 42 140 56" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round" fill="none"/>
        </g>
      `;
    }

    const svg = `
      <div class="listen-stage is-mood-${esc(mood)}" ${interactive ? 'data-listen-tap title="Toca a Listen"' : ''} style="width:${size}px;height:${size}px;">
        <svg class="listen-svg" viewBox="-18 -34 196 184" width="${size}" height="${size}" overflow="visible" fill="none" aria-label="Mascota Listen">
          <defs>
            <radialGradient id="${uid}_body" cx="38%" cy="28%" r="72%">
              <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.96"/>
              <stop offset="45%" stop-color="#7dd3fc" stop-opacity="0.9"/>
              <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.92"/>
            </radialGradient>
            <radialGradient id="${uid}_core" cx="50%" cy="55%" r="50%">
              <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.34"/>
              <stop offset="100%" stop-color="#0ea5e9" stop-opacity="0.06"/>
            </radialGradient>
          </defs>

          <ellipse class="listen-shadow" cx="80" cy="124" rx="56" ry="11" fill="#38bdf8" fill-opacity="0.28"/>

          <g class="listen-body-group">
            <path d="M22 96 C22 52 46 28 80 28 C114 28 138 52 138 96 C138 114 122 120 80 120 C38 120 22 114 22 96 Z"
              fill="url(#${uid}_body)" stroke="#2563eb" stroke-opacity="0.65" stroke-width="2.6"/>

            <path d="M46 98 C46 78 60 66 76 66 C88 66 96 72 104 78 C112 84 114 96 108 104 C98 112 54 112 46 98 Z"
              fill="url(#${uid}_core)"/>

            <ellipse cx="80" cy="111" rx="42" ry="6" fill="#e0f2fe" fill-opacity="0.65"/>

            <ellipse cx="47" cy="49" rx="7" ry="11" transform="rotate(28 47 49)" fill="#ffffff" fill-opacity="0.88"/>
            <ellipse cx="112" cy="47" rx="14" ry="7" transform="rotate(34 112 47)" fill="#ffffff" fill-opacity="0.9"/>

            <ellipse cx="44" cy="79" rx="11" ry="6.5" fill="#f472b6" fill-opacity="0.45"/>
            <ellipse cx="116" cy="79" rx="11" ry="6.5" fill="#f472b6" fill-opacity="0.45"/>

            ${eyesHtml}
            ${propHtml}
          </g>
        </svg>
      </div>
    `;

    if (layout === 'inline') {
      return `
        <div class="listen-inline-wrap">
          ${svg}
          ${speech ? `<div class="listen-bubble is-inline">${esc(speech)}</div>` : ''}
        </div>
      `;
    }

    return `
      <div class="listen-center-wrap">
        ${speech ? `<div class="listen-bubble">${esc(speech)}</div>` : ''}
        ${svg}
      </div>
    `;
  }

  function burstStars(el) {
    if (!el) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const angles = [-140, -105, -70, -35, 15, 165];
    angles.forEach((deg, idx) => {
      const star = document.createElement('span');
      star.className = 'listen-star-particle';
      const rad = (deg * Math.PI) / 180;
      const dist = 58 + (idx % 3) * 18;
      star.style.setProperty('--sx', `${Math.round(Math.cos(rad) * dist)}px`);
      star.style.setProperty('--sy', `${Math.round(Math.sin(rad) * dist)}px`);
      star.style.animationDelay = `${idx * 25}ms`;
      star.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="#facc15" stroke="#eab308" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
      el.appendChild(star);
      setTimeout(() => star.remove(), 750);
    });
  }

  function bindInteractive(root = document) {
    root.querySelectorAll('[data-listen-tap]').forEach((el) => {
      if (el.dataset.listenBound) return;
      el.dataset.listenBound = '1';
      el.addEventListener('click', () => {
        el.classList.remove('is-boing');
        void el.offsetWidth;
        el.classList.add('is-boing');
        burstStars(el);
        playListenVoice(tapToggle++ % 2 === 0 ? 'hey' : 'escuchame');
      });
    });
  }

  function getContextTips(ctx) {
    const db = global.GoClassDB;
    const state = db ? (db.state || (db.getState ? db.getState() : {})) : {};
    const tab = ctx?.session?.activeTab || '';
    const sections = db && db.getAllSections ? db.getAllSections() : [];
    const subjects = state.subjects || [];
    const teachers = state.teachers || [];
    const schedules = state.schedules || [];
    const students = state.students || [];

    if (tab === 'director-overview') {
      const missing = [];
      if (!sections.length) missing.push('grados y secciones');
      if (!subjects.length) missing.push('materias');
      if (!teachers.length) missing.push('docentes');
      const directorAction = missing.length
        ? {
            actionLabel: 'Abrir Asistente',
            actionFn: () => global.GoClassWizard && global.GoClassWizard.openSetupWizard(ctx, 0)
          }
        : {
            actionLabel: 'Guía rápida',
            actionFn: () => global.GoClassWizard && global.GoClassWizard.openRoleGuide(ctx, 'director')
          };
      if (missing.length) {
        return [{
          mood: 'alert',
          title: 'Panel de Dirección',
          text: `Falta configurar ${missing.join(', ')}. Complétalo desde el asistente guiado.`,
          ...directorAction
        }];
      }
      return [
        {
          mood: 'teacher',
          title: 'Panel de Dirección',
          text: 'Aquí supervisas el bloque en vivo, la asistencia general, las tardanzas del día y las suplencias activas.',
          ...directorAction
        },
        {
          mood: 'thinking',
          title: 'Consejo rápido',
          text: 'Toca cualquier sección con docente ausente para asignar un suplente al instante sin interrumpir la jornada.',
          ...directorAction
        }
      ];
    }

    if (tab === 'director-students' || (tab === 'director-config' && global.__goClassConfigSubView === 'students')) {
      const studentsGuide = {
        actionLabel: 'Guía rápida',
        actionFn: () => global.GoClassWizard && global.GoClassWizard.openRoleGuide(ctx, 'director')
      };
      if (!students.length) {
        return [{
          mood: 'clipboard',
          title: 'Estudiantes y Carnés QR',
          text: 'Agrega estudiantes manualmente o importa un archivo Excel para generar sus carnés QR de asistencia.',
          ...studentsGuide
        }];
      }
      return [{
        mood: 'hello',
        title: 'Estudiantes y Carnés QR',
        text: `Tienes ${students.length} estudiante(s) registrados. Aquí buscas alumnos, imprimes carnés QR y revisas su asistencia.`,
        ...studentsGuide
      }];
    }

    if (tab === 'director-teachers') {
      if (!schedules.length) {
        return [{
          mood: 'thinking',
          title: 'Tablero de Horarios',
          text: 'Aún no hay bloques generados. Ve a Configuración para crear el horario automático o manual.',
          actionLabel: 'Ir a Configuración',
          actionFn: () => { ctx.session.activeTab = 'director-config'; ctx.render(); }
        }];
      }
      return [{
        mood: 'clipboard',
        title: 'Tablero de Horarios',
        text: 'Filtra el horario por sección o docente, imprímelo o toca cualquier clase para asignar un suplente.',
        actionLabel: 'Guía rápida',
        actionFn: () => global.GoClassWizard && global.GoClassWizard.openRoleGuide(ctx, 'director')
      }];
    }

    if (tab === 'director-config') {
      const sub = global.__goClassConfigSubView || '';
      const configAction = {
        actionLabel: 'Abrir Asistente',
        actionFn: () => global.GoClassWizard && global.GoClassWizard.openSetupWizard(ctx, 0)
      };
      const map = {
        sections: {
          mood: 'clipboard',
          title: 'Grados y Secciones',
          text: 'Crea aquí los grados y sus secciones (A, B, C...) que estarán activos durante el ciclo escolar.'
        },
        subjects: {
          mood: 'teacher',
          title: 'Materias y Períodos',
          text: 'Registra las asignaturas por grado y define cuántos períodos semanales lleva cada una.'
        },
        teachers: {
          mood: 'teacher',
          title: 'Docentes',
          text: 'Agrega al personal docente y marca las materias que imparte cada profesor para armar el horario.'
        },
        rooms: {
          mood: 'thinking',
          title: 'Salones y Espacios',
          text: 'Define los salones base y espacios especiales (laboratorio, cancha, etc.) para evitar choques de aula.'
        },
        hours: {
          mood: 'clipboard',
          title: 'Jornada, Días y Recreo',
          text: 'Configura los días de clase, hora de entrada y salida, duración de cada período y horario de recreo.'
        },
        schedule: {
          mood: 'celebrate',
          title: 'Crear Horario',
          text: 'Genera el horario completo automáticamente o ajusta bloque por bloque de forma manual.'
        }
      };
      if (map[sub]) {
        return [{ ...map[sub], ...configAction }];
      }
      return [{
        mood: 'teacher',
        title: 'Configuración del Centro',
        text: 'Elige un apartado para editar datos o inicia el asistente guiado paso a paso.',
        ...configAction
      }];
    }

    if (tab === 'teacher-classroom') {
      return [
        {
          mood: 'teacher',
          title: 'Tu Aula en Vivo',
          text: 'Aquí ves tu clase actual, pasas asistencia con el escáner QR, publicas tareas y usas herramientas de clase.',
          actionLabel: 'Asistente docente',
          actionFn: () => global.GoClassWizard && global.GoClassWizard.openTeacherWizard(ctx)
        },
        {
          mood: 'celebrate',
          title: 'Herramientas de clase',
          text: 'Usa el temporizador, ruleta aleatoria o equipos rápidos desde esta pantalla.'
        }
      ];
    }

    if (tab === 'student-portal') {
      return [{
        mood: 'hello',
        title: 'Mi Portal Estudiantil',
        text: 'Aquí tienes tu carné QR para registrar asistencia, tu horario del día y las tareas pendientes.',
        actionLabel: 'Asistente estudiante',
        actionFn: () => global.GoClassWizard && global.GoClassWizard.openStudentWizard(ctx)
      }];
    }

    if (tab === 'admin-master') {
      return [{
        mood: 'thinking',
        title: 'Consola Admin Master',
        text: 'Administra establecimientos, correos autorizados de dirección, identidad visual y respaldos Excel o JSON.'
      }];
    }

    return [];
  }

  function mountContextBar(container, ctx) {
    if (!container || !ctx || !ctx.session || ctx.session.veyon) return;
    const prev = container.querySelector('#listen-context-bar');
    if (prev) prev.remove();

    const tips = getContextTips(ctx);
    if (!tips.length) return;

    const storageKey = 'goclass_listen_bar_min';
    const isMin = (() => {
      try { return sessionStorage.getItem(storageKey) === '1'; } catch (_) { return false; }
    })();

    let tipIdx = 0;
    const bar = document.createElement('div');
    bar.id = 'listen-context-bar';
    bar.className = `listen-context-bar${isMin ? ' is-minimized' : ''}`;

    const drawBar = () => {
      const tip = tips[tipIdx % tips.length];
      if (bar.classList.contains('is-minimized')) {
        bar.innerHTML = `
          <button type="button" class="listen-context-mini" data-listen-expand title="Mostrar explicación de Listen">
            ${render({ mood: tip.mood, size: 28, interactive: false, layout: 'center' })}
            <span>Escuchar a Listen</span>
          </button>
        `;
        const expandBtn = bar.querySelector('[data-listen-expand]');
        if (expandBtn) {
          expandBtn.addEventListener('click', () => {
            try { sessionStorage.setItem(storageKey, '0'); } catch (_) {}
            bar.classList.remove('is-minimized');
            playListenVoice('escuchame');
            drawBar();
          });
        }
        return;
      }

      bar.innerHTML = `
        <div class="listen-context-mascot">
          ${render({ mood: tip.mood, size: 58, interactive: true, layout: 'center' })}
        </div>
        <div class="listen-context-body">
          <div class="listen-context-title">${esc(tip.title)}</div>
          <p class="listen-context-text">${esc(tip.text)}</p>
        </div>
        <div class="listen-context-actions">
          ${tip.actionLabel ? `<button type="button" class="btn btn-sm btn-primary" data-listen-action>${esc(tip.actionLabel)}</button>` : ''}
          ${tips.length > 1 ? `<button type="button" class="btn btn-sm" data-listen-next title="Ver otro consejo">Otro consejo</button>` : ''}
          <button type="button" class="btn btn-sm listen-context-close" data-listen-min title="Ocultar aviso">Ocultar</button>
        </div>
      `;

      bindInteractive(bar);

      const mascotClick = bar.querySelector('.listen-context-mascot');
      if (mascotClick) {
        mascotClick.style.cursor = 'pointer';
        mascotClick.addEventListener('click', () => {
          playListenVoice(tip.mood === 'alert' ? 'mira' : 'escuchame');
          if (typeof tip.actionFn === 'function') tip.actionFn();
        });
      }

      const actBtn = bar.querySelector('[data-listen-action]');
      if (actBtn && typeof tip.actionFn === 'function') {
        actBtn.addEventListener('click', () => tip.actionFn());
      }
      const nextBtn = bar.querySelector('[data-listen-next]');
      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          tipIdx = (tipIdx + 1) % tips.length;
          playListenVoice('mira');
          drawBar();
        });
      }
      const minBtn = bar.querySelector('[data-listen-min]');
      if (minBtn) {
        minBtn.addEventListener('click', () => {
          try { sessionStorage.setItem(storageKey, '1'); } catch (_) {}
          bar.classList.add('is-minimized');
          drawBar();
        });
      }
    };

    drawBar();
    const tcHead = container.querySelector('.tc-home-header');
    if (tcHead && tcHead.parentElement === container) {
      tcHead.insertAdjacentElement('afterend', bar);
    } else {
      container.prepend(bar);
    }
  }

  global.GoClassListen = { render, playListenVoice, bindInteractive, burstStars, mountContextBar };
})(window);
