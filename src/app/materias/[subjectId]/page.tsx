import { notFound, redirect } from 'next/navigation';
import {
  SubjectSessionsClient,
  type SessionCardItem,
} from '@/components/sessions/SubjectSessionsClient';
import {
  getVerifiedCookieClaims,
  hydrateSessionUserFromClaims,
} from '@/lib/auth';
import {
  normalizeSessionBackgroundUrl,
  normalizeSubjectDisplayFields,
} from '@/lib/subjects';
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

interface SessionWithResourcesRow extends SessionRow {
  session_resources?: SessionResourceRow[] | null;
}

export default async function SubjectDetailPage({ params }: PageProps) {
  const [claims, { subjectId }] = await Promise.all([
    getVerifiedCookieClaims(),
    params,
  ]);

  if (!claims) {
    redirect('/api/auth/logout');
  }

  const supabase = createServiceSupabaseClient();

  // 1 solo viaje paralelo a BD: usuario + todas las materias activas + sesiones con recursos + conteo de quizzes
  const [user, allSubjectsRes, sessionsRes, quizzesRes] = await Promise.all([
    hydrateSessionUserFromClaims(claims),
    supabase
      .from('subjects')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .returns<SubjectRow[]>(),
    supabase
      .from('sessions')
      .select('*, session_resources(*)')
      .eq('subject_id', subjectId)
      .order('session_date', { ascending: true })
      .order('start_time', { ascending: true })
      .returns<SessionWithResourcesRow[]>(),
    supabase
      .from('quizzes')
      .select('session_id')
      .returns<Array<{ session_id: string }>>(),
  ]);

  if (!user) {
    redirect('/api/auth/logout');
  }

  const activeSubjects = (allSubjectsRes.data ?? [])
    .map((s) => normalizeSubjectDisplayFields(s))
    .sort((a, b) => {
      if (a.semester !== b.semester) return a.semester - b.semester;
      return a.created_at.localeCompare(b.created_at);
    });

  let subject = activeSubjects.find((s) => s.id === subjectId) ?? null;

  // Solo si el profesor accede a una materia inactiva, consultarla individualmente
  if (!subject && user.role === 'professor') {
    const { data: inactiveSubj } = await supabase
      .from('subjects')
      .select('*')
      .eq('id', subjectId)
      .maybeSingle<SubjectRow>();

    if (inactiveSubj) {
      subject = normalizeSubjectDisplayFields(inactiveSubj);
      activeSubjects.push(subject);
    }
  }

  if (!subject) {
    notFound();
  }

  const quizCountsBySession = new Map<string, number>();
  for (const q of quizzesRes.data ?? []) {
    quizCountsBySession.set(
      q.session_id,
      (quizCountsBySession.get(q.session_id) ?? 0) + 1
    );
  }

  const initialSessions: SessionCardItem[] = (sessionsRes.data ?? []).map(
    (rawSess, idx) => {
      const { session_resources, ...sessOnly } = rawSess;
      const normalized = normalizeSessionBackgroundUrl(sessOnly, idx);
      const sortedResources = [...(session_resources ?? [])].sort(
        (a, b) => a.sort_order - b.sort_order
      );
      return {
        ...normalized,
        resources: sortedResources,
        quizzes_count: quizCountsBySession.get(normalized.id) ?? 0,
      };
    }
  );

  return (
    <div className="min-h-screen bg-white text-black lg:h-screen lg:overflow-hidden">
      <SubjectSessionsClient
        user={user}
        subject={subject}
        allSubjects={activeSubjects}
        initialSessions={initialSessions}
      />
    </div>
  );
}
