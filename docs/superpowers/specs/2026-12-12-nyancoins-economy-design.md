# Diseño: Economía de Nyancoins (Banco, recompensas por quiz y transferencias)

**Fecha:** 2026-12-12
**Proyecto:** Aula en Vivo (UNAM)
**Estado:** Aprobado (con ajustes de privacidad en buscador, animación de abono y gráfica de nyancoins en resultados)

---

## 1. Propósito

Motivar la participación en los quizzes en vivo con una moneda propia de la plataforma, las **nyancoins** (en referencia a la mascota Shiro-03). Los estudiantes ganan monedas por responder bien o parcialmente bien, pueden consultarlas en un **Banco** y regalarlas a compañeros; el profesor supervisa toda la economía y puede regalar monedas. Más adelante las monedas se gastarán en cosméticos que cambian el aspecto de la plataforma (fuera de este alcance, pero el modelo de datos debe soportar gastos).

## 2. Objetivos, no-objetivos y anti-objetivos

### Objetivos
- Recompensa por pregunta en cada quiz **en vivo**, configurable **por quiz** (`coins_per_correct`, por defecto **10**).
- Parciales **proporcionales**; respuestas incorrectas suman 0 y **nunca restan**.
- Pago **retroactivo** de todas las entregas en vivo ya existentes.
- Pestaña **Banco** del estudiante: saldo, historial y transferencias a otros estudiantes.
- **Panel docente**: saldos de todos los estudiantes, libro mayor completo y regalo de monedas.
- Ícono **SVG animable** de la nyancoin, con la misma convención que `ShiroLogo`.
- Mismo lenguaje visual que el dashboard de Materias / Sesiones.

### No-objetivos
- Tienda, productos y cosméticos (iteración futura).
- Pagar en **Modo Repaso**.
- Límites de transferencia, reversiones o descuentos por parte del profesor.
- Bonos por velocidad, ranking o rachas.
- Actualización en tiempo real del saldo (se refresca al cargar o tras cada acción).

### Anti-objetivos
- Saldos negativos o transferir más de lo que se tiene.
- Pagar dos veces la misma entrega (doble envío, reintentos o volver a correr el backfill).
- Perder el historial cuando el profesor borra un quiz, una sesión o una materia.
- Permitir que el navegador lea o escriba directamente saldos o movimientos (todo pasa por Route Handlers con `service_role`).
- Exponer el `account_number` (número de cuenta) de otros estudiantes en el buscador de transferencias o en respuestas de la API del estudiante (para evitar que alguien inicie sesión con la cuenta de otro alumno).

## 3. Estado actual relevante

- `gradeQuizSubmission` (`src/lib/quiz-engine/grade.ts`) asigna a cada pregunta un `score` en `[0, 1]`, que se guarda en `quiz_submissions.question_scores` (jsonb `{question_id: score}`).
- `POST /api/sessions/[sessionId]/quizzes/[quizId]/submit` solo acepta envíos con `session.is_live` y el quiz activo. `UNIQUE (quiz_id, student_id)` impide el doble envío. Por lo tanto, **toda fila de `quiz_submissions` es una entrega en vivo** y el Repaso nunca pasa por aquí.
- Las entregas previas a la migración 0005 tienen `question_scores = {}`; para ellas solo existe `correct_count`.
- `quiz_submissions` se borra en cascada con quiz, sesión o materia.
- `save_quiz_atomic` (7 parámetros, solo `service_role`) guarda los metadatos del quiz y recrea sus preguntas.
- Layout de Materias (`SubjectsBoardClient`): grid de 5 columnas en `lg`, con un aside de 2/5 (logo Shiro, `DashboardBranchedNav`, encabezado, perfil y cerrar sesión) y contenido de 3/5; transiciones de entrada con `useAuthTransition`.
- `ShiroLogo`: SVG de 128×128, trazo `#0A0A0A` de unos 3.5 px, relleno blanco y capas `data-part`; animación por clase CSS `shiro-logo-interactive`.

## 4. Enfoques evaluados

### Enfoque A — Ledger inmutable + billetera cacheada + RPCs atómicos *(seleccionado)*
- `nyancoin_transactions` es la fuente de verdad (solo inserciones); `nyancoin_wallets.balance` es un caché actualizado **en la misma transacción** por RPCs `SECURITY DEFINER`.
- **Por qué:** saldo en O(1) para listados del profesor, atomicidad garantizada por Postgres (bloqueos de fila, `CHECK balance >= 0`), idempotencia por llave única y un camino listo para que la futura tienda registre gastos.

