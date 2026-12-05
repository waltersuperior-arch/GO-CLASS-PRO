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
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: safeTopic }] }]
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Error Gemini API (${res.status}): ${errText.slice(0, 140)}`);
      }
      const data = await res.json();
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (reply) {
        return { source: `Gemini (${model})`, safeTopic, reply };
      }
    }

    // Respuesta estructurada offline cuando no hay API Key configurada
    const fallback =
      mode === 'summary'
        ? `Resumen pedagógico del tema "${safeTopic}":\n• Objetivo clave: Verificar comprensión conceptual con 2 preguntas rápidas al cierre.\n• Actividad sugerida: Ejercicio guiado en parejas (10 min).\n• Refuerzo: Mini-guía de 3 problemas graduados para casa.\n\n(Modo local sin API Key — configura tu Gemini API Key en Consola Admin Master para respuestas en vivo con Gemini 2.5 Flash/Flash-Lite).`
        : `Guía rápida sobre "${safeTopic}":\n1. Idea principal: Divide el tema en concepto base, fórmula/regla y un ejemplo cotidiano.\n2. Práctica recomendada: Resuelve primero un ejercicio sencillo paso a paso antes de pasar al intermedio.\n3. Autoevaluación: Intenta explicarlo en 2 oraciones con tus propias palabras.\n\n(Modo local sin API Key — configura tu Gemini API Key en Consola Admin Master para tutoría en vivo).`;

    return { source: 'Asistente Local (Sin API Key)', safeTopic, reply: fallback };
  }

  global.GoClassGemini = {
    sanitizeAcademicTopic,
    askAcademicAssistant
  };
})(window);
