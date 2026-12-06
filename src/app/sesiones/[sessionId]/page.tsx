import { notFound, redirect } from 'next/navigation';
import { StudentPresentationClient } from '@/components/classroom/StudentPresentationClient';
import { getCurrentSessionUser } from '@/lib/auth';
import { buildLiveSessionSnapshot } from '@/lib/session-live';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import type { SessionRow, SubjectRow } from '@/types/database';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

export default async function StudentSessionPresentationPage({
  params,
}: PageProps) {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect('/api/auth/logout');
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

  if (!subject || (!subject.is_active && user.role !== 'professor')) {
    notFound();
  }

  const initialSnapshot = await buildLiveSessionSnapshot({
    supabase,
    session,
    user,
  });

  return (
    <StudentPresentationClient
      user={user}
      subject={subject}
      initialSnapshot={initialSnapshot}
    />
  );
}
