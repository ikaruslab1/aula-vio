import { redirect } from 'next/navigation';
import {
  SubjectsBoardClient,
  type SubjectWithMeta,
} from '@/components/subjects/SubjectsBoardClient';
import {
  getVerifiedCookieClaims,
  hydrateSessionUserFromClaims,
} from '@/lib/auth';
import { normalizeSubjectDisplayFields } from '@/lib/subjects';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { getMexicoWeekdayName } from '@/lib/timezone';
import type { SubjectRow } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function MateriasPage() {
  const claims = await getVerifiedCookieClaims();
  if (!claims) {
    redirect('/api/auth/logout');
  }

  const supabase = createServiceSupabaseClient();

  // Ejecutar usuario, materias activas y conteo/estado de sesiones en 1 solo viaje paralelo
  const [user, subjectsRes, sessionsRes] = await Promise.all([
    hydrateSessionUserFromClaims(claims),
    supabase
      .from('subjects')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .returns<SubjectRow[]>(),
    supabase
      .from('sessions')
      .select('subject_id, is_live')
      .returns<Array<{ subject_id: string; is_live: boolean }>>(),
  ]);

  if (!user) {
    redirect('/api/auth/logout');
  }

  const subjects = (subjectsRes.data ?? []).map((subj) =>
    normalizeSubjectDisplayFields(subj)
  );

  // Agrupar sesiones por materia en O(n)
  const sessionStatsBySubject = new Map<
    string,
    { count: number; hasLive: boolean }
  >();
  for (const row of sessionsRes.data ?? []) {
    const prev = sessionStatsBySubject.get(row.subject_id);
    if (prev) {
      prev.count += 1;
      if (row.is_live) prev.hasLive = true;
    } else {
      sessionStatsBySubject.set(row.subject_id, {
        count: 1,
        hasLive: row.is_live,
      });
    }
  }

  const subjectsWithMeta: SubjectWithMeta[] = subjects
    .map((subj) => {
      const stats = sessionStatsBySubject.get(subj.id);
      return {
        ...subj,
        sessions_count: stats?.count ?? 0,
        has_live_session: stats?.hasLive ?? false,
      };
    })
    .sort((a, b) => {
      if (a.semester !== b.semester) return a.semester - b.semester;
      return a.created_at.localeCompare(b.created_at);
    });

  const todayWeekday = getMexicoWeekdayName();

  return (
    <div className="min-h-screen bg-white text-black lg:h-screen lg:overflow-hidden">
      <SubjectsBoardClient
        user={user}
        initialSubjects={subjectsWithMeta}
        todayWeekday={todayWeekday}
      />
    </div>
  );
}
