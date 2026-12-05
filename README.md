# GO CLASS v0.5

Plataforma Web Progresiva (PWA) Escolar **SaaS Marca Blanca (White-Label)** y sistema de control operativo en tiempo real con costo operacional cero (`$0.00/mes`).

## Características implementadas (v0.5)
- **Estado Inicial Limpio (Arquitectura en Cero):** 0 estudiantes, 0 docentes y 0 asignaciones inventadas al iniciar.
- **Easter Egg Admin Master (5 toques):** Toca 5 veces seguidas el logo en la pantalla de inicio para abrir la Consola Admin Master (Branding Marca Blanca, gestión de `tenant_id`, conexión Supabase/Gemini y auditoría directa de tablas).
- **Módulo Dirección:** Carga masiva unificada de estudiantes con generación automática de fichas + QR, edición de datos secundarios, registro/asignación docente, períodos reducidos (15/20 min), alertas de Plan de Mejora (`< 60` pts) y marcado de tardanzas en tiempo real (`"Tarde (En Dirección)"`).
- **Módulo Docente / Aula:** Tarjeta de período activo con animación de respiración (*pulsing border*) y aviso a 5 minutos, Roll-over por sección, Check-in/Check-out, sincronización en vivo con Dirección, Recreo Protegido (`15:00–15:30`) y Asistente IA escolar con sanitización de privacidad de menores.
- **Módulo Estudiante:** Carné QR digital offline, consulta de racha, horario personal, bitácora de tareas con estrategia de *polling* cada 5 minutos y Tutor IA.
- **Simulador de Reloj (Modo Laboratorio):** Botón `⏱️ Reloj Lab` para probar transiciones de período, aviso de 5 min y Recreo Protegido al instante.

## Despliegue gratuito ($0.00/mes)
1. Sube este directorio a un repositorio en **GitHub** y activa **GitHub Pages** en la rama `main`.
2. (Opcional) Ejecuta `supabase/schema.sql` en tu proyecto de **Supabase Free Tier** y agrega `SUPABASE_URL` + `SUPABASE_ANON_KEY` en los *Secrets* de GitHub para habilitar `.github/workflows/supabase-keepalive.yml`.
3. En la app, abre **Admin Master** (5 toques al logo) para pegar tu `Supabase URL`, `Anon Key` y `Gemini API Key`.

> **Nota de seguridad para producción:** Antes de publicar con datos reales de menores, mueve la verificación de clave maestra y el proxy de Gemini API a una Supabase Edge Function para no exponer llaves en el navegador.
