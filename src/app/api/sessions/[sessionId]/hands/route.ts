import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  broadcastToSessionChannel,
  createServiceSupabaseClient,
} from '@/lib/supabase/server';
import {
  formatFullName,
  type HandRaiseRow,
  type HandRaiseWithStudent,
  type UserRow,
} from '@/types/database';

interface RouteContext {
  params: Promise<{ sessionId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { sessionId } = await context.params;

  try {
    const body = (await request.json()) as {
      action?: unknown;
      handRaiseId?: unknown;
    };

    const action = typeof body.action === 'string' ? body.action : '';
    const supabase = createServiceSupabaseClient();

    if (action === 'raise') {
      if (auth.user.role !== 'student') {
        return NextResponse.json(
          { error: 'Solo los estudiantes pueden levantar la mano.' },
          { status: 403 }
        );
      }

      // Si ya la tiene levantada, devolver el registro activo de manera idempotente
      const { data: alreadyRaised } = await supabase
        .from('hand_raises')
        .select('*')
        .eq('session_id', sessionId)
        .eq('student_id', auth.user.id)
        .eq('status', 'raised')
        .maybeSingle<HandRaiseRow>();

      if (alreadyRaised) {
        const enrichedExisting: HandRaiseWithStudent = {
          ...alreadyRaised,
          student_name: formatFullName(auth.user),
          account_number: auth.user.account_number,
          group_code: auth.user.group_code,
        };
        return NextResponse.json({ hand_raise: enrichedExisting });
      }

      const { data: created, error } = await supabase
        .from('hand_raises')
        .insert({
          session_id: sessionId,
          student_id: auth.user.id,
          status: 'raised',
        })
        .select('*')
        .single<HandRaiseRow>();

      if (error || !created) {
        console.error('[api/sessions/hands/raise] Error:', error);
        return NextResponse.json(
          { error: 'No se pudo levantar la mano.' },
          { status: 500 }
        );
      }

      const enriched: HandRaiseWithStudent = {
        ...created,
        student_name: formatFullName(auth.user),
        account_number: auth.user.account_number,
        group_code: auth.user.group_code,
      };

      await broadcastToSessionChannel(sessionId, 'hand_event', {
        action: 'raised',
        hand_raise: enriched,
        server_now: new Date().toISOString(),
      });

      return NextResponse.json({ hand_raise: enriched }, { status: 201 });
    }

    if (action === 'cancel') {
      if (auth.user.role !== 'student') {
        return NextResponse.json(
          { error: 'Acción exclusiva para el estudiante.' },
          { status: 403 }
        );
      }

      const { data: cancelled } = await supabase
        .from('hand_raises')
        .update({
          status: 'cancelled',
          resolved_at: new Date().toISOString(),
        })
        .eq('session_id', sessionId)
        .eq('student_id', auth.user.id)
        .eq('status', 'raised')
        .select('*')
        .maybeSingle<HandRaiseRow>();

      if (cancelled) {
        const enriched: HandRaiseWithStudent = {
          ...cancelled,
          student_name: formatFullName(auth.user),
          account_number: auth.user.account_number,
          group_code: auth.user.group_code,
        };
        await broadcastToSessionChannel(sessionId, 'hand_event', {
          action: 'cancelled',
          hand_raise: enriched,
          server_now: new Date().toISOString(),
        });
      }

      return NextResponse.json({ ok: true });
    }

    if (action === 'resolve') {
      if (auth.user.role !== 'professor') {
        return NextResponse.json(
          { error: 'Solo el profesor puede marcar una mano como atendida.' },
          { status: 403 }
        );
      }

      const handRaiseId =
        typeof body.handRaiseId === 'string' ? body.handRaiseId : '';
      if (!handRaiseId) {
        return NextResponse.json(
          { error: 'Falta el ID de la participación.' },
          { status: 400 }
        );
      }

      const { data: resolved, error } = await supabase
        .from('hand_raises')
        .update({
          status: 'resolved',
          resolved_at: new Date().toISOString(),
        })
        .eq('id', handRaiseId)
        .eq('session_id', sessionId)
        .select('*')
        .maybeSingle<HandRaiseRow>();

      if (error || !resolved) {
        return NextResponse.json(
          { error: 'No se pudo actualizar la cola de manos.' },
          { status: 404 }
        );
      }

      const { data: st } = await supabase
        .from('users')
        .select(
          'id, account_number, first_name, paternal_surname, maternal_surname, group_code'
        )
        .eq('id', resolved.student_id)
        .maybeSingle<
          Pick<
            UserRow,
            | 'id'
            | 'account_number'
            | 'first_name'
            | 'paternal_surname'
            | 'maternal_surname'
            | 'group_code'
          >
        >();

      const enriched: HandRaiseWithStudent = {
        ...resolved,
        student_name: st ? formatFullName(st) : 'Estudiante',
        account_number: st?.account_number ?? '',
        group_code: st?.group_code ?? '',
      };

      await broadcastToSessionChannel(sessionId, 'hand_event', {
        action: 'resolved',
        hand_raise: enriched,
        server_now: new Date().toISOString(),
      });

      return NextResponse.json({ ok: true, hand_raise: enriched });
    }

    return NextResponse.json(
      { error: 'Acción desconocida en cola de manos.' },
      { status: 400 }
    );
  } catch {
    return NextResponse.json(
      { error: 'Solicitud inválida en cola de manos.' },
      { status: 400 }
    );
  }
}
