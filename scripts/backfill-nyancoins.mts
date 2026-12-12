import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  throw new Error(
    'Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno (.env.local).'
  );
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  const { data: submissions, error } = await supabase
    .from('quiz_submissions')
    .select('id')
    .order('submitted_at', { ascending: true })
    .returns<Array<{ id: string }>>();

  if (error) {
    throw new Error(`Error consultando entregas de quizzes: ${error.message}`);
  }

  const rows = submissions ?? [];
  let newlyAwardedCount = 0;
  let skippedCount = 0;
  let totalCoinsAwarded = 0;

  for (const row of rows) {
    const { data: awarded, error: rpcError } = await supabase.rpc(
      'nyancoin_award_submission',
      { p_submission_id: row.id }
    );

    if (rpcError) {
      throw new Error(
        `Error en nyancoin_award_submission(${row.id}): ${rpcError.message}`
      );
    }

    const coins = typeof awarded === 'number' && Number.isFinite(awarded) ? awarded : 0;
    if (coins > 0) {
      newlyAwardedCount += 1;
      totalCoinsAwarded += coins;
    } else {
      skippedCount += 1;
    }
  }

  console.log(
    JSON.stringify(
      {
        processed: rows.length,
        newly_awarded: newlyAwardedCount,
        skipped_or_zero: skippedCount,
        total_nyancoins_awarded: totalCoinsAwarded,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('BACKFILL ERROR:', err);
  process.exit(1);
});
