import type { SupabaseClient } from '@supabase/supabase-js';
import {
  formatFullName,
  type NyancoinTransactionKind,
  type NyancoinTransactionView,
  type NyancoinWalletPageData,
  type NyancoinWalletTotals,
  type ProfessorStudentBalance,
  type RecipientCandidate,
  type UserRow,
} from '../../types/database.ts';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_KINDS = new Set<NyancoinTransactionKind>([
  'quiz_reward',
  'transfer_out',
  'transfer_in',
  'professor_gift',
  'purchase',
]);

interface RawTransactionRow {
  id: string;
  student_id: string;
  amount: number;
  kind: NyancoinTransactionKind;
  note: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  users?:
    | Pick<
        UserRow,
        'id' | 'account_number' | 'first_name' | 'paternal_surname' | 'maternal_surname' | 'group_code'
      >
    | Array<
        Pick<
          UserRow,
          'id' | 'account_number' | 'first_name' | 'paternal_surname' | 'maternal_surname' | 'group_code'
        >
      >
    | null;
}

const ISO_TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function parseCompositeCursor(
  cursor: string | null | undefined
): { createdAt: string; id: string } | null {
  if (!cursor || typeof cursor !== 'string') return null;
  const idx = cursor.lastIndexOf('|');
  if (idx <= 0) return null;
  const createdAt = cursor.slice(0, idx).trim();
  const id = cursor.slice(idx + 1).trim();
  if (!isValidUuid(id)) return null;
  if (!ISO_TIMESTAMP_REGEX.test(createdAt)) return null;
  if (Number.isNaN(Date.parse(createdAt))) return null;
  // Conservar precisión de microsegundos de PostgreSQL sin truncar a milisegundos
  return { createdAt, id };
}

export function buildCompositeCursor(row: {
  created_at: string;
  id: string;
}): string {
  return `${row.created_at}|${row.id}`;
}

function normalizeSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Carga saldo, totales por categoría y una página del historial del estudiante.
 */
export async function fetchStudentWalletPage(
  supabase: SupabaseClient,
  studentId: string,
  options?: { cursor?: string | null; limit?: number; kind?: string | null }
): Promise<NyancoinWalletPageData> {
  const limit = Math.min(50, Math.max(1, options?.limit ?? 20));
  const parsedCursor = parseCompositeCursor(options?.cursor);
  const kindFilter =
    options?.kind && VALID_KINDS.has(options.kind as NyancoinTransactionKind)
      ? (options.kind as NyancoinTransactionKind)
      : null;

  let txQuery = supabase
    .from('nyancoin_transactions')
    .select('id, student_id, amount, kind, note, metadata, created_at')
    .eq('student_id', studentId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);

  if (kindFilter) {
    txQuery = txQuery.eq('kind', kindFilter);
  }
  if (parsedCursor) {
    txQuery = txQuery.or(
      `created_at.lt.${parsedCursor.createdAt},and(created_at.eq.${parsedCursor.createdAt},id.lt.${parsedCursor.id})`
    );
  }

  const [walletRes, totalsRes, txRes] = await Promise.all([
    supabase
      .from('nyancoin_wallets')
      .select('balance')
      .eq('student_id', studentId)
      .maybeSingle<{ balance: number }>(),
    supabase
      .from('nyancoin_transactions')
      .select('kind, amount')
      .eq('student_id', studentId)
      .returns<Array<{ kind: NyancoinTransactionKind; amount: number }>>(),
    txQuery.returns<RawTransactionRow[]>(),
  ]);

  if (walletRes.error) {
    throw new Error(`Error consultando billetera: ${walletRes.error.message}`);
  }
  if (totalsRes.error) {
    throw new Error(`Error consultando totales: ${totalsRes.error.message}`);
  }
  if (txRes.error) {
    throw new Error(`Error consultando historial: ${txRes.error.message}`);
  }

  const totals: NyancoinWalletTotals = {
    quiz_earned: 0,
    gifts_received: 0,
    transfers_sent: 0,
    spent: 0,
  };

  for (const row of totalsRes.data ?? []) {
    const amt = Number(row.amount) || 0;
    if (row.kind === 'quiz_reward') {
      totals.quiz_earned += Math.max(0, amt);
    } else if (row.kind === 'professor_gift' || row.kind === 'transfer_in') {
      totals.gifts_received += Math.max(0, amt);
    } else if (row.kind === 'transfer_out') {
      totals.transfers_sent += Math.abs(amt);
    } else if (row.kind === 'purchase') {
      totals.spent += Math.abs(amt);
    }
  }

  const rows = txRes.data ?? [];
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;

  const transactions: NyancoinTransactionView[] = pageRows.map((row) => ({
    id: row.id,
    student_id: row.student_id,
    amount: Number(row.amount) || 0,
    kind: row.kind,
    note: row.note ?? null,
    metadata:
      row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
    created_at: row.created_at,
  }));

  const nextCursor =
    hasMore && pageRows.length > 0
      ? buildCompositeCursor(pageRows[pageRows.length - 1])
      : null;

  return {
    balance: walletRes.data?.balance ?? 0,
    totals,
    transactions,
    next_cursor: nextCursor,
  };
}

