# Diseño: Tipos de Preguntas Interactivas y Puntaje Parcial para Quizzes

**Fecha:** 2026-12-12  
**Proyecto:** Aula en Vivo (UNAM)  
**Estado:** Listo para aprobación (verificado con revisión técnica)

---

## 1. Propósito y Motivación

Actualmente los quizzes en vivo de **Aula en Vivo** solo admiten preguntas de **opción múltiple con una sola respuesta correcta**. Para enriquecer las dinámicas en el aula universitaria (sesiones sincrónicas con diapositivas, temporizador global, ranking Top 3 y Modo Repaso), se ampliará el motor de quizzes para soportar **9 tipos de preguntas interactivas** (el tipo actual + 8 nuevos), combinables libremente dentro de un mismo quiz, con **calificación automática y puntaje parcial** en preguntas compuestas.

---

## 2. Objetivos, No-Objetivos y Anti-Objetivos

### Objetivos

- Soportar los **9 tipos de pregunta** de punta a punta: base de datos, editor visual del profesor, ejecución en vivo del estudiante, calificación automática en servidor, Dashboard Post-Quiz (proyector y estudiante), Modo Repaso y reportes acumulados/CSV.
- Calificar automáticamente con **puntaje parcial (`0.00` a `1.00`)** las preguntas compuestas y reflejarlo en `score_percentage`, el Top 3 (desempate por `elapsed_ms`) y los reportes.
- Garantizar **cero filtración de respuestas correctas** hacia el navegador (ni en DevTools, ni en payloads Realtime, ni por políticas RLS de Supabase).
- Garantizar **aleatoriedad real** en columnas a relacionar, banco de palabras, secuencias y tarjetas por clasificar.
- Mantener **100% de compatibilidad hacia atrás** con quizzes y entregas (`quiz_submissions`) históricas ya guardadas en PostgreSQL.
- Ofrecer interacción fluida en **laptop, tablet y celular** mediante soporte dual (clic/toque + arrastrar y soltar) sin dependencias externas conflictivas con React 19.

### No-Objetivos

- Preguntas abiertas tipo ensayo que requieran calificación manual posterior del profesor.
- Temporizadores individuales por pregunta (se conserva el temporizador global del quiz).
- Múltiples zonas o múltiples pines simultáneos en _Hotspot_ (cada pregunta Hotspot define 1 zona objetivo: rectángulo o círculo).
- Mostrar las preguntas en la vista de Proyector durante la fase `active` (el proyector sigue mostrando solo cuenta regresiva, reloj global y progreso de entregas `X / Y`).

### Anti-Objetivos

- Exponer `is_correct`, `correct_value`, `accepted_answers`, mapeos de pares, `category_id` o coordenadas de `zone` en el payload `QuizPublic` o en tablas accesibles por el rol `anon`.
- Romper la velocidad de disparo de quizzes en vivo (no provocar N consultas HTTP simultáneas por estudiante al disparar un quiz; el broadcast único de `active_quiz_public` sigue funcionando).
- Implementar mecánicas exclusivamente _drag-only_ que fallen o sean incómodas en pantallas táctiles o trackpads.

---

## 3. Enfoques Evaluados y Decisión Arquitectónica

### Enfoque 1 — Esquema Híbrido Polimórfico (`question_type` + `config jsonb`) + Motor Modular por Tipo _(Seleccionado)_

- **Base de datos:** agrega `question_type` y `config jsonb` a `public.quiz_questions`, conserva `public.quiz_options` intacta para `single_choice`, y agrega `earned_points` + `question_scores` a `public.quiz_submissions`. Crea el bucket público de lectura `quiz-media` en Supabase Storage para imágenes de _Hotspot_.
- **Arquitectura en código:** un registro tipado de 9 manejadores (`src/lib/quiz-engine/`) donde cada tipo implementa `validateConfig`, `toPublicPayload`, `gradeAnswer` y `buildReview`, acompañado de componentes React pequeños y enfocados para Editor, Jugador y Revisión.
- **Por qué se eligió:** mantiene una sola consulta SQL para cargar un quiz completo, evita 8+ joins en cada snapshot en vivo, preserva al 100% los quizzes existentes y hace trivial añadir nuevos tipos a futuro.

