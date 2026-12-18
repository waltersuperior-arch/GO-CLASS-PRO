# Registro de Cambios · GO CLASS PRO

## v1.0 (2026-12-18)
### Mascota Oficial **Listen** y Asistente Estilo Duolingo
- **Física elástica *squash & stretch* en botones (`styles.css`, `js/app.js`):** Al mantener presionado un botón, se aplasta suavemente; si deslizas un poco el mouse o dedo mientras lo sostienes, te sigue hasta `±5 px` y al soltar rebota elásticamente (solo GPU `transform`, 0 KB extra, respetando `prefers-reduced-motion`).
- **Botón `Probar` directo sobre herramientas reales en Spotlight (`js/views-wizard.js`):** Eliminadas las pantallas simuladas de práctica; ahora el propio recorrido iluminado permite abrir directamente las herramientas reales (**Escáner QR**, **Herramientas**, **Tareas**, **Carné QR** y **Solo hoy / Semana**) para que cada usuario aprenda sobre la interfaz exacta que utilizará.
- **Modo Práctica interactivo sin riesgo (`js/views-wizard.js`, `styles.css`):** Botón **Practicar sin riesgo** en los asistentes de **Docente** (simular QR válido/inválido, pasar lista rápida `P/T/A` y ruleta aleatoria) y **Estudiante** (simular escaneo de Carné QR, confirmar aviso `✓ Enterado` y alternar `Solo hoy / Semana`), repetible cuantas veces se necesite sin tocar datos reales.
- **Transiciones globales fluidas en toda la plataforma (`styles.css`, `js/app.js`):** Mejoradas y ampliadas las animaciones de entrada (`viewFadeUp` más nítido y escalonado en todos los bloques), paneles de Configuración (`ios-settings-master-detail`), modales (`modalPopIn`) y respuesta táctil (`scale(0.94)`) en todos los botones, pestañas y tarjetas. Ahora también se disparan al cambiar entre sub-pestañas internas (`Clase`, `Lista`, `Recursos`, `Horario`, apartados de `Configuración`, etc.).
- **Bienvenida de Listen en Dirección y transiciones suaves (`js/views-wizard.js`, `styles.css`):** Restaurada la pantalla de bienvenida con **Listen** al abrir la Guía de Dirección, y agregadas animaciones de deslizamiento y aparición (`is-step-entering`, `is-step-leaving`, `is-step-pop`) al cambiar entre pasos del Asistente y del recorrido Spotlight.
- **Leyendas de situaciones y alertas reales en Spotlight (`js/views-wizard.js`, `styles.css`):** Cada rol (**Dirección**, **Docente** y **Estudiante**) ahora ve ejemplos visuales con indicadores de color dentro del recorrido (punto rojo = falta pasar asistencia, pantalla verde/roja del escáner QR, alertas de Plan de Mejora, tardanzas y suplencias).
- **Buscador en vivo para encontrar tu nombre (`js/views-wizard.js`, `styles.css`):** En los asistentes de **Docente** y **Estudiante** se reemplazó el desplegable simple por un buscador instantáneo (ignora tildes y mayúsculas) con lista clicable de resultados para vincular tu perfil en un toque.
- **Recorrido Spotlight directo sin pantallas estáticas (`js/views-wizard.js`):** Al completar o tener listo el perfil de **Docente** o **Estudiante**, el asistente salta de inmediato al recorrido iluminado sobre los botones reales (recorriendo `Clase`, `Lista`, `Escanear QR`, `Herramientas`, `Recursos`, `Cuadros` y `Tareas`). Además, se agregó `startDirectorSpotlight` para guiar a **Dirección** y señalar exactamente qué apartados faltan por llenar.
- **Motor de sonidos original estilo Neon Electric UI (`js/app.js`):** Mejorado `GoClassSound` (Web Audio API, 0 KB y 100% original) con clics eléctricos nítidos (`tap`), interruptores (`switchFlip`), apertura/cierre de paneles (`panelOpen`/`panelClose`), alertas (`warning`), error (`error`), confirmación brillante (`success`) y celebración (`celebrate`).
- **Recorrido interactivo Spotlight en pantalla real (`js/views-wizard.js`, `styles.css`):** Los asistentes de **Docente** y **Estudiante** ahora incluyen el botón **Mostrarme en pantalla dónde está cada botón →**, que cierra el modal y resalta con un halo iluminado y **Listen** cada botón/pestaña real sobre la interfaz (abriendo automáticamente la clase y la pestaña `Lista` para señalar **`Escanear QR`** y **`Herramientas`**).
- **Rutas visuales exactas en asistentes de Docente y Estudiante (`js/views-wizard.js`, `styles.css`):** Se reemplazaron las listas genéricas por tarjetas con pasos visuales tipo ruta (`Abre una clase › Pestaña Lista › Escanear QR`) usando los nombres exactos de cada pestaña y botón real de la plataforma.
- **Recordar rol elegido antes de iniciar con Google (`js/app.js`):** Si entras tocando **Director / Coordinador** o **Docente** desde la pantalla principal, al regresar de Google y elegir tu establecimiento ya no vuelve a preguntarte cómo deseas ingresar: te lleva directo al rol que elegiste.
- **Asistentes interactivos de Docente y Estudiante (`js/views-wizard.js`, `js/listen-mascot.js`, `js/app.js`):** Tanto Docentes como Estudiantes ahora cuentan con un asistente adaptativo con **Listen**: si falta vincular su perfil o completar datos (materias que imparte, correo, grado/sección), permite agregarlos o actualizarlos ahí mismo; si ya tienen su información completa, muestra su resumen y les explica dónde están sus herramientas principales.
- **Materias agrupadas por grado en Horario Manual (`js/views-schedule.js`):** Los selectores de materias en el Constructor Manual (Pincel y asignación por celda) ahora agrupan las asignaturas por grado (`<optgroup>`) y las ordenan alfabéticamente.
- **Materias agrupadas por grado en el Asistente (`js/views-wizard.js`, `styles.css`):** Dentro del desplegable *Ver materias ya agregadas*, las asignaturas ahora se agrupan por grado, se ordenan alfabéticamente y se muestran en una cuadrícula limpia de 2 columnas con su punto de color sin repetir el nombre del grado en cada etiqueta.
- **Listen contextual en toda la plataforma y salto sin recortes (`js/listen-mascot.js`, `js/app.js`, `js/views-schedule.js`, `styles.css`):** Ampliado el `viewBox` del SVG (`overflow: visible`) y márgenes de escenario para evitar cualquier recorte al rebotar; además, se agregó una franja contextual colapsable con **Listen** en Dirección, Estudiantes, Horarios, Configuración (adaptada a cada apartado), Docente, Estudiante y Admin Master para explicar qué se ve y qué acciones realizar.
- **Revelación progresiva y validación inteligente (`js/views-wizard.js`, `styles.css`):** Horario y recreo personalizables ("Otro" min) con resumen animado en vivo, materias y docentes guardados en desplegables limpios para no saturar, aparición progresiva de materias al escribir el nombre del docente, paso conversacional de salones especiales y detección exacta de datos faltantes en el resumen final.
- **Asistente Guiado pantalla completa (`js/views-wizard.js`, `styles.css`, `js/app.js`):** Experiencia limpia sin distracciones detrás estilo Duolingo con explosión de estrellas, preguntas conversacionales (cálculo en vivo del horario de recreo al cambiar hora/duración) y botón **Guía** en la barra superior para cada rol (Dirección, Docente y Estudiante).
- **Mascota animada `Listen` (`js/listen-mascot.js`, `styles.css`):** Slime translúcido celeste animado a 60fps aplicando principios clásicos de animación (*Squash & Stretch*, anticipación, arcos con *ease-in/out*, *follow-through* en gorrito de maestro/coronita/bombillo/libreta, sombra dinámica sincronizada y parpadeo natural).
- **Audio interactivo (`assets/listen.mp3`):** Al iniciar el asistente o tocar a **Listen**, rebota y reproduce su voz característica.
- **Asistente Guiado renovado (`js/views-wizard.js`):** Nuevo Paso 0 de bienvenida limpia estilo Duolingo con globo de diálogo y botón táctil **`CONTINUAR`**, barra de progreso continua y transformaciones de **Listen** en cada paso tanto para Dirección como para Docentes.