/**
 * Buscador privado de destinatarios para transferencias de estudiantes.
 * PRIVACIDAD: solo consulta y devuelve `id`, `full_name` y `group_code`.
 * Nunca selecciona ni expone `account_number`.
 */
export async function searchTransferRecipients(
  supabase: SupabaseClient,
  requesterId: string,
  query: string,
  limit = 10
): Promise<RecipientCandidate[]> {
  const normalized = normalizeSearchText(query);
  if (normalized.length < 2) {
    return [];
  }

  const { data, error } = await supabase
    .from('users')
    .select('id, first_name, paternal_surname, maternal_surname, group_code')
    .eq('role', 'student')
    .neq('id', requesterId)
    .order('paternal_surname', { ascending: true })
    .order('maternal_surname', { ascending: true })
    .order('first_name', { ascending: true })
    .returns<
      Array<
        Pick<
          UserRow,
          'id' | 'first_name' | 'paternal_surname' | 'maternal_surname' | 'group_code'
        >
      >
    >();

  if (error) {
    throw new Error(`Error buscando destinatarios: ${error.message}`);
  }

  const tokens = normalized.split(/\s+/).filter(Boolean);
  const matches: RecipientCandidate[] = [];

  for (const u of data ?? []) {
    const fullName = formatFullName(u);
    const haystack = normalizeSearchText(`${fullName} ${u.group_code}`);
    if (tokens.every((t) => haystack.includes(t))) {
      matches.push({
        id: u.id,
        full_name: fullName,
        group_code: u.group_code,
      });
      if (matches.length >= limit) break;
    }
  }

  return matches;
}

/**
 * Lista todos los estudiantes con su saldo actual (0 si aún no tienen billetera),
 * lista de grupos distintos (`users.group_code`) y total de nyancoins en circulación.
 */
