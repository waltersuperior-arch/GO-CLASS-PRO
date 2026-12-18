(function (global) {
  'use strict';

  let listenAudio = null;

  function playListenVoice() {
    try {
      if (global.GoClassSound && typeof global.GoClassSound.isEnabled === 'function' && !global.GoClassSound.isEnabled()) {
        return;
      }
      if (!listenAudio) {
        listenAudio = new Audio('./assets/listen.mp3');
        listenAudio.preload = 'auto';
        listenAudio.volume = 0.75;
      }
      listenAudio.currentTime = 0;
      const p = listenAudio.play();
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
        <svg class="listen-svg" viewBox="0 0 160 140" width="${size}" height="${size}" fill="none" aria-label="Mascota Listen">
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
        playListenVoice();
      });
    });
  }

  global.GoClassListen = { render, playListenVoice, bindInteractive, burstStars };
})(window);
