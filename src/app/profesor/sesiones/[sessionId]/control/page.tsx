import { notFound, redirect } from 'next/navigation';
import { RemoteControlClient } from '@/components/classroom/RemoteControlClient';
import { getVerifiedCookieClaims } from '@/lib/auth';
import { loadLiveSessionPageBootstrap } from '@/lib/session-live';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

export default async function ProfessorRemoteControlPage({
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

  const bootstrap = await loadLiveSessionPageBootstrap({ sessionId, claims });
  if (bootstrap.status === 'unauthorized') {
    redirect('/api/auth/logout');
  }
  if (bootstrap.status === 'not_found') {
    notFound();
  }
  if (
    bootstrap.user.role !== 'professor' ||
    bootstrap.user.account_number !== PROFESSOR_ACCOUNT_NUMBER
  ) {
    redirect('/materias');
  }

  return (
    <RemoteControlClient
      user={bootstrap.user}
      subject={bootstrap.subject}
      initialSnapshot={bootstrap.initialSnapshot}
    />
  );
}