### Enfoque 2 — Tablas Relacionales Dedicadas por Tipo de Pregunta _(Descartado)_

- Crear 8+ tablas separadas (`quiz_matching_pairs`, `quiz_blank_slots`, `quiz_sequence_items`, `quiz_categories`, etc.).
- **Por qué se descartó:** multiplica la complejidad del RPC transaccional `save_quiz_atomic`, encarece los snapshots en vivo con múltiples joins embebidos y añade alta fricción de mantenimiento sin beneficios reales, ya que las preguntas de un quiz siempre se leen y guardan como una unidad atómica.

---

## 4. Catálogo y Especificación de los 9 Tipos de Pregunta

Todas las preguntas conservan `id`, `quiz_id`, `prompt` (enunciado) y `sort_order`. Cada pregunta declara `question_type` y su `config` específica.

### Resumen de Tipos y Reglas de Calificación (`0.00` a `1.00`)

| #   | `question_type` | Nombre UI                  | Fórmula de puntaje (`score` en `[0, 1]`)                                     | Perfecta (`is_correct`)                         |
| --- | --------------- | -------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------- |
| 1   | `single_choice` | Opción múltiple            | `1` si coincide con la opción correcta, `0` si no                            | `score === 1`                                   |
| 2   | `true_false`    | Verdadero / Falso          | `1` si coincide con `correct_value`, `0` si no                               | `score === 1`                                   |
| 3   | `multi_select`  | Selección múltiple         | `clamp(0, 1, (aciertos - errores) / total_correctas)`                        | `aciertos === total_correctas && errores === 0` |
| 4   | `short_answer`  | Respuesta corta / numérica | `1` si coincide (texto normalizado o número dentro de tolerancia), `0` si no | `score === 1`                                   |
| 5   | `matching`      | Relacionar columnas        | `pares_correctos / total_pares` (cada elemento derecho cuenta máx. 1 vez)    | `score === 1`                                   |
| 6   | `fill_blanks`   | Colocar palabras en huecos | `huecos_correctos / total_huecos` (cada ficha del banco cuenta máx. 1 vez)   | `score === 1`                                   |
| 7   | `ordering`      | Ordenar secuencia          | `posiciones_exactas / total_pasos`                                           | `score === 1`                                   |
| 8   | `categorize`    | Clasificar en categorías   | `tarjetas_en_categoría_correcta / total_tarjetas`                            | `score === 1`                                   |
| 9   | `hotspot`       | Señalar en imagen          | `1` si el punto `(x, y)` cae dentro de la zona objetivo, `0` si no           | `score === 1`                                   |

> **Precisión numérica:** cada `score` individual se redondea a 4 decimales internamente al promediar; `earned_points` en `quiz_submissions` se almacena como `numeric(6, 2)` (`Math.round(sum * 100) / 100`) y `score_percentage` como `Math.round((earned_points / total_questions) * 10000) / 100`.

---

### Contrato Detallado por Tipo (BD, Público, Respuesta del Estudiante y Validación)

#### 1. `single_choice` (Opción múltiple — existente)

- **Almacenamiento BD:** sigue usando `quiz_options` (`id, question_id, label, is_correct, sort_order`); `config = {}`.
- **Validación:** ≥ 2 opciones con texto no vacío; exactamente 1 con `is_correct = true`.
- **Payload público (`QuizPublic`):** `options: Array<{ id, question_id, label, sort_order }>` (sin `is_correct`).
- **Respuesta del estudiante:** `{ option_id: string }` (el servidor también acepta el formato histórico legado `string` plano para compatibilidad en Dashboard/Modo Repaso).

#### 2. `true_false` (Verdadero / Falso)