### Enfoque B — Saldo calculado al vuelo (`SUM(amount)`) sin tabla de billeteras *(descartado)*
- Más simple, pero las transferencias necesitan validar el saldo bajo concurrencia (riesgo de doble gasto sin bloqueos explícitos), y el panel docente sumaría todo el ledger en cada carga.

### Enfoque C — Columna `balance` en `users` *(descartado)*
- Mezcla la economía con la tabla de identidad, no deja historial auditable por sí sola y obliga a tocar las consultas de `users`.

## 5. Reglas de negocio (decididas)

| Regla | Decisión |
|---|---|
| Configuración | `quizzes.coins_per_correct` entero `0–1000`, por defecto `10`. Un solo campo: la parcial se deriva de él. |
| Recompensa por pregunta | `Math.round(score × coins_per_correct)` (redondeo half-up por pregunta); `score = 0` → 0. Total del quiz = suma. Si el total es 0, no se crea movimiento. |
| Elegibilidad | Solo entregas de `quiz_submissions` (que, por construcción, son en vivo). Repaso nunca paga. |
| Cambiar `coins_per_correct` después | No recalcula pagos ya hechos; aplica a entregas futuras. |
| Retroactivo | Al activar, se paga cada entrega existente con el `coins_per_correct` del quiz (10 por defecto). Entregas sin `question_scores` usan `correct_count × coins_per_correct`. |
| Transferencia entre estudiantes | Se descuenta del emisor y se abona al receptor. Destinatario: cualquier estudiante registrado (buscable por nombre; el buscador muestra **únicamente nombre completo y grupo registrado**, **nunca** el número de cuenta); no a sí mismo ni a profesores. Monto entero `> 0` y `<=` saldo. Sin límites ni reversiones. Nota opcional (máx. 140 caracteres). |
| Regalo del profesor | El profesor **no tiene saldo**: regalar crea monedas en la cuenta del estudiante. Destino: un estudiante o **todos los estudiantes de un grupo** *(decisión del builder, por comodidad en clase)*. Monto entero `1–100 000` por estudiante. Nota obligatoria. Sin descuentos. |
| Roles | Solo los estudiantes tienen billetera. El profesor no aparece como destinatario. |

## 6. Modelo de datos — migración `0006_nyancoins_economy.sql`

- `ALTER TABLE quizzes ADD coins_per_correct integer NOT NULL DEFAULT 10 CHECK (coins_per_correct BETWEEN 0 AND 1000)`.
- `save_quiz_atomic`: nueva sobrecarga con un 8.º parámetro `p_coins_per_correct integer DEFAULT NULL` (`NULL` conserva el valor actual o el default). Se elimina la versión de 7 parámetros y se crea la de 8 con DEFAULT para mantener la compatibilidad de las llamadas actuales. Permisos solo para `service_role`.
- `nyancoin_wallets`: `student_id uuid PK → users ON DELETE CASCADE`, `balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0)`, `updated_at`.
- `nyancoin_transactions`:
  - `id`, `student_id → users ON DELETE CASCADE` (dueño del movimiento), `amount integer NOT NULL CHECK (amount <> 0)`.
  - `kind text CHECK IN ('quiz_reward','transfer_out','transfer_in','professor_gift','purchase')` (`purchase` se reserva para el futuro).
  - `source_submission_id uuid NULL` (sin FK, para sobrevivir al borrado de la entrega), `counterparty_id uuid NULL → users ON DELETE SET NULL`, `transfer_group_id uuid NULL` (une `transfer_out` y `transfer_in`), `created_by uuid NULL → users ON DELETE SET NULL`.
  - `note text NULL`, `metadata jsonb NOT NULL DEFAULT '{}'`: copia de `quiz_title`, `subject_name`, `session_title`, `correct_count`, `partial_count`, `total_questions` y `counterparty_name`.
  - `created_at`.
  - Índice único parcial `(source_submission_id) WHERE kind = 'quiz_reward'` (idempotencia); índices `(student_id, created_at DESC)` y `(created_at DESC)`.
