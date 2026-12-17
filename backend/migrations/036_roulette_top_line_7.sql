-- Roulette : top line (0, 00, 1, 2, 3) payé 7 fois la mise (6 contre 1), comme sur les tables des casinos et l'écran de
-- référence de l'exploitant (« B1 WAGER X 7,00 »). Les autres cotes restent internationales (numéro plein 36…). Avant : 7,2.
-- Seulement si la roulette est réglée sur les cotes internationales (RTP visé 94,74 %) ; un autre RTP visé n'est pas touché.
-- S'applique aux nouveaux tickets ; un ticket déjà vendu garde sa cote.
INSERT INTO shop_settings (point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
                           max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, created_by,
                           timings, max_number_stake_cents, max_round_payout_cents)
SELECT point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
       max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled,
       jsonb_set(paytables, '{roulette,odds,basket}', '7'::jsonb), created_by,
       timings, max_number_stake_cents, max_round_payout_cents
FROM (SELECT * FROM shop_settings ORDER BY version DESC LIMIT 1) cur
WHERE (cur.paytables->'roulette'->>'targetRtp')::numeric = 94.74
  AND (cur.paytables->'roulette'->'odds'->>'basket')::numeric <> 7;