- **`config` (BD):** `{ correct_value: boolean }`.
- **Validación:** `correct_value` debe ser booleano.
- **Payload público:** `public_config: {}` (etiquetas fijas en UI: `"Verdadero"` y `"Falso"`).
- **Respuesta del estudiante:** `{ value: boolean }`.

#### 3. `multi_select` (Selección múltiple)

- **`config` (BD):** `{ options: Array<{ id: string; label: string; is_correct: boolean }> }`.
- **Validación:** 2 a 10 opciones no vacías; al menos 1 marcada como `is_correct: true`. IDs opacos generados en servidor si no existen.
- **Payload público:** `{ options: Array<{ id: string; label: string }> }` (sin `is_correct`).
- **Respuesta del estudiante:** `{ option_ids: string[] }` (deduplicados y filtrados a IDs válidos en el servidor).

#### 4. `short_answer` (Respuesta corta / numérica)

- **`config` (BD):**
  - Modo texto: `{ mode: 'text'; accepted_answers: string[]; case_sensitive: boolean; ignore_accents: boolean }` (defaults: `case_sensitive: false`, `ignore_accents: true`).
  - Modo numérico: `{ mode: 'number'; expected_number: number; tolerance: number }` (default `tolerance: 0`).
- **Validación:** en modo texto, 1 a 20 variantes no vacías; en modo numérico, `expected_number` finito y `tolerance >= 0`.
- **Payload público:** `{ mode: 'text' | 'number' }`.
- **Respuesta del estudiante:** `{ value: string }`.
- **Normalización de calificación:**
  - _Texto:_ `trim()`, colapsar espacios internos múltiples a un espacio; si `!case_sensitive`, convertir a minúsculas (`es-MX`); si `ignore_accents`, normalizar `NFD` y eliminar diacríticos `[\u0300-\u036f]`. Coincide si es igual a cualquiera de `accepted_answers` normalizadas.
  - _Numérico (decisión técnica para `es-MX`):_ `trim()` y eliminar espacios internos (`"1 600"` → `"1600"`):
    1. Si contiene tanto `,` como `.`: si el último `.` está después de la última `,` (formato `es-MX`, ej. `"1,250.5"`), se eliminan todas las `,`; en caso inverso (ej. `"1.250,5"`), se eliminan los `.` y la `,` se convierte en `.`.
    2. Si contiene múltiples `,` (ej. `"1,000,000"`): se eliminan todas las `,`.
    3. Si contiene una sola `,`: si coincide con `/^[+-]?\d{1,3},\d{3}$/` (miles mexicanos, ej. `"1,600"` o `"-12,500"`), se elimina la `,`; de lo contrario (ej. `"3,14"`, `"0,5"`), se reemplaza `,` por `.`.
    4. Se parsea con `Number(...)`; acierta si `Number.isFinite(n)` y `Math.abs(n - expected_number) <= tolerance`. En la UI se muestra la pista discreta _"Usa punto (.) para decimales"_.

#### 5. `matching` (Relacionar columnas — orden aleatorio)

- **`config` (BD):** `{ pairs: Array<{ id: string; left_id: string; left: string; right_id: string; right: string }> }`.
  - **Seguridad anti-filtración:** `left_id` y `right_id` son identificadores opacos independientes (ej. UUIDs distintos generados en servidor), jamás iguales entre sí ni derivados del índice, para impedir deducir parejas desde DevTools.
- **Validación:** 2 a 10 pares; `left` y `right` no vacíos.
- **Payload público:** `{ left_items: Array<{ id: string; label: string }>; right_items: Array<{ id: string; label: string }> }`, donde `right_items` se baraja en el servidor (garantizando orden distinto al original cuando `pairs.length >= 2`) y el cliente aplica además un barajado visual determinista por estudiante (`user.id + question.id`) para que estudiantes contiguos no vean el mismo orden.
- **Respuesta del estudiante:** `{ matches: Record<string, string> }` (`left_id -> right_id`).
- **Calificación:** se recorren los `pairs` en orden; cada `right_id` solo puede acreditarse una vez (evita trampa de asignar el mismo `right_id` a toda la columna). `score = pares_correctos / pairs.length`.

