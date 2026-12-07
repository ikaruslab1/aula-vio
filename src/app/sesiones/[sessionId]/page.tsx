import { notFound, redirect } from 'next/navigation';
import { StudentPresentationClient } from '@/components/classroom/StudentPresentationClient';
import { getVerifiedCookieClaims } from '@/lib/auth';
import { loadLiveSessionPageBootstrap } from '@/lib/session-live';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

export default async function StudentSessionPresentationPage({
  params,
}: PageProps) {
  const [claims, { sessionId }] = await Promise.all([
    getVerifiedCookieClaims(),
    params,
  ]);

  if (!claims) {
    redirect('/api/auth/logout');
  }

  const bootstrap = await loadLiveSessionPageBootstrap({ sessionId, claims });
  if (bootstrap.status === 'unauthorized') {
    redirect('/api/auth/logout');
  }
  if (bootstrap.status === 'not_found') {
    notFound();
  }

  return (
    <StudentPresentationClient
      user={bootstrap.user}
      subject={bootstrap.subject}
      initialSnapshot={bootstrap.initialSnapshot}
    />
  );
}
