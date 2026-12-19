-- Avantage maison 60 % sur les quatre jeux de la boutique (RTP visé 40 %), à la demande de l'exploitant (18 décembre 2026).
-- Avant : roulette 94,74 %, Keno 45 %, Lucky Six 85,87 %, Lucky X 90 %. Seules les cotes changent : les tirages restent
-- aléatoires, équiprobables et vérifiables, et les cotes en vigueur sont celles affichées à l'écran TV et sur le ticket.
--   - Roulette : cote = 40 % × 38 / cases couvertes (numéro plein 15,2). Chances simples (rouge, noir, pair…) : 1,1 au lieu
--     de 0,84, pour qu'une mise gagnante rende toujours plus que la mise (RTP 52,11 % sur ces mises).
--   - Keno : même structure, RTP de 39,9 à 40,2 % par ligne.
--   - Lucky Six : mêmes 30 paliers, de 4 500 (boule 6) à 1 (boule 35), RTP 39,98 %.
--   - Lucky X : mêmes rangs payés, RTP de 39,8 à 40 % pour 1 à 10 numéros.
-- Les tickets déjà vendus sont réglés avec les cotes de leur vente. Nouvelle version des paramètres (table append-only) :
-- on reprend la version courante et on remplace « paytables ».
INSERT INTO shop_settings (point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
                           max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, created_by,
                           timings, max_number_stake_cents, max_round_payout_cents)
SELECT point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
       max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled,
       '{"keno":{"1":{"1":1.6},"2":{"1":0.43,"2":3.93},"3":{"2":1.29,"3":15.9},"4":{"2":0.6,"3":2.93,"4":47.4},"5":{"2":0.26,"3":1.42,"4":7.32,"5":190},"6":{"3":0.87,"4":3.42,"5":34.2,"6":650},"7":{"3":0.47,"4":1.94,"5":9.91,"6":96.9,"7":2430},"8":{"3":0.22,"4":0.96,"5":4.8,"6":38.4,"7":480,"8":4370},"9":{"3":0.22,"4":0.69,"5":2.33,"6":14.3,"7":117,"8":1170,"9":4320},"10":{"0":0.48,"4":0.48,"5":1.43,"6":6.91,"7":47.5,"8":475,"9":2330,"10":4320}},"luckysix":[4500,3500,2300,1100,450,230,140,90,70,45,35,27,18,14,12,9,8,7,6,5,5,4,4,3,3,2,2,1,1,1],"luckyx":{"ladders":{"1":[5,4,3,2,2,1,1,1,1],"2":[45,17,7,6,6,5,5,4,4,3,3,3,2,2,1,1,1],"3":[85,45,35,30,22,17,13,9,7,6,6,5,5,4,4,3,3,3,2,2,1,1,1],"4":[450,85,35,26,22,17,13,11,9,8,8,8,7,6,6,6,5,5,4,4,3,3,3,2,2,1,1,1],"5":[2200,450,220,170,130,85,45,40,30,22,19,17,15,13,9,6,6,6,5,5,4,4,3,3,3,2,2,1,1,1],"6":[4000,2100,1100,650,400,300,210,110,85,40,40,35,30,26,21,17,13,11,6,6,6,4,4,3,3,3,2,2,1,1,1],"7":[8500,4500,2200,1100,850,450,300,220,170,130,85,45,40,35,30,26,22,20,17,15,11,9,7,5,4,4,3,2,1,1],"8":[13000,4500,2200,1800,1300,900,450,400,350,300,270,220,45,40,35,30,27,22,20,18,16,13,11,9,7,4,4,4,1],"9":[22000,9000,4500,2200,1300,900,450,400,350,300,270,180,130,110,90,65,45,40,35,30,27,22,18,13,9,4,4,2],"10":[45000,22000,18000,9000,4500,2200,1400,1100,700,450,270,220,180,140,110,90,70,45,40,35,30,27,22,18,14,9,4]}},"roulette":{"targetRtp":40,"odds":{"n":15.2,"sp":7.6,"st":5.07,"co":3.8,"six":2.53,"col":1.27,"doz":1.27,"red":1.1,"black":1.1,"even":1.1,"odd":1.1,"low":1.1,"high":1.1,"basket":3.04}}}'::jsonb,
       created_by, timings, max_number_stake_cents, max_round_payout_cents
FROM shop_settings ORDER BY version DESC LIMIT 1;