## v0.7 (2026-12-17)
### Seguridad, Respaldos y Laboratorio (Veyon)
- **Detección automática de colegio al entrar con Google (`js/data-adapter.js`, `js/app.js`):** Al iniciar sesión con Google sin enlace especial, la app detecta automáticamente a qué establecimiento(s) pertenece tu correo (entrando directo si es uno, o mostrándote solo tus establecimientos si tienes acceso a varios).
- **Privacidad en pantalla de inicio:** Eliminado el selector público de establecimientos en la pantalla de login para no exponer qué instituciones usan la plataforma; la URL raíz entra al establecimiento base y cada colegio usa su enlace directo `?colegio=...`.
- **Selector de establecimiento en pantalla de inicio (`index.html`, `js/app.js`):** Si hay múltiples establecimientos en la nube, muestra un selector limpio en la entrada para elegir a qué colegio entrar antes de iniciar sesión, y conserva `?colegio=...` al regresar de Google.
- **Tipografía Lato (`index.html`, `styles.css`):** Activada la fuente educativa *Lato* (pesos 400, 700, 900) con respaldo automático al sistema en modo offline.
- **Contraseña opcional de Dirección (`1080` en Colegio Católico):** Admin Master puede definir una contraseña de acceso directo a Dirección por institución (`1080` preconfigurada para `colegio-catolico`) además de Google OAuth.
- **Anti-pausa automático de Supabase (`.github/workflows/keep-supabase-alive.yml`):** Tarea automática en GitHub Actions cada 4 días para evitar que el proyecto gratuito se suspenda por inactividad en vacaciones.
- **Guardar en Google Drive (carpeta `GO CLASS`):** Nuevos botones *Guardar en Drive* (Excel de la tabla activa) y *Respaldo en Drive* (JSON completo) en Admin Master usando el permiso seguro `drive.file`.
- **Lista global de instituciones en Admin Master (`js/data-adapter.js`, `js/views-admin.js`):** Admin Master consulta automáticamente Supabase al abrirse y muestra en *Institución activa* todos los establecimientos creados desde cualquier dispositivo (como `Colegio Católico`).
- **Carga continua de estudiantes (`js/views-director.js`):** El acordeón *Cargar / Agregar Estudiantes* conserva su estado abierto entre guardados para facilitar cargar varias secciones seguidas.
- **Correcciones de prueba en vivo (`styles.css`, `app.js`, `views-schedule.js`):** Corregido el hover blanco invisible en `.btn-primary`/`.btn-danger`, corregido el menú izquierdo de Configuración maestro-detalle a 1 columna limpia, agregadas las pestañas `Estudiantes`, `Horarios` y `Configuración` en la barra de Admin Master, y ocultado el badge numérico `p/s` de carga docente en la lista de Docentes.
- **Excel legible de Asistencia y Suplencias (`js/views-admin.js`):** Al descargar Asistencia o Coberturas en Excel, traduce automáticamente los códigos internos a nombres reales de estudiantes, grados, secciones, docentes, hora local y estados en español (*Presente*, *Tarde en Dirección*, *Ausente*, *Permiso*).
- **Privacidad de carga docente:** La cantidad de períodos diarios/semanales de cada docente se mantiene como cálculo interno para el orden equitativo de suplencias, pero ya no se muestra en las tarjetas ni recomendaciones visibles.
- **Confirmación visual QR de 1.5s:** Pantallazo verde con check y nombre en grande si pertenece a la clase, y pantallazo rojo si el código no existe o pertenece a otra sección.
- **Escáner QR mejorado en tablet (`js/views-teacher.js`):** Recuadro de cámara más amplio (`220px` guía), animación de confirmación de ~1.2s con nombre y estado legible, y lista en vivo de estudiantes que faltan por llegar que se va reduciendo conforme escanean.
- **Tablas legibles y sincronización Excel en Admin Master (`js/views-admin.js`):** Vista humana en pantalla (incluyendo clases y períodos semanales por docente), botón **Descargar Excel (CSV)** por tabla y **Subir Excel (CSV)** con comparador automático de nuevos, modificados y faltantes antes de aplicar cambios.
- **Nombre visible IBC Quezaltepeque:** La etiqueta de institución principal muestra `IBC Quezaltepeque` en lugar de `colegio-principal` manteniendo intactos los datos sincronizados en la nube.
- **Escudo oficial del IBC y créditos de autor:** Personalización del establecimiento principal con el escudo oficial (`assets/ibc-logo.png`) y pie de página en todas las vistas con los derechos de autor (`Lic. Walter Omar Ramírez Cardona`).
- **Modo Master exclusivo (`waltersuperior@gmail.com`):** Saludo "Hola Master", selector exclusivo en barra superior para cambiar entre Admin, Dirección, Docente y Estudiante durante pruebas, y diseño renovado en la pantalla de inicio sin emojis.
- **Alta rápida de Director al crear institución:** Admin Master puede asignar el correo del Director en el mismo paso de crear una institución nueva, y ese correo entra directo a Dirección al autenticarse con Google.
- **Pendiente / Recordatorio:** Definir si la vinculación de docentes nuevos y estudiantes con Google llevará código de validación del Director o aprobación manual.
- **Primer ingreso y vinculación de Docente (`js/app.js`):** Al iniciar sesión con Google como Docente sin perfil vinculado, muestra la lista de docentes para vincular la cuenta con 1 clic o un formulario para registrarse como docente nuevo (con nombre y correo prellenados).
- **Escáner QR universal y selector de cámara:** Detección automática en cualquier navegador/tablet (incluyendo iPad/Safari y Chrome Android vía `jsQR` local offline) + botones para alternar entre **Cámara Trasera** y **Cámara Frontal**.
- **Directores autorizados (solo Admin Master):** Nuevo listado en Admin Master para autorizar correos de Dirección (`waltersuperior@gmail.com` incluido por defecto); quien no esté en esa lista no puede ingresar como Director.
- **Acceso con correo obligatorio:** Director y Docente ahora requieren iniciar sesión con Google antes de ingresar.
- **Blindaje Supabase (RLS):** La app envía el token del usuario autenticado con Google y `supabase/schema.sql` restringe las escrituras a usuarios autenticados, manteniendo lectura pública para Estudiantes y Veyon.
- **Integración Veyon (`?rol=estudiante&grado=...&seccion=...&veyon=1`):** Abre directo la vista de una sección en todas las PCs del laboratorio, ocultando el selector de otros compañeros y el botón de salir.
- **Formatos y Recursos de Clase en Portal Estudiante:** Nueva sección en *Tareas y Formatos* para descargar guías y abrir enlaces compartidos por los docentes.
- **Respaldos JSON en Admin Master:** Botones *Exportar respaldo* e *Importar respaldo* para guardar y restaurar toda la institución incluso sin internet.

