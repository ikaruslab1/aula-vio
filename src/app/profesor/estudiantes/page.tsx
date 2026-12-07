import { redirect } from 'next/navigation';
import { StudentsManagerClient } from '@/components/professor/StudentsManagerClient';
import {
  getVerifiedCookieClaims,
  hydrateSessionUserFromClaims,
} from '@/lib/auth';
import { normalizeSubjectDisplayFields } from '@/lib/subjects';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';
import type { SubjectRow, UserRow } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function ProfessorStudentsPage() {
  const claims = await getVerifiedCookieClaims();
  if (!claims) {
    redirect('/api/auth/logout');
  }

  const supabase = createServiceSupabaseClient();

  const [user, subjectsRes, studentsRes] = await Promise.all([
    hydrateSessionUserFromClaims(claims),
    supabase
      .from('subjects')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .returns<SubjectRow[]>(),
    supabase
      .from('users')
      .select(
        'id, account_number, first_name, paternal_surname, maternal_surname, group_code, role, created_at, updated_at'
      )
      .eq('role', 'student')
      .order('paternal_surname', { ascending: true })
      .order('maternal_surname', { ascending: true })
      .order('first_name', { ascending: true })
      .returns<UserRow[]>(),
  ]);

  if (!user) {
    redirect('/api/auth/logout');
  }

  if (
    user.role !== 'professor' ||
    user.account_number !== PROFESSOR_ACCOUNT_NUMBER
  ) {
    redirect('/materias');
  }

  const activeSubjects = (subjectsRes.data ?? [])
    .map((s) => normalizeSubjectDisplayFields(s))
    .sort((a, b) => {
      if (a.semester !== b.semester) return a.semester - b.semester;
      return a.created_at.localeCompare(b.created_at);
    });

  return (
    <div className="min-h-screen bg-white text-black lg:h-screen lg:overflow-hidden">
      <StudentsManagerClient
        user={user}
        allSubjects={activeSubjects}
        initialStudents={studentsRes.data ?? []}
      />
    </div>
  );
}
