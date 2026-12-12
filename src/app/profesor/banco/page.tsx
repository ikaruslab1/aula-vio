import { redirect } from 'next/navigation';
import { ProfessorBankClient } from '@/components/economy/ProfessorBankClient';
import {
  getVerifiedCookieClaims,
  hydrateSessionUserFromClaims,
} from '@/lib/auth';
import {
  fetchProfessorBalances,
  fetchProfessorLedgerPage,
} from '@/lib/economy/queries';
import { normalizeSubjectDisplayFields } from '@/lib/subjects';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';
import type { SubjectRow } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function ProfessorBankPage() {
  const claims = await getVerifiedCookieClaims();
  if (!claims) {
    redirect('/api/auth/logout');
  }

  const supabase = createServiceSupabaseClient();

  const [user, subjectsRes, balances, ledger] = await Promise.all([
    hydrateSessionUserFromClaims(claims),
    supabase
      .from('subjects')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .returns<SubjectRow[]>(),
    fetchProfessorBalances(supabase),
    fetchProfessorLedgerPage(supabase, { limit: 25 }),
  ]);

  if (!user) {
    redirect('/api/auth/logout');
  }

  if (
    user.role !== 'professor' ||
    user.account_number !== PROFESSOR_ACCOUNT_NUMBER
  ) {
    redirect('/banco');
  }

  const sortedSubjects = (subjectsRes.data ?? [])
    .map((s) => normalizeSubjectDisplayFields(s))
    .sort((a, b) => {
      if (a.semester !== b.semester) return a.semester - b.semester;
      return a.created_at.localeCompare(b.created_at);
    });

  return (
    <div className="min-h-screen bg-white text-black lg:h-screen lg:overflow-hidden">
      <ProfessorBankClient
        user={user}
        subjects={sortedSubjects}
        initialStudents={balances.students}
        initialGroups={balances.groups}
        initialTotalCirculation={balances.total_circulation}
        initialTransactions={ledger.transactions}
        initialNextCursor={ledger.next_cursor}
      />
    </div>
  );
}
