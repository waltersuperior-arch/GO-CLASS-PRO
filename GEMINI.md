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

1. **Quitar botón temporal `Invitado como Tester`:** remover `#open-guest-tester-btn` y código de sandbox temporal antes de abrir al público.
2. **Sellar seguridad en Supabase Storage (`goclass-files`):** restringir las políticas de `insert`, `update` y `delete` en `storage.objects` para exigir sesión autenticada (`auth.role() = 'authenticated'`).
3. **Generar APK en Android con PWABuilder:** generar el `.apk` apuntando a `https://goclass.pages.dev` y subir `.well-known/assetlinks.json` al repo para abrir a pantalla completa sin barra de Chrome.
4. **Verificar pantalla de consentimiento en Google Cloud:** completar verificación pública de marca en Google Cloud OAuth cuando se abra al público.