### Identidad Visual, Liquid Glass y Ajustes
- **Íconos e ilustraciones SVG propias (`js/icons.js`):** Reemplazo de emojis por íconos vectoriales consistentes y escenas SVG adaptadas a los colores del centro.
- **Liquid Glass profundo y efectos:** Brillo especular en tarjetas, halos ambientales lentos en el fondo, efecto sutil de nieve en diciembre, animaciones a 60fps, respuesta táctil y números tabulares (`tabular-nums`).
- **Maestro-detalle en Configuración (`>= 1024px`):** Lista agrupada a la izquierda y panel activo a la derecha en pantallas de escritorio.

### Correcciones Visuales
- Eliminado el tooltip `"Toca para asignar suplente"` en **Estudiante → Horario**.
- Ajustado el ancho de la tabla semanal para que **Viernes** no se corte en pantallas de ~1280px.
- Reubicadas las notificaciones (`toast`) en la esquina inferior para no tapar la barra superior derecha.
- Unificado el breakpoint de escritorio (`821px`) para mantener fija la barra lateral izquierda en ~1280px.

---

## v0.6 (2026-12-15)
- **Tablón de Avisos y Circulares:** Publicación por categoría (*General*, *Urgente*, *Evento*, *Horario*), público objetivo, fijado y botón **✓ Enterado** con conteo en vivo para Dirección, Docentes y Estudiantes.
- **Enlaces directos por institución (`?colegio=...`):** Apertura directa de cada establecimiento y botón *Copiar enlace* en Admin Master.
- **Portal Estudiante renovado:** Tarjetas KPI con acentos de color, etiqueta *En curso* en la clase activa y accesos rápidos en Tutor IA.
- **Motor de Horarios y Suplencias:** Generador multi-intento sin huecos intermedios, semana completa con horas reales en días de período reducido, y cobertura de suplencias en 1 clic o 3 pasos.
- **Sincronización Cloud:** Conexión automática con Supabase + Realtime y actualización Network-First en Service Worker.

---

## v0.5 (2026-12-05)
- Base multi-institución (`$0/mes`), PWA instalable, Carné QR estudiantil, control de asistencia/tardanzas, Google OAuth y Tutor IA con Gemini.
