---
description: Reglas de redacción de textos de interfaz (UI copy) orientados al usuario final.
---

# Reglas de Textos de Interfaz (UI)

- Analizar cuidadosamente antes de agregar cualquier texto visible en la interfaz.
- Todos los textos de la interfaz (etiquetas, avisos, subtítulos, botones y guías) deben ser **cortos, claros y pensados únicamente para ayudar al usuario final**.
- **Nunca** escribir textos en la UI que expliquen reglas internas del código, restricciones técnicas o detalles de implementación (por ejemplo, evitar notas como "sin huecos intermedios" o valores fijos cuando el comportamiento es dinámico).
- Usar valores dinámicos en las etiquetas cuando dependan de la configuración del establecimiento (por ejemplo, duración del período doble calculada según la duración base configurada).

---

# Pendientes obligatorios antes de lanzar al público (en orden)

- ✅ **Audio de mascota (`assets/listen.mp3`):** reemplazado con voz original propia.
- ✅ **URL limpia con Cloudflare Pages (`https://goclass.pages.dev`):** conectada a `GO-CLASS-PRO` y autorizada en Google Cloud OAuth + Supabase.

- ✅ **Botón temporal `Invitado como Tester`:** eliminado de producción.

- ✅ **Verificar pantalla de consentimiento en Google Cloud:** en producción para usuarios externos.

---

## Pendientes P0 antes de escalar (Auditoría 2027-01-01)

- ✅ **Merge por colección + aviso offline (`js/data-adapter.js`):** merge de 3 vías por `id` antes de cada *push*, protección contra sobrescritura al volver la señal, aviso de modo offline y reintento automático con backoff.
- ✅ **Renovación automática de JWT (`js/app.js`, `js/data-adapter.js`, `js/file-store.js`):** guarda `refresh_token` de Supabase Auth y renueva `access_token` automáticamente antes de expirar para soportar jornadas completas.
- ✅ **Separación de datos y blindaje Estudiante (Bloque 2, `js/data-adapter.js`):** bloqueo de escritura desde navegador en rol Estudiante (solo `notices`/`students`) y sanitizador `getStudentSafeSnapshot` que oculta códigos de dirección, correos docentes y datos/notas ajenos.
- ✅ **Suite de pruebas automáticas (`tests/run-tests.js`):** ejecutar `node tests/run-tests.js` tras cambios en lógica o horarios (8 pruebas de concurrencia, privacidad, cascadas, suplencias y generador).
- [ ] **Separación de tablas y RLS por rol en servidor (Fase comercial):** sacar `attendance`, notas, conducta y `settings` sensibles del snapshot único de `goclass_tenant_state` antes de vender a otros colegios.
- **Regla operativa piloto IBC (`colegio-principal`):** usar únicamente **Google Sign-In** en Dirección (sin `directorAccessCode`) para mantener sesión JWT válida en Storage y no exponer contraseñas en el JSON.

- ✅ **Sellar seguridad en Supabase Storage (`goclass-files`):** políticas `insert`, `update` y `delete` restringidas a usuarios autenticados (`auth.role() = 'authenticated'`).
- ✅ **Generar APK en Android con PWABuilder:** `.apk` generado y `.well-known/assetlinks.json` subido al repo para abrir a pantalla completa sin barra de Chrome.