export async function fetchProfessorBalances(
  supabase: SupabaseClient,
  filters?: { group?: string | null; q?: string | null }
): Promise<{
  students: ProfessorStudentBalance[];
  groups: string[];
  total_circulation: number;
}> {
  const [usersRes, walletsRes] = await Promise.all([
    supabase
      .from('users')
      .select(
        'id, account_number, first_name, paternal_surname, maternal_surname, group_code'
      )
      .eq('role', 'student')
      .order('paternal_surname', { ascending: true })
      .order('maternal_surname', { ascending: true })
      .order('first_name', { ascending: true })
      .returns<
        Array<
          Pick<
            UserRow,
            | 'id'
            | 'account_number'
            | 'first_name'
            | 'paternal_surname'
            | 'maternal_surname'
            | 'group_code'
          >
        >
      >(),
    supabase
      .from('nyancoin_wallets')
      .select('student_id, balance, updated_at')
      .returns<
        Array<{ student_id: string; balance: number; updated_at: string }>
      >(),
  ]);

  if (usersRes.error) {
    throw new Error(`Error cargando estudiantes: ${usersRes.error.message}`);
  }
  if (walletsRes.error) {
    throw new Error(`Error cargando billeteras: ${walletsRes.error.message}`);
  }

  const walletByStudent = new Map<
    string,
    { balance: number; updated_at: string }
  >();
  for (const w of walletsRes.data ?? []) {
    walletByStudent.set(w.student_id, {
      balance: Number(w.balance) || 0,
      updated_at: w.updated_at,
    });
  }

  const groupSet = new Set<string>();
  let totalCirculation = 0;
  const allStudents: ProfessorStudentBalance[] = (usersRes.data ?? []).map(
    (u) => {
      if (u.group_code?.trim()) {
        groupSet.add(u.group_code.trim());
      }
      const wallet = walletByStudent.get(u.id);
      const balance = wallet?.balance ?? 0;
      totalCirculation += balance;
      return {
        student_id: u.id,
        account_number: u.account_number,
        full_name: formatFullName(u),
        group_code: u.group_code,
        balance,
        updated_at: wallet?.updated_at ?? null,
      };
    }
  );

  const groupFilter = filters?.group?.trim() || '';
  const searchNorm = filters?.q ? normalizeSearchText(filters.q) : '';

  const filtered = allStudents.filter((s) => {
    if (groupFilter && s.group_code !== groupFilter) return false;
    if (searchNorm) {
      const hay = normalizeSearchText(
        `${s.full_name} ${s.account_number} ${s.group_code}`
      );
      if (!hay.includes(searchNorm)) return false;
    }
    return true;
  });

  const groups = Array.from(groupSet).sort((a, b) => a.localeCompare(b, 'es'));

  return {
    students: filtered,
    groups,
    total_circulation: totalCirculation,
  };
}

/**
 * Libro mayor global paginado para el panel del profesor.
 */
export async function fetchProfessorLedgerPage(
  supabase: SupabaseClient,
  filters?: {
    studentId?: string | null;
    kind?: string | null;
    from?: string | null;
    to?: string | null;
    cursor?: string | null;
    limit?: number;
  }
): Promise<{
  transactions: NyancoinTransactionView[];
  next_cursor: string | null;
}> {
  const limit = Math.min(50, Math.max(1, filters?.limit ?? 25));
  const parsedCursor = parseCompositeCursor(filters?.cursor);

  let query = supabase
    .from('nyancoin_transactions')
    .select(
      'id, student_id, amount, kind, note, metadata, created_at, users!nyancoin_transactions_student_id_fkey(id, account_number, first_name, paternal_surname, maternal_surname, group_code)'
    )
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);

  if (filters?.studentId && isValidUuid(filters.studentId)) {
    query = query.eq('student_id', filters.studentId);
  }
  if (
    filters?.kind &&
    VALID_KINDS.has(filters.kind as NyancoinTransactionKind)
  ) {
    query = query.eq('kind', filters.kind);
  }
  if (filters?.from) {
    const ms = Date.parse(filters.from);
    if (!Number.isNaN(ms)) {
      query = query.gte('created_at', new Date(ms).toISOString());
    }
  }
  if (filters?.to) {
    const ms = Date.parse(filters.to);
    if (!Number.isNaN(ms)) {
      query = query.lte('created_at', new Date(ms).toISOString());
    }
  }
  if (parsedCursor) {
    query = query.or(
      `created_at.lt.${parsedCursor.createdAt},and(created_at.eq.${parsedCursor.createdAt},id.lt.${parsedCursor.id})`
    );
  }

  const { data, error } = await query.returns<RawTransactionRow[]>();
  if (error) {
    throw new Error(`Error cargando movimientos globales: ${error.message}`);
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;

  const transactions: NyancoinTransactionView[] = pageRows.map((row) => {
    const owner = Array.isArray(row.users) ? row.users[0] : row.users;
    return {
      id: row.id,
      student_id: row.student_id,
      student_name: owner ? formatFullName(owner) : 'Estudiante',
      student_group: owner?.group_code ?? '—',
      student_account_number: owner?.account_number,
      amount: Number(row.amount) || 0,
      kind: row.kind,
      note: row.note ?? null,
      metadata:
        row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
      created_at: row.created_at,
    };
  });

  const nextCursor =
    hasMore && pageRows.length > 0
      ? buildCompositeCursor(pageRows[pageRows.length - 1])
      : null;

  return {
    transactions,
    next_cursor: nextCursor,
  };
}
