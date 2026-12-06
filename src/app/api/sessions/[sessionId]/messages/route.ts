import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  broadcastToSessionChannel,
  createServiceSupabaseClient,
} from '@/lib/supabase/server';
import {
  formatFullName,
  type SessionMessageRow,
  type SessionMessageWithAuthor,
} from '@/types/database';

interface RouteContext {
  params: Promise<{ sessionId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { sessionId } = await context.params;

  try {
    const body = (await request.json()) as { content?: unknown };
    const content =
      typeof body.content === 'string' ? body.content.trim() : '';

    if (!content) {
      return NextResponse.json(
        { error: 'Escribe una pregunta o comentario antes de enviar.' },
        { status: 400 }
      );
    }

    if (content.length > 600) {
      return NextResponse.json(
        { error: 'El mensaje no puede superar los 600 caracteres.' },
        { status: 400 }
      );
    }

    const supabase = createServiceSupabaseClient();

    const { data: inserted, error } = await supabase
      .from('session_messages')
      .insert({
        session_id: sessionId,
        user_id: auth.user.id,
        content,
        is_deleted: false,
      })
      .select('*')
      .single<SessionMessageRow>();

    if (error || !inserted) {
      console.error('[api/sessions/messages/POST] Error:', error);
      return NextResponse.json(
        { error: 'No se pudo enviar el mensaje.' },
        { status: 500 }
      );
    }

    const enriched: SessionMessageWithAuthor = {
      ...inserted,
      author_name:
        auth.user.role === 'professor'
          ? 'Profesor'
          : formatFullName(auth.user),
      author_role: auth.user.role,
      author_group: auth.user.group_code,
    };

    await broadcastToSessionChannel(sessionId, 'chat_event', {
      action: 'created',
      message: enriched,
      server_now: new Date().toISOString(),
    });

    return NextResponse.json({ message: enriched }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Solicitud inválida al enviar mensaje.' },
      { status: 400 }
    );
  }
}
