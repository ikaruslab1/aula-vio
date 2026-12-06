import { notFound, redirect } from 'next/navigation';
import { AppTopbar } from '@/components/layout/AppTopbar';
import { QuizVisualEditorClient } from '@/components/quizzes/QuizVisualEditorClient';
import { getCurrentSessionUser } from '@/lib/auth';
import { fetchFullQuizzesForSession } from '@/lib/quiz-queries';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';
import type { SessionRow, SubjectRow } from '@/types/database';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

export default async function ProfessorSessionQuizzesPage({
  params,
}: PageProps) {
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

  const { sessionId } = await params;
  const supabase = createServiceSupabaseClient();

  const { data: session } = await supabase
    .from('sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle<SessionRow>();

  if (!session) {
    notFound();
  }

  const { data: subject } = await supabase
    .from('subjects')
    .select('*')
    .eq('id', session.subject_id)
    .maybeSingle<SubjectRow>();

  if (!subject) {
    notFound();
  }

  const initialQuizzes = await fetchFullQuizzesForSession(supabase, session.id);

  return (
    <div className="min-h-screen bg-[#090A0F]">
      <AppTopbar user={user} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <QuizVisualEditorClient
          subject={subject}
          session={session}
          initialQuizzes={initialQuizzes}
        />
      </main>
    </div>
  );
}
