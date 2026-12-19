-- Avantage maison 90 % sur les quatre jeux de la boutique (RTP visé 10 %), sur ordre de l'exploitant (19 décembre 2026) :
-- « 10 % de chances de gagner, 90 % de chances de perdre ». Avec un retour de 10 %, la probabilité de récupérer au moins sa
-- mise est de 10 % au plus. Seules les cotes changent : les tirages restent aléatoires, équiprobables et vérifiables, et les
-- cotes en vigueur sont celles affichées à l'écran TV et sur le ticket.
--   - Roulette : cote = 10 % × 38 / cases couvertes (numéro plein 3,8), 1,1 au moins. Les mises de 4 numéros et plus sont
--     donc à 1,1 : RTP carré 11,58 %, top line 14,47 %, six lignes 17,37 %, colonne et douzaine 34,74 %, chances simples 52,11 %.
--   - Keno : seuls les meilleurs résultats paient, toujours plus que la mise ; RTP ≈ 10 % (1 numéro : 1,1, soit 27,5 %).
--   - Lucky Six : de 1 100 (boule 6) à 1 (boule 31), rien ensuite ; RTP 10 %.
--   - Lucky X : RTP ≈ 10 % pour 1 à 10 numéros, moins de rangs payés.
-- Les tickets déjà vendus sont réglés avec les cotes de leur vente. Nouvelle version des paramètres (table append-only) :
-- on reprend la version courante et on remplace « paytables ».
INSERT INTO shop_settings (point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
                           max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, created_by,
                           timings, max_number_stake_cents, max_round_payout_cents)
SELECT point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
       max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled,
       '{"keno":{"1":{"1":1.1},"2":{"2":1.6},"3":{"3":7.2},"4":{"3":1.6,"4":9.9},"5":{"4":4,"5":80},"6":{"4":1.5,"5":10,"6":200},"7":{"5":1.5,"6":65,"7":1600},"8":{"5":1.8,"6":14,"7":170,"8":1500},"9":{"5":1.5,"6":3.9,"7":30,"8":300,"9":1200},"10":{"6":1.6,"7":25,"8":250,"9":1200,"10":2200}},"luckysix":[1100,900,600,280,110,60,35,22,18,12,9,7,5,4,3,3,3,2,2,2,2,1,1,1,1,1,0,0,0,0],"luckyx":{"ladders":{"1":[2,1,1,1],"2":[11,4,3,2,2,1,1,1,1,1,1,1,1],"3":[21,11,9,8,6,4,4,3,2,2,2,1,1,1,1,1,1,1,1],"4":[110,21,9,6,6,5,4,3,3,3,3,2,2,2,2,2,1,1,1,1,1,1,1,1],"5":[550,110,55,40,30,21,11,10,9,6,5,4,4,4,3,2,2,2,2,1,1,1,1,1,1,1],"6":[1000,500,280,160,100,75,50,28,21,10,10,9,8,6,5,5,3,3,2,2,2,2,1,1,1,1,1],"7":[2100,1100,550,280,210,110,75,55,40,30,21,11,11,9,8,6,6,5,4,4,3,2,2,2,2,1,1],"8":[3500,1200,600,500,350,240,120,110,95,80,75,60,13,11,9,8,8,6,5,5,4,3,3,2,2,1,1,1],"9":[5500,2200,1100,550,300,220,110,100,90,75,70,45,30,28,22,16,11,10,9,9,7,6,4,3,2,2,1],"10":[11000,5500,4500,2200,1100,550,350,270,170,110,65,55,45,35,27,22,17,11,10,10,7,7,5,4,3,3,1]}},"roulette":{"targetRtp":10,"odds":{"n":3.8,"sp":1.9,"st":1.27,"co":1.1,"six":1.1,"col":1.1,"doz":1.1,"red":1.1,"black":1.1,"even":1.1,"odd":1.1,"low":1.1,"high":1.1,"basket":1.1}}}'::jsonb,
       created_by, timings, max_number_stake_cents, max_round_payout_cents
FROM shop_settings ORDER BY version DESC LIMIT 1;
