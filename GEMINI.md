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

- [ ] **Merge por colección + aviso offline (`js/data-adapter.js`):** hacer *pull* rápido y combinar por `id` (`attendance`, `tasks`, `resources`, `coverages`, `logs`, `notices`) antes de cada *push* para evitar sobrescritura entre docentes simultáneos, mostrando aviso y reintento cuando falle la red.
- [ ] **Renovación automática de JWT (`js/app.js`, `js/data-adapter.js`):** guardar `refresh_token` de Supabase Auth y renovar `access_token` antes de los 60 min para soportar jornadas completas sin errores `401` en Storage.
- [ ] **Separación de tablas y RLS por rol (Fase comercial):** sacar `attendance`, notas, conducta y `settings` sensibles del snapshot único de `goclass_tenant_state` antes de vender a otros colegios.
- **Regla operativa piloto IBC (`colegio-principal`):** usar únicamente **Google Sign-In** en Dirección (sin `directorAccessCode`) para mantener sesión JWT válida en Storage y no exponer contraseñas en el JSON.

- ✅ **Sellar seguridad en Supabase Storage (`goclass-files`):** políticas `insert`, `update` y `delete` restringidas a usuarios autenticados (`auth.role() = 'authenticated'`).
- ✅ **Generar APK en Android con PWABuilder:** `.apk` generado y `.well-known/assetlinks.json` subido al repo para abrir a pantalla completa sin barra de Chrome.