#### 6. `fill_blanks` (Colocar una o varias palabras en el lugar correcto)

- **`config` (BD):**
  - `template: string`: texto con marcadores opacos `{{slot_id}}` (ej. `"La fotosíntesis convierte {{s_1}} en {{s_2}}."`).
  - `blanks: Array<{ slot_id: string; answer: string }>`: respuesta correcta por cada hueco en orden de aparición.
  - `word_bank: Array<{ id: string; label: string; is_distractor: boolean }>`: contiene exactamente 1 ficha por cada hueco más `0..10` fichas distractoras opcionales, todas con IDs opacos independientes.
- **Validación:** 1 a 10 huecos en `template`, cada hueco con palabra no vacía, y `0..10` distractores no vacíos.
- **Payload público:** `{ template: string; slot_ids: string[]; word_bank: Array<{ id: string; label: string }> }` (`word_bank` barajado en servidor + barajado determinista por estudiante en cliente; sin `is_distractor` ni `blanks`).
- **Respuesta del estudiante:** `{ placements: Record<string, string> }` (`slot_id -> word_id`).
- **Calificación:** cada `word_id` solo puede consumirse una vez; el hueco `slot_id` se marca correcto si la etiqueta `label` de la ficha colocada coincide exactamente con `blank.answer` (soporta palabras repetidas en distintos huecos de la misma oración sin falsos negativos). `score = huecos_correctos / blanks.length`.

#### 7. `ordering` (Ordenar secuencias de texto)

- **`config` (BD):** `{ items: Array<{ id: string; label: string }> }` almacenados en el **orden correcto** (índice `0` = paso 1, ..., índice `N-1` = paso N).
- **Validación:** 2 a 10 pasos con texto no vacío.
- **Payload público:** `{ items: Array<{ id: string; label: string }> }` barajados en el servidor con semilla determinista por disparo (`quiz.id + quiz_started_at`) aplicando un **desarreglo completo (derangement)** garantizado (`perm[i].id !== config.items[i].id` para todo `i`, siempre posible para `N >= 2`). Esto asegura que **ningún paso** inicie ya en su posición correcta (0 puntos gratis si un estudiante no interactúa).
- **Respuesta del estudiante:** `{ ordered_ids: string[] }` (solo se cuenta en el indicador `X / N respondidas` una vez que el estudiante mueve al menos un elemento; si se envía sin interactuar, el desarreglo completo garantiza `score = 0`).
- **Calificación:** se valida que `ordered_ids` contenga IDs válidos sin duplicados (si falta algún ID, esa posición no suma). Se cuentan los índices `i` donde `ordered_ids[i] === config.items[i].id`. `score = posiciones_correctas / items.length`.

#### 8. `categorize` (Clasificar en categorías / cubetas)

- **`config` (BD):**
  - `categories: Array<{ id: string; label: string }>` (2 a 4 categorías no vacías).
  - `items: Array<{ id: string; label: string; category_id: string }>` (2 a 16 tarjetas no vacías, cada una apuntando a un `category_id` existente).
- **Validación:** 2 a 4 categorías, 2 a 16 tarjetas, toda tarjeta con `category_id` válido.
- **Payload público:** `{ categories: Array<{ id: string; label: string }>; items: Array<{ id: string; label: string }> }` (`items` barajados en servidor + cliente por estudiante; sin `category_id`).
- **Respuesta del estudiante:** `{ assignments: Record<string, string> }` (`item_id -> category_id`).
- **Calificación:** `tarjetas_en_categoría_correcta / items.length`.

#### 9. `hotspot` (Señalar zona en imagen)

