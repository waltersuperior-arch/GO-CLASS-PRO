(function (global) {
  'use strict';

  // Cumplimiento de Privacidad de Menores:
  // Elimina nombres, correos, teléfonos e IDs antes de consultar a la IA.
  function sanitizeAcademicTopic(rawText, knownStudents = []) {
    let clean = String(rawText || '').trim();
    clean = clean.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[correo omitido]');
    clean = clean.replace(/\b\d{4}[-\s]?\d{4}\b/g, '[teléfono omitido]');
    clean = clean.replace(/\b(?:EST|DOC|GC)-[A-Z0-9-]+\b/gi, '[id omitido]');

    for (const st of knownStudents) {
      if (!st.fullName) continue;
      const parts = st.fullName.split(/\s+/).filter((p) => p.length >= 3);
      for (const part of parts) {
        const escaped = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        clean = clean.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '[estudiante]');
      }
    }
    return clean;
  }

  async function askAcademicAssistant({ topic, mode = 'tutor', meta, knownStudents = [] }) {
    const safeTopic = sanitizeAcademicTopic(topic, knownStudents);
    if (!safeTopic) {
      throw new Error('Escribe el tema académico a consultar.');
    }

    const systemInstruction =
      mode === 'summary'
        ? 'Eres un asistente pedagógico para docentes de educación media. Resume y sugiere 3 acciones didácticas breves en español. Nunca solicites ni repitas datos personales de menores.'
        : 'Eres un tutor escolar paciente para estudiantes de secundaria/bachillerato. Explica el tema académico paso a paso con ejemplos claros en español.';

    if (meta && meta.geminiApiKey) {
      const model = meta.geminiModel || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(meta.geminiApiKey)}`;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 15000) : null;
      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller ? controller.signal : undefined,
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: 'user', parts: [{ text: safeTopic }] }]
          })
        });
      } catch (err) {
        if (err && err.name === 'AbortError') {
          throw new Error('La consulta tardó demasiado. Intenta nuevamente.');
        }
        throw new Error('No se pudo conectar con el tutor en este momento. Revisa tu conexión e intenta de nuevo.');
      } finally {
        if (timer) clearTimeout(timer);
      }

      if (!res.ok) {
        throw new Error(
          res.status === 429
            ? 'El tutor está recibiendo muchas consultas. Intenta en un momento.'
            : 'No se pudo conectar con el tutor en este momento. Intenta de nuevo.'
        );
      }
      const data = await res.json();
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (reply) {
        return { source: 'Tutor IA', safeTopic, reply };
      }
    }

    // Respuesta estructurada offline cuando el servicio en línea no está activo
    const fallback =
      mode === 'summary'
        ? `Resumen pedagógico del tema "${safeTopic}":\n• Objetivo clave: Verificar comprensión conceptual con 2 preguntas rápidas al cierre.\n• Actividad sugerida: Ejercicio guiado en parejas (10 min).\n• Refuerzo: Mini-guía de 3 problemas graduados para casa.`
        : `Guía rápida sobre "${safeTopic}":\n1. Idea principal: Divide el tema en concepto base, fórmula o regla y un ejemplo cotidiano.\n2. Práctica recomendada: Resuelve primero un ejercicio sencillo paso a paso antes de pasar al intermedio.\n3. Autoevaluación: Intenta explicarlo en 2 oraciones con tus propias palabras.`;

    return { source: 'Guía de estudio', safeTopic, reply: fallback };
  }

  global.GoClassGemini = {
    sanitizeAcademicTopic,
    askAcademicAssistant
  };
})(window);