- RLS activado en ambas tablas, sin políticas para `anon`/`authenticated`; no se agregan a la publicación Realtime.
- RPCs (`SECURITY DEFINER`, `search_path = public`, `EXECUTE` solo para `service_role`):
  - `nyancoin_award_submission(p_submission_id uuid) RETURNS integer`: calcula la recompensa en SQL a partir de `question_scores` y `quizzes.coins_per_correct` (con el fallback de `correct_count`), inserta con `ON CONFLICT DO NOTHING`, actualiza la billetera con upsert y devuelve el monto acreditado (0 si ya existía o si el total es 0). La misma función hace el backfill.
  - `nyancoin_transfer(p_from uuid, p_to uuid, p_amount integer, p_note text) RETURNS uuid`: valida roles, monto y que no sea a sí mismo; bloquea las dos billeteras **en orden de uuid** (`SELECT … FOR UPDATE`) para evitar interbloqueos; falla con un mensaje en español si no hay saldo; inserta ambos movimientos con un `transfer_group_id` compartido.
  - `nyancoin_professor_gift(p_professor uuid, p_student_ids uuid[], p_amount integer, p_note text) RETURNS integer`: valida que el actor sea profesor y los destinatarios estudiantes; inserta un `professor_gift` por estudiante y devuelve cuántos recibieron.
- **Backfill** como paso **separado** (`scripts/backfill-nyancoins.mts`, que ejecuta `SELECT nyancoin_award_submission(id) FROM quiz_submissions ORDER BY submitted_at`). Se corre **una vez**, después de aplicar la migración y de que pasen las pruebas en vivo, para no mezclar pagos reales con datos de prueba. Es idempotente. *(Decisión del builder.)*

> Nota: la fórmula vive en SQL (fuente de verdad, usada por el endpoint y por el backfill). Se agrega un espejo en TypeScript, `computeQuizReward()` en `src/lib/economy/`, solo para mostrar vistas previas en el editor y para pruebas que comparan ambos resultados.

## 7. API (Route Handlers, `requireApiAuth` + `service_role`)

| Endpoint | Rol | Función |
|---|---|---|
| `submit` (existente) | estudiante | Después de insertar la entrega, llama a `nyancoin_award_submission`. Un fallo del pago **no** rompe la entrega (se registra en el log; el backfill/RPC es idempotente). Responde con `nyancoins_earned`. |
| `GET /api/economy/wallet?cursor=` | estudiante | Saldo, totales e historial paginado (20 por página, cursor `created_at`). Totales: **Ganado en quizzes** (`quiz_reward`), **Regalos recibidos** (`professor_gift` + `transfer_in`), **Enviado** (`transfer_out`) y, en el futuro, **Gastado** (`purchase`). *(Decisión del builder.)* |
| `GET /api/economy/recipients?q=` | estudiante | Busca estudiantes por nombre (máx. 10, sin incluirse a sí mismo). Devuelve **únicamente** `id`, `full_name` y `group_code` (**nunca** `account_number`). |
| `POST /api/economy/transfer` | estudiante | `{ to_student_id, amount, note? }` → RPC `nyancoin_transfer`. |
| `GET /api/profesor/economy/students?group=&q=` | profesor | Estudiantes con su saldo (los que no tienen billetera aparecen con 0). "Grupo" significa siempre `users.group_code` del estudiante, tanto en el filtro como en el regalo por grupo; las opciones son los valores distintos existentes. *(Decisión del builder.)* |
| `GET /api/profesor/economy/transactions?student=&kind=&from=&to=&cursor=` | profesor | Libro mayor global paginado. |
| `POST /api/profesor/economy/gift` | profesor | `{ student_ids? , group_code?, amount, note }` → RPC `nyancoin_professor_gift`. |
| `quizzes` POST/PATCH (existentes) | profesor | Aceptan y validan `coins_per_correct`. |

## 8. Interfaz