- **`config` (BD):**
  - `image_url: string` (URL de Supabase Storage `quiz-media` o URL `https://` válida).
  - `image_storage_path?: string | null` (decisión técnica: guarda la ruta relativa en `quiz-media` cuando la imagen se subió desde el editor para habilitar limpieza automática de archivos huérfanos).
  - `zone`: coordenadas normalizadas `0..1` respecto al ancho y alto reales de la imagen:
    - Rectángulo: `{ shape: 'rect'; x: number; y: number; width: number; height: number }`
    - Círculo/elipse normalizada: `{ shape: 'circle'; cx: number; cy: number; rx: number; ry: number }` (en el editor, al dibujar un círculo visual sobre una imagen con relación de aspecto `W/H`, se guarda `ry = rx * (W / H)` para que la prueba de colisión en el servidor sea 100% independiente de la resolución o pantalla del estudiante).
- **Validación:** `image_url` válida (`https://` o ruta pública del bucket `quiz-media`), zona contenida en `[0, 1]` con tamaño mínimo (`width >= 0.02 && height >= 0.02` o `rx >= 0.01 && ry >= 0.01`).
- **Payload público:** `{ image_url: string }` (sin `zone`).
- **Respuesta del estudiante:** `{ x: number; y: number }` (`0 <= x <= 1`, `0 <= y <= 1`).
- **Calificación:**
  - Rectángulo: `x >= zone.x && x <= zone.x + zone.width && y >= zone.y && y <= zone.y + zone.height`.
  - Círculo: `((x - zone.cx) / zone.rx) ** 2 + ((y - zone.cy) / zone.ry) ** 2 <= 1`.
  - `score = 1` si acierta, `0` si no.

---

## 5. Diseño de Base de Datos y Seguridad (Migración `0005`)

Archivo: `supabase/migrations/0005_quiz_question_types_and_partial_scoring.sql`

### Cambios de Esquema

1. **`public.quiz_questions`**
   - `ADD COLUMN IF NOT EXISTS question_type text NOT NULL DEFAULT 'single_choice'`
   - `ADD COLUMN IF NOT EXISTS config jsonb NOT NULL DEFAULT '{}'::jsonb`
   - Restricción `chk_quiz_questions_type` (`CHECK (question_type IN ('single_choice','true_false','multi_select','short_answer','matching','fill_blanks','ordering','categorize','hotspot'))`).
   - Restricción `chk_quiz_questions_config_object` (`CHECK (jsonb_typeof(config) = 'object')`).

2. **Trigger diferido `public.validate_question_options_integrity()`**
   - Consulta `question_type` de `target_question_id`.
   - Solo exige `total_opts >= 2` y `correct_opts = 1` en `public.quiz_options` cuando `question_type = 'single_choice'`.
   - Para los otros 8 tipos, permite `0` filas en `quiz_options` sin error.

3. **RPC transaccional `public.save_quiz_atomic(...)`**
   - Conserva exactamente la firma de 7 parámetros `(p_quiz_id, p_session_id, p_after_slide_index, p_title, p_time_limit_seconds, p_sort_order, p_questions jsonb)` para compatibilidad directa.
   - Por cada elemento `v_q` en `p_questions`, lee `v_type := COALESCE(NULLIF(btrim(v_q->>'question_type'), ''), 'single_choice')` y `v_config := COALESCE(v_q->'config', '{}'::jsonb)`.
   - Inserta en `public.quiz_questions (quiz_id, prompt, question_type, config, sort_order)`.
   - Solo si `v_type = 'single_choice'`, itera `v_q->'options'` e inserta en `public.quiz_options`.
   - Mantiene `SECURITY DEFINER`, `SET search_path = public` y permisos exclusivos para `service_role`.

