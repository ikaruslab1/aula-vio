import { redirect } from 'next/navigation';
import { ReportsDashboardClient } from '@/components/professor/ReportsDashboardClient';
import {
  getVerifiedCookieClaims,
  hydrateSessionUserFromClaims,
} from '@/lib/auth';
import { computeStudentReports } from '@/lib/reports';
import { normalizeSubjectDisplayFields } from '@/lib/subjects';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';
import type { SessionRow, SubjectRow, UserRow } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function ProfessorReportsPage() {
  const claims = await getVerifiedCookieClaims();
  if (!claims) {
    redirect('/api/auth/logout');
  }

  const supabase = createServiceSupabaseClient();

  const [user, subjectsRes, sessionsRes, studentsRes, initialRows] =
    await Promise.all([
      hydrateSessionUserFromClaims(claims),
      supabase
        .from('subjects')
        .select('*')
        .order('name', { ascending: true })
        .returns<SubjectRow[]>(),
      supabase
        .from('sessions')
        .select('id, subject_id, title, session_date')
        .order('session_date', { ascending: true })
        .returns<
          Array<
            Pick<SessionRow, 'id' | 'subject_id' | 'title' | 'session_date'>
          >
        >(),
      supabase
        .from('users')
        .select(
          'id, account_number, first_name, paternal_surname, maternal_surname, group_code'
        )
        .eq('role', 'student')
        .order('paternal_surname', { ascending: true })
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
      computeStudentReports(supabase, {}),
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

  const allSubjects = (subjectsRes.data ?? []).map((s) =>
    normalizeSubjectDisplayFields(s)
  );

  const activeNavSubjects = allSubjects
    .filter((s) => s.is_active)
    .sort((a, b) => {
      if (a.semester !== b.semester) return a.semester - b.semester;
      return a.created_at.localeCompare(b.created_at);
    });

  return (
    <div className="min-h-screen bg-white text-black lg:h-screen lg:overflow-hidden">
      <ReportsDashboardClient
        user={user}
        allSubjects={activeNavSubjects}
        subjects={allSubjects}
        sessions={sessionsRes.data ?? []}
        students={studentsRes.data ?? []}
        initialRows={initialRows}
      />
    </div>
  );
}
