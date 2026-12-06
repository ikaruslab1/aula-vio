import { notFound, redirect } from 'next/navigation';
import { AppTopbar } from '@/components/layout/AppTopbar';
import {
  SubjectSessionsClient,
  type SessionCardItem,
} from '@/components/sessions/SubjectSessionsClient';
import { getCurrentSessionUser } from '@/lib/auth';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import type {
  SessionResourceRow,
  SessionRow,
  SubjectRow,
} from '@/types/database';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ subjectId: string }>;
}

export default async function SubjectDetailPage({ params }: PageProps) {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect('/api/auth/logout');
  }

  const { subjectId } = await params;
  const supabase = createServiceSupabaseClient();

  const { data: subject } = await supabase
    .from('subjects')
    .select('*')
    .eq('id', subjectId)
    .maybeSingle<SubjectRow>();

  if (!subject || (!subject.is_active && user.role !== 'professor')) {
    notFound();
  }

  const { data: sessionRows } = await supabase
    .from('sessions')
    .select('*')
    .eq('subject_id', subjectId)
    .order('session_date', { ascending: true })
    .order('start_time', { ascending: true })
    .returns<SessionRow[]>();

  const sessions = sessionRows ?? [];
  const sessionIds = sessions.map((s) => s.id);

  let resources: SessionResourceRow[] = [];
  let quizCountsBySession = new Map<string, number>();

  if (sessionIds.length > 0) {
    const [resQuery, quizQuery] = await Promise.all([
      supabase
        .from('session_resources')
        .select('*')
        .in('session_id', sessionIds)
        .order('sort_order', { ascending: true })
        .returns<SessionResourceRow[]>(),
      supabase
        .from('quizzes')
        .select('session_id')
        .in('session_id', sessionIds)
        .returns<Array<{ session_id: string }>>(),
    ]);

    resources = resQuery.data ?? [];
    quizCountsBySession = new Map<string, number>();
    for (const q of quizQuery.data ?? []) {
      quizCountsBySession.set(
        q.session_id,
        (quizCountsBySession.get(q.session_id) ?? 0) + 1
      );
    }
  }

  const initialSessions: SessionCardItem[] = sessions.map((sess) => ({
    ...sess,
    resources: resources.filter((r) => r.session_id === sess.id),
    quizzes_count: quizCountsBySession.get(sess.id) ?? 0,
  }));

  return (
    <div className="min-h-screen bg-[#090A0F]">
      <AppTopbar user={user} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <SubjectSessionsClient
          user={user}
          subject={subject}
          initialSessions={initialSessions}
        />
      </main>
    </div>
  );
}
