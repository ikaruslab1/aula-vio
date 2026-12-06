import { redirect } from 'next/navigation';
import { AppTopbar } from '@/components/layout/AppTopbar';
import { StudentsManagerClient } from '@/components/professor/StudentsManagerClient';
import { getCurrentSessionUser } from '@/lib/auth';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';
import type { UserRow } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function ProfessorStudentsPage() {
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
  const { data: students } = await supabase
    .from('users')
    .select(
      'id, account_number, first_name, paternal_surname, maternal_surname, group_code, role, created_at, updated_at'
    )
    .eq('role', 'student')
    .order('paternal_surname', { ascending: true })
    .order('maternal_surname', { ascending: true })
    .order('first_name', { ascending: true })
    .returns<UserRow[]>();

  return (
    <div className="min-h-screen bg-[#090A0F]">
      <AppTopbar user={user} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <StudentsManagerClient initialStudents={students ?? []} />
      </main>
    </div>
  );
}
