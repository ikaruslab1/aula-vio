import { notFound, redirect } from 'next/navigation';
import { RemoteControlClient } from '@/components/classroom/RemoteControlClient';
import { getCurrentSessionUser } from '@/lib/auth';
import { buildLiveSessionSnapshot } from '@/lib/session-live';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';
import type { SessionRow, SubjectRow } from '@/types/database';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

export default async function ProfessorRemoteControlPage({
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

  const initialSnapshot = await buildLiveSessionSnapshot({
    supabase,
    session,
    user,
  });

  return (
    <RemoteControlClient
      user={user}
      subject={subject}
      initialSnapshot={initialSnapshot}
    />
  );
}
