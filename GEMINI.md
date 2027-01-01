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

1. **Verificar pantalla de consentimiento en Google Cloud:** publicar aplicación en Google Cloud OAuth para permitir cuentas de otros colegios.

- ✅ **Sellar seguridad en Supabase Storage (`goclass-files`):** políticas `insert`, `update` y `delete` restringidas a usuarios autenticados (`auth.role() = 'authenticated'`).
- ✅ **Generar APK en Android con PWABuilder:** `.apk` generado y `.well-known/assetlinks.json` subido al repo para abrir a pantalla completa sin barra de Chrome.
