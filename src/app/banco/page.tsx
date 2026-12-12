import { redirect } from 'next/navigation';
import { StudentBankClient } from '@/components/economy/StudentBankClient';
import {
  getVerifiedCookieClaims,
  hydrateSessionUserFromClaims,
} from '@/lib/auth';
import { fetchStudentWalletPage } from '@/lib/economy/queries';
import { normalizeSubjectDisplayFields } from '@/lib/subjects';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import type { SubjectRow } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function StudentBankPage() {
  const claims = await getVerifiedCookieClaims();
  if (!claims) {
    redirect('/api/auth/logout');
  }

  const supabase = createServiceSupabaseClient();

  const [user, subjectsRes] = await Promise.all([
    hydrateSessionUserFromClaims(claims),
    supabase
      .from('subjects')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .returns<SubjectRow[]>(),
  ]);

  if (!user) {
    redirect('/api/auth/logout');
  }

  if (user.role === 'professor') {
    redirect('/profesor/banco');
  }

  const initialWallet = await fetchStudentWalletPage(supabase, user.id, {
    limit: 20,
  });

  const sortedSubjects = (subjectsRes.data ?? [])
    .map((s) => normalizeSubjectDisplayFields(s))
    .sort((a, b) => {
      if (a.semester !== b.semester) return a.semester - b.semester;
      return a.created_at.localeCompare(b.created_at);
    });

  return (
    <div className="min-h-screen bg-white text-black lg:h-screen lg:overflow-hidden">
      <StudentBankClient
        user={user}
        subjects={sortedSubjects}
        initialWallet={initialWallet}
      />
    </div>
  );
}