4. **`public.quiz_submissions`**
   - `ADD COLUMN IF NOT EXISTS earned_points numeric(6, 2) NOT NULL DEFAULT 0`
   - `ADD COLUMN IF NOT EXISTS question_scores jsonb NOT NULL DEFAULT '{}'::jsonb` (mapa `{ "<question_id>": 0.75 }`).
   - Backfill idempotente para entregas históricas:
     `UPDATE public.quiz_submissions SET earned_points = correct_count WHERE earned_points = 0 AND correct_count > 0;`
   - Índice de ranking optimizado:
     `CREATE INDEX IF NOT EXISTS idx_quiz_submissions_quiz_points_ranking ON public.quiz_submissions (quiz_id, earned_points DESC, elapsed_ms ASC, submitted_at ASC);`
   - Semántica de columnas:
     - `earned_points`: suma de puntajes parciales (`0..total_questions`).
     - `correct_count`: cantidad de preguntas 100% correctas (entero, retrocompatible).
     - `score_percentage`: porcentaje basado en `earned_points / total_questions * 100`.

5. **Supabase Storage: Bucket `quiz-media` para Hotspot (decisión técnica compatible con Vercel)**
   - Bucket público de solo lectura `quiz-media`, límite **`4 MB` (`4194304` bytes)** — ajustado debajo del tope de `4.5 MB` de las Serverless Functions de Vercel considerando el overhead `multipart/form-data`, manteniendo validación estricta de MIME y subida controlada por el servidor. MIME permitidos: `image/jpeg`, `image/png`, `image/webp`, `image/gif`.
   - Política `public_read_quiz_media` (`FOR SELECT TO public USING (bucket_id = 'quiz-media')`).
   - Escritura y borrado exclusivos desde Next.js con `service_role` vía `POST` y `DELETE` en `/api/profesor/quizzes/upload-media`.
   - **Ciclo de limpieza de imágenes huérfanas** (consistente con el borrado actual de PDFs en `presentations`):
     - Al actualizar un quiz (`PUT`), se eliminan de `quiz-media` los `image_storage_path` previos que ya no estén referenciados por ninguna pregunta del quiz actualizado.
     - Al eliminar un quiz (`DELETE` quiz) o una sesión completa (`DELETE` session), se eliminan en lote los `image_storage_path` de sus preguntas `hotspot`.
     - Si el profesor sube una imagen en el modal del editor y luego cancela sin guardar, el cliente solicita limpieza _best-effort_ vía `DELETE /api/profesor/quizzes/upload-media` para los archivos subidos en ese borrador.

6. **Políticas RLS**
   - `quiz_questions`, `quiz_options` y `quiz_submissions` permanecen **sin políticas para `anon` / `authenticated`**. Todo acceso pasa por Route Handlers autenticados que filtran respuestas antes de responder al cliente.

---

## 6. Interfaz de Configuración (Editor Visual del Profesor)

Se integra en el modal existente de `QuizVisualEditorClient.tsx`, extrayendo los sub-editores por tipo en `src/components/quizzes/editors/`:

- **Selector de tipo por pregunta:** barra compacta de pestañas/tarjetas con ícono y etiqueta corta para los 9 tipos. Al cambiar de tipo en una pregunta que ya tiene opciones/datos capturados, pide confirmación rápida antes de reiniciar su `config`.
- **Sub-editores específicos:**
  - `single_choice`: editor actual con círculos de respuesta única.
  - `true_false`: 2 botones grandes (`Verdadero` / `Falso`) para marcar el valor correcto.
  - `multi_select`: lista de opciones con casillas cuadradas (check) permitiendo marcar ≥ 1 correctas.
  - `short_answer`: selector `Texto` / `Numérica`. En _Texto_: lista de respuestas válidas + toggles _"Ignorar mayúsculas"_ (activo por defecto) y _"Ignorar acentos"_ (activo por defecto). En _Numérica_: valor esperado + tolerancia `±`.
  - `matching`: filas de 2 columnas (`Columna A ↔ Columna B`), botón _"+ Agregar par"_ (2 a 10 pares) y nota informativa de barajado automático.
  - `fill_blanks`: campo de oración/párrafo con botón **"Insertar hueco"** (convierte el texto seleccionado en `{{palabra}}` o inserta un placeholder), vista previa en tiempo real mostrando los huecos detectados como píldoras numeradas, y sección opcional para agregar **palabras distractoras**.
  - `ordering`: lista numerada (`Paso 1`, `Paso 2`, ...) con controles `↑ / ↓` y aviso _"Escríbelos en el orden correcto; el sistema los desordenará en vivo"_.
  - `categorize`: bloque superior para definir 2 a 4 categorías (con color distintivo automático) y bloque inferior para añadir tarjetas asignando su categoría correcta desde un selector rápido.
  - `hotspot`: cargador de imagen (selector de archivo / soltar imagen hacia `POST /api/profesor/quizzes/upload-media` **o** campo para pegar URL externa) + lienzo interactivo sobre la imagen cargada con selector `Rectángulo` / `Círculo` donde el docente hace clic y arrastra para trazar o reubicar la zona objetivo en vivo.
