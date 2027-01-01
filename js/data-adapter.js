(function (global) {
  'use strict';

  const META_KEY = 'goclass_meta_v05';
  const DEFAULT_SUPABASE_URL = 'https://czyiwjgdsrarmokmopuz.supabase.co';
  const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN6eWl3amdkc3Jhcm1va21vcHV6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0OTY3MzIsImV4cCI6MjExMjA3MjczMn0.dRLV4rZR5pKP5rWMpFHNrAxzV-8BNJvwwhMaPMEqUYI';

  function defaultMeta() {
    return {
      activeTenantId: 'colegio-principal',
      tenants: ['colegio-principal'],
      masterKeyHash: null,
      supabaseUrl: DEFAULT_SUPABASE_URL,
      supabaseAnonKey: DEFAULT_SUPABASE_ANON_KEY,
      geminiApiKey: '',
      geminiModel: 'gemini-2.5-flash'
    };
  }

  // Estado Inicial Limpio (0 estudiantes, 0 docentes, 0 asignaciones)
  function emptyTenantState(tenantId) {
    return {
      tenantId,
      branding: {
        schoolName: tenantId === 'colegio-principal' ? 'IBC Quezaltepeque' : 'GO CLASS',
        tagline: tenantId === 'colegio-principal' ? 'Instituto de Bachillerato en Computación' : 'Plataforma Escolar Marca Blanca',
        primaryColor: '#1d4ed8',
        accentColor: '#0ea5e9',
        logoDataUrl: tenantId === 'colegio-principal' ? './assets/ibc-logo.png' : './assets/icon.svg',
        facebookPageUrl: '',
        gradesPortalUrl: tenantId === 'colegio-principal' ? 'https://sites.google.com/view/sirca-ibc/inicio' : '',
        gradesPortalLabel: tenantId === 'colegio-principal' ? 'SIRCA-IBC (Notas)' : ''
      },
      settings: {
        reducedPeriodMinutes: null, // null | 15 | 20
        reducedPeriodDay: '',
        reducedActivityName: '',
        reducedRecessStart: '',
        reducedRecessEnd: '',
        oauthDomain: '',
        directorEmails: ['waltersuperior@gmail.com'],
        directorAccessCode: tenantId === 'colegio-catolico' ? '1080' : '',
        schoolStartTime: '13:00',
        schoolEndTime: '18:00',
        recessStartTime: '15:00',
        recessEndTime: '15:30',
        defaultPeriodMinutes: 30,
        educationLevel: 'medio', // 'primaria' | 'medio' | 'otro'
        schoolDays: ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'],
        activeUnit: 1, // 1..4 (Guatemala 4 unidades)
        unitDates: {
          1: { start: '', end: '' },
          2: { start: '', end: '' },
          3: { start: '', end: '' },
          4: { start: '', end: '' }
        },
        wizardDismissed: false,
        teacherWizardDismissed: false
      },
      subjects: [],
      gradeColors: {},
      classSections: [],
      rooms: [],
      specialSpaces: [],
      sectionRooms: {},
      curriculum: [],
      coverages: [],
      students: [],
      teachers: [],
      schedules: [],
      attendance: [],
      logs: [],
      teacherReminders: [],
      lessonPlans: [],
      sectionProgress: {},
      gradebookActivities: [],
      studentPoints: {},
      behaviorLogs: [],
      resourceFolders: [],
      resources: [],
      notices: []
    };
  }

  function tenantStorageKey(tenantId) {
    return `goclass_tenant_${tenantId}_v05`;
  }

  function loadMeta() {
    try {
      const raw = localStorage.getItem(META_KEY);
      if (raw) {
        const merged = { ...defaultMeta(), ...JSON.parse(raw) };
        if (!merged.supabaseUrl) merged.supabaseUrl = DEFAULT_SUPABASE_URL;
        if (!merged.supabaseAnonKey) merged.supabaseAnonKey = DEFAULT_SUPABASE_ANON_KEY;
        return merged;
      }
    } catch (_) {}
    return defaultMeta();
  }

  function saveMeta(meta) {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  }

  function loadTenantState(tenantId) {
    try {
      const raw = localStorage.getItem(tenantStorageKey(tenantId));
      if (raw) {
        const parsed = JSON.parse(raw);
        const base = emptyTenantState(tenantId);
        return {
          ...base,
          ...parsed,
          branding: { ...base.branding, ...(parsed.branding || {}) },
          settings: { ...base.settings, ...(parsed.settings || {}) }
        };
      }
    } catch (_) {}
    return emptyTenantState(tenantId);
  }

  function generateId(prefix) {
    const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
    return `${prefix}-${Date.now().toString(36).slice(-4).toUpperCase()}-${rand}`;
  }

  async function sha256(text) {
    const data = new TextEncoder().encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  function formatLocalDateStr(d) {
    const dt = d instanceof Date ? d : new Date(d);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function dayKeyFromDateStr(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
    if (!m) return global.GoClassTime.getCurrentDayKey();
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
    const order = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    return order[dt.getDay()] || 'lunes';
  }

  function todayDateStr() {
    return formatLocalDateStr(global.GoClassTime.getCurrentDate());
  }

  const GRADE_THEMES = [
    { color: '#2563eb', dark: '#1e40af', soft: 'rgba(37, 99, 235, 0.14)', border: 'rgba(37, 99, 235, 0.35)' },
    { color: '#059669', dark: '#047857', soft: 'rgba(5, 150, 105, 0.14)', border: 'rgba(5, 150, 105, 0.35)' },
    { color: '#7c3aed', dark: '#5b21b6', soft: 'rgba(124, 58, 237, 0.14)', border: 'rgba(124, 58, 237, 0.35)' },
    { color: '#e11d48', dark: '#be123c', soft: 'rgba(225, 29, 72, 0.13)', border: 'rgba(225, 29, 72, 0.35)' },
    { color: '#d97706', dark: '#b45309', soft: 'rgba(217, 119, 6, 0.15)', border: 'rgba(217, 119, 6, 0.35)' },
    { color: '#0891b2', dark: '#0e7490', soft: 'rgba(8, 145, 178, 0.14)', border: 'rgba(8, 145, 178, 0.35)' },
    { color: '#c026d3', dark: '#86198f', soft: 'rgba(192, 38, 211, 0.13)', border: 'rgba(192, 38, 211, 0.35)' },
    { color: '#4f46e5', dark: '#3730a3', soft: 'rgba(79, 70, 229, 0.14)', border: 'rgba(79, 70, 229, 0.35)' }
  ];

  // Paleta de 32 colores distintos y legibles para hasta 30+ materias sin repetirse
  const SUBJECT_PALETTE_32 = [
    '#1d4ed8', '#047857', '#b91c1c', '#7c3aed', '#c2410c', '#0e7490', '#be185d', '#4338ca',
    '#15803d', '#b45309', '#6d28d9', '#0369a1', '#9f1239', '#0f766e', '#a16207', '#3730a3',
    '#059669', '#dc2626', '#9333ea', '#ea580c', '#0284c7', '#db2777', '#4f46e5', '#65a30d',
    '#d97706', '#a21caf', '#0891b2', '#e11d48', '#16a34a', '#92400e', '#5b21b6', '#334155'
  ];

  function hexToGradeTheme(hex) {
    const clean = String(hex || '#2563eb').replace('#', '');
    if (clean.length !== 6) return GRADE_THEMES[0];
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return {
      color: `#${clean}`,
      dark: `#${clean}`,
      soft: `rgba(${r}, ${g}, ${b}, 0.14)`,
      border: `rgba(${r}, ${g}, ${b}, 0.36)`
    };
  }

  function getGradeTheme(grade, customMap = null) {
    const raw = String(grade || '').trim();
    if (customMap && raw && customMap[raw]) {
      return hexToGradeTheme(customMap[raw]);
    }
    const clean = raw.toLowerCase();
    if (!clean) return GRADE_THEMES[0];
    let hash = 0;
    for (let i = 0; i < clean.length; i++) {
      hash = (hash * 33 + clean.charCodeAt(i)) >>> 0;
    }
    return GRADE_THEMES[hash % GRADE_THEMES.length];
  }

  function unitRoman(unit) {
    return ({ 1: 'I', 2: 'II', 3: 'III', 4: 'IV' }[Number(unit)] || 'I');
  }

  function sanitizeTenantSlug(raw) {
    return String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  class GoClassDataAdapter {
    constructor() {
      this.meta = loadMeta();
      let initialTenantId = 'colegio-principal';
      try {
        const urlParams = new URLSearchParams(window.location.search || '');
        if (urlParams.get('demo') === '1') {
          global.__goClassDemoMode = true;
          initialTenantId = 'demo-prueba-libre';
        } else {
          const urlTenant = sanitizeTenantSlug(urlParams.get('colegio') || urlParams.get('institucion') || '');
          if (urlTenant) {
            initialTenantId = urlTenant;
          }
        }
      } catch (_) {}
      this.meta.activeTenantId = initialTenantId;
      this.state = loadTenantState(initialTenantId);
      this.listeners = new Set();
      this.channel = null;
      this.supabaseWs = null;
      this.studentPollingTimer = null;
      this.lastSyncAt = null;
      this.syncMode = 'local';
      this._baseSnapshot = this._cloneState(this.state);
      this._dirtyKeys = new Set();
      this._hasPendingSync = false;
      this._pushInFlight = false;
      this._pushAgain = false;
      this._retryTimer = null;
      this._retryAttempt = 0;
      this._refreshPromise = null;
      this._activeRole = '';
      this._lastRemoteUpdatedAt = '';
      this._syncWatchTimer = null;
      this._lastWatchCheckAt = 0;

      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('online', () => {
          if (this._hasPendingSync || this._dirtyKeys.size > 0) {
            this._schedulePush(150);
          }
        });
      }

      this._setupCrossTabChannel();
      if (this._wsDesired && this.meta.supabaseUrl && this.meta.supabaseAnonKey) {
        this._connectSupabaseRealtime();
      }
      if (this.meta.supabaseUrl && this.meta.supabaseAnonKey) {
        this._pullSupabaseSnapshotIfConfigured().catch(() => {});
      }
    }

    _setupCrossTabChannel() {
      if (this.channel) {
        try { this.channel.close(); } catch (_) {}
      }
      if ('BroadcastChannel' in window) {
        this.channel = new BroadcastChannel(`goclass_rt_${this.state.tenantId}`);
        this.channel.onmessage = (ev) => {
          if (ev.data && ev.data.type === 'STATE_UPDATED') {
            this.state = loadTenantState(this.state.tenantId);
            this._emit('realtime', ev.data.reason || 'sync');
          }
        };
      }
      window.addEventListener('storage', (ev) => {
        if (ev.key === tenantStorageKey(this.state.tenantId)) {
          this.state = loadTenantState(this.state.tenantId);
          this._emit('realtime', 'storage-sync');
        }
      });
    }

    subscribe(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    _emit(kind, detail) {
      for (const fn of this.listeners) {
        try { fn({ kind, detail, state: this.state, meta: this.meta }); } catch (_) {}
      }
    }

    _cloneState(st) {
      try { return JSON.parse(JSON.stringify(st || {})); } catch (_) { return {}; }
    }

    _reasonToDirtyKeys(reason) {
      const r = String(reason || '');
      if (r === 'reset-zero') return ['__full__'];
      if (r === 'branding') return ['branding'];
      if (r === 'settings' || r === 'update-unit-dates' || r === 'active-unit' || r === 'director-emails' || r === 'director-code' || r === 'rotate-unit-only') return ['settings'];
      if (r.startsWith('attendance-') || r === 'reset-daily-attendance') return ['attendance'];
      if (r.includes('resource-tab')) return ['resourceTabs', 'settings'];
      if (r.includes('resource-folder')) return ['resourceFolders', 'resources'];
      if (r.includes('resource')) return ['resources'];
      if (r.includes('reminder')) return ['teacherReminders'];
      if (r.includes('lesson-topic')) return ['lessonPlans'];
      if (r === 'update-section-progress') return ['sectionProgress'];
      if (r.includes('gradebook') || r.includes('activity-score')) return ['gradebookActivities'];
      if (r === 'student-points') return ['studentPoints'];
      if (r === 'add-behavior-log') return ['behaviorLogs'];
      if (r === 'create-log') return ['logs'];
      if (r.includes('notice')) return ['notices'];
      if (r.includes('coverage')) return ['coverages'];
      if (r === 'delete-student' || r === 'delete-students-section') return ['students', 'studentPoints', 'behaviorLogs', 'gradebookActivities'];
      if (r.includes('student')) return ['students'];
      if (r === 'delete-teacher') return ['teachers', 'schedules', 'curriculum', 'coverages'];
      if (r.includes('teacher')) return ['teachers'];
      if (r.includes('schedule') || r.includes('double-period')) return ['schedules'];
      if (r.includes('subject')) return ['subjects', 'teachers', 'specialSpaces', 'schedules'];
      if (r === 'grade-color') return ['gradeColors'];
      if (r === 'section-room' || r === 'rotate-rooms') return ['sectionRooms', 'settings'];
      if (r.includes('room')) return ['rooms', 'sectionRooms'];
      if (r.includes('special-space')) return ['specialSpaces'];
      if (r.includes('curriculum')) return ['curriculum'];
      if (r.includes('section')) return ['classSections', 'sectionRooms'];
      return ['__all__'];
    }

    mergeRemoteWithLocal(remoteRaw, localState, baseState, dirtyKeys) {
      const dirty = dirtyKeys instanceof Set ? dirtyKeys : new Set(Array.isArray(dirtyKeys) ? dirtyKeys : []);
      if (dirty.has('__full__')) return this._cloneState(localState);

      const baseDefaults = emptyTenantState(localState?.tenantId || this.state.tenantId);
      const remote = {
        ...baseDefaults,
        ...(remoteRaw || {}),
        branding: { ...baseDefaults.branding, ...(remoteRaw?.branding || {}) },
        settings: { ...baseDefaults.settings, ...(remoteRaw?.settings || {}) }
      };
      const merged = this._cloneState(remote);

      const itemKey = (col, item) => {
        if (!item || typeof item !== 'object') return String(item);
        if (col === 'attendance' && item.date && item.studentId) {
          return `${item.date}|${item.studentId}|${item.checkType || 'daily'}|${item.periodId || 'daily'}`;
        }
        return item.id || JSON.stringify(item);
      };

      const mergeArray3Way = (col, baseArr, localArr, remoteArr) => {
        const bMap = new Map();
        const lMap = new Map();
        const rMap = new Map();
        (Array.isArray(baseArr) ? baseArr : []).forEach((x) => bMap.set(itemKey(col, x), x));
        (Array.isArray(localArr) ? localArr : []).forEach((x) => lMap.set(itemKey(col, x), x));
        (Array.isArray(remoteArr) ? remoteArr : []).forEach((x) => rMap.set(itemKey(col, x), x));
        const allKeys = [];
        const seen = new Set();
        for (const m of [lMap, rMap]) {
          for (const k of m.keys()) {
            if (!seen.has(k)) { seen.add(k); allKeys.push(k); }
          }
        }
        const out = [];
        for (const k of allKeys) {
          const inB = bMap.has(k);
          const inL = lMap.has(k);
          const inR = rMap.has(k);
          if (inL && inR) {
            const lItem = lMap.get(k);
            const rItem = rMap.get(k);
            const changedLocal = !inB || JSON.stringify(lItem) !== JSON.stringify(bMap.get(k));
            if (col === 'notices') {
              const winner = changedLocal ? lItem : rItem;
              const ackUnion = Array.from(new Set([...(Array.isArray(rItem?.ackBy) ? rItem.ackBy : []), ...(Array.isArray(lItem?.ackBy) ? lItem.ackBy : [])]));
              out.push({ ...winner, ackBy: ackUnion });
            } else if (col === 'students' && this._activeRole === 'student') {
              const rEm = String(rItem?.email || '').trim().toLowerCase();
              const lEm = String(lItem?.email || '').trim().toLowerCase();
              if (rEm && lEm && rEm !== lEm) {
                out.push(rItem);
              } else {
                out.push(changedLocal ? lItem : rItem);
              }
            } else {
              out.push(changedLocal ? lItem : rItem);
            }
          } else if (inL && !inR) {
            if (!inB) out.push(lMap.get(k));
          } else if (!inL && inR) {
            if (!inB) out.push(rMap.get(k));
          }
        }
        return out;
      };

      const mergeMap3Way = (baseObj, localObj, remoteObj) => {
        const b = baseObj && typeof baseObj === 'object' ? baseObj : {};
        const l = localObj && typeof localObj === 'object' ? localObj : {};
        const r = remoteObj && typeof remoteObj === 'object' ? remoteObj : {};
        const out = { ...r };
        for (const k of Object.keys(l)) {
          if (!(k in b) || JSON.stringify(l[k]) !== JSON.stringify(b[k])) {
            out[k] = l[k];
          }
        }
        for (const k of Object.keys(b)) {
          if (!(k in l)) {
            delete out[k];
          }
        }
        return out;
      };

      const keysToMerge = dirty.has('__all__')
        ? new Set([...Object.keys(baseDefaults), ...Object.keys(localState || {})])
        : dirty;

      for (const k of keysToMerge) {
        if (k === '__all__' || k === '__full__' || k === 'tenantId') continue;
        const lv = localState?.[k];
        if (Array.isArray(lv)) {
          merged[k] = mergeArray3Way(k, baseState?.[k], lv, remote[k]);
        } else if (lv && typeof lv === 'object') {
          merged[k] = mergeMap3Way(baseState?.[k], lv, remote[k]);
        } else if (lv !== undefined) {
          merged[k] = lv;
        }
      }
      return merged;
    }

    _schedulePush(delayMs = 320) {
      if (this._pushTimer) clearTimeout(this._pushTimer);
      this._pushTimer = setTimeout(() => {
        this._pushSupabaseSnapshotIfConfigured().catch(() => {});
      }, delayMs);
    }

    _scheduleRetryPush() {
      if (this._retryTimer) clearTimeout(this._retryTimer);
      const delays = [5000, 15000, 30000];
      const baseWait = delays[Math.min(this._retryAttempt, delays.length - 1)];
      const wait = baseWait + Math.floor(Math.random() * 400);
      this._retryAttempt++;
      this._retryTimer = setTimeout(() => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          this._scheduleRetryPush();
          return;
        }
        this._pushSupabaseSnapshotIfConfigured().catch(() => {});
      }, wait);
    }

    _persist(reason = 'update') {
      for (const k of this._reasonToDirtyKeys(reason)) {
        this._dirtyKeys.add(k);
      }
      localStorage.setItem(tenantStorageKey(this.state.tenantId), JSON.stringify(this.state));
      this.lastSyncAt = new Date().toISOString();
      if (this.channel) {
        this.channel.postMessage({ type: 'STATE_UPDATED', reason, at: this.lastSyncAt });
      }
      const pushDelay = String(reason || '').startsWith('attendance-') ? 1100 : 320;
      this._schedulePush(pushDelay);
      this._emit('local', reason);
    }

    // Estrategia de Optimización de Conexiones ($0/mes):
    // - Dirección y Docentes: WebSockets filtrados (Realtime)
    // - Estudiantes: Polling cada 5 minutos (300,000 ms)
    configureRoleSync(role) {
      this._activeRole = role || '';
      this._wsDesired = false;
      if (this.studentPollingTimer) {
        clearInterval(this.studentPollingTimer);
        this.studentPollingTimer = null;
      }
      if (this._syncWatchTimer) {
        clearInterval(this._syncWatchTimer);
        this._syncWatchTimer = null;
      }
      if (this._wsHeartbeatTimer) {
        clearInterval(this._wsHeartbeatTimer);
        this._wsHeartbeatTimer = null;
      }
      if (this._wsReconnectTimer) {
        clearTimeout(this._wsReconnectTimer);
        this._wsReconnectTimer = null;
      }
      if (this.supabaseWs) {
        try { this.supabaseWs.close(); } catch (_) {}
        this.supabaseWs = null;
      }

      if (!this._visBound && typeof document !== 'undefined') {
        this._visBound = true;
        const onResume = () => {
          if (document.hidden) return;
          this.ensureFreshAuthToken().catch(() => {});
          const now = Date.now();
          if (this._wsDesired && (!this.supabaseWs || this.supabaseWs.readyState > 1)) {
            this._connectSupabaseRealtime();
          }
          if (this._wsDesired) {
            this._checkCloudVersionAndPull().catch(() => {});
          }
          if (this.studentPollingTimer && (!this._lastStudentSyncAt || now - this._lastStudentSyncAt > 5 * 60 * 1000)) {
            this._lastStudentSyncAt = now;
            this.manualRefreshStudentSync().catch(() => {});
          }
        };
        document.addEventListener('visibilitychange', onResume);
        if (typeof window !== 'undefined' && window.addEventListener) {
          window.addEventListener('focus', onResume);
          window.addEventListener('pageshow', onResume);
        }
      }

      const isSandbox = Boolean(global.__goClassDemoMode || global.__goClassTesterMode || this.state.tenantId === 'demo-prueba-libre');
      const hasSupabase = !isSandbox && Boolean(this.meta.supabaseUrl && this.meta.supabaseAnonKey);

      if (role === 'student') {
        this.syncMode = hasSupabase ? 'supabase-polling-5m' : 'local-polling-5m';
        this._lastStudentSyncAt = Date.now();
        this.studentPollingTimer = setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return;
          this._lastStudentSyncAt = Date.now();
          this.manualRefreshStudentSync();
        }, 5 * 60 * 1000);
      } else if (role === 'director' || role === 'teacher') {
        this.syncMode = hasSupabase ? 'supabase-realtime-ws' : 'local-realtime-channel';
        if (hasSupabase) {
          this._wsDesired = true;
          this._connectSupabaseRealtime();
          this._checkCloudVersionAndPull(true).catch(() => {});
          this._syncWatchTimer = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            this._checkCloudVersionAndPull().catch(() => {});
          }, 20000);
        }
      } else {
        this.syncMode = 'idle';
      }
    }

    async _checkCloudVersionAndPull(force = false) {
      if (global.__goClassTesterMode || global.__goClassDemoMode || this.state.tenantId === 'demo-prueba-libre') return false;
      if (!this.meta.supabaseUrl || !this.meta.supabaseAnonKey) return false;
      const now = Date.now();
      if (!force && this._lastWatchCheckAt && now - this._lastWatchCheckAt < 3000) return false;
      this._lastWatchCheckAt = now;
      const endpoint = `${this.meta.supabaseUrl.replace(/\/$/, '')}/rest/v1/goclass_tenant_state?tenant_id=eq.${encodeURIComponent(this.state.tenantId)}&select=updated_at`;
      const res = await fetch(endpoint, { headers: this._supabaseHeaders() });
      if (!res.ok) return false;
      const rows = await res.json().catch(() => []);
      const remoteUpdatedAt = rows && rows[0] ? String(rows[0].updated_at || '') : '';
      if (remoteUpdatedAt && remoteUpdatedAt !== this._lastRemoteUpdatedAt) {
        await this._pullSupabaseSnapshotIfConfigured();
        return true;
      }
      return false;
    }

    async manualRefreshStudentSync() {
      if (this.meta.supabaseUrl && this.meta.supabaseAnonKey) {
        await this._pullSupabaseSnapshotIfConfigured();
      } else {
        this.state = loadTenantState(this.state.tenantId);
      }
      this.lastSyncAt = new Date().toISOString();
      this._emit('polling', 'student-refresh');
    }

    _connectSupabaseRealtime() {
      if (this._wsHeartbeatTimer) {
        clearInterval(this._wsHeartbeatTimer);
        this._wsHeartbeatTimer = null;
      }
      if (this._wsReconnectTimer) {
        clearTimeout(this._wsReconnectTimer);
        this._wsReconnectTimer = null;
      }
      if (this.supabaseWs) {
        try { this.supabaseWs.close(); } catch (_) {}
        this.supabaseWs = null;
      }
      try {
        const base = this.meta.supabaseUrl.replace(/^http/, 'ws').replace(/\/$/, '');
        const wsUrl = `${base}/realtime/v1/websocket?apikey=${encodeURIComponent(this.meta.supabaseAnonKey)}&vsn=1.0.0`;
        const ws = new WebSocket(wsUrl);
        const scheduleReconnect = () => {
          if (this._wsHeartbeatTimer) {
            clearInterval(this._wsHeartbeatTimer);
            this._wsHeartbeatTimer = null;
          }
          if (!this._wsDesired || this.supabaseWs !== ws) return;
          if (typeof document !== 'undefined' && document.hidden) return;
          if (this._wsReconnectTimer) return;
          const delay = Math.min(30000, this._wsRetryDelay || 3000);
          this._wsRetryDelay = Math.min(30000, delay * 2);
          this._wsReconnectTimer = setTimeout(() => {
            this._wsReconnectTimer = null;
            if (this._wsDesired && !(typeof document !== 'undefined' && document.hidden)) {
              this._connectSupabaseRealtime();
            }
          }, delay);
        };
        ws.onopen = () => {
          this._wsRetryDelay = 3000;
          ws.send(JSON.stringify({
            topic: `realtime:public:goclass_tenant_state:tenant_id=eq.${this.state.tenantId}`,
            event: 'phx_join',
            payload: {
              config: {
                broadcast: { self: false },
                presence: { key: '' },
                postgres_changes: [
                  { event: '*', schema: 'public', table: 'goclass_tenant_state', filter: `tenant_id=eq.${this.state.tenantId}` }
                ]
              }
            },
            ref: '1'
          }));
          this._wsHeartbeatTimer = setInterval(() => {
            if (ws.readyState !== 1) return;
            if (typeof document !== 'undefined' && document.hidden) return;
            try {
              ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(Date.now()) }));
            } catch (_) {}
          }, 28000);
        };
        ws.onmessage = (msg) => {
          try {
            const payload = JSON.parse(msg.data);
            if (payload.event === 'postgres_changes' || payload.event === 'UPDATE') {
              if (this._lastCloudPushAt && Date.now() - this._lastCloudPushAt < 2500) return;
              this._lastCloudPullAt = Date.now();
              this._pullSupabaseSnapshotIfConfigured();
            }
          } catch (_) {}
        };
        ws.onclose = scheduleReconnect;
        ws.onerror = scheduleReconnect;
        this.supabaseWs = ws;
      } catch (_) {}
    }

    setAuthToken(token, refreshToken, expiresIn) {
      try {
        const clean = String(token || '').trim();
        if (clean) {
          localStorage.setItem('goclass_supabase_access_token_v1', clean);
          if (refreshToken !== undefined && refreshToken !== null) {
            const cleanRef = String(refreshToken || '').trim();
            if (cleanRef) localStorage.setItem('goclass_supabase_refresh_token_v1', cleanRef);
          }
          if (expiresIn !== undefined && expiresIn !== null) {
            const ttlMs = Math.max(60, Number(expiresIn) || 3600) * 1000;
            localStorage.setItem('goclass_supabase_token_expires_at_v1', String(Date.now() + ttlMs));
          }
        } else {
          localStorage.removeItem('goclass_supabase_access_token_v1');
          localStorage.removeItem('goclass_supabase_refresh_token_v1');
          localStorage.removeItem('goclass_supabase_token_expires_at_v1');
        }
      } catch (_) {}
    }

    async ensureFreshAuthToken(force = false) {
      if (!this.meta.supabaseUrl || !this.meta.supabaseAnonKey) return false;
      let refreshToken = '';
      let expiresAt = 0;
      try {
        refreshToken = localStorage.getItem('goclass_supabase_refresh_token_v1') || '';
        expiresAt = Number(localStorage.getItem('goclass_supabase_token_expires_at_v1') || 0);
      } catch (_) {}
      if (!refreshToken) return false;
      if (!force && expiresAt && Date.now() < expiresAt - 5 * 60 * 1000) return true;
      if (this._refreshPromise) return this._refreshPromise;

      this._refreshPromise = (async () => {
        try {
          const base = this.meta.supabaseUrl.replace(/\/$/, '');
          const res = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: this.meta.supabaseAnonKey
            },
            body: JSON.stringify({ refresh_token: refreshToken })
          });
          if (!res.ok) {
            if (res.status === 400 || res.status === 401) {
              try { localStorage.removeItem('goclass_supabase_refresh_token_v1'); } catch (_) {}
            }
            return false;
          }
          const data = await res.json().catch(() => ({}));
          if (data && data.access_token) {
            this.setAuthToken(data.access_token, data.refresh_token || refreshToken, data.expires_in || 3600);
            return true;
          }
          return false;
        } catch (_) {
          return false;
        } finally {
          this._refreshPromise = null;
        }
      })();
      return this._refreshPromise;
    }

    setGoogleDriveToken(token) {
      try {
        const clean = String(token || '').trim();
        if (clean) localStorage.setItem('goclass_google_provider_token_v1', clean);
        else localStorage.removeItem('goclass_google_provider_token_v1');
      } catch (_) {}
    }

    getGoogleDriveToken() {
      try { return localStorage.getItem('goclass_google_provider_token_v1') || ''; } catch (_) { return ''; }
    }

    async saveFileToGoogleDrive({ fileName, mimeType = 'text/csv;charset=utf-8', content }) {
      const token = this.getGoogleDriveToken();
      if (!token) {
        const err = new Error('NEED_DRIVE_AUTH');
        err.code = 'NEED_DRIVE_AUTH';
        throw err;
      }
      const authH = { Authorization: `Bearer ${token}` };

      // 1. Buscar o crear carpeta "GO CLASS"
      const q = encodeURIComponent("name='GO CLASS' and mimeType='application/vnd.google-apps.folder' and trashed=false");
      const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, { headers: authH });
      if (searchRes.status === 401 || searchRes.status === 403) {
        this.setGoogleDriveToken('');
        const err = new Error('NEED_DRIVE_AUTH');
        err.code = 'NEED_DRIVE_AUTH';
        throw err;
      }
      if (!searchRes.ok) throw new Error('No se pudo conectar con Google Drive.');
      const searchData = await searchRes.json();
      let folderId = searchData.files?.[0]?.id || '';

      if (!folderId) {
        const createFolderRes = await fetch('https://www.googleapis.com/drive/v3/files', {
          method: 'POST',
          headers: { ...authH, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'GO CLASS', mimeType: 'application/vnd.google-apps.folder' })
        });
        if (!createFolderRes.ok) throw new Error('No se pudo crear la carpeta GO CLASS en Drive.');
        const folderObj = await createFolderRes.json();
        folderId = folderObj.id;
      }

      // 2. Subir archivo dentro de la carpeta "GO CLASS"
      const boundary = `-------goclass_${Date.now()}`;
      const metadata = { name: fileName, parents: [folderId] };
      const bodyParts = [
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
        `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n${content}\r\n`,
        `--${boundary}--`
      ];
      const uploadRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink', {
        method: 'POST',
        headers: { ...authH, 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: new Blob(bodyParts, { type: `multipart/related; boundary=${boundary}` })
      });
      if (uploadRes.status === 401 || uploadRes.status === 403) {
        this.setGoogleDriveToken('');
        const err = new Error('NEED_DRIVE_AUTH');
        err.code = 'NEED_DRIVE_AUTH';
        throw err;
      }
      if (!uploadRes.ok) throw new Error('No se pudo guardar el archivo en Google Drive.');
      return uploadRes.json();
    }

    _supabaseHeaders(extra = {}) {
      const key = String(this.meta.supabaseAnonKey || '').trim();
      const headers = { apikey: key, ...extra };
      let userToken = '';
      try { userToken = localStorage.getItem('goclass_supabase_access_token_v1') || ''; } catch (_) {}
      if (userToken) {
        headers.Authorization = `Bearer ${userToken}`;
      } else if (key && !key.startsWith('sb_publishable_')) {
        headers.Authorization = `Bearer ${key}`;
      }
      return headers;
    }

    async _pushSupabaseSnapshotIfConfigured() {
      if (global.__goClassTesterMode || global.__goClassDemoMode || this.state.tenantId === 'demo-prueba-libre') return false;
      if (!this.meta.supabaseUrl || !this.meta.supabaseAnonKey) return false;
      if (this._pushInFlight) {
        this._pushAgain = true;
        return false;
      }
      this._pushInFlight = true;
      try {
        const ALLOWED_STUDENT_DIRTY = new Set(['students', 'notices']);
        let effectiveDirty = this._dirtyKeys;
        if (this._activeRole === 'student') {
          effectiveDirty = new Set([...this._dirtyKeys].filter((k) => ALLOWED_STUDENT_DIRTY.has(k)));
          if (effectiveDirty.size === 0) {
            this._dirtyKeys.clear();
            return false;
          }
        }

        await this.ensureFreshAuthToken().catch(() => false);
        this._lastCloudPushAt = Date.now();
        const baseEndpoint = `${this.meta.supabaseUrl.replace(/\/$/, '')}/rest/v1/goclass_tenant_state`;

        if (!effectiveDirty.has('__full__')) {
          try {
            const getRes = await fetch(`${baseEndpoint}?tenant_id=eq.${encodeURIComponent(this.state.tenantId)}&select=payload`, {
              headers: this._supabaseHeaders()
            });
            if (getRes.ok) {
              const rows = await getRes.json();
              if (rows && rows[0] && rows[0].payload) {
                this.state = this.mergeRemoteWithLocal(rows[0].payload, this.state, this._baseSnapshot, effectiveDirty);
                localStorage.setItem(tenantStorageKey(this.state.tenantId), JSON.stringify(this.state));
              }
            }
          } catch (_) {}
        }

        const nowIso = new Date().toISOString();
        const res = await fetch(baseEndpoint, {
          method: 'POST',
          headers: this._supabaseHeaders({
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates'
          }),
          body: JSON.stringify({
            tenant_id: this.state.tenantId,
            payload: this.state,
            updated_at: nowIso
          })
        });
        if (!res.ok) {
          throw new Error(`Error al guardar en la nube (${res.status}).`);
        }
        this._lastRemoteUpdatedAt = nowIso;
        this._baseSnapshot = this._cloneState(this.state);
        this._dirtyKeys.clear();
        this._retryAttempt = 0;
        if (this._retryTimer) {
          clearTimeout(this._retryTimer);
          this._retryTimer = null;
        }
        const wasPending = this._hasPendingSync;
        this._hasPendingSync = false;
        this.lastSyncAt = new Date().toISOString();
        if (wasPending) {
          this._emit('sync-status', { pending: false, recovered: true });
        }
        return true;
      } catch (err) {
        this._hasPendingSync = true;
        this._emit('sync-status', { pending: true, error: true, message: err?.message || '' });
        this._scheduleRetryPush();
        throw err;
      } finally {
        this._pushInFlight = false;
        if (this._pushAgain) {
          this._pushAgain = false;
          this._schedulePush(250);
        }
      }
    }

    async _pullSupabaseSnapshotIfConfigured() {
      if (global.__goClassTesterMode || global.__goClassDemoMode || this.state.tenantId === 'demo-prueba-libre') return false;
      if (!this.meta.supabaseUrl || !this.meta.supabaseAnonKey) return false;
      const endpoint = `${this.meta.supabaseUrl.replace(/\/$/, '')}/rest/v1/goclass_tenant_state?tenant_id=eq.${encodeURIComponent(this.state.tenantId)}&select=payload,updated_at`;
      const res = await fetch(endpoint, {
        headers: this._supabaseHeaders()
      });
      if (!res.ok) {
        throw new Error(`Error al leer de la nube (${res.status}).`);
      }
      const rows = await res.json();
      if (rows && rows[0] && rows[0].payload) {
        if (rows[0].updated_at) this._lastRemoteUpdatedAt = String(rows[0].updated_at);
        const remote = rows[0].payload;
        if (this._hasPendingSync || this._dirtyKeys.size > 0) {
          this.state = this.mergeRemoteWithLocal(remote, this.state, this._baseSnapshot, this._dirtyKeys);
          localStorage.setItem(tenantStorageKey(this.state.tenantId), JSON.stringify(this.state));
          this.lastSyncAt = new Date().toISOString();
          this._emit('realtime', 'supabase-merge');
          this._schedulePush(250);
          return true;
        }
        const base = emptyTenantState(this.state.tenantId);
        this.state = {
          ...base,
          ...remote,
          branding: { ...base.branding, ...(remote.branding || {}) },
          settings: { ...base.settings, ...(remote.settings || {}) }
        };
        this._baseSnapshot = this._cloneState(this.state);
        localStorage.setItem(tenantStorageKey(this.state.tenantId), JSON.stringify(this.state));
        this.lastSyncAt = new Date().toISOString();
        this._emit('realtime', 'supabase-pull');
        return true;
      }
      return false;
    }

    getStudentSafeSnapshot(studentId = '') {
      const safe = this._cloneState(this.state);
      if (safe.settings) {
        delete safe.settings.directorAccessCode;
        delete safe.settings.directorEmails;
      }
      if (Array.isArray(safe.teachers)) {
        safe.teachers = safe.teachers.map((tc) => ({
          id: tc.id,
          fullName: tc.fullName,
          specialty: tc.specialty || 'General',
          gender: tc.gender || '',
          subjects: Array.isArray(tc.subjects) ? [...tc.subjects] : []
        }));
      }
      if (Array.isArray(safe.students)) {
        safe.students = safe.students.map((st) => {
          if (studentId && st.id === studentId) return st;
          return {
            id: st.id,
            fullName: st.fullName,
            grade: st.grade,
            section: st.section,
            hasEmail: Boolean(st.email)
          };
        });
      }
      safe.attendance = studentId
        ? (safe.attendance || []).filter((a) => a.studentId === studentId)
        : [];
      safe.behaviorLogs = studentId
        ? (safe.behaviorLogs || []).filter((b) => b.studentId === studentId)
        : [];
      const myPts = studentId && safe.studentPoints && safe.studentPoints[studentId] !== undefined
        ? { [studentId]: safe.studentPoints[studentId] }
        : {};
      safe.studentPoints = myPts;
      if (Array.isArray(safe.gradebookActivities)) {
        safe.gradebookActivities = safe.gradebookActivities.map((act) => {
          const next = { ...act };
          const sc = act.scores || {};
          next.scores = (studentId && sc[studentId] !== undefined) ? { [studentId]: sc[studentId] } : {};
          return next;
        });
      }
      return safe;
    }

    async pushCloudNow() {
      if (!this.meta.supabaseUrl || !this.meta.supabaseAnonKey) {
        throw new Error('Primero guarda tu Supabase URL y Supabase Anon Key.');
      }
      return this._pushSupabaseSnapshotIfConfigured();
    }

    async pullCloudNow() {
      if (!this.meta.supabaseUrl || !this.meta.supabaseAnonKey) {
        throw new Error('Primero guarda tu Supabase URL y Supabase Anon Key.');
      }
      return this._pullSupabaseSnapshotIfConfigured();
    }

    // Master Key & Admin Master
    hasMasterKey() {
      return Boolean(this.meta.masterKeyHash);
    }

    async setMasterKey(plainKey) {
      this.meta.masterKeyHash = await sha256(plainKey);
      saveMeta(this.meta);
    }

    async verifyMasterKey(plainKey) {
      if (!this.meta.masterKeyHash) return false;
      const hash = await sha256(plainKey);
      return hash === this.meta.masterKeyHash;
    }

    async resetLocalMasterKey() {
      this.meta.masterKeyHash = null;
      saveMeta(this.meta);
    }

    updateCloudConfig(partial) {
      this.meta = { ...this.meta, ...partial };
      saveMeta(this.meta);
      this._emit('meta', 'cloud-config');
    }

    async listCloudTenants() {
      if (!this.meta.supabaseUrl || !this.meta.supabaseAnonKey) return [];
      const endpoint = `${this.meta.supabaseUrl.replace(/\/$/, '')}/rest/v1/goclass_tenant_state?select=tenant_id,payload`;
      const res = await fetch(endpoint, { headers: this._supabaseHeaders() });
      if (!res.ok) return [];
      const rows = await res.json();
      if (!Array.isArray(rows)) return [];
      const list = [];
      let changed = false;
      for (const r of rows) {
        const id = sanitizeTenantSlug(r.tenant_id);
        if (!id) continue;
        if (id === 'test-simulacion-carga' || id === 'instituto-demo-vivo') continue;
        const p = r.payload || {};
        const schoolName = p?.branding?.schoolName || id;
        list.push({ id, schoolName });
        if (!this.meta.tenants.includes(id)) {
          this.meta.tenants.push(id);
          changed = true;
        }
      }
      if (changed) saveMeta(this.meta);
      return list;
    }

    async findTenantsForEmail(email) {
      const clean = String(email || '').trim().toLowerCase();
      if (!clean || !this.meta.supabaseUrl || !this.meta.supabaseAnonKey) return [];
      const endpoint = `${this.meta.supabaseUrl.replace(/\/$/, '')}/rest/v1/goclass_tenant_state?select=tenant_id,payload`;
      const res = await fetch(endpoint, { headers: this._supabaseHeaders() });
      if (!res.ok) return [];
      const rows = await res.json();
      if (!Array.isArray(rows)) return [];
      const isMaster = this.isMasterEmail(clean);
      const matches = [];
      for (const r of rows) {
        const id = sanitizeTenantSlug(r.tenant_id);
        if (!id || id === 'test-simulacion-carga' || id === 'instituto-demo-vivo') continue;
        const p = r.payload || {};
        const schoolName = id === 'colegio-principal' && (!p?.branding?.schoolName || p.branding.schoolName === 'GO CLASS')
          ? 'IBC Quezaltepeque'
          : (p?.branding?.schoolName || id);
        const dirs = Array.isArray(p?.settings?.directorEmails) ? p.settings.directorEmails.map((x) => String(x || '').toLowerCase()) : ['waltersuperior@gmail.com'];
        const isDir = dirs.includes(clean);
        const tc = (p?.teachers || []).find((t) => String(t.email || '').toLowerCase() === clean) || null;
        const st = (p?.students || []).find((s) => String(s.email || '').toLowerCase() === clean) || null;
        if (isMaster || isDir || tc || st) {
          matches.push({ id, schoolName, isDir, teacher: tc, student: st });
        }
      }
      return matches;
    }

    switchTenant(newTenantId) {
      const clean = sanitizeTenantSlug(newTenantId);
      if (!clean) throw new Error('El identificador no es válido.');

      if (!this.meta.tenants.includes(clean)) {
        this.meta.tenants.push(clean);
      }
      this.meta.activeTenantId = clean;
      saveMeta(this.meta);
      this.state = loadTenantState(clean);
      this._lastRemoteUpdatedAt = '';
      this._dirtyKeys.clear();
      this._hasPendingSync = false;
      this._baseSnapshot = this._cloneState(this.state);
      this._setupCrossTabChannel();
      if (this._wsDesired && this.meta.supabaseUrl && this.meta.supabaseAnonKey) {
        this._connectSupabaseRealtime();
      }
      if (this.meta.supabaseUrl && this.meta.supabaseAnonKey) {
        this._pullSupabaseSnapshotIfConfigured().catch(() => {});
      }
      this._emit('tenant', clean);
    }

    updateBranding(branding) {
      this.state.branding = { ...this.state.branding, ...branding };
      this._persist('branding');
    }

    updateSettings(settings) {
      const next = { ...this.state.settings, ...settings };
      const t = global.GoClassTime;
      if (t && typeof t.parseHHMM === 'function') {
        const sMin = t.parseHHMM(next.schoolStartTime);
        const eMin = t.parseHHMM(next.schoolEndTime);
        if (sMin !== null && eMin !== null && eMin <= sMin) {
          throw new Error('La hora de cierre debe ser posterior a la hora de inicio.');
        }
        if (next.recessStartTime && next.recessEndTime) {
          const rsMin = t.parseHHMM(next.recessStartTime);
          const reMin = t.parseHHMM(next.recessEndTime);
          if (rsMin !== null && reMin !== null && reMin <= rsMin) {
            throw new Error('La hora de fin del recreo debe ser posterior al inicio.');
          }
        }
      }
      if (settings && settings.defaultPeriodMinutes !== undefined) {
        next.defaultPeriodMinutes = Math.max(15, Math.min(90, Number(next.defaultPeriodMinutes) || 30));
      }
      this.state.settings = next;
      this._persist('settings');
    }

    isSubscriptionExpired() {
      if (global.__goClassDemoMode || global.__goClassTesterMode) return false;
      const exp = String(this.state.settings?.planExpiresAt || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) return false;
      return todayDateStr() > exp;
    }

    getSubscriptionInfo() {
      return {
        planTier: this.state.settings?.planTier || 'pro',
        planExpiresAt: String(this.state.settings?.planExpiresAt || '').trim(),
        expired: this.isSubscriptionExpired()
      };
    }

    resetTenantToZero() {
      const keepBranding = this.state.branding;
      const clean = emptyTenantState(this.state.tenantId);
      clean.branding = keepBranding;
      this.state = clean;
      this._persist('reset-zero');
    }

    // Carga Masiva Unificada de Estudiantes
    bulkAddStudents(rawNames, grade, section) {
      const lines = String(rawNames || '')
        .split(/\r?\n/)
        .map((l) => l.trim().slice(0, 120))
        .filter(Boolean);

      if (lines.length === 0) {
        throw new Error('Pega al menos un nombre en el área de texto.');
      }
      if (!grade || !section) {
        throw new Error('Selecciona el Grado y la Sección en el encabezado.');
      }

      const cleanGrade = grade.trim();
      const cleanSection = section.trim();
      const norm = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const seen = new Set(
        this.state.students
          .filter((st) => st.grade === cleanGrade && st.section === cleanSection)
          .map((st) => norm(st.fullName))
      );
      const uniqueLines = [];
      for (const line of lines) {
        const key = norm(line);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        uniqueLines.push(line);
        if (uniqueLines.length >= 250) break;
      }
      if (uniqueLines.length === 0) {
        throw new Error('Todos esos estudiantes ya están registrados en esta sección.');
      }

      const created = uniqueLines.map((fullName) => {
        const id = generateId('EST');
        return {
          id,
          tenantId: this.state.tenantId,
          fullName,
          grade: cleanGrade,
          section: cleanSection,
          qrPayload: `GC:${this.state.tenantId}:${id}`,
          guardianPhone: '',
          email: '',
          healthStatus: 'Sin observaciones',
          performanceScore: 100,
          createdAt: new Date().toISOString()
        };
      });
      if (global.__goClassDemoMode && (this.state.students.length + created.length) > 15) {
        throw new Error('La Prueba Libre permite hasta 15 estudiantes. Activa el Plan Completo para alumnos ilimitados.');
      }

      this.state.students.push(...created);
      this._persist('bulk-students');
      return created;
    }

    updateStudent(studentId, patch) {
      const idx = this.state.students.findIndex((s) => s.id === studentId);
      if (idx === -1) throw new Error('Estudiante no encontrado.');
      const cleanPatch = { ...patch };
      if (cleanPatch.fullName !== undefined) {
        cleanPatch.fullName = String(cleanPatch.fullName || '').trim().slice(0, 120);
        if (!cleanPatch.fullName) throw new Error('El nombre del estudiante no puede quedar vacío.');
      }
      if (cleanPatch.performanceScore !== undefined) {
        cleanPatch.performanceScore = Math.max(0, Math.min(100, Number(cleanPatch.performanceScore) || 0));
      }
      this.state.students[idx] = { ...this.state.students[idx], ...cleanPatch };
      this._persist('update-student');
      return this.state.students[idx];
    }

    deleteStudent(studentId) {
      this.state.students = this.state.students.filter((s) => s.id !== studentId);
      this.state.attendance = this.state.attendance.filter((a) => a.studentId !== studentId);
      if (this.state.studentPoints && typeof this.state.studentPoints === 'object') {
        delete this.state.studentPoints[studentId];
      }
      if (Array.isArray(this.state.behaviorLogs)) {
        this.state.behaviorLogs = this.state.behaviorLogs.filter((b) => b.studentId !== studentId);
      }
      (this.state.gradebookActivities || []).forEach((a) => {
        if (a && a.scores && (studentId in a.scores)) delete a.scores[studentId];
      });
      this._persist('delete-student');
    }

    deleteStudentsBySection(grade, section) {
      const removedIds = new Set(
        this.state.students
          .filter((s) => s.grade === grade && s.section === section)
          .map((s) => s.id)
      );
      this.state.students = this.state.students.filter((s) => !removedIds.has(s.id));
      this.state.attendance = this.state.attendance.filter((a) => !removedIds.has(a.studentId));
      if (this.state.studentPoints && typeof this.state.studentPoints === 'object') {
        removedIds.forEach((id) => { delete this.state.studentPoints[id]; });
      }
      if (Array.isArray(this.state.behaviorLogs)) {
        this.state.behaviorLogs = this.state.behaviorLogs.filter((b) => !removedIds.has(b.studentId));
      }
      (this.state.gradebookActivities || []).forEach((a) => {
        if (a && a.scores) {
          removedIds.forEach((id) => {
            if (id in a.scores) delete a.scores[id];
          });
        }
      });
      this._persist('delete-students-section');
      return removedIds.size;
    }

    // Carga y Asignación Docente
    addTeachersBulkOrSingle(entries) {
      const validEntries = (Array.isArray(entries) ? entries : []).filter((e) => String(e?.fullName || '').trim().length > 0);
      if (validEntries.length === 0) {
        throw new Error('Escribe el nombre del docente.');
      }
      const added = validEntries.map((e) => ({
        id: generateId('DOC'),
        tenantId: this.state.tenantId,
        fullName: String(e.fullName || '').trim().slice(0, 120),
        email: (e.email || '').trim(),
        specialty: (e.specialty || 'General').trim(),
        subjects: Array.from(new Set((e.subjects || []).map((s) => String(s).trim()).filter(Boolean))),
        maxWeeklyPeriods: e.maxWeeklyPeriods ? Math.max(1, Math.min(60, Number(e.maxWeeklyPeriods))) : null,
        preferences: {
          avoidLateThuFri: Boolean(e.preferences?.avoidLateThuFri),
          avoidFirstPeriod: Boolean(e.preferences?.avoidFirstPeriod),
          avoidAfterTime: e.preferences?.avoidAfterTime || ''
        },
        createdAt: new Date().toISOString()
      }));
      if (global.__goClassDemoMode && (this.state.teachers.length + added.length) > 4) {
        throw new Error('La Prueba Libre permite hasta 4 docentes. Activa el Plan Completo para docentes ilimitados.');
      }
      this.state.teachers.push(...added);
      this._persist('add-teachers');
      return added;
    }

    getTeachersForSubject(subjectName) {
      const clean = String(subjectName || '').trim().toLowerCase();
      if (!clean) return { explicit: [], others: this.state.teachers, matched: this.state.teachers, isFiltered: false };

      const explicit = [];
      const flexible = [];
      const rest = [];
      for (const tc of this.state.teachers) {
        const subs = tc.subjects || [];
        if (subs.some((s) => s.trim().toLowerCase() === clean)) {
          explicit.push(tc);
        } else if (subs.length === 0) {
          flexible.push(tc);
        } else {
          rest.push(tc);
        }
      }

      const others = [...flexible, ...rest];
      return {
        explicit,
        others,
        matched: [...explicit, ...others],
        isFiltered: explicit.length > 0
      };
    }

    getSubjectsForTeacher(teacherId) {
      const all = this.state.subjects || [];
      if (!teacherId) return { assigned: [], others: all, matched: all, isFiltered: false, teacher: null };
      const tc = this.state.teachers.find((t) => t.id === teacherId) || null;
      const tcSubs = tc?.subjects || [];
      if (tcSubs.length === 0) return { assigned: [], others: all, matched: all, isFiltered: false, teacher: tc };

      const allowed = new Set(tcSubs.map((s) => s.trim().toLowerCase()));
      const assigned = all.filter((sub) => allowed.has(sub.name.trim().toLowerCase()));
      const others = all.filter((sub) => !allowed.has(sub.name.trim().toLowerCase()));
      return {
        assigned,
        others,
        matched: [...assigned, ...others],
        isFiltered: assigned.length > 0,
        teacher: tc
      };
    }

    updateTeacher(teacherId, patch) {
      const idx = this.state.teachers.findIndex((t) => t.id === teacherId);
      if (idx === -1) throw new Error('Docente no encontrado.');
      const cur = this.state.teachers[idx];
      const cleanPatch = { ...patch };
      if (cleanPatch.fullName !== undefined) {
        cleanPatch.fullName = String(cleanPatch.fullName || '').trim().slice(0, 120);
        if (!cleanPatch.fullName) throw new Error('El nombre del docente no puede quedar vacío.');
      }
      if (cleanPatch.maxWeeklyPeriods !== undefined) {
        cleanPatch.maxWeeklyPeriods = cleanPatch.maxWeeklyPeriods
          ? Math.max(1, Math.min(60, Number(cleanPatch.maxWeeklyPeriods)))
          : null;
      }
      this.state.teachers[idx] = {
        ...cur,
        ...cleanPatch,
        preferences: { ...(cur.preferences || {}), ...(cleanPatch.preferences || {}) }
      };
      this._persist('update-teacher');
      return this.state.teachers[idx];
    }

    deleteTeacher(teacherId) {
      this.state.teachers = this.state.teachers.filter((t) => t.id !== teacherId);
      this.state.schedules = this.state.schedules.filter((sc) => sc.teacherId !== teacherId);
      this.state.curriculum = (this.state.curriculum || []).filter((c) => c.teacherId !== teacherId);
      this.state.coverages = (this.state.coverages || []).filter(
        (cv) => cv.originalTeacherId !== teacherId && cv.coverTeacherId !== teacherId
      );
      this._persist('delete-teacher');
    }

    getPeriodUnits(startTime, endTime) {
      const t = global.GoClassTime;
      const s = t.parseHHMM(startTime);
      const e = t.parseHHMM(endTime);
      const base = Math.max(10, Number(this.state.settings.defaultPeriodMinutes) || 30);
      if (s === null || e === null || e <= s) return 1;
      return Math.max(1, Math.round((e - s) / base));
    }

    getTeacherWeeklyPeriods(teacherId) {
      if (!teacherId) return 0;
      let total = 0;
      for (const sc of this.state.schedules) {
        if (sc.isFree || sc.teacherId !== teacherId) continue;
        total += this.getPeriodUnits(sc.startTime, sc.endTime);
      }
      return total;
    }

    // Espacios Especiales (ej. Lab. Computación, Capilla, Cancha) — fijos, no rotan
    addSpecialSpace({ name, subjectNames = [], capacity = 1 }) {
      const cleanName = String(name || '').trim().slice(0, 80);
      if (!cleanName) throw new Error('Escribe el nombre del espacio especial.');
      if (!Array.isArray(this.state.specialSpaces)) this.state.specialSpaces = [];
      if (this.state.specialSpaces.some((sp) => sp.name.toLowerCase() === cleanName.toLowerCase())) {
        throw new Error('Ese espacio especial ya existe.');
      }
      const item = {
        id: generateId('ESP'),
        tenantId: this.state.tenantId,
        name: cleanName,
        subjectNames: Array.from(new Set((subjectNames || []).map((s) => String(s).trim()).filter(Boolean))),
        capacity: Math.max(1, Math.min(10, Number(capacity) || 1))
      };
      this.state.specialSpaces.push(item);
      this._persist('add-special-space');
      return item;
    }

    updateSpecialSpace(id, patch) {
      if (!Array.isArray(this.state.specialSpaces)) return;
      const idx = this.state.specialSpaces.findIndex((sp) => sp.id === id);
      if (idx === -1) return;
      this.state.specialSpaces[idx] = { ...this.state.specialSpaces[idx], ...patch };
      this._persist('update-special-space');
    }

    deleteSpecialSpace(id) {
      this.state.specialSpaces = (this.state.specialSpaces || []).filter((sp) => sp.id !== id);
      this._persist('delete-special-space');
    }

    getSpecialSpaceForSubject(subjectName) {
      const clean = String(subjectName || '').trim().toLowerCase();
      if (!clean) return null;
      return (this.state.specialSpaces || []).find((sp) =>
        (sp.subjectNames || []).some((n) => n.trim().toLowerCase() === clean)
      ) || null;
    }

    getResolvedRoom(grade, section, subjectName = '', explicitRoom = '') {
      if (explicitRoom) return explicitRoom;
      const special = this.getSpecialSpaceForSubject(subjectName);
      if (special) return special.name;
      return this.getSectionRoom(grade, section);
    }

    getSpecialSpaceConflict({ subjectName, dayOfWeek = 'lunes', startTime, endTime, ignoreGrade = '', ignoreSection = '', ignoreScheduleId = '' }) {
      const space = this.getSpecialSpaceForSubject(subjectName);
      if (!space) return null;
      const t = global.GoClassTime;
      const startMin = t.parseHHMM(startTime);
      const endMin = t.parseHHMM(endTime);
      if (startMin === null || endMin === null) return null;

      const overlapping = this.state.schedules.filter((sc) => {
        if (sc.isFree || sc.id === ignoreScheduleId) return false;
        if ((sc.dayOfWeek || 'lunes') !== dayOfWeek) return false;
        if (ignoreGrade && ignoreSection && sc.grade === ignoreGrade && sc.section === ignoreSection) return false;
        const scSpace = this.getSpecialSpaceForSubject(sc.subject);
        if (!scSpace || scSpace.id !== space.id) return false;
        const sMin = t.parseHHMM(sc.startTime) ?? 0;
        const eMin = t.parseHHMM(sc.endTime) ?? 0;
        return startMin < eMin && endMin > sMin;
      });

      if (overlapping.length >= (Number(space.capacity) || 1)) {
        return { space, overlapping };
      }
      return null;
    }

    // Carga Académica (Curriculum) para el Generador Automático
    upsertCurriculumItem({ grade, section, subject, teacherId, periodsPerWeek = 2, preferDouble = false }) {
      if (!grade || !section || !subject || !teacherId) {
        throw new Error('Selecciona grado/sección, materia y docente.');
      }
      if (!Array.isArray(this.state.curriculum)) this.state.curriculum = [];

      // Si section === '__ALL_GRADE__', aplica automáticamente a TODAS las secciones de ese grado
      const targetSections = section === '__ALL_GRADE__'
        ? this.getAllSections().filter((p) => p.grade === grade.trim()).map((p) => p.section)
        : [section.trim()];

      if (targetSections.length === 0) {
        throw new Error(`No hay secciones registradas para ${grade}.`);
      }

      const saved = [];
      for (const sec of targetSections) {
        const existingIdx = this.state.curriculum.findIndex(
          (c) => c.grade === grade.trim() && c.section === sec && c.subject === subject.trim()
        );
        const item = {
          id: existingIdx >= 0 ? this.state.curriculum[existingIdx].id : generateId('CUR'),
          tenantId: this.state.tenantId,
          grade: grade.trim(),
          section: sec,
          subject: subject.trim(),
          teacherId,
          periodsPerWeek: Math.max(1, Math.min(20, Number(periodsPerWeek) || 1)),
          preferDouble: Boolean(preferDouble)
        };
        if (existingIdx >= 0) this.state.curriculum[existingIdx] = item;
        else this.state.curriculum.push(item);
        saved.push(item);
      }

      this._persist('upsert-curriculum');
      return saved;
    }

    deleteCurriculumItem(id) {
      this.state.curriculum = (this.state.curriculum || []).filter((c) => c.id !== id);
      this._persist('delete-curriculum');
    }

    // Sugeridor Inteligente de Coberturas (Suplencias)
    suggestSubstituteTeachers({ dayOfWeek, startTime, endTime, grade = '', subject = '', originalTeacherId = '', date = todayDateStr() }) {
      const t = global.GoClassTime;
      const startMin = t.parseHHMM(startTime);
      const endMin = t.parseHHMM(endTime);
      const coverages = this.state.coverages || [];

      const candidates = [];
      for (const tc of this.state.teachers) {
        if (tc.id === originalTeacherId) continue;

        const conflict = this.getTeacherConflict({ teacherId: tc.id, dayOfWeek, startTime, endTime });
        if (conflict) continue;

        const alreadyCovering = coverages.some((cv) => {
          if (cv.date !== date || cv.coverTeacherId !== tc.id) return false;
          const s = t.parseHHMM(cv.startTime) ?? 0;
          const e = t.parseHHMM(cv.endTime) ?? 0;
          return startMin !== null && endMin !== null && startMin < e && endMin > s;
        });
        if (alreadyCovering) continue;

        const weeklyPeriods = this.getTeacherWeeklyPeriods(tc.id);
        const dayPeriods = this.state.schedules
          .filter((sc) => !sc.isFree && sc.teacherId === tc.id && (sc.dayOfWeek || 'lunes') === dayOfWeek)
          .reduce((sum, sc) => sum + this.getPeriodUnits(sc.startTime, sc.endTime), 0);
        const maxWeekly = tc.maxWeeklyPeriods ? Number(tc.maxWeeklyPeriods) : null;
        const remainingCap = maxWeekly !== null ? maxWeekly - weeklyPeriods : null;
        const recentCoverages = coverages.filter((cv) => cv.coverTeacherId === tc.id).length;
        const teachesGrade = Boolean(grade) && this.state.schedules.some((sc) => !sc.isFree && sc.teacherId === tc.id && sc.grade === grade);
        const teachesSubject = Boolean(subject) && (tc.subjects || []).some(
          (s) => s.trim().toLowerCase() === subject.trim().toLowerCase()
        );
        const specMatch = Boolean(subject) && Boolean(tc.specialty) &&
          (tc.specialty.toLowerCase().includes(subject.toLowerCase().slice(0, 4)) ||
           subject.toLowerCase().includes(tc.specialty.toLowerCase().slice(0, 4)));

        let score = 50;
        const reasons = ['Libre a esta hora'];
        if (dayPeriods === 0) {
          score += 28;
          reasons.push('Sin clases ese día');
        } else if (dayPeriods <= 2) {
          score += 16;
        } else {
          score -= Math.min(12, dayPeriods * 2);
        }
        if (remainingCap !== null) {
          if (remainingCap > 0) {
            score += 25 + Math.min(15, remainingCap);
            reasons.push('Disponible');
          } else {
            score -= 20;
          }
        }

        if (teachesSubject) {
          score += 28;
          reasons.push(`Imparte ${subject}`);
        } else if (specMatch) {
          score += 18;
          reasons.push(`Especialidad afín (${tc.specialty})`);
        }
        if (teachesGrade) {
          score += 22;
          reasons.push(`Conoce ${grade}`);
        }
        score -= recentCoverages * 8;

        candidates.push({
          teacher: tc,
          score,
          dayPeriods,
          weeklyPeriods,
          maxWeekly,
          recentCoverages,
          reasons
        });
      }

      return candidates.sort((a, b) => b.score - a.score);
    }

    assignCoverage({ date = '', scheduleId = '', dayOfWeek, startTime, endTime, grade, section, subject, originalTeacherId = '', coverTeacherId, note = '' }) {
      if (!coverTeacherId) throw new Error('Selecciona el docente que cubrirá.');
      if (!this.state.teachers.some((t) => t.id === coverTeacherId)) {
        throw new Error('El docente seleccionado no existe.');
      }
      if (!Array.isArray(this.state.coverages)) this.state.coverages = [];
      const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '').trim()) ? String(date).trim() : todayDateStr();
      const resolvedDay = dayOfWeek || dayKeyFromDateStr(cleanDate);
      if (scheduleId) {
        this.state.coverages = this.state.coverages.filter(
          (c) => !(c.date === cleanDate && c.scheduleId === scheduleId)
        );
      }
      const item = {
        id: generateId('COB'),
        tenantId: this.state.tenantId,
        date: cleanDate,
        scheduleId,
        dayOfWeek: resolvedDay,
        startTime,
        endTime,
        grade,
        section,
        subject,
        originalTeacherId,
        coverTeacherId,
        note: String(note || '').trim(),
        createdAt: global.GoClassTime.getCurrentDate().toISOString()
      };
      this.state.coverages.unshift(item);
      this._persist('assign-coverage');
      return item;
    }

    deleteCoverage(id) {
      this.state.coverages = (this.state.coverages || []).filter((c) => c.id !== id);
      this._persist('delete-coverage');
    }

    getCoveragesForDate(dateStr = todayDateStr()) {
      return (this.state.coverages || []).filter((c) => c.date === dateStr);
    }

    getTodayCoverages() {
      return this.getCoveragesForDate(todayDateStr());
    }

    getUpcomingCoverages({ grade = '', section = '', teacherId = '', daysAhead = 7 } = {}) {
      const now = global.GoClassTime.getCurrentDate();
      const today = formatLocalDateStr(now);
      const endD = new Date(now.getFullYear(), now.getMonth(), now.getDate() + Math.max(0, Number(daysAhead) || 0));
      const endStr = formatLocalDateStr(endD);
      const t = global.GoClassTime;
      return (this.state.coverages || [])
        .filter((c) => {
          if (!c.date || c.date < today || c.date > endStr) return false;
          if (grade && c.grade !== grade) return false;
          if (section && c.section !== section) return false;
          if (teacherId && c.coverTeacherId !== teacherId && c.originalTeacherId !== teacherId) return false;
          return true;
        })
        .sort((a, b) => {
          const dc = String(a.date).localeCompare(String(b.date));
          if (dc !== 0) return dc;
          return (t.parseHHMM(a.startTime) ?? 0) - (t.parseHHMM(b.startTime) ?? 0);
        });
    }

    // Catálogo de Materias (configuración inicial una sola vez, opcionalmente ligadas a grados)
    addSubjects(rawText, grades = []) {
      const lines = String(rawText || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) {
        throw new Error('Escribe o pega al menos una materia.');
      }

      const cleanGrades = Array.from(new Set((grades || []).map((g) => String(g).trim()).filter(Boolean)));
      const created = [];
      let updatedCount = 0;

      for (const rawLine of lines) {
        // Permite pegar "Matemática, 5" o solo "Matemática"
        const parts = rawLine.split(',').map((p) => p.trim());
        const name = parts[0];
        const parsedPer = parts[1] ? Math.max(1, Math.min(20, Number(parts[1]) || 0)) : null;
        if (!name) continue;

        const existing = this.state.subjects.find((s) => s.name.toLowerCase() === name.toLowerCase());
        if (existing) {
          let changed = false;
          if (cleanGrades.length > 0) {
            existing.grades = Array.from(new Set([...(existing.grades || []), ...cleanGrades]));
            changed = true;
          }
          if (parsedPer) {
            existing.weeklyPeriods = parsedPer;
            changed = true;
          }
          if (changed) updatedCount++;
          continue;
        }
        const usedColors = new Set([
          ...this.state.subjects.map((s) => (s.color || '').toLowerCase()),
          ...created.map((s) => (s.color || '').toLowerCase())
        ]);
        const nextColor = SUBJECT_PALETTE_32.find((c) => !usedColors.has(c.toLowerCase())) ||
          SUBJECT_PALETTE_32[(this.state.subjects.length + created.length) % SUBJECT_PALETTE_32.length];
        created.push({
          id: generateId('MAT'),
          tenantId: this.state.tenantId,
          name,
          color: nextColor,
          grades: cleanGrades,
          weeklyPeriods: parsedPer || null,
          agreementRef: '',
          highPriority: false
        });
      }

      if (created.length === 0 && updatedCount === 0) {
        throw new Error('Esas materias ya existen en el catálogo.');
      }
      this.state.subjects.push(...created);
      this._persist('add-subjects');
      return { created, updatedCount };
    }

    setSubjectGrades(subjectId, grades = []) {
      const idx = (this.state.subjects || []).findIndex((s) => s.id === subjectId);
      if (idx === -1) return;
      this.state.subjects[idx] = {
        ...this.state.subjects[idx],
        grades: Array.from(new Set((grades || []).map((g) => String(g).trim()).filter(Boolean)))
      };
      this._persist('subject-grades');
    }

    setSubjectWeeklyRule(subjectId, { weeklyPeriods = null, agreementRef = '' }) {
      const idx = (this.state.subjects || []).findIndex((s) => s.id === subjectId);
      if (idx === -1) return;
      this.state.subjects[idx] = {
        ...this.state.subjects[idx],
        weeklyPeriods: weeklyPeriods ? Math.max(1, Math.min(20, Number(weeklyPeriods))) : null,
        agreementRef: String(agreementRef || '').trim()
      };
      this._persist('subject-weekly-rule');
    }

    getSubjectObj(subjectName) {
      const clean = String(subjectName || '').trim().toLowerCase();
      return (this.state.subjects || []).find((s) => s.name.trim().toLowerCase() === clean) || null;
    }

    getSectionSubjectWeeklyUnits(grade, section, subjectName) {
      const clean = String(subjectName || '').trim().toLowerCase();
      return this.state.schedules
        .filter((sc) => !sc.isFree && sc.grade === grade && sc.section === section && sc.subject.trim().toLowerCase() === clean)
        .reduce((sum, sc) => sum + this.getPeriodUnits(sc.startTime, sc.endTime), 0);
    }

    getSubjectsForGrade(grade) {
      const all = this.state.subjects || [];
      const clean = String(grade || '').trim().toLowerCase();
      if (!clean) return { matched: all, others: [], isFiltered: false };
      const matched = [];
      const others = [];
      for (const sub of all) {
        const gs = sub.grades || [];
        if (gs.length === 0 || gs.some((g) => g.trim().toLowerCase() === clean)) {
          matched.push(sub);
        } else {
          others.push(sub);
        }
      }
      return { matched, others, isFiltered: others.length > 0 };
    }

    setSubjectColor(subjectId, color) {
      const idx = (this.state.subjects || []).findIndex((s) => s.id === subjectId);
      if (idx === -1) return;
      this.state.subjects[idx] = { ...this.state.subjects[idx], color };
      this._persist('subject-color');
    }

    setSubjectPriority(subjectId, highPriority) {
      const idx = (this.state.subjects || []).findIndex((s) => s.id === subjectId);
      if (idx === -1) return;
      this.state.subjects[idx] = { ...this.state.subjects[idx], highPriority: Boolean(highPriority) };
      this._persist('subject-priority');
    }

    setSubjectAllowDouble(subjectId, allowDouble) {
      const idx = (this.state.subjects || []).findIndex((s) => s.id === subjectId);
      if (idx === -1) return;
      this.state.subjects[idx] = { ...this.state.subjects[idx], allowDouble: Boolean(allowDouble) };
      this._persist('subject-allow-double');
    }

    reassignUniqueSubjectColors() {
      (this.state.subjects || []).forEach((sub, idx) => {
        sub.color = SUBJECT_PALETTE_32[idx % SUBJECT_PALETTE_32.length];
      });
      this._persist('reassign-subject-colors');
    }

    setTeachersForSubject(subjectName, teacherIds = []) {
      const cleanName = String(subjectName || '').trim();
      if (!cleanName) return;
      const lower = cleanName.toLowerCase();
      const selected = new Set(teacherIds || []);
      for (const tc of this.state.teachers) {
        const cur = (tc.subjects || []).filter((s) => s.trim().toLowerCase() !== lower);
        if (selected.has(tc.id)) {
          cur.push(cleanName);
        }
        tc.subjects = cur;
      }
      this._persist('subject-teachers');
    }

    isSubjectHighPriority(subjectName) {
      const clean = String(subjectName || '').trim().toLowerCase();
      const found = (this.state.subjects || []).find((s) => s.name.trim().toLowerCase() === clean);
      return Boolean(found?.highPriority);
    }

    getSubjectColor(subjectName) {
      const clean = String(subjectName || '').trim().toLowerCase();
      const found = (this.state.subjects || []).find((s) => s.name.trim().toLowerCase() === clean);
      if (found && found.color) return found.color;
      return getGradeTheme(subjectName).color;
    }

    setGradeColor(grade, color) {
      const g = String(grade || '').trim();
      if (!g) return;
      if (!this.state.gradeColors || typeof this.state.gradeColors !== 'object') {
        this.state.gradeColors = {};
      }
      this.state.gradeColors[g] = color;
      this._persist('grade-color');
    }

    deleteSubject(subjectId) {
      const target = (this.state.subjects || []).find((s) => s.id === subjectId || s.name === subjectId);
      const removeId = target ? target.id : subjectId;
      this.state.subjects = (this.state.subjects || []).filter((s) => s.id !== removeId);
      if (target && target.name) {
        const subjName = target.name;
        (this.state.teachers || []).forEach((t) => {
          if (Array.isArray(t.subjects)) {
            t.subjects = t.subjects.filter((n) => n !== subjName);
          }
        });
        (this.state.specialSpaces || []).forEach((sp) => {
          if (Array.isArray(sp.subjectNames)) {
            sp.subjectNames = sp.subjectNames.filter((n) => n !== subjName);
          }
          if (Array.isArray(sp.subjects)) {
            sp.subjects = sp.subjects.filter((n) => n !== subjName);
          }
        });
        if (Array.isArray(this.state.schedules)) {
          this.state.schedules = this.state.schedules.filter((b) => b.subject !== subjName);
        }
      }
      this._persist('delete-subject');
    }

    // Salones Opcionales & Rotación por Unidad (4 Unidades)
    addRooms(rawText) {
      const lines = String(rawText || '')
        .split(/[\r\n,]+/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) throw new Error('Escribe al menos un nombre de salón.');
      if (!Array.isArray(this.state.rooms)) this.state.rooms = [];
      const existing = new Set(this.state.rooms.map((r) => r.name.toLowerCase()));
      const created = [];
      for (const name of lines) {
        if (existing.has(name.toLowerCase())) continue;
        existing.add(name.toLowerCase());
        created.push({ id: generateId('SAL'), tenantId: this.state.tenantId, name });
      }
      if (created.length === 0) throw new Error('Esos salones ya existen.');
      this.state.rooms.push(...created);
      this._persist('add-rooms');
      return created;
    }

    deleteRoom(roomId) {
      const target = (this.state.rooms || []).find((r) => r.id === roomId || r.name === roomId);
      const removeId = target ? target.id : roomId;
      this.state.rooms = (this.state.rooms || []).filter((r) => r.id !== removeId);
      if (target && target.name && this.state.sectionRooms && typeof this.state.sectionRooms === 'object') {
        const roomName = target.name;
        Object.keys(this.state.sectionRooms).forEach((secKey) => {
          const units = this.state.sectionRooms[secKey];
          if (units && typeof units === 'object') {
            Object.keys(units).forEach((u) => {
              if (units[u] === roomName) units[u] = '';
            });
          }
        });
      }
      this._persist('delete-room');
    }

    setActiveUnit(unitNum) {
      const n = Math.max(1, Math.min(4, Number(unitNum) || 1));
      this.state.settings.activeUnit = n;
      this._persist('active-unit');
      return n;
    }

    setSectionRoom(grade, section, roomName, unit = this.state.settings.activeUnit || 1) {
      if (!grade || !section) return;
      if (!this.state.sectionRooms || typeof this.state.sectionRooms !== 'object') {
        this.state.sectionRooms = {};
      }
      const key = `${grade.trim()}|||${section.trim()}`;
      const current = this.state.sectionRooms[key] || {};
      current[String(unit)] = String(roomName || '').trim();
      this.state.sectionRooms[key] = current;
      this._persist('section-room');
    }

    getSectionRoom(grade, section, unit = this.state.settings.activeUnit || 1) {
      if (!grade || !section || !this.state.sectionRooms) return '';
      const key = `${grade.trim()}|||${section.trim()}`;
      return this.state.sectionRooms[key]?.[String(unit)] || '';
    }

    rotateSectionRoomsToNextUnit() {
      const currentUnit = Number(this.state.settings.activeUnit || 1);
      const nextUnit = currentUnit >= 4 ? 1 : currentUnit + 1;
      const roomsList = (this.state.rooms || []).map((r) => r.name);
      const sectionRooms = this.state.sectionRooms || {};
      const keys = Object.keys(sectionRooms);

      if (roomsList.length === 0 || keys.length === 0) {
        this.state.settings.activeUnit = nextUnit;
        this._persist('rotate-unit-only');
        return { nextUnit, rotatedCount: 0 };
      }

      let rotatedCount = 0;
      for (const key of keys) {
        const currentRoom = sectionRooms[key]?.[String(currentUnit)] || '';
        if (!currentRoom) continue;
        const idx = roomsList.indexOf(currentRoom);
        const nextRoom = idx >= 0 ? roomsList[(idx + 1) % roomsList.length] : currentRoom;
        sectionRooms[key][String(nextUnit)] = nextRoom;
        rotatedCount++;
      }

      this.state.sectionRooms = sectionRooms;
      this.state.settings.activeUnit = nextUnit;
      this._persist('rotate-rooms');
      return { nextUnit, rotatedCount };
    }

    getTeacherConflict({ teacherId, dayOfWeek = 'lunes', startTime, endTime, ignoreGrade = '', ignoreSection = '' }) {
      if (!teacherId) return null;
      const t = global.GoClassTime;
      const startMin = t.parseHHMM(startTime);
      const endMin = t.parseHHMM(endTime);
      if (startMin === null || endMin === null) return null;

      return this.state.schedules.find((sc) => {
        if (sc.isFree || sc.teacherId !== teacherId) return false;
        if ((sc.dayOfWeek || 'lunes') !== dayOfWeek) return false;
        if (ignoreGrade && ignoreSection && sc.grade === ignoreGrade && sc.section === ignoreSection) {
          return false;
        }
        const sMin = t.parseHHMM(sc.startTime) ?? 0;
        const eMin = t.parseHHMM(sc.endTime) ?? 0;
        return startMin < eMin && endMin > sMin;
      }) || null;
    }

    getGradeTheme(grade) {
      return getGradeTheme(grade, this.state.gradeColors);
    }

    getSchoolUnits() {
      const count = Math.max(1, Math.min(6, Number(this.state.settings?.unitCount) || 4));
      return Array.from({ length: count }, (_, i) => i + 1);
    }

    getUnitLabel(unit = this.state.settings.activeUnit || 1) {
      return `Unidad ${unitRoman(unit)}`;
    }

    assignSchedule({ teacherId, subject, grade, section, dayOfWeek = 'lunes', startTime, endTime, isFree = false, room = '' }) {
      const freeSlot = Boolean(isFree) || String(subject || '').trim().toLowerCase() === 'libre';
      const cleanSubject = freeSlot ? 'Libre' : String(subject || '').trim();
      const cleanTeacherId = freeSlot ? '' : String(teacherId || '').trim();
      const cleanRoom = String(room || '').trim();

      if (!cleanSubject || !grade || !section || !dayOfWeek || !startTime || !endTime) {
        throw new Error('Completa todos los campos de la asignación.');
      }
      if (!freeSlot && !cleanTeacherId) {
        throw new Error('Selecciona un docente o marca la franja como Libre.');
      }

      const t = global.GoClassTime;
      const startMin = t.parseHHMM(startTime);
      const endMin = t.parseHHMM(endTime);
      const schoolStartMin = t.parseHHMM(this.state.settings.schoolStartTime) ?? 13 * 60;
      const schoolEndMin = t.parseHHMM(this.state.settings.schoolEndTime) ?? 18 * 60;

      if (startMin === null || endMin === null || endMin <= startMin) {
        throw new Error('La hora de fin debe ser posterior a la hora de inicio.');
      }
      if (startMin < schoolStartMin || endMin > schoolEndMin) {
        throw new Error(
          `El horario debe estar dentro del rango del establecimiento (${this.state.settings.schoolStartTime} – ${this.state.settings.schoolEndTime}).`
        );
      }

      const recessStartMin = t.parseHHMM(this.state.settings.recessStartTime);
      const recessEndMin = t.parseHHMM(this.state.settings.recessEndTime);
      if (recessStartMin !== null && recessEndMin !== null && startMin < recessEndMin && endMin > recessStartMin) {
        throw new Error(`Ese rango choca con el recreo (${this.state.settings.recessStartTime}–${this.state.settings.recessEndTime}).`);
      }

      const sameBucket = this.state.schedules.filter(
        (sc) => sc.grade === grade.trim() && sc.section === section.trim() && (sc.dayOfWeek || 'lunes') === dayOfWeek
      );

      const overlap = sameBucket.find((sc) => {
        const sMin = t.parseHHMM(sc.startTime) ?? 0;
        const eMin = t.parseHHMM(sc.endTime) ?? 0;
        return startMin < eMin && endMin > sMin;
      });
      if (overlap) {
        throw new Error(`Choque de horario con "${overlap.subject}" (${overlap.startTime}–${overlap.endTime}).`);
      }

      // Validar que el docente no esté ocupado en otro grado/sección a esa misma hora
      if (!freeSlot) {
        const teacherConflict = this.getTeacherConflict({
          teacherId: cleanTeacherId,
          dayOfWeek,
          startTime,
          endTime,
          ignoreGrade: grade.trim(),
          ignoreSection: section.trim()
        });
        if (teacherConflict) {
          const tc = this.state.teachers.find((x) => x.id === cleanTeacherId);
          throw new Error(
            `${tc ? tc.fullName : 'Este docente'} ya tiene clase en ${teacherConflict.grade} · ${teacherConflict.section} (${teacherConflict.startTime}–${teacherConflict.endTime}).`
          );
        }

        // Validar Espacio Especial (ej. Lab. Computación, Capilla)
        const spaceConflict = this.getSpecialSpaceConflict({
          subjectName: cleanSubject,
          dayOfWeek,
          startTime,
          endTime,
          ignoreGrade: grade.trim(),
          ignoreSection: section.trim()
        });
        if (spaceConflict) {
          const first = spaceConflict.overlapping[0];
          throw new Error(
            `${spaceConflict.space.name} ya está ocupado a esa hora por ${first.grade} · ${first.section} (${first.subject}).`
          );
        }

        // Validar tope semanal del docente (si tiene límite configurado)
        const tcObj = this.state.teachers.find((x) => x.id === cleanTeacherId);
        if (tcObj && tcObj.maxWeeklyPeriods) {
          const currentLoad = this.getTeacherWeeklyPeriods(cleanTeacherId);
          const adding = this.getPeriodUnits(startTime, endTime);
          if (currentLoad + adding > Number(tcObj.maxWeeklyPeriods)) {
            throw new Error(
              `${tcObj.fullName} alcanzó su tope semanal (${currentLoad}/${tcObj.maxWeeklyPeriods} períodos).`
            );
          }
        }
      }

      // Fusión automática en Período Doble (máximo 2 franjas base = 1 hora) SOLO si es el mismo docente Y la misma materia
      const maxDoubleMinutes = (Number(this.state.settings.defaultPeriodMinutes) || 30) * 2;
      const matchesContiguous = (sc) => {
        if (freeSlot) return Boolean(sc.isFree);
        return (
          !sc.isFree &&
          sc.teacherId === cleanTeacherId &&
          sc.subject.trim().toLowerCase() === cleanSubject.toLowerCase()
        );
      };

      const contiguousBefore = sameBucket.find((sc) => {
        if (!matchesContiguous(sc) || t.parseHHMM(sc.endTime) !== startMin) return false;
        const mergedDur = endMin - (t.parseHHMM(sc.startTime) ?? startMin);
        return freeSlot || mergedDur <= maxDoubleMinutes;
      });
      const contiguousAfter = sameBucket.find((sc) => {
        if (!matchesContiguous(sc) || t.parseHHMM(sc.startTime) !== endMin) return false;
        const baseStart = contiguousBefore ? (t.parseHHMM(contiguousBefore.startTime) ?? startMin) : startMin;
        const mergedDur = (t.parseHHMM(sc.endTime) ?? endMin) - baseStart;
        return freeSlot || mergedDur <= maxDoubleMinutes;
      });

      if (contiguousBefore || contiguousAfter) {
        let mergedStart = startTime;
        let mergedEnd = endTime;
        let mergedSubject = cleanSubject;

        if (contiguousBefore) {
          mergedStart = contiguousBefore.startTime;
          if (!freeSlot && !contiguousBefore.subject.toLowerCase().includes(cleanSubject.toLowerCase())) {
            mergedSubject = `${contiguousBefore.subject} / ${cleanSubject}`;
          } else {
            mergedSubject = contiguousBefore.subject;
          }
          this.state.schedules = this.state.schedules.filter((sc) => sc.id !== contiguousBefore.id);
        }

        if (contiguousAfter) {
          mergedEnd = contiguousAfter.endTime;
          if (!freeSlot && !mergedSubject.toLowerCase().includes(contiguousAfter.subject.toLowerCase())) {
            mergedSubject = `${mergedSubject} / ${contiguousAfter.subject}`;
          }
          this.state.schedules = this.state.schedules.filter((sc) => sc.id !== contiguousAfter.id);
        }

        const mergedItem = {
          id: contiguousBefore?.id || contiguousAfter?.id || generateId('HOR'),
          tenantId: this.state.tenantId,
          teacherId: cleanTeacherId,
          subject: mergedSubject,
          grade: grade.trim(),
          section: section.trim(),
          dayOfWeek,
          startTime: mergedStart,
          endTime: mergedEnd,
          room: cleanRoom || contiguousBefore?.room || contiguousAfter?.room || '',
          isFree: freeSlot,
          isDoublePeriod: !freeSlot
        };
        this.state.schedules.push(mergedItem);
        this._persist('assign-double-period');
        return { item: mergedItem, mergedDouble: !freeSlot, mergedFree: freeSlot };
      }

      const item = {
        id: generateId('HOR'),
        tenantId: this.state.tenantId,
        teacherId: cleanTeacherId,
        subject: cleanSubject,
        grade: grade.trim(),
        section: section.trim(),
        dayOfWeek,
        startTime,
        endTime,
        room: cleanRoom,
        isFree: freeSlot,
        isDoublePeriod: !freeSlot && endMin - startMin >= (Number(this.state.settings.defaultPeriodMinutes) || 30) * 2
      };
      this.state.schedules.push(item);
      this._persist('assign-schedule');
      return { item, mergedDouble: false, mergedFree: false };
    }

    updateScheduleHours(scheduleId, startTime, endTime, newTeacherId = undefined) {
      const idx = this.state.schedules.findIndex((s) => s.id === scheduleId);
      if (idx === -1) throw new Error('Horario no encontrado.');
      const target = this.state.schedules[idx];
      const effectiveTeacherId = (!target.isFree && newTeacherId !== undefined)
        ? String(newTeacherId || '').trim()
        : target.teacherId;
      if (!target.isFree && !effectiveTeacherId) {
        throw new Error('Selecciona un docente.');
      }
      const t = global.GoClassTime;
      const startMin = t.parseHHMM(startTime);
      const endMin = t.parseHHMM(endTime);
      const schoolStartMin = t.parseHHMM(this.state.settings.schoolStartTime) ?? 13 * 60;
      const schoolEndMin = t.parseHHMM(this.state.settings.schoolEndTime) ?? 18 * 60;

      if (startMin === null || endMin === null || endMin <= startMin) {
        throw new Error('La hora de fin debe ser posterior al inicio.');
      }
      if (startMin < schoolStartMin || endMin > schoolEndMin) {
        throw new Error(
          `Debe mantenerse dentro del horario del establecimiento (${this.state.settings.schoolStartTime} – ${this.state.settings.schoolEndTime}).`
        );
      }

      const overlap = this.state.schedules.find((sc) => {
        if (sc.id === scheduleId) return false;
        if (sc.grade !== target.grade || sc.section !== target.section || (sc.dayOfWeek || 'lunes') !== (target.dayOfWeek || 'lunes')) {
          return false;
        }
        const sMin = t.parseHHMM(sc.startTime) ?? 0;
        const eMin = t.parseHHMM(sc.endTime) ?? 0;
        return startMin < eMin && endMin > sMin;
      });
      if (overlap) {
        throw new Error(`Choque con "${overlap.subject}" (${overlap.startTime}–${overlap.endTime}).`);
      }

      const recessStartMin = t.parseHHMM(this.state.settings.recessStartTime);
      const recessEndMin = t.parseHHMM(this.state.settings.recessEndTime);
      if (recessStartMin !== null && recessEndMin !== null && startMin < recessEndMin && endMin > recessStartMin) {
        throw new Error(`Ese rango choca con el recreo (${this.state.settings.recessStartTime}–${this.state.settings.recessEndTime}).`);
      }

      if (!target.isFree && effectiveTeacherId) {
        const teacherConflict = this.state.schedules.find((sc) => {
          if (sc.id === scheduleId || sc.isFree || sc.teacherId !== effectiveTeacherId) return false;
          if ((sc.dayOfWeek || 'lunes') !== (target.dayOfWeek || 'lunes')) return false;
          if (sc.grade === target.grade && sc.section === target.section) return false;
          const sMin = t.parseHHMM(sc.startTime) ?? 0;
          const eMin = t.parseHHMM(sc.endTime) ?? 0;
          return startMin < eMin && endMin > sMin;
        });
        if (teacherConflict) {
          throw new Error(`El docente ya tiene clase en ${teacherConflict.grade} · ${teacherConflict.section} (${teacherConflict.startTime}–${teacherConflict.endTime}).`);
        }
      }

      this.state.schedules[idx] = {
        ...target,
        teacherId: effectiveTeacherId,
        startTime,
        endTime,
        isDoublePeriod: endMin - startMin >= (Number(this.state.settings.defaultPeriodMinutes) || 30) * 2
      };
      this._persist('update-schedule');
      return this.state.schedules[idx];
    }

    // Grados y Secciones del ciclo escolar (ej. 4 secciones de 4to Bachillerato)
    addClassSections(grade, totalCount) {
      const g = String(grade || '').trim();
      const n = Math.max(1, Math.min(12, Number(totalCount) || 1));
      if (!g) throw new Error('Escribe el nombre del grado.');
      if (!Array.isArray(this.state.classSections)) this.state.classSections = [];
      const letters = 'ABCDEFGHIJKL';
      const created = [];
      for (let i = 0; i < n; i++) {
        const section = `Sección ${letters[i]}`;
        if (this.state.classSections.some((cs) => cs.grade === g && cs.section === section)) continue;
        created.push({ id: generateId('SEC'), tenantId: this.state.tenantId, grade: g, section });
      }
      if (created.length === 0) throw new Error('Esas secciones ya existen.');
      if (global.__goClassDemoMode && (this.state.classSections.length + created.length) > 2) {
        const rem = Math.max(0, 2 - this.state.classSections.length);
        throw new Error(
          rem > 0
            ? `Te queda ${rem} sección disponible en la Prueba Libre (elige "1 (A)" para agregarla).`
            : 'La Prueba Libre permite hasta 2 secciones. Activa el Plan Completo para secciones ilimitadas.'
        );
      }
      this.state.classSections.push(...created);
      this._persist('add-class-sections');
      return created;
    }

    deleteClassSection(id) {
      this.state.classSections = (this.state.classSections || []).filter((cs) => cs.id !== id);
      this._persist('delete-class-section');
    }

    deleteSectionByPair(grade, section) {
      const g = String(grade || '').trim();
      const s = String(section || '').trim();
      this.state.classSections = (this.state.classSections || []).filter(
        (cs) => !(cs.grade === g && cs.section === s)
      );
      this.state.schedules = this.state.schedules.filter(
        (sc) => !(sc.grade === g && sc.section === s)
      );
      this.state.curriculum = (this.state.curriculum || []).filter(
        (c) => !(c.grade === g && c.section === s)
      );
      if (this.state.sectionRooms && this.state.sectionRooms[`${g}|||${s}`]) {
        delete this.state.sectionRooms[`${g}|||${s}`];
      }
      this._persist('delete-section-pair');
    }

    getAllSections() {
      const order = [];
      const map = new Map();
      const add = (grade, section) => {
        if (!grade || !section) return;
        const key = `${grade}|||${section}`;
        if (!map.has(key)) {
          map.set(key, { key, grade, section });
          if (!order.includes(grade)) order.push(grade);
        }
      };
      (this.state.classSections || []).forEach((cs) => add(cs.grade, cs.section));
      this.state.students.forEach((s) => add(s.grade, s.section));
      this.state.schedules.forEach((sc) => add(sc.grade, sc.section));
      return Array.from(map.values()).sort(
        (a, b) =>
          order.indexOf(a.grade) - order.indexOf(b.grade) ||
          a.section.localeCompare(b.section, 'es', { numeric: true })
      );
    }

    copyDay(fromDay, toDays) {
      const source = this.state.schedules
        .filter((sc) => (sc.dayOfWeek || 'lunes') === fromDay)
        .map((sc) => ({ ...sc }));
      let copied = 0;
      const errors = [];
      for (const day of toDays) {
        if (day === fromDay) continue;
        for (const sc of source) {
          try {
            this.assignSchedule({
              teacherId: sc.teacherId,
              subject: sc.subject,
              grade: sc.grade,
              section: sc.section,
              dayOfWeek: day,
              startTime: sc.startTime,
              endTime: sc.endTime,
              isFree: sc.isFree,
              room: sc.room || ''
            });
            copied++;
          } catch (err) {
            errors.push(`${day}: ${err.message}`);
          }
        }
      }
      return { copied, errors };
    }

    deleteSchedule(scheduleId) {
      this.state.schedules = this.state.schedules.filter((s) => s.id !== scheduleId);
      this._persist('delete-schedule');
    }

    // Asistencia Diaria Única por estudiante (sincronizada Dirección <-> Aula)
    setAttendanceStatus({ studentId, status, sourceRole, checkType = 'daily', periodId = 'daily', takenByTeacherId = '' }) {
      const date = todayDateStr();
      const normType = (checkType === 'checkin' || checkType === 'period' || checkType === 'daily') ? 'daily' : checkType;
      const normPeriod = normType === 'daily' ? 'daily' : periodId;
      const existingIdx = this.state.attendance.findIndex(
        (a) => a.studentId === studentId && a.date === date && (a.checkType === normType || (normType === 'daily' && (a.checkType === 'checkin' || a.checkType === 'period')))
      );
      const record = {
        id: existingIdx >= 0 ? this.state.attendance[existingIdx].id : generateId('ASI'),
        tenantId: this.state.tenantId,
        studentId,
        date,
        checkType: normType,
        periodId: normPeriod,
        status, // 'present' | 'absent' | 'absent_excused' | 'late_office' | 'late_class'
        sourceRole,
        takenByTeacherId: takenByTeacherId || (existingIdx >= 0 ? this.state.attendance[existingIdx].takenByTeacherId || '' : ''),
        updatedAt: global.GoClassTime.getCurrentDate().toISOString()
      };

      if (existingIdx >= 0) {
        this.state.attendance[existingIdx] = record;
      } else {
        this.state.attendance.push(record);
      }
      this._persist(`attendance-${status}`);
      return record;
    }

    getTodayAttendanceMap(checkType = 'daily', periodId = 'daily') {
      const date = todayDateStr();
      const map = new Map();
      const isDaily = checkType === 'daily' || checkType === 'checkin' || checkType === 'period';
      for (const a of this.state.attendance) {
        if (a.date !== date) continue;
        if (isDaily) {
          if (a.checkType === 'daily' || a.checkType === 'checkin' || a.checkType === 'period') {
            map.set(a.studentId, a);
          }
        } else if (a.checkType === checkType && a.periodId === periodId) {
          map.set(a.studentId, a);
        }
      }
      return map;
    }

    getPreviousClassAbsences(grade, section) {
      const today = todayDateStr();
      const secStudents = (this.state.students || []).filter(
        (s) => s.grade === grade && s.section === section
      );
      if (!secStudents.length) return { date: '', items: [] };
      const secMap = new Map(secStudents.map((s) => [s.id, s]));
      let lastDate = '';
      for (const a of (this.state.attendance || [])) {
        if (!a || !a.date || a.date >= today) continue;
        if (!secMap.has(a.studentId)) continue;
        if (a.date > lastDate) lastDate = a.date;
      }
      if (!lastDate) return { date: '', items: [] };

      const byStudent = new Map();
      for (const a of (this.state.attendance || [])) {
        if (!a || a.date !== lastDate || !secMap.has(a.studentId)) continue;
        if (!byStudent.has(a.studentId)) byStudent.set(a.studentId, []);
        byStudent.get(a.studentId).push(a);
      }

      const items = [];
      for (const [sid, recs] of byStudent.entries()) {
        const isPresent = recs.some((r) => r.status === 'present' || r.status === 'late_office' || r.status === 'late_class');
        if (isPresent) continue;
        const hasAbsent = recs.some((r) => r.status === 'absent');
        const hasExcused = recs.some((r) => r.status === 'absent_excused');
        if (hasAbsent || hasExcused) {
          items.push({
            student: secMap.get(sid),
            status: hasExcused && !hasAbsent ? 'absent_excused' : 'absent'
          });
        }
      }
      items.sort((a, b) => a.student.fullName.localeCompare(b.student.fullName, 'es'));
      return { date: lastDate, items };
    }

    findStudentByQr(qrPayload) {
      const clean = String(qrPayload || '').trim().toLowerCase();
      if (!clean) return null;
      return this.state.students.find((s) => (s.qrPayload || '').trim().toLowerCase() === clean || s.id.toLowerCase() === clean) || null;
    }

    setUnitDateRange(unit, start, end) {
      const u = String(Math.min(4, Math.max(1, Number(unit) || 1)));
      if (!this.state.settings.unitDates || typeof this.state.settings.unitDates !== 'object') {
        this.state.settings.unitDates = { 1: { start: '', end: '' }, 2: { start: '', end: '' }, 3: { start: '', end: '' }, 4: { start: '', end: '' } };
      }
      this.state.settings.unitDates[u] = { start: String(start || '').trim(), end: String(end || '').trim() };
      this._persist('update-unit-dates');
    }

    getUnitDateRange(unit = this.state.settings.activeUnit || 1) {
      const u = String(Math.min(4, Math.max(1, Number(unit) || 1)));
      const map = this.state.settings.unitDates || {};
      return map[u] || { start: '', end: '' };
    }

    getUnitAttendanceReport({ unit = this.state.settings.activeUnit || 1, grade = '', section = '' } = {}) {
      const range = this.getUnitDateRange(unit);
      const students = this.state.students
        .filter((st) => (!grade || st.grade === grade) && (!section || st.section === section))
        .sort((a, b) => a.grade.localeCompare(b.grade, 'es') || a.section.localeCompare(b.section, 'es') || a.fullName.localeCompare(b.fullName, 'es'));

      const rows = students.map((st) => {
        const recs = this.state.attendance.filter((a) => {
          if (a.studentId !== st.id) return false;
          if (range.start && a.date < range.start) return false;
          if (range.end && a.date > range.end) return false;
          return true;
        });
        const byDate = new Map();
        for (const r of recs) byDate.set(r.date, r.status);
        let present = 0;
        let late = 0;
        let excused = 0;
        let unexcused = 0;
        for (const stVal of byDate.values()) {
          if (stVal === 'present') present++;
          else if (stVal === 'late_office' || stVal === 'late_class') late++;
          else if (stVal === 'absent_excused') excused++;
          else if (stVal === 'absent') unexcused++;
        }
        const total = byDate.size;
        const attended = present + late;
        const pct = total === 0 ? 100 : Math.round((attended / total) * 100);
        return { student: st, present, late, excused, unexcused, total, pct };
      });
      return { unit, range, rows };
    }

    getTodayOfficeLateSet() {
      const date = todayDateStr();
      const set = new Set();
      for (const a of this.state.attendance) {
        if (a.date === date && a.status === 'late_office') {
          set.add(a.studentId);
        }
      }
      return set;
    }

    // Métricas: Racha, Promedio de Asistencia y Alerta Plan de Mejora (< 60 pts)
    getStudentMetrics(studentId) {
      const student = this.state.students.find((s) => s.id === studentId);
      const records = this.state.attendance.filter((a) => a.studentId === studentId);
      const byDate = new Map();
      for (const r of records) {
        if (!byDate.has(r.date)) byDate.set(r.date, []);
        byDate.get(r.date).push(r);
      }

      const dates = Array.from(byDate.keys()).sort();
      let presentDays = 0;
      let countableDays = 0;
      let streak = 0;
      for (const d of dates) {
        const dayRecords = byDate.get(d);
        const isAbsent = dayRecords.some((r) => r.status === 'absent');
        const isPresent = dayRecords.some((r) => r.status === 'present' || r.status === 'late_office' || r.status === 'late_class');
        const isExcusedOnly = !isAbsent && !isPresent && dayRecords.some((r) => r.status === 'absent_excused');
        if (isExcusedOnly) continue;
        countableDays++;
        if (isPresent && !isAbsent) {
          presentDays++;
          streak++;
        } else if (isAbsent) {
          streak = 0;
        }
      }

      const attendanceAvg = countableDays === 0 ? 100 : Math.round((presentDays / countableDays) * 100);
      const performanceScore = student && typeof student.performanceScore === 'number' ? student.performanceScore : 100;
      const activeDaysCount = global.GoClassTime?.getActiveSchoolDays
        ? global.GoClassTime.getActiveSchoolDays(this.state.settings).length
        : 5;
      const minDaysForAlert = Math.min(15, Math.max(4, activeDaysCount * 3));
      const needsImprovementPlan = (countableDays >= minDaysForAlert && attendanceAvg < 60) || performanceScore < 60;

      return {
        attendanceAvg,
        performanceScore,
        streak,
        totalDaysTracked: countableDays,
        needsImprovementPlan
      };
    }

    getSectionDailyAttendanceStatus(grade, section) {
      const date = todayDateStr();
      const secStudentIds = new Set(
        this.state.students.filter((st) => st.grade === grade && st.section === section).map((st) => st.id)
      );
      if (secStudentIds.size === 0) return { taken: false, complete: false, count: 0, total: 0, takenByTeacherId: '', takenByName: '' };
      const todayRecs = this.state.attendance.filter(
        (a) => a.date === date && (a.checkType === 'daily' || a.checkType === 'checkin' || a.checkType === 'period') && secStudentIds.has(a.studentId)
      );
      const uniqueMarked = new Set(todayRecs.map((a) => a.studentId));
      const teacherRec = [...todayRecs].reverse().find((r) => r.takenByTeacherId);
      const lastRec = teacherRec || todayRecs[todayRecs.length - 1];
      const tc = lastRec && lastRec.takenByTeacherId
        ? this.state.teachers.find((t) => t.id === lastRec.takenByTeacherId)
        : null;
      return {
        taken: uniqueMarked.size > 0,
        complete: uniqueMarked.size >= secStudentIds.size,
        count: uniqueMarked.size,
        total: secStudentIds.size,
        takenByTeacherId: lastRec?.takenByTeacherId || '',
        takenByName: tc ? tc.fullName : (lastRec?.sourceRole === 'director' ? 'Dirección' : '')
      };
    }

    resetDailyAttendanceForCurrentDate() {
      const date = todayDateStr();
      const before = this.state.attendance.length;
      this.state.attendance = this.state.attendance.filter(
        (a) => !(a.date === date && (a.checkType === 'daily' || a.checkType === 'checkin' || a.checkType === 'period'))
      );
      const removed = before - this.state.attendance.length;
      if (removed > 0) this._persist('reset-daily-attendance');
      return { date, removed };
    }

    getStudentUnexcusedAbsences(studentId) {
      const recs = this.state.attendance.filter((a) => a.studentId === studentId && a.status === 'absent');
      const dates = Array.from(new Set(recs.map((r) => r.date))).sort().reverse();
      return { count: dates.length, dates };
    }

    // Recordatorios del Docente (planificación desde casa -> Check Inicial)
    addTeacherReminder({ teacherId = '', grade, section, subject = '', studentId = '', text }) {
      const clean = String(text || '').trim();
      if (!clean) throw new Error('Escribe el recordatorio.');
      if (!Array.isArray(this.state.teacherReminders)) this.state.teacherReminders = [];
      const item = {
        id: generateId('REM'),
        tenantId: this.state.tenantId,
        teacherId,
        grade: String(grade || '').trim(),
        section: String(section || '').trim(),
        subject: String(subject || '').trim(),
        studentId: String(studentId || '').trim(),
        text: clean,
        done: false,
        createdAt: global.GoClassTime.getCurrentDate().toISOString()
      };
      this.state.teacherReminders.unshift(item);
      this._persist('add-reminder');
      return item;
    }

    toggleTeacherReminder(id) {
      if (!Array.isArray(this.state.teacherReminders)) return;
      const item = this.state.teacherReminders.find((r) => r.id === id);
      if (!item) return;
      item.done = !item.done;
      this._persist('toggle-reminder');
    }

    deleteTeacherReminder(id) {
      if (!Array.isArray(this.state.teacherReminders)) return;
      this.state.teacherReminders = this.state.teacherReminders.filter((r) => r.id !== id);
      this._persist('delete-reminder');
    }

    // Guía Express de Temas por materia/grado + avance independiente por sección
    getLessonTopics(grade, subject, teacherId = '') {
      const gLow = String(grade || '').trim().toLowerCase();
      const sLow = String(subject || '').trim().toLowerCase();
      const tId = String(teacherId || '').trim();
      return (this.state.lessonPlans || [])
        .filter((lp) => lp.grade.toLowerCase() === gLow && lp.subject.toLowerCase() === sLow && (!tId || !lp.teacherId || lp.teacherId === tId))
        .sort((a, b) => (a.order || 0) - (b.order || 0));
    }

    addLessonTopic({ grade, subject, title, materials = [], steps = [], teacherId = '' }) {
      const cleanTitle = String(title || '').trim();
      if (!cleanTitle) throw new Error('Escribe el nombre del tema.');
      if (!Array.isArray(this.state.lessonPlans)) this.state.lessonPlans = [];
      const cleanTid = String(teacherId || '').trim();
      const existing = this.getLessonTopics(grade, subject, cleanTid);
      const item = {
        id: generateId('TOP'),
        tenantId: this.state.tenantId,
        teacherId: cleanTid,
        grade: String(grade || '').trim(),
        subject: String(subject || '').trim(),
        title: cleanTitle,
        materials: Array.isArray(materials) ? materials.filter(Boolean) : String(materials || '').split(',').map((s) => s.trim()).filter(Boolean),
        steps: Array.isArray(steps) ? steps.filter(Boolean) : String(steps || '').split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean),
        order: existing.length + 1
      };
      this.state.lessonPlans.push(item);
      this._persist('add-lesson-topic');
      return item;
    }

    deleteLessonTopic(id) {
      if (!Array.isArray(this.state.lessonPlans)) return;
      this.state.lessonPlans = this.state.lessonPlans.filter((t) => t.id !== id);
      this._persist('delete-lesson-topic');
    }

    getSectionProgress(grade, section, subject, teacherId = '') {
      if (!this.state.sectionProgress || typeof this.state.sectionProgress !== 'object') {
        this.state.sectionProgress = {};
      }
      const baseKey = `${grade}|||${section}|||${String(subject || '').trim().toLowerCase()}`;
      const tid = String(teacherId || '').trim();
      const key = tid ? `${baseKey}|||${tid}` : baseKey;
      return this.state.sectionProgress[key] || {
        currentTopicIndex: 0,
        whereWeLeftOff: '',
        nextClassPending: '',
        updatedAt: ''
      };
    }

    updateSectionProgress(grade, section, subject, patch, teacherId = '') {
      if (!this.state.sectionProgress || typeof this.state.sectionProgress !== 'object') {
        this.state.sectionProgress = {};
      }
      const baseKey = `${grade}|||${section}|||${String(subject || '').trim().toLowerCase()}`;
      const tid = String(teacherId || '').trim();
      const key = tid ? `${baseKey}|||${tid}` : baseKey;
      const prev = this.getSectionProgress(grade, section, subject, tid);
      this.state.sectionProgress[key] = {
        ...prev,
        ...patch,
        updatedAt: global.GoClassTime.getCurrentDate().toISOString()
      };
      this._persist('update-section-progress');
      return this.state.sectionProgress[key];
    }

    // Cuadros de Notas y Plan de Mejora (< 60%) + alerta > 7 días sin nota
    addGradebookActivity({ grade, section, subject, title, dueDate = '', maxScore = 100, classroomUrl = '', isImprovementPlan = false, targetStudentId = '' }) {
      const cleanTitle = String(title || '').trim().slice(0, 140);
      if (!cleanTitle) throw new Error('Escribe el nombre de la actividad.');
      if (!Array.isArray(this.state.gradebookActivities)) this.state.gradebookActivities = [];
      const item = {
        id: generateId('ACT'),
        tenantId: this.state.tenantId,
        grade: String(grade || '').trim(),
        section: String(section || '').trim(),
        subject: String(subject || '').trim(),
        title: cleanTitle,
        dueDate: dueDate || todayDateStr(),
        maxScore: Math.max(1, Math.min(1000, Number(maxScore) || 100)),
        classroomUrl: String(classroomUrl || '').trim(),
        isImprovementPlan: Boolean(isImprovementPlan),
        targetStudentId: String(targetStudentId || '').trim(),
        scores: {},
        createdAt: global.GoClassTime.getCurrentDate().toISOString()
      };
      this.state.gradebookActivities.unshift(item);
      this._persist('add-gradebook-activity');
      return item;
    }

    setActivityScore(activityId, studentId, scoreVal) {
      const act = (this.state.gradebookActivities || []).find((a) => a.id === activityId);
      if (!act) return;
      if (!act.scores) act.scores = {};
      if (scoreVal === '' || scoreVal === null || scoreVal === undefined) {
        delete act.scores[studentId];
      } else {
        const num = Number(scoreVal);
        if (Number.isNaN(num)) return;
        act.scores[studentId] = Math.max(0, Math.min(act.maxScore || 100, num));
      }
      this._persist('set-activity-score');
    }

    deleteGradebookActivity(id) {
      if (!Array.isArray(this.state.gradebookActivities)) return;
      this.state.gradebookActivities = this.state.gradebookActivities.filter((a) => a.id !== id);
      this._persist('delete-gradebook-activity');
    }

    getPendingGradingAlerts(grade, section, subject = '') {
      const nowMs = global.GoClassTime.getCurrentDate().getTime();
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      const secStudents = this.state.students.filter((st) => st.grade === grade && st.section === section);
      if (!secStudents.length) return [];
      const sLow = String(subject || '').trim().toLowerCase();

      const alerts = [];
      for (const act of (this.state.gradebookActivities || [])) {
        if (act.grade !== grade || act.section !== section) continue;
        if (sLow && act.subject.toLowerCase() !== sLow) continue;
        if (!act.dueDate) continue;
        const dueMs = new Date(`${act.dueDate}T23:59:00`).getTime();
        if (Number.isNaN(dueMs) || (nowMs - dueMs) < sevenDaysMs) continue;
        const targetList = act.targetStudentId
          ? secStudents.filter((st) => st.id === act.targetStudentId)
          : secStudents;
        const missing = targetList.filter((st) => act.scores?.[st.id] === undefined || act.scores?.[st.id] === null);
        if (missing.length > 0) {
          alerts.push({ activity: act, missingCount: missing.length, missingStudents: missing });
        }
      }
      return alerts;
    }

    getImprovementPlanAlerts(grade, section, subject = '') {
      const secStudents = this.state.students.filter((st) => st.grade === grade && st.section === section);
      const sLow = String(subject || '').trim().toLowerCase();
      const acts = (this.state.gradebookActivities || []).filter(
        (a) => a.grade === grade && a.section === section && (!sLow || a.subject.toLowerCase() === sLow)
      );
      const alerts = [];
      for (const st of secStudents) {
        const lowActs = [];
        for (const a of acts) {
          if (a.isImprovementPlan) continue;
          const sc = a.scores?.[st.id];
          if (sc === undefined || sc === null) continue;
          const pct = Math.round((Number(sc) / (a.maxScore || 100)) * 100);
          if (pct < 60) {
            const hasRecovery = acts.some((r) => r.isImprovementPlan && r.targetStudentId === st.id && r.subject.toLowerCase() === a.subject.toLowerCase());
            lowActs.push({ activity: a, score: sc, pct, hasRecovery });
          }
        }
        if (lowActs.length > 0) {
          alerts.push({ student: st, lowActs });
        }
      }
      return alerts;
    }

    buildGoogleCalendarUrl({ title, details = '', dateStr = '', startTime = '', endTime = '' }) {
      const cleanDate = (dateStr || todayDateStr()).replace(/-/g, '');
      let dates = `${cleanDate}/${cleanDate}`;
      if (startTime && endTime) {
        const s = startTime.replace(':', '') + '00';
        const e = endTime.replace(':', '') + '00';
        dates = `${cleanDate}T${s}/${cleanDate}T${e}`;
      }
      const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: title || 'Recordatorio GO CLASS',
        details: details || 'Recordatorio escolar desde GO CLASS',
        dates
      });
      return `https://calendar.google.com/calendar/render?${params.toString()}`;
    }

    // Puntos de participación por estudiante
    getStudentPoints(studentId) {
      return Number((this.state.studentPoints || {})[studentId]) || 0;
    }

    addStudentPoint(studentId, delta = 1) {
      if (!this.state.studentPoints || typeof this.state.studentPoints !== 'object') {
        this.state.studentPoints = {};
      }
      const current = Number(this.state.studentPoints[studentId]) || 0;
      if (!studentId || !Number.isFinite(Number(delta))) return current;
      const safeDelta = Math.max(-100, Math.min(100, Math.trunc(Number(delta))));
      const next = Math.max(0, Math.min(9999, current + safeDelta));
      this.state.studentPoints[studentId] = next;
      this._persist('student-points');
      return next;
    }

    // Registro rápido de conducta / incidencias
    addBehaviorLog({ studentId, teacherId = '', grade, section, kind = 'positivo', note }) {
      const clean = String(note || '').trim();
      if (!clean) throw new Error('Escribe una nota breve.');
      if (!Array.isArray(this.state.behaviorLogs)) this.state.behaviorLogs = [];
      const item = {
        id: generateId('CON'),
        tenantId: this.state.tenantId,
        studentId,
        teacherId,
        grade: String(grade || '').trim(),
        section: String(section || '').trim(),
        kind, // 'positivo' | 'atencion'
        note: clean,
        date: todayDateStr(),
        createdAt: global.GoClassTime.getCurrentDate().toISOString()
      };
      this.state.behaviorLogs.unshift(item);
      this._persist('add-behavior-log');
      return item;
    }

    getSectionBehaviorLogs(grade, section) {
      return (this.state.behaviorLogs || []).filter((b) => b.grade === grade && b.section === section);
    }

    // Pestañas personalizables de Recursos por grado y materia
    getResourceTabs(grade, subject) {
      const defaults = [
        { id: 'contenido', label: 'Contenidos', icon: '📘', kind: 'files', keepRawFormat: false, isDefault: true },
        { id: 'actividad', label: 'Actividades', icon: '📝', kind: 'files', keepRawFormat: false, isDefault: true },
        { id: 'material', label: 'Material', icon: '🧰', kind: 'files', keepRawFormat: true, isDefault: true },
        { id: 'anuncio', label: 'Anuncios', icon: '📢', kind: 'anuncio', keepRawFormat: true, isDefault: true }
      ];
      const g = String(grade || '').trim();
      const s = String(subject || '').trim().toLowerCase();
      const allTabs = Array.isArray(this.state.resourceTabs) ? this.state.resourceTabs : [];
      const hidden = new Set(
        (this.state.hiddenResourceTabs || [])
          .filter((h) => h.grade === g && String(h.subject || '').toLowerCase() === s)
          .map((h) => h.id)
      );
      const overrides = new Map(
        allTabs
          .filter((t) => t.overrideDefault && t.grade === g && String(t.subject || '').toLowerCase() === s)
          .map((t) => [t.id, t])
      );
      const resolvedDefaults = defaults
        .filter((d) => d.id === 'anuncio' || !hidden.has(d.id))
        .map((d) => (d.id !== 'anuncio' && overrides.has(d.id) ? { ...d, ...overrides.get(d.id) } : d));
      const custom = allTabs.filter(
        (t) => !t.overrideDefault && t.grade === g && String(t.subject || '').toLowerCase() === s
      );
      return [...resolvedDefaults, ...custom];
    }

    addResourceTab({ grade, subject, label, icon = '📁', kind = 'files', keepRawFormat = true }) {
      const cleanLabel = String(label || '').trim();
      if (!cleanLabel) throw new Error('Escribe un nombre para la pestaña.');
      if (!Array.isArray(this.state.resourceTabs)) this.state.resourceTabs = [];
      const item = {
        id: generateId('RTB'),
        tenantId: this.state.tenantId,
        grade: String(grade || '').trim(),
        subject: String(subject || '').trim(),
        label: cleanLabel,
        icon: String(icon || '📁').trim() || '📁',
        kind: kind === 'anuncio' ? 'anuncio' : 'files',
        keepRawFormat: Boolean(keepRawFormat),
        isDefault: false
      };
      this.state.resourceTabs.push(item);
      this._persist('add-resource-tab');
      return item;
    }

    updateResourceTab({ grade, subject, id, label, icon, kind, keepRawFormat }) {
      if (id === 'anuncio') return;
      const cleanLabel = String(label || '').trim();
      if (!cleanLabel) throw new Error('Escribe un nombre para la pestaña.');
      if (!Array.isArray(this.state.resourceTabs)) this.state.resourceTabs = [];
      const g = String(grade || '').trim();
      const s = String(subject || '').trim();
      const sLow = s.toLowerCase();
      const isDefaultId = ['contenido', 'actividad', 'material', 'anuncio'].includes(id);
      const idx = this.state.resourceTabs.findIndex(
        (t) => t.id === id && (!isDefaultId || (t.grade === g && String(t.subject || '').toLowerCase() === sLow))
      );
      const patch = {
        label: cleanLabel,
        icon: String(icon || '📁').trim() || '📁',
        kind: kind === 'anuncio' ? 'anuncio' : 'files',
        keepRawFormat: Boolean(keepRawFormat)
      };
      if (idx >= 0) {
        this.state.resourceTabs[idx] = { ...this.state.resourceTabs[idx], ...patch };
      } else if (isDefaultId) {
        this.state.resourceTabs.push({
          id,
          tenantId: this.state.tenantId,
          grade: g,
          subject: s,
          overrideDefault: true,
          isDefault: true,
          ...patch
        });
      }
      this._persist('update-resource-tab');
    }

    deleteResourceTab(id, grade = '', subject = '') {
      if (id === 'anuncio') return;
      const isDefaultId = ['contenido', 'actividad', 'material'].includes(id);
      const g = String(grade || '').trim();
      const s = String(subject || '').trim();
      const sLow = s.toLowerCase();
      if (isDefaultId && g && s) {
        if (!Array.isArray(this.state.hiddenResourceTabs)) this.state.hiddenResourceTabs = [];
        const exists = this.state.hiddenResourceTabs.some(
          (h) => h.id === id && h.grade === g && String(h.subject || '').toLowerCase() === sLow
        );
        if (!exists) {
          this.state.hiddenResourceTabs.push({ id, grade: g, subject: s });
        }
        if (Array.isArray(this.state.resourceTabs)) {
          this.state.resourceTabs = this.state.resourceTabs.filter(
            (t) => !(t.overrideDefault && t.id === id && t.grade === g && String(t.subject || '').toLowerCase() === sLow)
          );
        }
        this._persist('hide-default-resource-tab');
        return;
      }
      if (!Array.isArray(this.state.resourceTabs)) return;
      this.state.resourceTabs = this.state.resourceTabs.filter((t) => t.id !== id);
      this._persist('delete-resource-tab');
    }

    // Biblioteca de Recursos (Contenidos / Actividades + Carpetas + Fijado por Unidad)
    addResourceFolder({ grade, subject, unit = 1, category = 'contenido', name, parentFolderId = '', teacherId = '' }) {
      const clean = String(name || '').trim().slice(0, 160);
      if (!clean) throw new Error('Escribe un nombre para la carpeta.');
      if (!Array.isArray(this.state.resourceFolders)) this.state.resourceFolders = [];
      const item = {
        id: generateId('FLD'),
        tenantId: this.state.tenantId,
        teacherId: String(teacherId || '').trim(),
        grade: String(grade || '').trim(),
        subject: String(subject || '').trim(),
        unit: Math.max(1, Math.min(12, Math.round(Number(unit) || 1))),
        category, // 'contenido' | 'actividad' | 'material'
        parentFolderId: String(parentFolderId || '').trim(),
        name: clean
      };
      this.state.resourceFolders.push(item);
      this._persist('add-resource-folder');
      return item;
    }

    deleteResourceFolder(id) {
      if (!Array.isArray(this.state.resourceFolders)) return;
      const toRemove = new Set([id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const f of this.state.resourceFolders) {
          if (f.parentFolderId && toRemove.has(f.parentFolderId) && !toRemove.has(f.id)) {
            toRemove.add(f.id);
            grew = true;
          }
        }
      }
      this.state.resourceFolders = this.state.resourceFolders.filter((f) => !toRemove.has(f.id));
      for (const r of (this.state.resources || [])) {
        if (toRemove.has(r.folderId)) r.folderId = '';
      }
      this._persist('delete-resource-folder');
    }

    addResource({ grade, subject, unit = 1, category = 'contenido', folderId = '', title, body = '', fileType = 'link', fileName = '', fileSize = 0, blobId = '', externalUrl = '', pinnedToUnit = true, targetSection = '', targetSections = null, visibleToStudents = false, teacherId = '' }) {
      if (global.__goClassDemoMode && (blobId || Number(fileSize) > 0)) {
        throw new Error('La subida de archivos en la nube está disponible en el Plan Completo.');
      }
      const cleanTitle = String(title || '').trim().slice(0, 160);
      if (!cleanTitle) throw new Error('Escribe un título para el recurso.');
      const cleanUnit = Math.max(1, Math.min(12, Math.round(Number(unit) || 1)));
      if (!Array.isArray(this.state.resources)) this.state.resources = [];
      const sameBucket = this.state.resources.filter(
        (r) => r.grade === String(grade || '').trim() && r.subject.toLowerCase() === String(subject || '').trim().toLowerCase() && Number(r.unit) === cleanUnit && r.category === category
      );
      const maxOrder = sameBucket.reduce((m, r) => Math.max(m, Number(r.order) || 0), 0);
      const cleanSections = Array.isArray(targetSections)
        ? targetSections.map((s) => String(s || '').trim()).filter(Boolean)
        : null;
      const item = {
        id: generateId('REC'),
        tenantId: this.state.tenantId,
        teacherId: String(teacherId || '').trim(),
        grade: String(grade || '').trim(),
        subject: String(subject || '').trim(),
        unit: cleanUnit,
        category, // 'contenido' | 'actividad' | 'material' | 'cuadro'
        folderId: String(folderId || '').trim(),
        targetSection: String(targetSection || '').trim(), // '' = todas las secciones del grado
        targetSections: cleanSections && cleanSections.length > 0 ? cleanSections : null, // null = todas / usa targetSection
        visibleToStudents: Boolean(visibleToStudents), // false = solo docente por defecto
        title: cleanTitle,
        body: String(body || '').trim(),
        fileType, // 'pdf' | 'docx' | 'file' | 'link' | 'anuncio'
        fileName: String(fileName || '').trim(),
        fileSize: Number(fileSize) || 0,
        blobId: String(blobId || '').trim(),
        externalUrl: String(externalUrl || '').trim(),
        pinnedToUnit: Boolean(pinnedToUnit),
        order: maxOrder + 1,
        createdAt: global.GoClassTime.getCurrentDate().toISOString()
      };
      this.state.resources.push(item);
      this._persist('add-resource');
      return item;
    }

    updateResource(id, patch) {
      if (!Array.isArray(this.state.resources)) return;
      const idx = this.state.resources.findIndex((r) => r.id === id);
      if (idx === -1) return;
      this.state.resources[idx] = { ...this.state.resources[idx], ...patch };
      this._persist('update-resource');
    }

    moveResourceOrder(visibleIds, id, delta) {
      if (!Array.isArray(this.state.resources)) return;
      const idx = visibleIds.indexOf(id);
      const swapIdx = idx + delta;
      if (idx < 0 || swapIdx < 0 || swapIdx >= visibleIds.length) return;
      // Normalizar órdenes de la lista visible y luego intercambiar
      visibleIds.forEach((rid, i) => {
        const obj = this.state.resources.find((r) => r.id === rid);
        if (obj) obj.order = i + 1;
      });
      const a = this.state.resources.find((r) => r.id === visibleIds[idx]);
      const b = this.state.resources.find((r) => r.id === visibleIds[swapIdx]);
      if (a && b) {
        const tmp = a.order;
        a.order = b.order;
        b.order = tmp;
        this._persist('reorder-resource');
      }
    }

    reorderResourcesByIds(orderedIds) {
      if (!Array.isArray(this.state.resources) || !Array.isArray(orderedIds)) return;
      orderedIds.forEach((rid, idx) => {
        const obj = this.state.resources.find((r) => r.id === rid);
        if (obj) obj.order = idx + 1;
      });
      this._persist('reorder-resource');
    }

    deleteResource(id) {
      if (!Array.isArray(this.state.resources)) return;
      const found = this.state.resources.find((r) => r.id === id);
      if (found && found.blobId && global.GoClassFiles) {
        global.GoClassFiles.deleteBlob(found.blobId);
      }
      this.state.resources = this.state.resources.filter((r) => r.id !== id);
      this._persist('delete-resource');
    }

    // Comparativa automática de avance de contenidos entre secciones del mismo grado
    getCrossSectionProgress(grade, section, subject, teacherId = '') {
      const topics = this.getLessonTopics(grade, subject, teacherId);
      const total = topics.length;
      const myProg = this.getSectionProgress(grade, section, subject, teacherId);
      const myDone = Math.min(total, Number(myProg.currentTopicIndex) || 0);
      const myPct = total > 0 ? Math.round((myDone / total) * 100) : 0;

      const sameGradeSections = this.getAllSections().filter((p) => p.grade === grade && p.section !== section);
      let furthest = null;
      for (const other of sameGradeSections) {
        const op = this.getSectionProgress(grade, other.section, subject, teacherId);
        const oDone = Math.min(total, Number(op.currentTopicIndex) || 0);
        if (oDone > myDone && (!furthest || oDone > furthest.done)) {
          furthest = {
            section: other.section,
            done: oDone,
            diff: oDone - myDone,
            pct: total > 0 ? Math.round((oDone / total) * 100) : 0
          };
        }
      }
      return { myDone, total, myPct, lagBehind: furthest, otherCount: sameGradeSections.length };
    }

    // Bitácora de Tareas & Recreo Protegido (configurable, por defecto 15:00 - 15:30)
    createTaskLog({ teacherId, subject, grade, section, title, description, kind = 'tarea', dueDate = '', classroomUrl = '', targetStudentId = '' }) {
      if (global.GoClassTime.isRecessProtected(undefined, this.state.settings)) {
        const rs = this.state.settings.recessStartTime || '15:00';
        const re = this.state.settings.recessEndTime || '15:30';
        throw new Error(`Recreo Protegido (${rs}–${re}): asignación de tareas y evaluaciones bloqueada durante el receso escolar.`);
      }
      if (!title || !title.trim()) {
        throw new Error('Ingresa un título para la actividad.');
      }
      const entry = {
        id: generateId('BIT'),
        tenantId: this.state.tenantId,
        teacherId,
        subject,
        grade,
        section,
        kind, // 'tarea' | 'evaluacion' | 'bitacora' | 'plan_mejora'
        title: title.trim(),
        description: (description || '').trim(),
        dueDate: String(dueDate || '').trim(),
        classroomUrl: String(classroomUrl || '').trim(),
        targetStudentId: String(targetStudentId || '').trim(),
        createdAt: global.GoClassTime.getCurrentDate().toISOString()
      };
      this.state.logs.unshift(entry);
      this._persist('create-log');
      return entry;
    }

    isMasterEmail(email) {
      const clean = String(email || '').trim().toLowerCase();
      return clean === 'waltersuperior@gmail.com';
    }

    getDirectorEmails() {
      const list = this.state?.settings?.directorEmails;
      if (!Array.isArray(list) || list.length === 0) return ['waltersuperior@gmail.com'];
      return Array.from(new Set(list.map((e) => String(e || '').trim().toLowerCase()).filter((e) => e.includes('@'))));
    }

    isDirectorEmail(email) {
      const clean = String(email || '').trim().toLowerCase();
      if (!clean) return false;
      return this.getDirectorEmails().includes(clean);
    }

    setDirectorEmails(rawInput) {
      const arr = Array.isArray(rawInput) ? rawInput : String(rawInput || '').split(/[\n,;]+/);
      const cleaned = Array.from(new Set(arr.map((e) => String(e || '').trim().toLowerCase()).filter((e) => e.includes('@'))));
      this.state.settings.directorEmails = cleaned.length ? cleaned : ['waltersuperior@gmail.com'];
      this._persist('director-emails');
      return this.state.settings.directorEmails;
    }

    getDirectorAccessCode() {
      const saved = String(this.state?.settings?.directorAccessCode || '').trim();
      if (saved) return saved;
      return this.state?.tenantId === 'colegio-catolico' ? '1080' : '';
    }

    setDirectorAccessCode(code) {
      this.state.settings.directorAccessCode = String(code || '').trim();
      this._persist('director-code');
      return this.state.settings.directorAccessCode;
    }

    verifyDirectorAccessCode(code) {
      const expected = this.getDirectorAccessCode();
      return Boolean(expected) && String(code || '').trim() === expected;
    }

    // Tablón de Avisos y Circulares
    publishNotice({ title, message = '', category = 'general', audience = 'all', expiresAt = '', pinned = false, createdBy = 'Dirección' }) {
      const cleanTitle = String(title || '').trim();
      if (!cleanTitle) throw new Error('Escribe un título para el aviso.');
      if (!Array.isArray(this.state.notices)) this.state.notices = [];
      const notice = {
        id: `not_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        message: String(message || '').trim(),
        category: ['general', 'urgente', 'evento', 'horario'].includes(category) ? category : 'general',
        audience: String(audience || 'all').trim() || 'all',
        expiresAt: String(expiresAt || '').trim(),
        pinned: Boolean(pinned),
        ackBy: [],
        createdBy: String(createdBy || 'Dirección').trim(),
        createdAt: global.GoClassTime.getCurrentDate().toISOString()
      };
      this.state.notices.unshift(notice);
      this._persist('publish-notice');
      return notice;
    }

    acknowledgeNotice(noticeId, actorKey) {
      const key = String(actorKey || '').trim();
      if (!key || !Array.isArray(this.state.notices)) return false;
      const notice = this.state.notices.find((n) => n.id === noticeId);
      if (!notice) return false;
      if (!Array.isArray(notice.ackBy)) notice.ackBy = [];
      if (notice.ackBy.includes(key)) return false;
      notice.ackBy.push(key);
      this._persist('ack-notice');
      return true;
    }

    togglePinNotice(noticeId) {
      if (!Array.isArray(this.state.notices)) return;
      const notice = this.state.notices.find((n) => n.id === noticeId);
      if (!notice) return;
      notice.pinned = !notice.pinned;
      this._persist('pin-notice');
    }

    deleteNotice(noticeId) {
      if (!Array.isArray(this.state.notices)) return;
      this.state.notices = this.state.notices.filter((n) => n.id !== noticeId);
      this._persist('delete-notice');
    }

    getActiveNoticesFor(role, grade = '') {
      const todayIso = global.GoClassTime.getCurrentDate().toISOString().slice(0, 10);
      const list = Array.isArray(this.state.notices) ? this.state.notices : [];
      return list
        .filter((n) => {
          if (n.expiresAt && n.expiresAt < todayIso) return false;
          const aud = n.audience || 'all';
          if (aud === 'all') return true;
          if (role === 'director' || role === 'admin') return true;
          if (role === 'teacher') return aud === 'teachers';
          if (role === 'student') return aud === 'students' || (grade && aud === grade);
          return false;
        })
        .sort((a, b) => {
          if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
          return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
        });
    }

    // Auditoría Directa Admin Master
    replaceTableRows(tableName, rows) {
      if (!['classSections', 'subjects', 'rooms', 'specialSpaces', 'curriculum', 'coverages', 'students', 'teachers', 'schedules', 'attendance', 'logs', 'teacherReminders', 'lessonPlans', 'gradebookActivities', 'notices'].includes(tableName)) {
        throw new Error('Tabla inválida.');
      }
      if (!Array.isArray(rows)) {
        throw new Error('El contenido debe ser un arreglo JSON.');
      }
      this.state[tableName] = rows;
      this._persist(`audit-${tableName}`);
    }

    deleteTableRow(tableName, rowId) {
      if (!Array.isArray(this.state[tableName])) return;
      this.state[tableName] = this.state[tableName].filter((r) => r.id !== rowId);
      this._persist(`delete-${tableName}`);
    }
  }

  global.GoClassDB = new GoClassDataAdapter();
})(window);
