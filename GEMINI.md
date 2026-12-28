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

1. **Reemplazar audio de mascota (`assets/listen.mp3`):** cambiar por un sonido original propio sin derechos de autor.
2. **Quitar botón temporal `Invitado como Tester`:** remover `#open-guest-tester-btn` y código de sandbox temporal antes de abrir al público.
3. **Sellar seguridad en Supabase Storage (`goclass-files`):** restringir las políticas de `insert`, `update` y `delete` en `storage.objects` para exigir sesión autenticada (`auth.role() = 'authenticated'`).
4. **URL limpia con Cloudflare Pages + Google OAuth:** conectar `GO-CLASS-PRO` a Cloudflare Pages para quitar `waltersuperior` de la URL (ej. `https://goclass-edu.pages.dev`), registrar la nueva URL en Supabase Auth y Google Cloud OAuth, y verificar la pantalla de consentimiento.
5. **Generar APK en Android con PWABuilder:** hacerlo **después** del paso 4 para que el APK quede ligado a la URL definitiva; descargar el `.apk` y subir `.well-known/assetlinks.json` al repo para abrir a pantalla completa sin barra de Chrome.
