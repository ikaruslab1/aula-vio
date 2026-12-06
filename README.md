# Aula en Vivo UNAM — Seguimiento Interactivo de Clases Universitarias

Plataforma web full stack en tiempo real diseñada para el acompañamiento interactivo de clases universitarias presenciales. Permite sincronizar diapositivas de alta nitidez desde Google Slides vía Supabase Storage y `pdf.js`, disparar quizzes cronometrados con reloj sincronizado, gestionar participación (cola FIFO de manos levantadas y chat público en vivo), proyectar resultados grupales en el aula y exportar reportes acumulados en CSV (UTF-8 con BOM).

---

## Stack Técnico

- **Framework:** Next.js 15 (App Router) + React 19 + TypeScript estricto (`strict: true`)
- **Estilos:** Tailwind CSS v4 (modo oscuro minimalista académico + acento cromático dinámico por materia `--subject-accent` con cálculo automático de contraste accesible WCAG)
- **Motor de diapositivas:** Extracción servidor desde Google Slides (`export/pdf`) + conteo de páginas con `pdf-lib` + almacenamiento en **Supabase Storage** (`presentations`) + renderizado cliente en `<canvas>` con **`pdfjs-dist`** (`devicePixelRatio` y precarga de diapositivas `actual - 1` y `actual + 1`)
- **Tiempo real y persistencia:** Supabase PostgreSQL + **Supabase Realtime** (`Broadcast` + `Postgres Changes` + `Presence`) + políticas estrictas de **Row Level Security (RLS)**
- **Autenticación y autorización:** Cookies `httpOnly` de larga duración (30 días) firmadas con JWT HS256 (`jose`), verificadas en Middleware Edge, Server Components y Route Handlers
- **Zona horaria obligatoria:** `America/Mexico_City` en todo cálculo, comparación de fechas ("Hoy" / sesiones pasadas) y formateo tanto en servidor serverless (UTC) como en navegador

---

## Estructura del Proyecto

```text
aula-en-vivo/
├── public/
│   └── pdf.worker.min.mjs                 # Worker local de pdf.js copiado automáticamente en postinstall
├── scripts/
│   └── copy-pdf-worker.mjs                # Script postinstall para garantizar disponibilidad del worker PDF
├── supabase/
│   └── migrations/
│       └── 0001_initial_schema.sql        # Esquema completo: 10 tablas, RPC, triggers, seed 922609, RLS, Storage y Realtime
├── src/
│   ├── app/
│   │   ├── page.tsx                       # Acceso (con modal de confirmación / PIN docente) y Registro directo
│   │   ├── materias/
│   │   │   ├── page.tsx                   # Panel de materias (sección destacada para el grupo del alumno)
│   │   │   └── [subjectId]/page.tsx       # Panel cronológico de sesiones con herencia de color
│   │   ├── sesiones/
│   │   │   └── [sessionId]/page.tsx       # Vista desktop-first del estudiante (vivo, exploración libre y modo repaso)
│   │   ├── profesor/
│   │   │   ├── estudiantes/page.tsx       # Gestión docente de alumnos (exclusivo cuenta 922609)
│   │   │   ├── reportes/page.tsx          # Historial acumulado + exportación CSV UTF-8 BOM
│   │   │   └── sesiones/[sessionId]/
│   │   │       ├── quizzes/page.tsx       # Editor visual de quizzes sobre miniaturas del PDF
│   │   │       ├── proyector/page.tsx     # Vista limpia a pantalla completa para cañón/proyector
│   │   │       └── control/page.tsx       # Control remoto docente mobile-first para teléfono celular
│   │   └── api/                           # Route Handlers autenticados (auth, materias, sesiones, PDF, quizzes, chat, manos, reportes)
│   ├── components/                        # Componentes modulares cliente y UI académica
│   ├── hooks/
│   │   └── useSessionRealtime.ts          # Hook unificado Realtime (Broadcast + Postgres Changes + Presence + clockOffset)
│   ├── lib/                               # JWT, validaciones UNAM, zona horaria CDMX, Google Slides->PDF, reportes CSV
│   ├── types/
│   │   └── database.ts                    # Tipado estricto completo de dominio y tablas
│   └── middleware.ts                      # Protección Edge de rutas privadas y rutas exclusivas docentes
├── .env.example                           # Plantilla documentada de variables de entorno
└── package.json
```

---

## Paso 1: Configuración de Supabase