- **Navegación:** en `DashboardBranchedNav`, el estudiante ve una sección "Banco" (`/banco`) y el profesor ve "Banco de nyancoins" (`/profesor/banco`) dentro de "Herramientas docentes".
- **`/banco` (estudiante):** mismo esqueleto 2/5 + 3/5 de Materias. El contenido muestra el saldo con la tipografía editorial del número de semestre (`text-6xl font-bold tracking-tighter`) junto a la moneda animada, los totales por categoría (Ganado en quizzes, Regalos recibidos, Transferencias enviadas) y el botón negro "Transferir". Debajo va el historial con fecha (zona horaria de México), categoría, concepto, detalle y monto con **ganancias/ingresos en verde** (`+`) y **transferencias enviadas/egresos en rojo** (`−`), más "Ver más". El modal de transferencia sigue el estilo de los modales existentes (buscador por nombre que muestra solo nombre y grupo —sin número de cuenta—, monto, nota opcional, confirmación y error en línea).
- **`/profesor/banco`:** mismo esqueleto. Dos pestañas, "Saldos" (tabla con filtro por grupo y búsqueda) y "Movimientos" (libro mayor con filtros), más un botón "Regalar nyancoins" (a un estudiante o a un grupo completo).
- **Editor de quiz:** campo "Nyancoins por respuesta correcta" junto al tiempo límite, con atajos (5 / 10 / 20 / 50) en el mismo estilo que los atajos de tiempo.
- **Resultados del estudiante y del grupo (`QuizResultsDashboard`):**
  - El endpoint `results` agrega `personal.nyancoins_earned` (buscando el `quiz_reward` por `source_submission_id`) y `personal.current_balance` (saldo actual del estudiante) para el estudiante, además de estadísticas grupales de economía del quiz (`nyancoins_stats`: total otorgado en el quiz, promedio por participante, máximo, y desglose por pregunta de nyancoins otorgadas).
  - En `student_live` (cuando `nyancoins_earned > 0`), se muestra una **animación de cómo se agregan las nyancoins a su cuenta** (contador animado pasando de `saldo anterior` → `saldo nuevo` con monedas/badge "+N nyancoins"). En `student_review`, se muestra un resumen estático ("Ganaste N nyancoins en vivo").
  - Se incluye una **gráfica adicional de nyancoins ganadas en ese quiz** en los resultados (tanto en vistas de estudiante como de proyector/control): en vista de estudiante muestra el desglose visual de nyancoins ganadas por pregunta (barra por pregunta comparada contra el máximo `coins_per_correct`) y total ganado; en vista grupal muestra las nyancoins totales otorgadas en el quiz y la barra de nyancoins promedio/otorgadas por pregunta.
- **`NyancoinIcon` (`src/components/brand/NyancoinIcon.tsx`):** SVG de 128×128 con la misma convención de trazo y relleno que `ShiroLogo`. Moneda circular con canto 3D, la cara de Shiro (ojos curvos, nariz y boca `:3`, bigotes) acuñada al centro y orejas piramidales sobresaliendo del borde. Capas `data-part`: `rim`, `edge`, `face-plate`, `ear-left`, `ear-right`, `face`, `shine`. Props: `interactive`, `animate?: 'spin' | 'pop' | 'none'`, `title`. Animaciones CSS en `globals.css` (giro en Y al hacer hover, destello, pop) con `prefers-reduced-motion`.

## 9. Verificación

- Migración aplicada y verificada **en vivo** contra Supabase `elwtybslkpfpdzxlpkef`: cada consulta y RPC con `error === null` y registros reales; el backfill crea movimientos coherentes con `quiz_submissions`.
- **Datos de prueba sin ensuciar producción:** las pruebas en vivo crean estudiantes temporales (cuentas de 9 dígitos con prefijo reservado, p. ej. `999999xxx`) y, si hacen falta, una materia, sesión y quiz temporales. Al terminar, el script los borra; sus billeteras y movimientos desaparecen en cascada. El script limpia en un `finally` y revisa que no queden residuos. No se usan ramas de Supabase. *(Decisión del builder.)*
- Toda consulta `sessions` → `quizzes` usa `quizzes!quizzes_session_id_fkey(...)`.
- `scripts/verify-economy.mts`: fórmula TS = fórmula SQL en casos de ejemplo; idempotencia (llamar dos veces paga una vez); transferencia sin saldo rechazada; transferencias cruzadas concurrentes sin interbloqueo ni saldo negativo; el regalo por grupo llega a todos; los movimientos persisten tras borrar un quiz de prueba.
- `npm run build` y lint sin errores.

## 10. Decisiones que quedan al builder

- Textos exactos, iconografía secundaria y microinteracciones.
- Paginación concreta (tamaño de página, cursor compuesto si hay empates de `created_at`).
- Cómo se distribuyen las capas de la animación de la moneda, siempre que respete la convención de `ShiroLogo`.
