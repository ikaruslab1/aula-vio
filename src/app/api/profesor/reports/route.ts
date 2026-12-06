import { NextResponse, type NextRequest } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import {
  computeStudentReports,
  serializeReportsToCsvUtf8Bom,
} from '@/lib/reports';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { getMexicoDateISO } from '@/lib/timezone';

export async function GET(request: NextRequest) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  const { searchParams } = request.nextUrl;
  const subjectId = searchParams.get('subjectId') || 'ALL';
  const sessionId = searchParams.get('sessionId') || 'ALL';
  const studentId = searchParams.get('studentId') || 'ALL';
  const groupCode = searchParams.get('groupCode') || 'ALL';
  const search = searchParams.get('search') || '';
  const format = searchParams.get('format') || 'json';

  const supabase = createServiceSupabaseClient();

  try {
    const rows = await computeStudentReports(supabase, {
      subjectId,
      sessionId,
      studentId,
      groupCode,
      search,
    });

    if (format === 'csv') {
      const csvContent = serializeReportsToCsvUtf8Bom(rows);
      const dateStamp = getMexicoDateISO();
      const filename = `historial-calificaciones-unam-${dateStamp}.csv`;

      return new NextResponse(csvContent, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json({ rows });
  } catch (err) {
    console.error('[api/profesor/reports] Error:', err);
    return NextResponse.json(
      { error: 'Error al calcular el reporte acumulado.' },
      { status: 500 }
    );
  }
}
