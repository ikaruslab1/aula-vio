import { redirect } from 'next/navigation';
import { AuthPortal } from '@/components/auth/AuthPortal';
import { getCurrentSessionUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const user = await getCurrentSessionUser();
  if (user) {
    redirect('/materias');
  }

  return <AuthPortal />;
}