1. Crea un nuevo proyecto en [Supabase](https://supabase.com/dashboard).
2. En el menú lateral de Supabase, abre **SQL Editor** -> **New query**.
3. Copia íntegro el contenido de [`supabase/migrations/0001_initial_schema.sql`](./supabase/migrations/0001_initial_schema.sql) y pulsa **Run**.
   - Esta migración es **100% idempotente** y configura automáticamente:
     - Las 10 tablas (`users`, `subjects`, `sessions`, `session_resources`, `quizzes`, `quiz_questions`, `quiz_options`, `quiz_submissions`, `session_messages`, `hand_raises`).
     - El **seed inicial del profesor** con `account_number = '922609'` y `role = 'professor'`.
     - Restricción transaccional y RPC `save_quiz_atomic` que garantiza exactamente **una respuesta correcta por pregunta**.
     - Políticas **RLS estrictas** (bloqueando escrituras directas desde `anon` y ocultando `quiz_options.is_correct` frente a inspección en el cliente).
     - El bucket público de lectura **`presentations`** en Supabase Storage (hasta 50 MB por PDF).
     - La publicación **`supabase_realtime`** con `REPLICA IDENTITY FULL` en las tablas interactivas.
4. Ve a **Project Settings** -> **API** y copia:
   - `Project URL` -> `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key -> `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role secret` key -> `SUPABASE_SERVICE_ROLE_KEY` *(jamás exponer en variables `NEXT_PUBLIC_`)*

---

## Paso 2: Variables de Entorno

Copia `.env.example` a `.env.local` para desarrollo local:

```bash
cp .env.example .env.local
```

Edita `.env.local` con tus valores reales:

```env
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# Cadena aleatoria segura de al menos 32 caracteres para firmar las cookies JWT (jose)
JWT_SECRET=genera_aqui_una_llave_aleatoria_larga_y_segura_32_chars

# PIN numérico exclusivo de servidor para la cuenta docente 922609
PROFESSOR_PIN=3130

# Nombre del bucket en Supabase Storage
SUPABASE_PRESENTATIONS_BUCKET=presentations
```

> Puedes generar un `JWT_SECRET` criptográfico ejecutando:
> ```bash
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```

---

## Paso 3: Ejecución en Desarrollo Local

```bash
npm install
npm run dev
```

Abre `http://localhost:3000`:
- **Acceso Docente:** ingresa el número de cuenta `922609`, pulsa **Siguiente** e introduce el PIN `3130` (o el definido en `PROFESSOR_PIN`).
- **Registro y Acceso de Estudiantes:** cuentas UNAM de exactamente **9 dígitos numéricos** (ej. `319012345`). El registro inicia sesión directamente; los inicios de sesión posteriores solicitan confirmación de identidad en modal (**"Sí, soy yo"**).

### Verificación de tipado y compilación de producción

```bash
npm run typecheck
npm run build
```

---

## Uso de Google Slides para Diapositivas

1. En tu presentación de **Google Slides**, haz clic en el botón **Compartir** (esquina superior derecha).
2. En **Acceso general**, selecciona **"Cualquier persona con el enlace"** con rol **Lector**.
3. Copia el enlace estándar (`https://docs.google.com/presentation/d/{ID}/edit?usp=sharing`) y pégalo al crear o editar la sesión en la plataforma.
   - *Nota:* No uses la opción *"Archivo -> Compartir -> Publicar en la web"* (`/d/e/2PACX-.../pub`); si se pega por error, la plataforma mostrará un aviso guiando al formato correcto.
4. Si modificas tu presentación más adelante en Google Slides, pulsa **"Resincronizar PDF"** en la tarjeta o editor de la sesión para actualizar instantáneamente el archivo en Supabase Storage y el conteo de diapositivas.

---

## Paso 4: Despliegue en Vercel

1. Sube este repositorio a GitHub, GitLab o Bitbucket.
2. En [Vercel](https://vercel.com/new), importa el repositorio (si el repositorio contiene varias carpetas, selecciona `aula-en-vivo` como **Root Directory**).
3. En la sección **Environment Variables** de Vercel, registra las 6 variables para los entornos *Production*, *Preview* y *Development*:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `JWT_SECRET`
   - `PROFESSOR_PIN` (ej. `3130`)
   - `SUPABASE_PRESENTATIONS_BUCKET` (`presentations`)
4. Haz clic en **Deploy**.
   - El script `postinstall` copiará automáticamente `pdf.worker.min.mjs` durante el build de Vercel.
   - Los PDFs se descargan desde Google hacia Supabase Storage en servidor y los navegadores de los alumnos los consumen directamente desde el CDN de Supabase Storage, evitando por completo el límite de 4.5 MB de payload en funciones Serverless de Vercel y los límites de cuota de visualización de Google.
