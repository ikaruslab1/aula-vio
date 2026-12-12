import { notFound, redirect } from 'next/navigation';
import { AppTopbar } from '@/components/layout/AppTopbar';
import { QuizVisualEditorClient } from '@/components/quizzes/QuizVisualEditorClient';
import {
  getVerifiedCookieClaims,
  hydrateSessionUserFromClaims,
} from '@/lib/auth';
import { fetchFullQuizzesForSession } from '@/lib/quiz-queries';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';
import type { SessionRow, SubjectRow } from '@/types/database';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

interface SessionWithEmbeddedSubject extends SessionRow {
  subjects?: SubjectRow | SubjectRow[] | null;
}

export default async function ProfessorSessionQuizzesPage({
  params,
}: PageProps) {
  const [claims, { sessionId }] = await Promise.all([
    getVerifiedCookieClaims(),
    params,
  ]);

  if (!claims) {
    redirect('/api/auth/logout');
  }
  if (
    claims.role !== 'professor' ||
    claims.accountNumber !== PROFESSOR_ACCOUNT_NUMBER
  ) {
    redirect('/materias');
  }

  const supabase = createServiceSupabaseClient();

  // 1 solo viaje paralelo a BD: usuario + sesión con materia embebida + quizzes completos
  const [user, sessionRes, initialQuizzes] = await Promise.all([
    hydrateSessionUserFromClaims(claims),
    supabase
      .from('sessions')
      .select('*, subjects(*)')
      .eq('id', sessionId)
      .maybeSingle<SessionWithEmbeddedSubject>(),
    fetchFullQuizzesForSession(supabase, sessionId),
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

  const rawSession = sessionRes.data;
  if (!rawSession) {
    notFound();
  }

  const { subjects: embeddedSubject, ...session } = rawSession;
  const subject = Array.isArray(embeddedSubject)
    ? embeddedSubject[0]
    : embeddedSubject;

  if (!subject) {
    notFound();
  }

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
