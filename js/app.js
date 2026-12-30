(function (global) {
  'use strict';

  const db = global.GoClassDB;
  const time = global.GoClassTime;

  const splashEl = document.getElementById('splash-screen');
  const authView = document.getElementById('auth-view');
  const appShell = document.getElementById('app-shell');
  const sidebarNav = document.getElementById('sidebar-nav');
  const bottomNav = document.getElementById('bottom-nav');
  const mainContent = document.getElementById('main-content');
  const modalRoot = document.getElementById('modal-root');
  const toastContainer = document.getElementById('toast-container');
  const labBar = document.getElementById('lab-bar');

  const SESSION_STORAGE_KEY = 'goclass_session_v06';
  const TESTER_BACKUP_KEY = 'goclass_tester_backup_v1';
  const TESTER_MODE_KEY = 'goclass_tester_mode_v1';
  try {
    if (sessionStorage.getItem(TESTER_MODE_KEY) === '1') {
      global.__goClassTesterMode = true;
    }
  } catch (_) {}

  function beginTesterSandbox() {
    try {
      if (!sessionStorage.getItem(TESTER_BACKUP_KEY)) {
        sessionStorage.setItem(TESTER_BACKUP_KEY, JSON.stringify({
          tenantId: db.state.tenantId,
          storageKey: `goclass_tenant_${db.state.tenantId}_v05`,
          state: db.state
        }));
      }
      sessionStorage.setItem(TESTER_MODE_KEY, '1');
      global.__goClassTesterMode = true;
    } catch (_) {}
  }

  function restoreTesterSandbox() {
    let restored = false;
    try {
      const raw = sessionStorage.getItem(TESTER_BACKUP_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.state && parsed.storageKey) {
          localStorage.setItem(parsed.storageKey, JSON.stringify(parsed.state));
          if (db.state && db.state.tenantId === parsed.tenantId) {
            db.state = parsed.state;
          }
          restored = true;
        }
      }
      sessionStorage.removeItem(TESTER_BACKUP_KEY);
      sessionStorage.removeItem(TESTER_MODE_KEY);
    } catch (_) {}
    global.__goClassTesterMode = false;
    return restored;
  }
  const SOUND_PREF_KEY = 'goclass_sound_v06';
  const THEME_PREF_KEY = 'goclass_theme_v06';
  const ico = (name, size = 18) => (global.GoClassIcons ? global.GoClassIcons.icon(name, size) : '');

  // Modo Claro / Oscuro (Liquid Glass)
  function applySavedTheme() {
    let dark = false;
    try { dark = localStorage.getItem(THEME_PREF_KEY) === 'dark'; } catch (_) {}
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    return dark;
  }
  function toggleTheme() {
    const nextDark = document.documentElement.getAttribute('data-theme') !== 'dark';
    document.documentElement.setAttribute('data-theme', nextDark ? 'dark' : 'light');
    try { localStorage.setItem(THEME_PREF_KEY, nextDark ? 'dark' : 'light'); } catch (_) {}
    return nextDark;
  }
  applySavedTheme();

  // Motor de sonidos original estilo Neon Electric UI (Web Audio API, 0 KB, $0.00)
  const GoClassSound = (() => {
    let audioCtx = null;
    let enabled = true;
    try {
      const saved = localStorage.getItem(SOUND_PREF_KEY);
      if (saved === 'off') enabled = false;
    } catch (_) {}

    function ensureCtx() {
      if (!enabled) return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    }

    function playSweep(fStart, fEnd, duration = 0.08, type = 'triangle', gainVal = 0.22, delay = 0, filterFreq = 4200) {
      const ac = ensureCtx();
      if (!ac) return;
      const fire = () => {
        try {
          const now = ac.currentTime + delay;
          const osc = ac.createOscillator();
          const filt = ac.createBiquadFilter();
          const gain = ac.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(fStart, now);
          osc.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), now + duration);
          filt.type = 'lowpass';
          filt.frequency.setValueAtTime(filterFreq, now);
          filt.Q.value = 1.4;
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(gainVal, now + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.0005, now + duration);
          osc.connect(filt);
          filt.connect(gain);
          gain.connect(ac.destination);
          osc.start(now);
          osc.stop(now + duration + 0.03);
        } catch (_) {}
      };
      if (ac.state === 'suspended') {
        ac.resume().then(fire).catch(() => {});
      } else {
        fire();
      }
    }

    function playChime(freq, duration = 0.16, gainVal = 0.2, delay = 0) {
      // Tono principal + armónico eléctrico sutil
      playSweep(freq * 1.01, freq, duration, 'sine', gainVal, delay, 5200);
      playSweep(freq * 2, freq * 2, duration * 0.65, 'triangle', gainVal * 0.34, delay, 6800);
    }

    const lastPlayed = {};
    function canPlay(key, minMs = 150) {
      const now = performance.now();
      if (lastPlayed[key] && now - lastPlayed[key] < minMs) return false;
      lastPlayed[key] = now;
      return true;
    }

    return {
      isEnabled: () => enabled,
      toggle: () => {
        enabled = !enabled;
        try { localStorage.setItem(SOUND_PREF_KEY, enabled ? 'on' : 'off'); } catch (_) {}
        if (enabled) playSweep(620, 1280, 0.12, 'triangle', 0.22, 0, 4800);
        return enabled;
      },
      tap: () => {
        if (!canPlay('tap', 150)) return;
        // Clic eléctrico corto y nítido (bloquea disparos duplicados en el mismo toque)
        playSweep(1560, 520, 0.065, 'triangle', 0.18, 0, 5600);
        playSweep(2400, 1200, 0.032, 'sine', 0.1, 0, 7200);
      },
      switchFlip: (on = true) => {
        if (!canPlay('switch', 130)) return;
        if (on) playSweep(480, 1340, 0.085, 'triangle', 0.19, 0, 4800);
        else playSweep(1180, 420, 0.085, 'triangle', 0.17, 0, 3800);
      },
      panelOpen: () => { if (!canPlay('panel', 160)) return; playSweep(320, 860, 0.13, 'sine', 0.15, 0, 2800); },
      panelClose: () => { if (!canPlay('panel', 160)) return; playSweep(780, 280, 0.11, 'sine', 0.13, 0, 2400); },
      success: () => {
        if (!canPlay('success', 180)) return;
        playChime(587.33, 0.13, 0.2, 0);
        playChime(880.0, 0.22, 0.22, 0.08);
      },
      warning: () => {
        if (!canPlay('warning', 200)) return;
        playSweep(740, 680, 0.11, 'sawtooth', 0.12, 0, 2400);
        playSweep(640, 560, 0.14, 'sawtooth', 0.12, 0.12, 2000);
      },
      error: () => {
        if (!canPlay('error', 200)) return;
        playSweep(210, 135, 0.16, 'sawtooth', 0.16, 0, 1100);
        playSweep(175, 110, 0.18, 'sawtooth', 0.14, 0.11, 950);
      },
      celebrate: () => {
        if (!canPlay('celebrate', 240)) return;
        playChime(523.25, 0.11, 0.18, 0);
        playChime(659.25, 0.11, 0.19, 0.08);
        playChime(783.99, 0.13, 0.2, 0.16);
        playChime(1046.5, 0.26, 0.22, 0.24);
      }
    };
  })();
  global.GoClassSound = GoClassSound;

  const session = {
    role: null, // 'director' | 'teacher' | 'student' | 'admin'
    activeTab: null,
    userId: null,
    email: null,
    veyon: false,
    lockedGrade: '',
    lockedSection: ''
  };

  function saveSession() {
    try {
      if (session.isTester || global.__goClassTesterMode) {
        localStorage.removeItem(SESSION_STORAGE_KEY);
        return;
      }
      if (session.role && session.role !== 'admin') {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
          role: session.role,
          userId: session.userId,
          email: session.email,
          isDemo: Boolean(global.__goClassDemoMode)
        }));
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch (_) {}
  }

  function loadSavedSession() {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  let lastSoundTapAt = 0;
  document.addEventListener('click', (e) => {
    const hit = e.target.closest('.nav-item, .btn:not(:disabled), .btn-duo-cta, .duo-choice-card, .ios-settings-row, .ios-pill-btn, .role-btn, .tc-tab-btn, .ios-event-card, details > summary');
    if (!hit) return;
    if (hit.id === 'toggle-sound-btn') return;
    const now = performance.now();
    if (now - lastSoundTapAt < 65) return;
    lastSoundTapAt = now;
    GoClassSound.tap();
  }, { passive: true });

  // Animación táctil ligera y limpia al presionar botones
  (() => {
    let activeBtn = null;
    let pressedAt = 0;
    let releaseTimer = null;
    const clearPress = (btn) => {
      if (!btn) return;
      btn.classList.remove('is-squished');
      btn.classList.add('is-balloon-release');
      setTimeout(() => btn.classList.remove('is-balloon-release'), 240);
    };
    const release = () => {
      if (!activeBtn) return;
      const btn = activeBtn;
      activeBtn = null;
      const wait = Math.max(0, 80 - (Date.now() - pressedAt));
      if (releaseTimer) clearTimeout(releaseTimer);
      if (wait > 0) {
        releaseTimer = setTimeout(() => { clearPress(btn); releaseTimer = null; }, wait);
      } else {
        clearPress(btn);
      }
    };
    document.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('.btn:not(:disabled), .btn-duo-cta, .duo-pill-opt, .nav-item, .bottom-nav-item, .tc-tab-btn, .ios-pill-btn, .ios-settings-row, .role-btn, .duo-choice-card, .wiz-search-item');
      if (!btn) return;
      if (releaseTimer) { clearTimeout(releaseTimer); releaseTimer = null; }
      if (activeBtn && activeBtn !== btn) clearPress(activeBtn);
      activeBtn = btn;
      pressedAt = Date.now();
      btn.classList.remove('is-balloon-release');
      btn.classList.add('is-squished');
    }, { passive: true });
    window.addEventListener('pointerup', release, { passive: true });
    window.addEventListener('pointercancel', release, { passive: true });
    window.addEventListener('blur', release);
  })();

  function toast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    toastContainer.appendChild(el);
    const low = String(message || '').toLowerCase();
    if (low.includes('error') || low.includes('no se pudo') || low.includes('tope') || low.includes('ocupado') || low.includes('falta')) {
      GoClassSound.warning();
    } else if (low.includes('guardad') || low.includes('listo') || low.includes('subidos') || low.includes('descargados') || low.includes('cread') || low.includes('actualizad') || low.includes('aplicad')) {
      GoClassSound.success();
    }
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  let activeModalOnClose = null;

  function closeModal() {
    const cb = activeModalOnClose;
    activeModalOnClose = null;
    if (typeof cb === 'function') {
      try { cb(); } catch (_) {}
    }
    modalRoot.classList.add('hidden');
    modalRoot.classList.remove('is-fullscreen');
    modalRoot.innerHTML = '';
  }

  function openModal(html, onReady, opts = {}) {
    if (typeof activeModalOnClose === 'function') {
      const prevCb = activeModalOnClose;
      activeModalOnClose = null;
      try { prevCb(); } catch (_) {}
    }
    activeModalOnClose = typeof opts?.onClose === 'function' ? opts.onClose : null;
    const isFull = Boolean(opts && opts.fullscreen);
    modalRoot.classList.toggle('is-fullscreen', isFull);
    modalRoot.innerHTML = `<div class="modal-card ${isFull ? 'is-fullscreen-stage' : ''}">${html}</div>`;
    modalRoot.classList.remove('hidden');
    modalRoot.querySelectorAll('[data-close-modal]').forEach((b) => {
      b.addEventListener('click', closeModal);
    });
    if (typeof onReady === 'function') onReady(modalRoot);
  }

  function confirmHold({ title = 'Confirmar acción', message = '', holdLabel = 'Mantén presionado para confirmar', holdMs = 1400, onConfirm }) {
    const safeEsc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    openModal(`
      <h3 style="margin-top:0;color:var(--danger);">⚠️ ${safeEsc(title)}</h3>
      <p style="font-size:0.9rem;color:var(--text-muted);line-height:1.45;">${safeEsc(message)}</p>
      <p id="hold-hint" style="font-size:0.78rem;color:var(--danger);font-weight:600;margin:0.5rem 0 0.9rem;">
        Para evitar borrados accidentales, mantén presionado el botón rojo durante ${(holdMs / 1000).toFixed(1)} segundos.
      </p>
      <div style="display:flex;justify-content:flex-end;gap:0.5rem;flex-wrap:wrap;">
        <button type="button" class="btn" data-close-modal>Cancelar</button>
        <button type="button" id="hold-confirm-btn" class="btn btn-hold-danger">
          <span class="hold-fill"></span>
          <span class="hold-text">${safeEsc(holdLabel)}</span>
        </button>
      </div>
    `, (modal) => {
      const btn = modal.querySelector('#hold-confirm-btn');
      const fill = btn.querySelector('.hold-fill');
      const hint = modal.querySelector('#hold-hint');
      let rafId = null;
      let startTs = 0;
      let completed = false;

      function cancelHold(showHint) {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = null;
        startTs = 0;
        btn.classList.remove('is-holding');
        fill.style.width = '0%';
        if (showHint && !completed) {
          hint.textContent = `Sostén el botón sin soltar durante ${(holdMs / 1000).toFixed(1)} s para confirmar.`;
        }
      }

      function tick(ts) {
        if (!startTs) startTs = ts;
        const pct = Math.min(100, ((ts - startTs) / holdMs) * 100);
        fill.style.width = `${pct}%`;
        if (pct >= 100) {
          completed = true;
          cancelHold(false);
          closeModal();
          if (typeof onConfirm === 'function') onConfirm();
          return;
        }
        rafId = requestAnimationFrame(tick);
      }

      function startHold(e) {
        if (e.type === 'keydown' && e.key !== ' ' && e.key !== 'Enter') return;
        if (e.type === 'keydown' && e.repeat) return;
        e.preventDefault();
        if (rafId || completed) return;
        btn.classList.add('is-holding');
        rafId = requestAnimationFrame(tick);
      }

      btn.addEventListener('pointerdown', startHold);
      btn.addEventListener('pointerup', () => cancelHold(true));
      btn.addEventListener('pointerleave', () => cancelHold(false));
      btn.addEventListener('pointercancel', () => cancelHold(false));
      btn.addEventListener('keydown', startHold);
      btn.addEventListener('keyup', () => cancelHold(true));
    });
  }

  modalRoot.addEventListener('click', (e) => {
    if (e.target === modalRoot) closeModal();
  });

  // Evitar que la rueda del mouse cambie números por accidente al hacer scroll
  document.addEventListener('wheel', () => {
    if (document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.type === 'number') {
      document.activeElement.blur();
    }
  }, { passive: true });

  function hexToRgba(hex, alpha) {
    const clean = (hex || '#1d4ed8').replace('#', '');
    if (clean.length !== 6) return `rgba(29, 78, 216, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function applyBranding() {
    const { branding, settings, tenantId } = db.state;
    const isInsideApp = Boolean(session.role);
    const activePrimary = isInsideApp ? (branding.primaryColor || '#1d4ed8') : '#1d4ed8';
    const activeAccent = isInsideApp ? (branding.accentColor || '#0ea5e9') : '#0ea5e9';
    const root = document.documentElement;
    root.style.setProperty('--brand-primary', activePrimary);
    root.style.setProperty('--brand-primary-dark', activePrimary);
    root.style.setProperty('--brand-primary-soft', hexToRgba(activePrimary, 0.12));
    root.style.setProperty('--brand-accent', activeAccent);

    const isMainIbc = tenantId === 'colegio-principal';
    const displaySchoolName = (isMainIbc && (!branding.schoolName || branding.schoolName === 'GO CLASS'))
      ? 'IBC Quezaltepeque'
      : (branding.schoolName || 'GO CLASS');

    document.title = isInsideApp ? `${displaySchoolName} · GO CLASS v1.3` : 'GO CLASS v1.3';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', activePrimary);

    const logoSrc = (branding.logoDataUrl && !(isMainIbc && branding.logoDataUrl === './assets/icon.svg'))
      ? branding.logoDataUrl
      : (isMainIbc ? './assets/ibc-logo.png' : './assets/icon.svg');
    const topbarLogo = document.getElementById('topbar-logo-img');
    if (topbarLogo) topbarLogo.src = logoSrc;
    ['splash-logo-img', 'auth-logo-img'].forEach((id) => {
      const img = document.getElementById(id);
      if (img) img.src = './assets/icon.svg';
    });

    document.getElementById('splash-title').textContent = 'GO CLASS';
    document.getElementById('auth-school-name').textContent = 'GO CLASS';
    document.getElementById('auth-school-tagline').textContent = 'Plataforma Escolar';
    document.getElementById('topbar-school-name').textContent = displaySchoolName;
  }

  function getTabsForRole(role) {
    if (role === 'director') {
      return [
        { id: 'director-overview', icon: ico('building', 19), label: 'Dirección' },
        { id: 'director-teachers', icon: ico('calendar', 19), label: 'Horarios' },
        { id: 'director-config', icon: ico('sliders', 19), label: 'Configuración' }
      ];
    }
    if (role === 'teacher') {
      return [
        { id: 'teacher-classroom', icon: ico('home', 19), label: 'Inicio' }
      ];
    }
    if (role === 'student') {
      return [
        { id: 'student-portal', icon: ico('graduation', 19), label: 'Mi Portal' }
      ];
    }
    if (role === 'admin') {
      return [
        { id: 'admin-master', icon: ico('key', 19), label: 'Admin' },
        { id: 'director-overview', icon: ico('building', 19), label: 'Dirección' },
        { id: 'director-teachers', icon: ico('calendar', 19), label: 'Horarios' },
        { id: 'director-config', icon: ico('sliders', 19), label: 'Configuración' },
        { id: 'teacher-classroom', icon: ico('book', 19), label: 'Aula' },
        { id: 'student-portal', icon: ico('graduation', 19), label: 'Estudiante' }
      ];
    }
    return [];
  }

  function roleLabel(role) {
    return {
      director: 'Director / Coord.',
      teacher: 'Docente',
      student: 'Estudiante',
      admin: 'Admin Master'
    }[role] || 'Invitado';
  }

  function enterRole(role, extra = {}) {
    session.role = role;
    session.userId = extra.userId || null;
    session.email = extra.email || null;
    session.isTester = Boolean(extra.isTester || global.__goClassTesterMode);
    session.veyon = Boolean(extra.veyon);
    session.lockedGrade = extra.lockedGrade || '';
    session.lockedSection = extra.lockedSection || '';
    const tabs = getTabsForRole(role);
    session.activeTab = tabs[0]?.id || null;
    saveSession();

    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) logoutBtn.style.display = session.veyon ? 'none' : '';

    db.configureRoleSync(role === 'admin' ? 'director' : role);

    authView.classList.add('hidden');
    appShell.classList.remove('hidden');
    applyBranding();
    render();
  }

  const DEMO_START_KEY = 'goclass_free_demo_start_v1';
  const DEMO_DAYS = 7;

  function getDemoStatus() {
    let startIso = '';
    try {
      startIso = localStorage.getItem(DEMO_START_KEY) || '';
      if (!startIso) {
        startIso = new Date().toISOString();
        localStorage.setItem(DEMO_START_KEY, startIso);
      }
    } catch (_) {
      startIso = new Date().toISOString();
    }
    const startMs = Date.parse(startIso) || Date.now();
    const elapsedDays = Math.max(0, Math.floor((Date.now() - startMs) / 86400000));
    const daysLeft = Math.max(0, DEMO_DAYS - elapsedDays);
    return { startIso, daysLeft, expired: daysLeft <= 0 };
  }

  function startFreeDemo() {
    const st = getDemoStatus();
    if (st.expired) {
      authView.classList.remove('hidden');
      openModal(`
        <h3 style="margin-top:0;">Tu prueba gratuita de 7 días finalizó</h3>
        <p style="font-size:0.9rem;color:var(--text-muted);line-height:1.5;">
          Ya conociste cómo funciona GO CLASS. Activa el <strong>Plan Completo</strong> para usar el Horario Automático sin límites, sincronización en la nube, carnés QR y marca de tu colegio.
        </p>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;justify-content:flex-end;margin-top:1rem;">
          <a href="./planes.html" class="btn btn-sm" style="text-decoration:none;">Ver Planes</a>
          <a href="https://wa.me/50235152406?text=${encodeURIComponent('Hola, terminé mi prueba de 7 días y quiero activar el Plan Completo de GO CLASS.')}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary" style="text-decoration:none;">Activar por WhatsApp (3515-2406)</a>
          <button type="button" class="btn btn-sm" data-close-modal>Cerrar</button>
        </div>
      `);
      return;
    }
    global.__goClassDemoMode = true;
    db.switchTenant('demo-prueba-libre');
    if (!db.state.branding?.schoolName || db.state.branding.schoolName === 'GO CLASS') {
      db.updateBranding({ schoolName: 'Mi Colegio (Prueba)' });
    }
    enterRole('director', { email: 'prueba@goclass.local', isDemo: true });
    toast(`Prueba Libre activa · te quedan ${st.daysLeft} día(s). Guardado solo en este dispositivo.`);
  }

  function logoutToRoleSelect() {
    const wasTester = Boolean(session.isTester || global.__goClassTesterMode);
    const wasDemo = Boolean(global.__goClassDemoMode);
    global.__goClassDemoMode = false;
    session.role = null;
    session.activeTab = null;
    session.userId = null;
    session.email = null;
    session.isTester = false;
    session.veyon = false;
    session.lockedGrade = '';
    session.lockedSection = '';
    saveSession();
    if (db.setAuthToken) db.setAuthToken('');
    if (db.setGoogleDriveToken) db.setGoogleDriveToken('');
    if (wasTester) {
      restoreTesterSandbox();
    } else if (wasDemo && db.state.tenantId === 'demo-prueba-libre') {
      const realTenant = (db.meta?.tenants || []).find((t) => t && t !== 'demo-prueba-libre') || 'colegio-principal';
      try { db.switchTenant(realTenant); } catch (_) {}
    }
    db.configureRoleSync(null);
    appShell.classList.add('hidden');
    authView.classList.remove('hidden');
    applyBranding();
    if (wasTester) {
      toast('Cambios de prueba borrados. Todo volvió a su estado normal.');
    }
  }

  function renderNav(tabs) {
    const buildButtons = () => tabs.map((t) => `
      <button type="button" class="nav-item ${t.id === session.activeTab ? 'active' : ''}" data-nav-tab="${t.id}">
        <span>${t.icon}</span>
        <span>${t.label}</span>
      </button>
    `).join('');

    sidebarNav.innerHTML = buildButtons();
    bottomNav.innerHTML = buildButtons();

    [sidebarNav, bottomNav].forEach((nav) => {
      nav.querySelectorAll('[data-nav-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextTab = btn.dataset.navTab;
          if (nextTab === session.activeTab) {
            if (nextTab === 'teacher-classroom' && global.GoClassTeacherView?.goHome?.()) {
              if (GoClassSound) GoClassSound.tap();
              render();
            }
            return;
          }
          mainContent.classList.remove('is-tab-entering');
          mainContent.classList.add('is-tab-leaving');
          setTimeout(() => {
            mainContent.classList.remove('is-tab-leaving');
            session.activeTab = nextTab;
            forceNextViewAnim = true;
            render();
          }, 125);
        });
      });
    });
  }

  // Gesto seguro en Configuración (móvil/PC): deslizar → vuelve al menú con arrastre animado, protegiendo tablas y horarios
  (() => {
    let sx = 0;
    let sy = 0;
    let dx = 0;
    let active = false;
    let lockedAxis = '';
    const isScrollableX = (node) => {
      let cur = node;
      while (cur && cur !== mainContent && cur !== document.body) {
        if (cur.scrollWidth > cur.clientWidth + 4) return true;
        cur = cur.parentElement;
      }
      return false;
    };
    const reset = (animate = true) => {
      if (animate) {
        mainContent.style.transition = 'transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.22s ease';
      }
      mainContent.style.transform = '';
      mainContent.style.opacity = '';
      if (animate) setTimeout(() => { mainContent.style.transition = ''; }, 300);
    };
    mainContent.addEventListener('pointerdown', (e) => {
      active = false;
      lockedAxis = '';
      dx = 0;
      if (e.button !== undefined && e.button !== 0) return;
      if (!mainContent.querySelector('#ios-cfg-back')) return;
      if (e.target.closest('button, a, input, textarea, select, label, table, th, td, [draggable="true"], .schedule-grid, .schedule-scroll, .board-scroll, .table-wrap, .notice-strip, .tc-tabs')) return;
      if (isScrollableX(e.target)) return;
      sx = e.clientX;
      sy = e.clientY;
      active = true;
    });
    window.addEventListener('pointermove', (e) => {
      if (!active) return;
      const curDx = e.clientX - sx;
      const curDy = e.clientY - sy;
      if (!lockedAxis) {
        if (Math.abs(curDx) < 8 && Math.abs(curDy) < 8) return;
        lockedAxis = (curDx > 0 && curDx > Math.abs(curDy) * 1.2) ? 'x' : 'y';
      }
      if (lockedAxis !== 'x') {
        active = false;
        reset(true);
        return;
      }
      dx = Math.max(0, Math.min(180, curDx));
      mainContent.style.transition = 'none';
      mainContent.style.transform = `translate3d(${dx}px, 0, 0) rotate(${(dx * 0.015).toFixed(2)}deg)`;
      mainContent.style.opacity = Math.max(0.68, 1 - dx / 460).toFixed(2);
    });
    const finish = () => {
      if (!active) return;
      active = false;
      const finalDx = dx;
      dx = 0;
      const backBtn = mainContent.querySelector('#ios-cfg-back');
      if (lockedAxis !== 'x' || finalDx < 64 || !backBtn) {
        reset(true);
        return;
      }
      mainContent.style.transition = 'transform 0.16s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.16s ease';
      mainContent.style.transform = 'translate3d(130px, 0, 0) rotate(2deg)';
      mainContent.style.opacity = '0';
      setTimeout(() => {
        mainContent.style.transition = '';
        mainContent.style.transform = '';
        mainContent.style.opacity = '';
        backBtn.click();
      }, 150);
    };
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  })();

  let lastAnimatedTab = null;
  let forceNextViewAnim = false;
  document.addEventListener('click', (e) => {
    if (e.target.closest('.nav-item, .tc-tab-btn, [data-open-cfg], [data-tc-tab], [data-st-tab], [data-sc-mode], [data-enter-class], #ios-cfg-back')) {
      forceNextViewAnim = true;
    }
  }, true);

  function render() {
    if (!session.role) return;

    const tabChanged = session.activeTab !== lastAnimatedTab || forceNextViewAnim;
    forceNextViewAnim = false;
    lastAnimatedTab = session.activeTab;
    mainContent.classList.remove('is-tab-entering');

    const isTesterNow = Boolean(session.isTester || global.__goClassTesterMode);
    const isDemoNow = Boolean(global.__goClassDemoMode);
    document.getElementById('topbar-role-badge').textContent =
      isDemoNow ? `${roleLabel(session.role)} · Prueba Libre` :
      isTesterNow ? `${roleLabel(session.role)} · Tester` :
      (db.isMasterEmail(session.email) && session.role === 'admin') ? 'Hola Master' : roleLabel(session.role);
    const masterSwitch = document.getElementById('master-mode-switcher');
    if (masterSwitch) {
      const isMaster = !isTesterNow && !isDemoNow && db.isMasterEmail(session.email) && !session.veyon;
      const canShowSwitch = (isMaster || isTesterNow) && !session.veyon && !isDemoNow;
      masterSwitch.classList.toggle('hidden', !canShowSwitch);
      const adminOpt = masterSwitch.querySelector('option[value="admin"]');
      if (adminOpt) adminOpt.hidden = isTesterNow && !db.isMasterEmail(session.email);
      if (canShowSwitch) masterSwitch.value = session.role;
    }
    const syncBadge = document.getElementById('topbar-sync-badge');
    if (syncBadge) {
      const showTechBadges = !isTesterNow && db.isMasterEmail(session.email) && session.role === 'admin';
      syncBadge.classList.toggle('hidden', !showTechBadges);
      syncBadge.textContent =
        db.syncMode === 'supabase-realtime-ws' ? 'Supabase WS' :
        db.syncMode.includes('polling') ? 'Polling 5m' : 'Realtime Local';
      const labBtnTop = document.getElementById('toggle-lab-btn');
      if (labBtnTop) labBtnTop.classList.toggle('hidden', !showTechBadges);
      const guideBtnTop = document.getElementById('open-role-guide-btn');
      if (guideBtnTop) guideBtnTop.classList.toggle('hidden', !showTechBadges);
      const clockTop = document.getElementById('topbar-clock');
      if (clockTop) clockTop.classList.toggle('hidden', session.role === 'teacher');
    }

    const tabs = getTabsForRole(session.role);
    renderNav(tabs);

    const ctx = {
      session,
      applyBranding,
      render,
      toast,
      openModal,
      closeModal,
      confirmHold,
      sound: GoClassSound
    };

    if (!isDemoNow && !isTesterNow && session.role !== 'admin' && !db.isMasterEmail(session.email) && db.isSubscriptionExpired()) {
      const subInfo = db.getSubscriptionInfo();
      const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const schoolTitle = escHtml(db.state.branding?.schoolName || 'tu establecimiento');
      mainContent.innerHTML = `
        <section class="card" style="max-width:560px;margin:2rem auto;padding:1.6rem;text-align:center;">
          <h2 style="margin:0 0 0.5rem;">Suscripción vencida</h2>
          <p style="margin:0 0 1.1rem;color:var(--text-muted);font-size:0.94rem;line-height:1.5;">
            El acceso de <strong>${schoolTitle}</strong> venció el <strong>${escHtml(subInfo.planExpiresAt)}</strong>. Tus datos siguen guardados y no se han borrado.
          </p>
          ${session.role === 'director' ? `
            <div style="display:flex;gap:0.6rem;justify-content:center;flex-wrap:wrap;">
              <a href="https://wa.me/50235152406?text=${encodeURIComponent(`Hola, deseo renovar la suscripción de ${db.state.branding?.schoolName || db.state.tenantId} en GO CLASS.`)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary" style="text-decoration:none;">Renovar por WhatsApp (3515-2406)</a>
              <a href="./planes.html" class="btn" style="text-decoration:none;">Ver Planes</a>
            </div>
          ` : `
            <p style="margin:0;font-weight:700;color:var(--brand-primary);">Avisa a Dirección para reactivar el acceso del establecimiento.</p>
          `}
        </section>
      `;
      return;
    }

    switch (session.activeTab) {
      case 'admin-master':
        global.GoClassAdminView.renderAdminMasterView(mainContent, ctx);
        break;
      case 'director-overview':
        global.GoClassDirectorViews.renderDirectorOverview(mainContent, ctx);
        break;
      case 'director-students':
        if (global.GoClassScheduleViews?.openConfigSection) {
          global.GoClassScheduleViews.openConfigSection('students');
        }
        session.activeTab = 'director-config';
        global.GoClassScheduleViews.renderConfigOnly(mainContent, ctx);
        break;
      case 'director-teachers':
        global.GoClassScheduleViews.renderBoardOnly(mainContent, ctx);
        break;
      case 'director-config':
        global.GoClassScheduleViews.renderConfigOnly(mainContent, ctx);
        break;
      case 'teacher-classroom':
        global.GoClassTeacherView.renderTeacherView(mainContent, ctx);
        break;
      case 'student-portal':
        global.GoClassStudentView.renderStudentView(mainContent, ctx);
        break;
      default:
        mainContent.innerHTML = '';
    }
    if (global.GoClassListen && typeof global.GoClassListen.mountContextBar === 'function') {
      global.GoClassListen.mountContextBar(mainContent, ctx);
    }
    if (isDemoNow) {
      const ds = getDemoStatus();
      const banner = document.createElement('div');
      banner.className = 'alert-banner alert-warning';
      banner.style.cssText = 'margin-bottom:0.85rem;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;font-size:0.82rem;';
      banner.innerHTML = `
        <span><strong>Prueba Libre (${ds.daysLeft} día${ds.daysLeft === 1 ? '' : 's'} restante${ds.daysLeft === 1 ? '' : 's'}):</strong> guardada solo en este dispositivo · tope de 2 secciones, 4 docentes y 15 alumnos.</span>
        <a href="./planes.html" class="btn btn-sm btn-primary" style="text-decoration:none;">Activar Plan Completo</a>
      `;
      mainContent.prepend(banner);
    }
    if (tabChanged) {
      void mainContent.offsetWidth;
      mainContent.classList.add('is-tab-entering');
    }
  }

  // Easter Egg: 5 toques consecutivos en el logo para abrir Consola Admin Master
  let logoTapCount = 0;
  let logoTapTimer = null;

  function openMasterKeyModal() {
    const hasKey = db.hasMasterKey();
    openModal(`
      <h3 style="margin-top:0;">🔑 Consola Admin Master (Easter Egg)</h3>
      <p style="font-size:0.86rem;color:var(--text-muted);">
        ${hasKey
          ? 'Ingresa la clave maestra para acceder al panel Super-Admin de marca blanca y auditoría de tablas.'
          : 'Configuración inicial local: define una clave maestra (se guarda con hash SHA-256) para proteger tu Consola Admin Master.'}
      </p>
      <form id="master-key-form">
        <div class="field">
          <label for="mk-input">Clave Maestra</label>
          <input id="mk-input" type="password" class="input" placeholder="Mínimo 4 caracteres" required autofocus />
        </div>
        ${!hasKey ? `
          <div class="field">
            <label for="mk-confirm">Confirmar Clave Maestra</label>
            <input id="mk-confirm" type="password" class="input" required />
          </div>
        ` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-top:0.85rem;">
          ${hasKey ? '<button type="button" id="mk-reset-local" class="btn btn-sm">Restablecer clave local</button>' : '<span></span>'}
          <div style="display:flex;gap:0.5rem;">
            <button type="button" class="btn" data-close-modal>Cancelar</button>
            <button type="submit" class="btn btn-primary">${hasKey ? 'Validar y Entrar' : 'Crear Clave y Entrar'}</button>
          </div>
        </div>
      </form>
    `, (modal) => {
      const form = modal.querySelector('#master-key-form');
      const resetBtn = modal.querySelector('#mk-reset-local');
      if (resetBtn) {
        resetBtn.addEventListener('click', async () => {
          await db.resetLocalMasterKey();
          closeModal();
          openMasterKeyModal();
          toast('Clave local restablecida. Define una nueva.');
        });
      }

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const key = modal.querySelector('#mk-input').value;
        if (!hasKey) {
          const confirmVal = modal.querySelector('#mk-confirm').value;
          if (key.length < 4) return toast('Usa al menos 4 caracteres.');
          if (key !== confirmVal) return toast('Las claves no coinciden.');
          await db.setMasterKey(key);
          closeModal();
          enterRole('admin');
          toast('Clave maestra configurada. Bienvenido a Admin Master.');
        } else {
          const ok = await db.verifyMasterKey(key);
          if (!ok) return toast('Clave maestra incorrecta.');
          closeModal();
          enterRole('admin');
          toast('Acceso autorizado a Consola Admin Master.');
        }
      });
    });
  }

  document.getElementById('auth-logo-btn').addEventListener('click', () => {
    logoTapCount++;
    clearTimeout(logoTapTimer);
    logoTapTimer = setTimeout(() => {
      logoTapCount = 0;
    }, 3500);

    if (logoTapCount >= 5) {
      logoTapCount = 0;
      clearTimeout(logoTapTimer);
      openMasterKeyModal();
    }
  });

  function openTeacherOnboardingModal({ email, fullName = '' }) {
    const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const teachers = db.state.teachers || [];
    const unlinked = teachers.filter((t) => !(t.email || '').trim());
    const listToShow = unlinked.length > 0 ? unlinked : teachers;
    const subjects = db.state.subjects || [];
    const uniqueSubNames = Array.from(new Set(subjects.map((s) => s.name).filter(Boolean)));

    const renderCreateForm = (modal) => {
      const target = modal.querySelector('.modal-card') || modal;
      target.innerHTML = `
        <h3 style="margin-top:0;">Registro de Docente Nuevo</h3>
        <p style="font-size:0.84rem;color:var(--text-muted);margin-top:0.2rem;">
          Completa tus datos para crear y vincular tu perfil docente.
        </p>
        <form id="tc-onboard-create-form">
          <div class="field">
            <label for="tc-ob-name">Nombre completo</label>
            <input id="tc-ob-name" class="input" value="${escHtml(fullName)}" placeholder="Prof. Nombre Apellido" required />
          </div>
          <div class="field">
            <label for="tc-ob-email">Correo de Google</label>
            <input id="tc-ob-email" type="email" class="input" value="${escHtml(email)}" readonly />
          </div>
          <div class="field">
            <label for="tc-ob-spec">Especialidad</label>
            <input id="tc-ob-spec" class="input" placeholder="ej. Computación, Matemática, General" value="General" />
          </div>
          ${uniqueSubNames.length ? `
            <div class="field">
              <label>Materias que impartes (opcional)</label>
              <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:0.25rem;">Dirección asignará tus días, horas y secciones en el horario.</div>
              <div style="display:flex;gap:0.35rem;flex-wrap:wrap;max-height:140px;overflow:auto;padding:0.2rem 0;">
                ${uniqueSubNames.map((sub) => {
                  const subLow = sub.toLowerCase();
                  const assignedOwners = Array.from(new Set(
                    teachers
                      .filter((tc) => (tc.subjects || []).some((s) => String(s || '').toLowerCase() === subLow) ||
                        (db.state.schedules || []).some((sc) => !sc.isFree && sc.teacherId === tc.id && String(sc.subject || '').toLowerCase() === subLow))
                      .map((tc) => tc.fullName)
                  ));
                  const ownerHint = assignedOwners.length === 1
                    ? `Ya: ${assignedOwners[0]}`
                    : assignedOwners.length > 1
                      ? `Ya: ${assignedOwners.length} docentes`
                      : '';
                  return `
                    <label style="display:inline-flex;align-items:center;gap:0.28rem;font-size:0.78rem;background:var(--surface-muted);padding:0.24rem 0.52rem;border-radius:8px;border:1px solid ${ownerHint ? 'rgba(245,158,11,0.45)' : 'var(--border)'};cursor:pointer;">
                      <input type="checkbox" name="tc-ob-subs" value="${escHtml(sub)}" /> ${escHtml(sub)}${ownerHint ? ` <span style="font-size:0.68rem;color:#d97706;font-weight:700;">(${escHtml(ownerHint)})</span>` : ''}
                    </label>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}
          <div style="display:flex;justify-content:flex-end;gap:0.5rem;flex-wrap:wrap;">
            ${listToShow.length ? `<button type="button" id="tc-ob-back-list" class="btn">Volver a la lista</button>` : `<button type="button" class="btn" data-close-modal>Cancelar</button>`}
            <button type="submit" class="btn btn-primary">Guardar y entrar</button>
          </div>
        </form>
      `;
      const cancelBtn = target.querySelector('[data-close-modal]');
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
      const backBtn = target.querySelector('#tc-ob-back-list');
      if (backBtn) backBtn.addEventListener('click', () => openTeacherOnboardingModal({ email, fullName }));
      target.querySelector('#tc-onboard-create-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const nameVal = target.querySelector('#tc-ob-name').value.trim();
        if (!nameVal) return toast('Escribe tu nombre completo.');
        const pickedSubs = Array.from(target.querySelectorAll('input[name="tc-ob-subs"]:checked')).map((i) => i.value);
        try {
          const [created] = db.addTeachersBulkOrSingle([{
            fullName: nameVal,
            email,
            specialty: target.querySelector('#tc-ob-spec').value.trim() || 'General',
            subjects: pickedSubs
          }]);
          closeModal();
          enterRole('teacher', { email, userId: created.id, isTester: Boolean(global.__goClassTesterMode) });
          toast(`Perfil creado y vinculado: ${created.fullName}`);
        } catch (err) {
          toast(err.message || 'No se pudo crear el perfil docente.');
        }
      });
    };

    if (listToShow.length === 0) {
      openModal('<div></div>', (modal) => renderCreateForm(modal));
      return;
    }

    openModal(`
      <h3 style="margin-top:0;">¿Cuál docente eres?</h3>
      <p style="font-size:0.84rem;color:var(--text-muted);margin-top:0.2rem;">
        Elige tu nombre para vincularlo con <strong>${escHtml(email)}</strong>:
      </p>
      <div style="display:grid;gap:0.45rem;max-height:250px;overflow:auto;margin:0.75rem 0;">
        ${listToShow.map((tc) => `
          <button type="button" class="btn" style="justify-content:space-between;text-align:left;" data-link-teacher="${escHtml(tc.id)}">
            <span><strong>${escHtml(tc.fullName)}</strong><br><small style="color:var(--text-muted);font-weight:500;">${escHtml(tc.specialty || 'Docente')}${tc.email ? ` · ${escHtml(tc.email)}` : ''}</small></span>
            <span style="color:var(--brand-primary);font-weight:700;">Vincular ›</span>
          </button>
        `).join('')}
      </div>
      <div style="display:flex;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;border-top:1px solid var(--border);padding-top:0.75rem;">
        <button type="button" class="btn" data-close-modal>Cancelar</button>
        <button type="button" id="tc-ob-new-btn" class="btn btn-primary">Soy docente nuevo</button>
      </div>
    `, (modal) => {
      modal.querySelectorAll('[data-link-teacher]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tc = db.state.teachers.find((x) => x.id === btn.dataset.linkTeacher);
          if (!tc) return;
          db.updateTeacher(tc.id, { email });
          closeModal();
          enterRole('teacher', { email, userId: tc.id, isTester: Boolean(global.__goClassTesterMode) });
          toast(`Cuenta vinculada a ${tc.fullName}.`);
        });
      });
      modal.querySelector('#tc-ob-new-btn').addEventListener('click', () => renderCreateForm(modal));
    });
  }

  // Botón temporal: Invitado Tester (aísla los cambios y los borra al salir)
  const guestTesterBtn = document.getElementById('open-guest-tester-btn');
  if (guestTesterBtn) {
    guestTesterBtn.addEventListener('click', () => {
      openModal(`
        <h3 style="margin-top:0;">Invitado como Tester</h3>
        <p style="font-size:0.84rem;color:var(--text-muted);margin-top:0.2rem;">
          Prueba la app como usuario nuevo. Los cambios no se suben a la nube y se borran al cerrar sesión.
        </p>
        <form id="guest-tester-form">
          <div class="field">
            <label for="gt-role">Rol inicial</label>
            <select id="gt-role" class="select">
              <option value="teacher">Docente</option>
              <option value="director">Director / Coordinador</option>
              <option value="student">Estudiante</option>
            </select>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:0.5rem;margin-top:0.85rem;">
            <button type="button" class="btn" data-close-modal>Cancelar</button>
            <button type="submit" class="btn btn-primary">Entrar</button>
          </div>
        </form>
      `, (modal) => {
        modal.querySelector('#guest-tester-form').addEventListener('submit', (ev) => {
          ev.preventDefault();
          const email = 'invitado@tester.local';
          const role = modal.querySelector('#gt-role').value;
          beginTesterSandbox();
          global.GoClassWizard?.resetTesterWizards?.();
          closeModal();
          if (role === 'teacher') {
            openTeacherOnboardingModal({ email, fullName: 'Docente Invitado' });
            return;
          }
          enterRole(role, { email, userId: null, isTester: true });
          toast('Modo Tester activo: al salir se borran los cambios.');
        });
      });
    });
  }

  // Selector de roles (Director, Docente y Estudiante requieren Google)
  document.querySelectorAll('.role-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const role = btn.dataset.role;
      if (role === 'director' || role === 'teacher' || role === 'student') {
        if (session.email) {
          if (role === 'director' && !db.isDirectorEmail(session.email)) {
            toast('Tu correo no está autorizado para entrar a Dirección.');
            return;
          }
          if (role === 'teacher') {
            const matchedTc = db.state.teachers.find((t) => (t.email || '').toLowerCase() === session.email.toLowerCase());
            if (!matchedTc) {
              openTeacherOnboardingModal({ email: session.email, fullName: session.email.split('@')[0] });
              return;
            }
            enterRole('teacher', { email: session.email, userId: matchedTc.id });
            return;
          }
          if (role === 'student') {
            const matchedSt = db.state.students.find((s) => (s.email || '').toLowerCase() === session.email.toLowerCase());
            enterRole('student', { email: session.email, userId: matchedSt?.id || null });
            return;
          }
          enterRole(role, { email: session.email, userId: session.userId });
          return;
        }
        const dirCode = role === 'director' ? db.getDirectorAccessCode() : '';
        if (!dirCode) {
          try { sessionStorage.setItem('goclass_pending_role', role); } catch (_) {}
          openGoogleSignInModal(role);
          return;
        }
        openModal(`
          <h3 style="margin-top:0;">Acceso a Dirección</h3>
          <p style="font-size:0.86rem;color:var(--text-muted);">
            Ingresa con la contraseña de Dirección o inicia sesión con tu correo de Google.
          </p>
          <form id="dir-code-login-form" style="display:flex;gap:0.45rem;margin:0.75rem 0;">
            <input id="dir-code-input" type="password" class="input" placeholder="Contraseña de Dirección" required />
            <button type="submit" class="btn btn-primary">Entrar</button>
          </form>
          <div style="display:flex;justify-content:flex-end;gap:0.5rem;flex-wrap:wrap;">
            <button type="button" class="btn" data-close-modal>Cancelar</button>
            <button type="button" id="role-req-google-btn" class="btn">Ingresar con Google</button>
          </div>
        `, (modal) => {
          const codeForm = modal.querySelector('#dir-code-login-form');
          if (codeForm) {
            codeForm.addEventListener('submit', (ev) => {
              ev.preventDefault();
              const val = modal.querySelector('#dir-code-input').value;
              if (!db.verifyDirectorAccessCode(val)) {
                toast('Contraseña incorrecta.');
                return;
              }
              closeModal();
              enterRole('director', { email: `director@${db.state.tenantId}` });
              toast('Bienvenido a Dirección.');
            });
          }
          modal.querySelector('#role-req-google-btn').addEventListener('click', () => {
            try { sessionStorage.setItem('goclass_pending_role', role); } catch (_) {}
            closeModal();
            openGoogleSignInModal(role);
          });
        });
        return;
      }
      enterRole(role);
    });
  });

  // Inicio de sesión con Google directo vía Google Identity Services (evita mostrar supabase.co)
  const GOOGLE_GIS_CLIENT_ID = '473771087833-i23j4ukg8fq6n44qp7icdb304696075j.apps.googleusercontent.com';
  async function exchangeGoogleIdToken(idToken) {
    const base = db.meta.supabaseUrl.replace(/\/$/, '');
    const res = await fetch(`${base}/auth/v1/token?grant_type=id_token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: db.meta.supabaseAnonKey
      },
      body: JSON.stringify({ provider: 'google', id_token: idToken })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || data.msg || data.error || 'No se pudo validar tu cuenta con Google.');
    }
    closeModal();
    window.location.hash = `access_token=${encodeURIComponent(data.access_token)}`;
    await handleSupabaseOAuthCallback();
  }

  function startLegacySupabaseOAuth() {
    const redirectTo = encodeURIComponent(window.location.origin + window.location.pathname + (window.location.search || ''));
    window.location.href = `${db.meta.supabaseUrl.replace(/\/$/, '')}/auth/v1/authorize?provider=google&redirect_to=${redirectTo}`;
  }

  // Inicio de sesión con Google directo desde cada rol (acepta cuentas personales @gmail.com o dominio opcional)
  function openGoogleSignInModal(roleHint = '') {
    const domain = (db.state.settings.oauthDomain || '').trim();
    const roleLabel = roleHint === 'director' ? 'Director / Coordinador' : roleHint === 'teacher' ? 'Docente' : roleHint === 'student' ? 'Estudiante' : '';
    if (db.meta.supabaseUrl && db.meta.supabaseAnonKey) {
      if (window.google?.accounts?.id && GOOGLE_GIS_CLIENT_ID) {
        openModal(`
          <h3 style="margin-top:0;text-align:center;">Ingresar con Google</h3>
          <p style="font-size:0.86rem;color:var(--text-muted);text-align:center;margin-bottom:1rem;">
            Continúa con tu cuenta de Google para acceder${roleLabel ? ` como <strong>${roleLabel}</strong>` : ' a <strong>GO CLASS</strong>'}.
          </p>
          <div id="gis-btn-slot" style="display:flex;justify-content:center;min-height:44px;margin-bottom:0.85rem;"></div>
          <div style="display:flex;justify-content:flex-end;align-items:center;gap:0.5rem;flex-wrap:wrap;">
            <button type="button" id="gis-fallback-btn" class="btn btn-sm hidden" style="margin-right:auto;font-size:0.74rem;color:var(--text-muted);">Usar otro método</button>
            <button type="button" class="btn btn-sm" data-close-modal>Cancelar</button>
          </div>
        `, (modal) => {
          const fallbackBtn = modal.querySelector('#gis-fallback-btn');
          fallbackBtn.addEventListener('click', startLegacySupabaseOAuth);
          try {
            window.google.accounts.id.initialize({
              client_id: GOOGLE_GIS_CLIENT_ID,
              callback: async (resp) => {
                if (!resp || !resp.credential) {
                  fallbackBtn.classList.remove('hidden');
                  return toast('No se recibió respuesta de Google.');
                }
                try {
                  await exchangeGoogleIdToken(resp.credential);
                } catch (err) {
                  fallbackBtn.classList.remove('hidden');
                  toast(err.message || 'No se pudo iniciar sesión con Google.');
                }
              },
              ux_mode: 'popup'
            });
            window.google.accounts.id.renderButton(modal.querySelector('#gis-btn-slot'), {
              theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'filled_black' : 'outline',
              size: 'large',
              shape: 'pill',
              text: 'continue_with',
              locale: 'es'
            });
          } catch (_) {
            fallbackBtn.classList.remove('hidden');
            toast('No se pudo cargar el botón de Google. Usa el acceso alternativo.');
          }
        });
        return;
      }
      startLegacySupabaseOAuth();
      return;
    }

    openModal(`
      <h3 style="margin-top:0;">🔐 Ingresar con Google</h3>
      <p style="font-size:0.85rem;color:var(--text-muted);">
        Ingresa con tu cuenta personal de Google (ej. <strong>@gmail.com</strong>)${domain ? ` o tu correo <strong>@${domain}</strong>` : ''}. Tu sesión quedará guardada en este dispositivo.
      </p>
      <form id="oauth-sim-form">
        <div class="field">
          <label for="oauth-email">Correo de Google</label>
          <input id="oauth-email" type="email" class="input" placeholder="nombre@gmail.com" required />
        </div>
        <div class="field">
          <label for="oauth-role">Perfil</label>
          <select id="oauth-role" class="select">
            <option value="teacher">Docente</option>
            <option value="student">Estudiante</option>
            <option value="director">Director / Coordinador</option>
          </select>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
          <button type="button" class="btn" data-close-modal>Cancelar</button>
          <button type="submit" class="btn btn-primary">Continuar con Google</button>
        </div>
      </form>
    `, (modal) => {
      modal.querySelector('#oauth-sim-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const email = modal.querySelector('#oauth-email').value.trim().toLowerCase();
        const role = modal.querySelector('#oauth-role').value;
        if (!email.includes('@')) {
          return toast('Ingresa un correo válido.');
        }
        const matchedTeacher = db.state.teachers.find((t) => t.email && t.email.toLowerCase() === email);
        const matchedStudent = db.state.students.find((s) => s.email && s.email.toLowerCase() === email);
        const userId = role === 'teacher' ? (matchedTeacher?.id || null) : role === 'student' ? (matchedStudent?.id || null) : null;
        closeModal();
        enterRole(role, { email, userId });
        toast(`Sesión iniciada como ${email}`);
      });
    });
  }

  const masterSwitchEl = document.getElementById('master-mode-switcher');
  if (masterSwitchEl) {
    masterSwitchEl.addEventListener('change', () => {
      const isTesterNow = Boolean(session.isTester || global.__goClassTesterMode);
      const isMaster = db.isMasterEmail(session.email);
      if (!isMaster && !isTesterNow) return;
      const nextRole = masterSwitchEl.value;
      if (isTesterNow && !isMaster && nextRole === 'admin') return;
      const matchedTc = db.state.teachers.find((t) => (t.email || '').toLowerCase() === (session.email || '').toLowerCase());
      const matchedSt = db.state.students.find((s) => (s.email || '').toLowerCase() === (session.email || '').toLowerCase());
      if (isTesterNow && nextRole === 'teacher' && !matchedTc) {
        masterSwitchEl.value = session.role;
        openTeacherOnboardingModal({ email: session.email || 'invitado@tester.local', fullName: 'Docente Invitado' });
        return;
      }
      enterRole(nextRole, {
        email: session.email,
        userId: nextRole === 'teacher' ? (matchedTc?.id || null) : nextRole === 'student' ? (matchedSt?.id || null) : null,
        isTester: isTesterNow
      });
      toast(`${isTesterNow ? 'Tester' : 'Hola Master'} · ${roleLabel(nextRole)}`);
    });
  }

  const roleGuideBtn = document.getElementById('open-role-guide-btn');
  if (roleGuideBtn) {
    roleGuideBtn.addEventListener('click', () => {
      if (!global.GoClassWizard) return;
      const ctx = { session, applyBranding, render, toast, openModal, closeModal, confirmHold, sound: GoClassSound };
      if (session.role === 'teacher' && global.GoClassWizard.openTeacherWizard) {
        global.GoClassWizard.openTeacherWizard(ctx);
      } else if (session.role === 'student' && global.GoClassWizard.openStudentWizard) {
        global.GoClassWizard.openStudentWizard(ctx);
      } else if (global.GoClassWizard.openRoleGuide) {
        global.GoClassWizard.openRoleGuide(ctx, 'director');
      }
    });
  }

  document.getElementById('logout-btn').addEventListener('click', logoutToRoleSelect);

  // Simulador de Reloj (Modo Laboratorio)
  const labEnabled = document.getElementById('lab-enabled');
  const labDaySelect = document.getElementById('lab-day-select');
  const labTimeInput = document.getElementById('lab-time-input');
  const labSpeedSelect = document.getElementById('lab-speed-select');
  const labClockDisplay = document.getElementById('lab-clock-display');

  function syncLabUI() {
    const cfg = time.getLabClock();
    labEnabled.checked = cfg.enabled;
    if (labDaySelect) labDaySelect.value = cfg.simulatedDay || 'lunes';
    labTimeInput.value = cfg.simulatedTime;
    labSpeedSelect.value = String(cfg.speedMultiplier || 1);
  }

  function toggleLabBar() {
    labBar.classList.toggle('hidden');
    syncLabUI();
  }

  const themeBtn = document.getElementById('toggle-theme-btn');
  function syncThemeBtn() {
    if (!themeBtn) return;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    themeBtn.innerHTML = ico(isDark ? 'sun' : 'moon', 17);
    themeBtn.title = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro Liquid Glass';
  }
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const dark = toggleTheme();
      GoClassSound.tap();
      syncThemeBtn();
      toast(dark ? 'Modo oscuro Liquid Glass activado.' : 'Modo claro activado.');
    });
    syncThemeBtn();
  }

  const soundBtn = document.getElementById('toggle-sound-btn');
  function syncSoundBtn() {
    if (!soundBtn) return;
    const on = GoClassSound.isEnabled();
    soundBtn.innerHTML = ico(on ? 'volumeOn' : 'volumeOff', 17);
    soundBtn.title = on ? 'Sonidos activados' : 'Sonidos silenciados';
  }
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      const on = GoClassSound.toggle();
      syncSoundBtn();
      toast(on ? 'Sonidos activados.' : 'Sonidos silenciados.');
    });
    syncSoundBtn();
  }

  const labTopBtn = document.getElementById('toggle-lab-btn');
  if (labTopBtn) {
    labTopBtn.innerHTML = ico('clock', 17);
    labTopBtn.addEventListener('click', toggleLabBar);
  }
  document.getElementById('toggle-lab-from-auth').addEventListener('click', toggleLabBar);
  document.getElementById('lab-close-btn').addEventListener('click', () => labBar.classList.add('hidden'));

  labEnabled.addEventListener('change', () => {
    time.setLabClock({
      enabled: labEnabled.checked,
      simulatedTime: labTimeInput.value,
      simulatedDay: labDaySelect ? labDaySelect.value : 'lunes'
    });
    render();
  });

  if (labDaySelect) {
    labDaySelect.addEventListener('change', () => {
      labEnabled.checked = true;
      time.setLabClock({ enabled: true, simulatedDay: labDaySelect.value, simulatedTime: labTimeInput.value });
      render();
    });
  }

  const handleLabTimeChange = () => {
    time.setLabClock({ enabled: true, simulatedTime: labTimeInput.value });
    labEnabled.checked = true;
    render();
  };
  labTimeInput.addEventListener('input', handleLabTimeChange);
  labTimeInput.addEventListener('change', handleLabTimeChange);

  labSpeedSelect.addEventListener('change', () => {
    time.setLabClock({ speedMultiplier: Number(labSpeedSelect.value) || 1 });
  });

  document.getElementById('lab-preset-recess').addEventListener('click', () => {
    labTimeInput.value = '15:10';
    labEnabled.checked = true;
    time.setLabClock({ enabled: true, simulatedTime: '15:10' });
    render();
    toast('Hora simulada: 15:10 (Recreo Protegido activo).');
  });

  const labResetAttBtn = document.getElementById('lab-reset-att-btn');
  if (labResetAttBtn) {
    labResetAttBtn.addEventListener('click', () => {
      if (!confirm('¿Restablecer toda la asistencia diaria guardada para la fecha actual del reloj?')) return;
      const res = db.resetDailyAttendanceForCurrentDate();
      render();
      toast(res.removed > 0 ? `Asistencia restablecida (${res.removed} registro(s) de ${res.date}).` : `No había asistencia registrada para ${res.date}.`);
    });
  }

  // Actualización en tiempo real del reloj y Roll-over automático en Aula (cada 1s)
  let lastRenderedMinuteKey = '';
  setInterval(() => {
    if (document.hidden) return;
    const curMin = time.getMinutesOfDay();
    const curDay = time.getCurrentDayKey();
    const nowLabel = time.formatMinutes(curMin);
    const topClock = document.getElementById('topbar-clock');
    if (topClock) topClock.textContent = nowLabel;
    if (labClockDisplay) labClockDisplay.textContent = nowLabel;

    const minuteKey = `${curDay}|${Math.floor(curMin)}`;
    const activeEl = document.activeElement;
    const isTypingInMain =
      activeEl &&
      mainContent.contains(activeEl) &&
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl.tagName);
    const isModalOpen = modalRoot && !modalRoot.classList.contains('hidden');

    if (minuteKey !== lastRenderedMinuteKey) {
      lastRenderedMinuteKey = minuteKey;
      if ((session.activeTab === 'teacher-classroom' || session.activeTab === 'director-overview') && !isTypingInMain && !isModalOpen) {
        render();
      }
    }
  }, 1000);

  // Realtime cross-tab subscription
  db.subscribe((event) => {
    if (event.kind === 'realtime') {
      applyBranding();
      render();
      if (event.detail && event.detail.includes('late_office')) {
        GoClassSound.warning();
        toast('⚡ Actualización en vivo desde Dirección.');
      }
    }
  });

  // Procesar regreso de Google Sign-In vía Supabase Auth (#access_token=...)
  async function handleSupabaseOAuthCallback() {
    const rawHash = (window.location.hash || '').replace(/^#/, '');
    if (!rawHash || (!rawHash.includes('access_token=') && !rawHash.includes('error='))) return false;
    const params = new URLSearchParams(rawHash);
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (_) {}

    const errDesc = params.get('error_description') || params.get('error');
    if (errDesc) {
      toast(`No se pudo iniciar con Google: ${errDesc}`);
      return false;
    }
    const accessToken = params.get('access_token');
    const providerToken = params.get('provider_token');
    if (!accessToken || !db.meta.supabaseUrl || !db.meta.supabaseAnonKey) return false;
    if (db.setAuthToken) db.setAuthToken(accessToken);
    if (providerToken && db.setGoogleDriveToken) db.setGoogleDriveToken(providerToken);

    try {
      await db.pullCloudNow().catch(() => {});
      const res = await fetch(`${db.meta.supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
        headers: {
          apikey: db.meta.supabaseAnonKey,
          Authorization: `Bearer ${accessToken}`
        }
      });
      if (!res.ok) throw new Error('No se pudo verificar tu cuenta de Google.');
      const user = await res.json();
      const email = String(user.email || '').trim().toLowerCase();
      const fullName = String(user.user_metadata?.full_name || user.user_metadata?.name || email).trim();

      const isMaster = db.isMasterEmail(email);
      const urlHasTenant = Boolean(new URLSearchParams(window.location.search || '').get('colegio'));

      // Si no venía un ?colegio= fijo en la URL, buscar automáticamente a qué colegio(s) pertenece este correo
      if (!urlHasTenant && db.findTenantsForEmail) {
        const myTenants = await db.findTenantsForEmail(email).catch(() => []);
        if (myTenants.length === 1) {
          db.switchTenant(myTenants[0].id);
          await db.pullCloudNow().catch(() => {});
        } else if (myTenants.length > 1) {
          const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
          authView.classList.remove('hidden');
          const pickedTenantId = await new Promise((resolve) => {
            openModal(`
              <h3 style="margin-top:0;">${isMaster ? 'Hola Master' : `Bienvenido, ${escHtml(fullName)}`}</h3>
              <p style="font-size:0.86rem;color:var(--text-muted);margin-top:0.2rem;">
                Cuenta verificada: <strong>${escHtml(email)}</strong>. Elige el establecimiento al que deseas ingresar:
              </p>
              <div style="display:grid;gap:0.5rem;margin-top:0.85rem;">
                ${myTenants.map((mt) => `
                  <button type="button" class="btn ${mt.id === db.state.tenantId ? 'btn-primary' : ''}" data-pick-my-tenant="${escHtml(mt.id)}">
                    ${escHtml(mt.schoolName)}
                  </button>
                `).join('')}
              </div>
            `, (modal) => {
              modal.querySelectorAll('[data-pick-my-tenant]').forEach((b) => {
                b.addEventListener('click', () => {
                  const tid = b.dataset.pickMyTenant;
                  closeModal();
                  resolve(tid);
                });
              });
            });
          });
          db.switchTenant(pickedTenantId);
          await db.pullCloudNow().catch(() => {});
        }
      }

      const matchedTeacher = db.state.teachers.find((t) => (t.email || '').toLowerCase() === email);
      const matchedStudent = db.state.students.find((s) => (s.email || '').toLowerCase() === email);
      const canBeDirector = db.isDirectorEmail(email);
      let pendingRole = '';
      try {
        pendingRole = sessionStorage.getItem('goclass_pending_role') || '';
        sessionStorage.removeItem('goclass_pending_role');
      } catch (_) {}

      if (isMaster) {
        if (pendingRole === 'director' || pendingRole === 'teacher' || pendingRole === 'student') {
          if (pendingRole === 'teacher' && !matchedTeacher) {
            openTeacherOnboardingModal({ email, fullName });
            return true;
          }
          enterRole(pendingRole, {
            email,
            userId: pendingRole === 'teacher' ? (matchedTeacher?.id || null) : pendingRole === 'student' ? (matchedStudent?.id || null) : null
          });
          toast(`Hola Master · ${roleLabel(pendingRole)}`);
          return true;
        }
        const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        authView.classList.remove('hidden');
        toast('Hola Master');
        openModal(`
          <h3 style="margin-top:0;">Hola Master</h3>
          <p style="font-size:0.86rem;color:var(--text-muted);margin-top:0.2rem;">
            Cuenta verificada: <strong>${escHtml(email)}</strong>. Elige el modo que deseas probar:
          </p>
          <div style="display:grid;gap:0.5rem;margin-top:0.85rem;">
            <button type="button" class="btn btn-primary" data-pick-master-role="admin">Consola Master (Admin)</button>
            <button type="button" class="btn" data-pick-master-role="director">Entrar como Dirección</button>
            <button type="button" class="btn" data-pick-master-role="teacher">${matchedTeacher ? `Entrar como Docente (${escHtml(matchedTeacher.fullName)})` : 'Entrar como Docente'}</button>
            <button type="button" class="btn" data-pick-master-role="student">Entrar como Estudiante</button>
          </div>
        `, (modal) => {
          modal.querySelectorAll('[data-pick-master-role]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const role = btn.dataset.pickMasterRole;
              closeModal();
              if (role === 'teacher' && !matchedTeacher) {
                openTeacherOnboardingModal({ email, fullName });
                return;
              }
              enterRole(role, {
                email,
                userId: role === 'teacher' ? (matchedTeacher?.id || null) : null
              });
              toast(`Hola Master · ${roleLabel(role)}`);
            });
          });
        });
        return true;
      }
      if (pendingRole === 'director' && canBeDirector) {
        enterRole('director', { email });
        toast(`Bienvenido a Dirección, ${fullName}.`);
        return true;
      }
      if (pendingRole === 'teacher' && matchedTeacher) {
        enterRole('teacher', { email, userId: matchedTeacher.id });
        toast(`Bienvenido, ${matchedTeacher.fullName}.`);
        return true;
      }
      if (pendingRole === 'student') {
        enterRole('student', { email, userId: matchedStudent?.id || null });
        toast(matchedStudent ? `Bienvenido, ${matchedStudent.fullName}.` : 'Cuenta verificada. Elige tu nombre para vincular tu perfil.');
        return true;
      }
      if (canBeDirector && !matchedTeacher) {
        enterRole('director', { email });
        toast(`Bienvenido a Dirección, ${fullName}.`);
        return true;
      }
      if (matchedTeacher && !canBeDirector) {
        enterRole('teacher', { email, userId: matchedTeacher.id });
        toast(`Bienvenido, ${matchedTeacher.fullName}.`);
        return true;
      }
      if (matchedStudent && !canBeDirector && !matchedTeacher) {
        enterRole('student', { email, userId: matchedStudent.id });
        toast(`Bienvenido, ${matchedStudent.fullName}.`);
        return true;
      }

      const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      authView.classList.remove('hidden');
      openModal(`
        <h3 style="margin-top:0;">Bienvenido, ${escHtml(fullName)}</h3>
        <p style="font-size:0.86rem;color:var(--text-muted);margin-top:0.2rem;">
          Cuenta verificada: <strong>${escHtml(email)}</strong>. Elige cómo deseas ingresar:
        </p>
        <div style="display:grid;gap:0.5rem;margin-top:0.85rem;">
          ${canBeDirector ? `<button type="button" class="btn btn-primary" data-pick-oauth-role="director">Entrar como Dirección</button>` : ''}
          <button type="button" class="btn ${!canBeDirector ? 'btn-primary' : ''}" data-pick-oauth-role="teacher">${matchedTeacher ? `Entrar como Docente (${escHtml(matchedTeacher.fullName)})` : 'Entrar como Docente'}</button>
          <button type="button" class="btn" data-pick-oauth-role="student">Entrar como Estudiante</button>
        </div>
      `, (modal) => {
        modal.querySelectorAll('[data-pick-oauth-role]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const role = btn.dataset.pickOauthRole;
            if (role === 'director' && !canBeDirector) {
              toast('Tu correo no está autorizado para Dirección.');
              return;
            }
            closeModal();
            if (role === 'teacher' && !matchedTeacher) {
              openTeacherOnboardingModal({ email, fullName });
              return;
            }
            enterRole(role, {
              email,
              userId: role === 'teacher' ? (matchedTeacher?.id || null) : role === 'student' ? (matchedStudent?.id || null) : null
            });
            toast(`Sesión iniciada con ${email}.`);
          });
        });
      });
      return true;
    } catch (err) {
      toast(err.message || 'Error al iniciar sesión con Google.');
      return false;
    }
  }

  // Splash transition (si ya tiene sesión guardada, entra directo sin volver a iniciar sesión)
  let splashHidden = false;
  async function hideSplash() {
    if (splashHidden) return;
    splashHidden = true;
    splashEl.classList.add('fade-out');
    const handledOAuth = await handleSupabaseOAuthCallback();
    if (handledOAuth) return;

    try {
      const params = new URLSearchParams(window.location.search || '');
      if (params.get('demo') === '1') {
        startFreeDemo();
        return;
      }
      const urlRole = (params.get('rol') || '').trim().toLowerCase();
      if (urlRole === 'estudiante' || urlRole === 'student') {
        enterRole('student', {
          veyon: params.get('veyon') === '1',
          lockedGrade: params.get('grado') || '',
          lockedSection: params.get('seccion') || ''
        });
        return;
      }
    } catch (_) {}

    const saved = loadSavedSession();
    if (saved && (saved.isDemo || saved.email === 'prueba@goclass.local')) {
      startFreeDemo();
      return;
    }
    if (saved && saved.role) {
      enterRole(saved.role, { userId: saved.userId, email: saved.email });
    } else {
      authView.classList.remove('hidden');
    }
  }

  function initSeasonalLayer() {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const month = new Date().getMonth(); // 11 = Diciembre
      if (month !== 11) return;
      const layer = document.createElement('div');
      layer.className = 'seasonal-layer';
      layer.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 14; i++) {
        const flake = document.createElement('span');
        flake.className = 'seasonal-flake';
        const size = 3 + (i % 4);
        flake.style.width = `${size}px`;
        flake.style.height = `${size}px`;
        flake.style.left = `${(i * 7.3) % 100}%`;
        flake.style.setProperty('--flake-dur', `${10 + (i % 7) * 2}s`);
        flake.style.setProperty('--flake-delay', `${-(i * 1.4)}s`);
        layer.appendChild(flake);
      }
      document.body.appendChild(layer);
    } catch (_) {}
  }

  splashEl.addEventListener('click', hideSplash);
  setTimeout(hideSplash, 950);

  // Service Worker registration
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  applyBranding();
  syncLabUI();
  initSeasonalLayer();
})(window);