- **Tarjetas de resumen por diapositiva:** muestran los badges de tipos contenidos en cada quiz además del conteo de preguntas y el tiempo límite.

---

## 7. Experiencia de Ejecución en Vivo (Estudiante)

Dentro de la capa de quiz activo en `StudentPresentationClient.tsx`, se extrae el renderizado de cada pregunta a `src/components/quizzes/players/`:

- **Encabezado del formulario:** conserva el reloj global fijo y añade un indicador compacto de progreso (`X / N respondidas`) antes del botón `"Enviar respuestas"`.
- **Interacción dual (clic/toque + arrastrar) en todos los tipos manipulables:**
  - `single_choice` y `true_false`: tarjetas grandes táctiles (en Verdadero/Falso, 2 botones en paralelo).
  - `multi_select`: tarjetas con casillas de verificación e indicación _"Puedes elegir varias opciones"_.
  - `short_answer`: campo de texto (`inputMode="text"`) o numérico (`inputMode="decimal"`) limpio, con foco rápido.
  - `matching`: dos columnas lado a lado (en móvil, apiladas o en 2 columnas compactas). El estudiante toca un ítem izquierdo y luego su pareja derecha (o arrastra de derecha a izquierda). Cada pareja vinculada muestra una etiqueta numérica y color de vínculo compartido + botón para desvincular.
  - `fill_blanks`: oración con botones-hueco en línea + banco de fichas debajo. Al tocar una ficha del banco, llena el hueco activo (o el primer hueco vacío); también se puede arrastrar la ficha directo sobre un hueco. Tocar un hueco lleno devuelve la ficha al banco.
  - `ordering`: tarjetas numeradas con asa de arrastre **y** botones `↑` / `↓` siempre visibles para reordenar con un toque en celular o teclado.
  - `categorize`: bandeja superior de tarjetas sin asignar + 2 a 4 cubetas debajo. Se puede arrastrar cada tarjeta a una cubeta **o** tocar una tarjeta y luego tocar la cubeta destino; tocar una tarjeta ya colocada la devuelve o permite moverla.
  - `hotspot`: imagen responsiva con `cursor-crosshair`; al hacer clic/toque se coloca un pin visible con coordenadas normalizadas `(x, y)` que puede reubicarse tocando otro punto antes de enviar.

---

## 8. Resultados, Modo Repaso y Reportes

### Dashboard Post-Quiz (`QuizResultsDashboard.tsx` y `src/lib/quiz-queries.ts`)

