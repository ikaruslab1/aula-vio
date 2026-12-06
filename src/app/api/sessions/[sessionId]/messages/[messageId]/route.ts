import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  broadcastToSessionChannel,
  createServiceSupabaseClient,
} from '@/lib/supabase/server';
import type { SessionMessageRow } from '@/types/database';

interface RouteContext {
  params: Promise<{ sessionId: string; messageId: string }>;
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { sessionId, messageId } = await context.params;
  const supabase = createServiceSupabaseClient();

  const { data: existing } = await supabase
    .from('session_messages')
    .select('*')
    .eq('id', messageId)
    .eq('session_id', sessionId)
    .maybeSingle<SessionMessageRow>();

  if (!existing) {
    return NextResponse.json(
      { error: 'Mensaje no encontrado.' },
      { status: 404 }
    );
  }

  // Cada estudiante puede eliminar únicamente sus propios mensajes; el profesor puede moderar cualquiera
  if (auth.user.role !== 'professor' && existing.user_id !== auth.user.id) {
    return NextResponse.json(
      { error: 'Solo puedes eliminar tus propios mensajes.' },
      { status: 403 }
    );
  }

  const { data: updated, error } = await supabase
    .from('session_messages')
    .update({ is_deleted: true })
    .eq('id', messageId)
    .select('*')
    .single<SessionMessageRow>();

  if (error || !updated) {
    return NextResponse.json(
      { error: 'No se pudo eliminar el mensaje.' },
      { status: 500 }
    );
  }

  await broadcastToSessionChannel(sessionId, 'chat_event', {
    action: 'deleted',
    message: {
      ...updated,
      author_name: '',
      author_role: 'student',
      author_group: '',
    },
    server_now: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true, messageId });
}
