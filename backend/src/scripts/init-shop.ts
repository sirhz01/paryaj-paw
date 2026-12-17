/**
 * Première mise en service sur une base neuve : réglages de la boutique et compte du propriétaire.
 * Refuse une base qui contient déjà un compte, un ticket ou un tour. Les réglages sont datés de la veille pour que les
 * durées des tours valent dès aujourd'hui (une version normale s'applique le lendemain) : aucun tour n'existe encore.
 * Usage : DATABASE_URL=… OWNER_EMAIL=… OWNER_PASSWORD=… node dist/scripts/init-shop.js réglages.json
 */
import { readFileSync } from 'node:fs';
import { createStaff } from '../admin/staff';
import { PgDatabase } from '../database/db';
import { migrate } from '../database/migrate';
import { dayKeyOf, dayStartMs } from '../shop/clock';
import { Timings, rouletteOddsForRtp, validateTimings } from '../shop/games';

interface ShopInit {
  pointOfSale: string;
  issuer: string;
  terminals: string[];
  stakesCents: number[];
  minStakeCents: number;
  maxStakeCents: number;
  maxTicketCents: number;
  rouletteTargetRtp: number;
  timings: Timings;
}

async function main() {
  const { DATABASE_URL, OWNER_EMAIL, OWNER_PASSWORD } = process.env;
  const file = process.argv[2];
  if (!DATABASE_URL || !OWNER_EMAIL || !OWNER_PASSWORD || !file) throw new Error('DATABASE_URL, OWNER_EMAIL, OWNER_PASSWORD et le fichier de réglages sont requis');
  if (OWNER_PASSWORD.length < 12) throw new Error('OWNER_PASSWORD : 12 caractères au moins');
  const s = JSON.parse(readFileSync(file, 'utf8')) as ShopInit;
  const errors = validateTimings(s.timings);
  if (errors.length) throw new Error(errors.join(' ; '));

  const db = new PgDatabase(DATABASE_URL);
  try {
    console.log(`Migrations appliquées : ${(await migrate(db)).length}`);
    await db.transaction(async (tx) => {
      const { rows } = await tx.query<{ used: boolean }>(
        'SELECT EXISTS (SELECT 1 FROM staff) OR EXISTS (SELECT 1 FROM shop_tickets) OR EXISTS (SELECT 1 FROM shop_rounds) AS used',
      );
      if (rows[0].used) throw new Error('Base déjà en service : rien n’a été modifié');
      await tx.query(
        `INSERT INTO shop_settings (point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents, max_ticket_cents,
                                    max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, timings,
                                    max_number_stake_cents, max_round_payout_cents, created_at)
         SELECT $1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, max_payout_cents, approval_threshold_cents, top_line_enabled,
                jsonb_set(paytables, '{roulette}', $8::jsonb), $9::jsonb, max_number_stake_cents, max_round_payout_cents,
                to_timestamp($10::double precision / 1000)
           FROM shop_settings ORDER BY version DESC LIMIT 1`,
        [
          s.pointOfSale, s.issuer, JSON.stringify(s.terminals), JSON.stringify(s.stakesCents), s.minStakeCents, s.maxStakeCents, s.maxTicketCents,
          JSON.stringify({ targetRtp: s.rouletteTargetRtp, odds: rouletteOddsForRtp(s.rouletteTargetRtp) }), JSON.stringify(s.timings),
          dayStartMs(dayKeyOf(Date.now())) - 60_000,
        ],
      );
      const { id } = await createStaff(tx, { email: OWNER_EMAIL, role: 'super_admin', password: OWNER_PASSWORD });
      console.log(`Compte propriétaire créé : ${OWNER_EMAIL} (n° ${id})`);
    });
  } finally {
    await db.close();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