- **Top 3 del Grupo:** ordena por `earned_points DESC, elapsed_ms ASC, submitted_at ASC`. Muestra el puntaje obtenido con formato limpio (`4/5` si es entero, `4.25/5` si tiene parciales) y `score_percentage%`.
- **Resumen global grupal:** barra verde/roja ponderada por `sum(earned_points)` vs. puntos perdidos en todas las entregas del grupo.
- **Desglose grupal por pregunta:** muestra el porcentaje promedio de acierto de la pregunta (`mean(score) * 100%`) y el desglose _Perfectas / Parciales / Incorrectas_ (barra de 3 segmentos: verde / ámbar / rojo), más la solución correcta resumida según el tipo (en _Hotspot_, miniatura con la zona verde marcada).
- **Revisión personal del estudiante (en vivo y Modo Repaso):**
  - Etiqueta de estado por pregunta: **Correcta (100%)** en verde, **Parcial (ej. 75%)** en ámbar, o **Incorrecta (0%)** en rojo.
  - Desglose visual por tipo (`src/components/quizzes/review/`): pares bien/mal en _Relacionar_, oración completada resaltando cada hueco en verde/rojo, tabla de secuencia enviada vs. correcta, tarjetas por categoría marcadas, e imagen de _Hotspot_ mostrando tanto la zona objetivo (verde) como el pin del estudiante.
- **Compatibilidad con entregas históricas:** si `question_scores` está vacío en una entrega vieja de `single_choice`, el backend calcula el score al vuelo desde `answers` como hoy.

### Reportes Acumulados y CSV (`src/lib/reports.ts` y `ReportsDashboardClient.tsx`)

- `average_score_percentage` continúa promediando `score_percentage` (ya incluye puntajes parciales automáticamente).
- Se suma `earned_points` en los totales acumulados (formateando decimales solo cuando existan, manteniendo retrocompatibilidad con `correct_count` para registros anteriores).

---

## 9. Organización de Archivos y Responsabilidades

- **Base de datos:**
  - `supabase/migrations/0005_quiz_question_types_and_partial_scoring.sql`
- **Motor de quizzes (servidor y tipos compartidos):**
  - `src/types/quiz-types.ts` (o ampliando `src/types/database.ts` con tipos discriminados de configuración, payload público, respuestas y revisión)
  - `src/lib/quiz-engine/` — registro modular de los 9 tipos (validación, sanitización/barajado determinista, calificación parcial y generación de revisión)
  - `src/lib/quiz-queries.ts` — delega validación, `toPublicQuiz` y `buildQuizResultsDashboard` al motor modular
  - `src/lib/session-live.ts` y `src/app/api/profesor/sessions/[sessionId]/live-control/route.ts` — pasan la semilla de disparo (`quiz.id + quiz_started_at`) a `toPublicQuiz`
  - `src/app/api/sessions/[sessionId]/quizzes/[quizId]/submit/route.ts` — acepta respuestas polimórficas, califica con puntaje parcial y persiste `earned_points` + `question_scores`
  - `src/app/api/profesor/quizzes/upload-media/route.ts` — subida autenticada de imágenes para Hotspot a Supabase Storage (`quiz-media`)
- **UI Modular:**
  - `src/components/quizzes/QuizVisualEditorClient.tsx` + `src/components/quizzes/editors/*`
  - `src/components/classroom/StudentPresentationClient.tsx` + `src/components/quizzes/players/*`
  - `src/components/quizzes/QuizResultsDashboard.tsx` + `src/components/quizzes/review/*`
  - `src/components/professor/ReportsDashboardClient.tsx` y `src/lib/reports.ts`
- **Pruebas automatizadas:**
  - `scripts/verify-edge-cases.mts` (y/o suite dedicada de pruebas del motor de quizzes ejecutada con `npm test`) cubriendo validación, anti-filtración de `toPublicQuiz`, aleatoriedad no resuelta en `ordering`, puntaje parcial y casos borde de los 9 tipos.

### Qué queda a criterio del implementador

- Detalles de estilos visuales (clases Tailwind exactas, paletas secundarias de vinculación para pares/categorías e íconos de `lucide-react`) siempre alineados al tema oscuro actual (`#090A0F` / `#121622` + `--subject-accent`).
- Algoritmo PRNG determinista exacto para barajado con semilla (ej. FNV-1a + Mulberry32) y granularidad interna de subcomponentes auxiliares.
- Mensajes de error específicos en español coherentes con el tono actual de la plataforma.
