import { redirect } from 'next/navigation';
import { AppTopbar } from '@/components/layout/AppTopbar';
import { ReportsDashboardClient } from '@/components/professor/ReportsDashboardClient';
import { getCurrentSessionUser } from '@/lib/auth';
import { computeStudentReports } from '@/lib/reports';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';
import type { SessionRow, SubjectRow, UserRow } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function ProfessorReportsPage() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect('/api/auth/logout');
  }
  if (
    user.role !== 'professor' ||
    user.account_number !== PROFESSOR_ACCOUNT_NUMBER
  ) {
    redirect('/materias');
  }

  const supabase = createServiceSupabaseClient();

  const [subjectsRes, sessionsRes, studentsRes, initialRows] = await Promise.all(
    [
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
    ]
  );

  return (
    <div className="min-h-screen bg-[#090A0F]">
      <AppTopbar user={user} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <ReportsDashboardClient
          subjects={subjectsRes.data ?? []}
          sessions={sessionsRes.data ?? []}
          students={studentsRes.data ?? []}
          initialRows={initialRows}
        />
      </main>
    </div>
  );
}
