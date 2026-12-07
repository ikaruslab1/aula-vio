import { redirect } from 'next/navigation';
import {
  SubjectsBoardClient,
  type SubjectWithMeta,
} from '@/components/subjects/SubjectsBoardClient';
import { getCurrentSessionUser } from '@/lib/auth';
import { normalizeSubjectDisplayFields } from '@/lib/subjects';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { getMexicoWeekdayName } from '@/lib/timezone';
import type { SubjectRow } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function MateriasPage() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect('/api/auth/logout');
  }

  const supabase = createServiceSupabaseClient();

  const { data: subjectsData } = await supabase
    .from('subjects')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .returns<SubjectRow[]>();

  const subjects = (subjectsData ?? []).map((subj) =>
    normalizeSubjectDisplayFields(subj)
  );

  // Consultar conteo de sesiones y cuáles están en vivo
  let sessionRows: Array<{ subject_id: string; is_live: boolean }> = [];
  if (subjects.length > 0) {
    const subjectIds = subjects.map((s) => s.id);
    const { data: sData } = await supabase
      .from('sessions')
      .select('subject_id, is_live')
      .in('subject_id', subjectIds)
      .returns<Array<{ subject_id: string; is_live: boolean }>>();
    sessionRows = sData ?? [];
  }

  const subjectsWithMeta: SubjectWithMeta[] = subjects
    .map((subj) => {
      const related = sessionRows.filter((r) => r.subject_id === subj.id);
      return {
        ...subj,
        sessions_count: related.length,
        has_live_session: related.some((r) => r.is_live),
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
