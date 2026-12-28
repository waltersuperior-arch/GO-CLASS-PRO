---
description: Reglas de redacción de textos de interfaz (UI copy) orientados al usuario final.
---

# Reglas de Textos de Interfaz (UI)

- Analizar cuidadosamente antes de agregar cualquier texto visible en la interfaz.
- Todos los textos de la interfaz (etiquetas, avisos, subtítulos, botones y guías) deben ser **cortos, claros y pensados únicamente para ayudar al usuario final**.
- **Nunca** escribir textos en la UI que expliquen reglas internas del código, restricciones técnicas o detalles de implementación (por ejemplo, evitar notas como "sin huecos intermedios" o valores fijos cuando el comportamiento es dinámico).
- Usar valores dinámicos en las etiquetas cuando dependan de la configuración del establecimiento (por ejemplo, duración del período doble calculada según la duración base configurada).

---

# Pendientes obligatorios antes de lanzar al público

- **Seguridad en Supabase Storage (`goclass-files`):** Restringir las políticas de `insert`, `update` y `delete` en `storage.objects` para exigir sesión autenticada (`auth.role() = 'authenticated'`), manteniendo `select` público (o controlado por tenant/sesión) para evitar subidas o borrados no autorizados con la `anon key`.
- **Audio de mascota (`assets/listen.mp3`):** Reemplazar antes de publicar por un sonido original propio (actualmente usa un clip con derechos de autor, válido solo para pruebas internas).
- **Google OAuth / URL limpia (Cloudflare Pages):** Conectar el repo en Cloudflare Pages para quitar `waltersuperior` de la URL (ej. `https://goclass-edu.pages.dev`), registrar la nueva URL en Supabase y verificar la pantalla de consentimiento en Google Cloud antes de abrir al público.
- **Botón temporal de pruebas (`Invitado como Tester`):** Quitar `#open-guest-tester-btn` y el modo sandbox de pruebas antes del lanzamiento público.
