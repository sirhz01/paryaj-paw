/* Administration : rapport de fin de journée, réglages (caisses, limites) et taux de gain.
   Parle au back-end (GET/PUT /admin/shop/settings, GET /admin/shop/dashboard, GET /shop/report) ; demande une connexion
   du back-office. Sans serveur, rien à administrer. Seul le rôle super_admin modifie ; finance et auditor consultent. */
PP.ready.then(function () {
  const $ = (id) => document.getElementById(id), A = PP.api;
  const cents = (c) => PP.money(c / 100), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const toCents = (v) => Math.round(Number(v) * 100);
  const htg = (c) => String(c / 100);
  const GAMES = { roulette: 'Roulette', keno: 'Keno', luckysix: 'Lucky Six', luckyx: 'Lucky X' };
  const today = () => PP.dayKey(Date.now() + (PP.offset || 0));
  const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  let settings = null, myId = '', role = '', terminals = [], timingPlan = null;

  function roleOf() {
    try { return JSON.parse(atob(A.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role || ''; } catch (e) { return ''; }
  }
  function idOf() {
    try { return JSON.parse(atob(A.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || ''; } catch (e) { return ''; }
  }
  const canEdit = () => role === 'super_admin';
  const flash = (el, text, ok) => { el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'err'); };
  const HISTORY = { CANNOT_DELETE_SELF: 'Vous ne pouvez pas supprimer votre propre compte.' };
  /* Mot de passe saisi par le responsable : sans espace avant/après ; rappel du mot de passe exact une fois enregistré
     (un téléphone qui met une majuscule au début, « Shilove123 » au lieu de « shilove123 », empêchait la connexion). */
  const cleanPass = (v) => String(v || '').trim();
  const savedPass = (p) => ` Mot de passe enregistré : « ${p} » — à taper exactement ainsi (majuscules et minuscules comptent).`;
  const askPassword = (email) => new Promise((resolve) => {
    const d = $('pwDlg'), input = $('pwDlgIn');
    $('pwDlgWho').textContent = email; input.value = ''; $('pwDlgMsg').textContent = '';
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; if (d.open) d.close(); resolve(v); };
    $('pwDlgForm').onsubmit = (e) => {
      e.preventDefault();
      const v = cleanPass(input.value);
      if (v.length < 8) { $('pwDlgMsg').textContent = '8 caractères minimum.'; $('pwDlgMsg').className = 'msg err'; return; }
      done(v);
    };
    $('pwDlgCancel').onclick = () => done(null);
    d.oncancel = () => done(null);
    d.onclose = () => done(null);
    d.showModal(); input.focus();
  });
  const errorText = (e) => HISTORY[e.code] || (e.code === 'INVALID_SETTINGS' && e.body.errors ? e.body.errors.join(' · ') : A.message(e));

  /* ---------- Connexion ---------- */
  function showLogin(msg) {
    $('login').classList.remove('hidden');
    $('logoutBtn').classList.add('hidden');
    $('lTotpRow').classList.toggle('hidden', !PP.STAFF_TOTP);
    $('lMsg').textContent = msg || (PP.online ? '' : 'Serveur injoignable : l’administration demande le serveur.');
  }
  A.onExpire = () => showLogin('Session expirée : se reconnecter.');
  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await A.login($('lEmail').value.trim(), $('lPass').value, $('lTotp').value.trim());
      $('lPass').value = $('lTotp').value = '';
      $('login').classList.add('hidden');
      start();
    } catch (err) { $('lMsg').textContent = A.message(err); }
  });
  /* Recharger efface rapports, réglages et caissiers restés dans la page. */
  $('logoutBtn').addEventListener('click', () => { A.logout(); location.reload(); });

  /* ---------- Onglets ---------- */
  let resultsView = null;   // onglet Résultats : monté à la première ouverture
  $('tabs').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    [...$('tabs').children].forEach((b) => b.classList.toggle('on', b === t));
    document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('hidden', p.id !== 'tab-' + t.dataset.tab));
    // Rafraîchit la liste et les caisses attribuables à l'ouverture de l'onglet Caissiers.
    if (t.dataset.tab === 'cashiers' && canEdit()) { loadCashiers(); loadAdmins(); }
    if (t.dataset.tab === 'results') { if (!resultsView) resultsView = PP.mountResults($('resultsBox')); else resultsView.reload(); }
  });

  /* ---------- Rapport ---------- */
  async function loadReport() {
    const day = $('repDay').value || today();
    try {
      const r = await A.report(day);
      const rows = r.terminals.map((t) => `<tr><td>${esc(t.terminal)}</td><td>${t.tickets}</td><td>${cents(t.stakesCents)}</td><td>${t.payouts}</td><td>${cents(t.payoutsCents)}</td><td class="${t.stakesCents - t.payoutsCents < 0 ? 'neg' : 'pos'}">${cents(t.stakesCents - t.payoutsCents)}</td></tr>`).join('');
      const s = r.totals, net = s.stakesCents - s.payoutsCents;
      $('repTbl').innerHTML = '<thead><tr><th>Caisse</th><th>Tickets vendus</th><th>Ventes</th><th>Gains payés (nb)</th><th>Gains payés</th><th>Net en caisse</th></tr></thead><tbody>'
        + (rows || '<tr><td colspan="6">Aucune vente ce jour-là.</td></tr>')
        + `<tr class="sum"><td>Total</td><td>${s.tickets}</td><td>${cents(s.stakesCents)}</td><td>${s.payouts}</td><td>${cents(s.payoutsCents)}</td><td class="${net < 0 ? 'neg' : 'pos'}">${cents(net)}</td></tr></tbody>`;
      const u = r.unclaimedWinners;
      $('repUnclaimed').textContent = u.count ? `${u.count} ticket(s) gagnant(s) de ce jour pas encore réclamé(s) : ${cents(u.cents)} à prévoir.` : 'Aucun gain de ce jour en attente de paiement.';

      // Par jeu (tickets du jour de tirage) : mêmes définitions que le rapport de période.
      const g = { tickets: 0, stakesCents: 0, winsCents: 0, paidCents: 0, pendingTickets: 0 };
      const grows = r.games.map((x) => {
        for (const k of Object.keys(g)) g[k] += Number(x[k]);
        const gg = x.stakesCents - x.winsCents;
        return `<tr><td>${GAMES[x.game] || esc(x.game)}</td><td>${x.tickets}</td><td>${cents(x.stakesCents)}</td><td>${cents(x.winsCents)}</td><td>${cents(x.paidCents)}</td><td>${x.pendingTickets}</td><td class="${gg < 0 ? 'neg' : 'pos'}">${cents(gg)}</td></tr>`;
      }).join('');
      const ggTot = g.stakesCents - g.winsCents;
      $('repGames').innerHTML = '<thead><tr><th>Jeu</th><th>Tickets</th><th>Mises</th><th>Gains dus</th><th>Payé</th><th>Tirage pas fait</th><th>Bénéfice</th></tr></thead><tbody>'
        + (grows || '<tr><td colspan="7">Aucun ticket ce jour-là.</td></tr>')
        + `<tr class="sum"><td>Total</td><td>${g.tickets}</td><td>${cents(g.stakesCents)}</td><td>${cents(g.winsCents)}</td><td>${cents(g.paidCents)}</td><td>${g.pendingTickets}</td><td class="${ggTot < 0 ? 'neg' : 'pos'}">${cents(ggTot)}</td></tr></tbody>`;

      // Sessions de caissier terminées ce jour : attendu = début + ventes − décaissements ; écart = fin déclarée − attendu.
      let gapSum = 0, gapCount = 0;
      const srows = r.shifts.map((x) => {
        const sNet = x.stakesCents - x.payoutsCents, known = x.openingCents !== null && x.closingCents !== null;
        const exp = known ? x.openingCents + sNet : null, gap = known ? x.closingCents - exp : null;
        if (known) { gapSum += gap; gapCount++; }
        return `<tr><td>${esc(x.email)}</td><td>${esc(x.terminal || '—')}</td><td>${PP.dateTime(Date.parse(x.startedAt), false)}</td><td>${PP.dateTime(Date.parse(x.endedAt), false)}</td><td>${x.tickets}</td><td>${cents(x.stakesCents)}</td><td>${cents(x.payoutsCents)}</td><td>${known ? cents(exp) : '—'}</td><td>${x.closingCents === null ? '—' : cents(x.closingCents)}</td>`
          + `<td class="${gap === null ? '' : gap < 0 ? 'neg' : gap > 0 ? 'pos' : ''}">${gap === null ? '—' : (gap > 0 ? '+' : '') + cents(gap)}</td></tr>`;
      }).join('');
      $('repShifts').innerHTML = '<thead><tr><th>Caissier</th><th>Caisse</th><th>Connexion</th><th>Déconnexion</th><th>Tickets</th><th>Ventes</th><th>Gains payés</th><th>Attendu</th><th>Fin déclarée</th><th>Écart</th></tr></thead><tbody>'
        + (srows || '<tr><td colspan="10">Aucune session terminée ce jour-là.</td></tr>') + '</tbody>';

      // Résumé du jour : tout vient des tableaux ci-dessus.
      const kpi = (label, value, cls) => `<div class="kpi"><span>${label}</span><b class="${cls || ''}">${value}</b></div>`;
      $('repKpis').innerHTML = kpi('Ventes (mises)', cents(g.stakesCents)) + kpi('Gains dus', cents(g.winsCents)) + kpi('Gains payés', cents(g.paidCents))
        + kpi('Reste à payer', cents(u.cents), u.cents > 0 ? 'neg' : '') + kpi('Bénéfice', cents(ggTot), ggTot < 0 ? 'neg' : 'pos')
        + kpi('Écart de caisse', gapCount ? (gapSum > 0 ? '+' : '') + cents(gapSum) : '—', gapSum < 0 ? 'neg' : gapSum > 0 ? 'pos' : '');
    } catch (e) { $('repTbl').innerHTML = `<tr><td class="neg">${esc(A.message(e))}</td></tr>`; }
  }

  let rangeRows = [];
  async function loadRange() {
    try {
      rangeRows = await A.call('GET', `/admin/shop/dashboard?from=${$('rngFrom').value}&to=${$('rngTo').value}`);
      const sum = { tickets: 0, stakesCents: 0, winsCents: 0, paidCents: 0, ggrCents: 0 };
      const body = rangeRows.map((r) => {
        for (const k of Object.keys(sum)) sum[k] += Number(r[k]);
        return `<tr><td>${r.day}</td><td>${GAMES[r.game] || esc(r.game)}</td><td>${r.tickets}</td><td>${cents(r.stakesCents)}</td><td>${cents(r.winsCents)}</td><td>${cents(r.paidCents)}</td><td class="${r.ggrCents < 0 ? 'neg' : 'pos'}">${cents(r.ggrCents)}</td></tr>`;
      }).join('');
      $('rngTbl').innerHTML = '<thead><tr><th>Jour</th><th>Jeu</th><th>Tickets</th><th>Mises</th><th>Gains dus</th><th>Payé</th><th>Bénéfice</th></tr></thead><tbody>'
        + (body || '<tr><td colspan="7">Aucune vente sur cette période.</td></tr>')
        + `<tr class="sum"><td colspan="2">Total</td><td>${sum.tickets}</td><td>${cents(sum.stakesCents)}</td><td>${cents(sum.winsCents)}</td><td>${cents(sum.paidCents)}</td><td class="${sum.ggrCents < 0 ? 'neg' : 'pos'}">${cents(sum.ggrCents)}</td></tr></tbody>`;
    } catch (e) { $('rngTbl').innerHTML = `<tr><td class="neg">${esc(A.message(e))}</td></tr>`; }
  }
  $('printBtn').addEventListener('click', () => window.print());
  $('repGo').addEventListener('click', loadReport);
  $('repDay').addEventListener('change', loadReport);
  $('rngGo').addEventListener('click', loadRange);
  $('rngCsv').addEventListener('click', () => {
    const head = 'jour;jeu;tickets;mises_htg;gains_dus_htg;payes_htg;benefice_htg';
    const csv = [head].concat(rangeRows.map((r) => [r.day, r.game, r.tickets, r.stakesCents / 100, r.winsCents / 100, r.paidCents / 100, r.ggrCents / 100].join(';'))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `rapport_${$('rngFrom').value}_${$('rngTo').value}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  /* ---------- Réglages ---------- */
  function renderTerminals() {
    $('terms').innerHTML = terminals.map((t, i) => `<div class="t"><input value="${esc(t)}" maxlength="32" data-i="${i}" aria-label="Nom de la caisse ${i + 1}"><button type="button" data-del="${i}" title="Retirer"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>`).join('');
    $('termCount').textContent = `(${terminals.length})`;
    $('terms').querySelectorAll('input,button').forEach((el) => { el.disabled = !canEdit(); });
    $('termAdd').disabled = !canEdit();
  }
  $('terms').addEventListener('input', (e) => { if (e.target.dataset.i !== undefined) terminals[+e.target.dataset.i] = e.target.value; });
  $('terms').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    if (terminals.length === 1) return flash($('setMsg'), 'Il faut au moins une caisse.', false);
    terminals.splice(+b.dataset.del, 1); renderTerminals();
  });
  $('termAdd').addEventListener('click', () => { terminals.push('CAISSE #' + (terminals.length + 1)); renderTerminals(); });

  /* ---------- Temps de chaque jeu ---------- */
  const MIN_DRAW = { roulette: 6, keno: 30, luckysix: 32, luckyx: 24 };   // roulette : la roue tourne 4 à 5 s avant la chute de la bille
  const tmText = (t) => Object.keys(GAMES).map((g) => GAMES[g] + ' ' + t[g].bet + '/' + t[g].draw + '/' + t[g].result).join(' · ');
  function renderTimings(t) {
    $('timings').innerHTML = '<div class="tmrow tmhead"><span></span><span>Durée du tour (minutes)</span><span>Mises</span><span>Tirage (min.)</span><span>Résultat</span></div>'
      + Object.keys(GAMES).map((g) => '<div class="tmrow"><b>' + GAMES[g] + '</b>'
        + '<input type="number" min="0.5" max="35" step="any" class="tmtotal" id="tm:' + g + ':total" value="' + +((t[g].bet + t[g].draw + t[g].result) / 60).toFixed(2) + '" aria-label="' + GAMES[g] + ' : durée totale d’un tour en minutes">'
        + '<input type="number" min="10" max="1800" step="1" id="tm:' + g + ':bet" value="' + t[g].bet + '" aria-label="' + GAMES[g] + ' : durée des mises">'
        + '<span class="tmdraw"><input type="number" min="' + MIN_DRAW[g] + '" max="120" step="1" id="tm:' + g + ':draw" value="' + t[g].draw + '" aria-label="' + GAMES[g] + ' : durée du tirage"><small>' + MIN_DRAW[g] + '</small></span>'
        + '<input type="number" min="5" max="120" step="1" id="tm:' + g + ':result" value="' + t[g].result + '" aria-label="' + GAMES[g] + ' : durée du résultat"></div>').join('');
    $('timings').querySelectorAll('input').forEach((el) => { el.disabled = !canEdit(); });
    /* Durée du tour en minutes : les secondes de « Mises » s'ajustent (durée − tirage − résultat) ; l'inverse met la durée à jour. */
    for (const g of Object.keys(GAMES)) {
      const v = (k) => $('tm:' + g + ':' + k);
      v('total').addEventListener('input', () => { v('bet').value = Math.round(Number(v('total').value) * 60 - Number(v('draw').value) - Number(v('result').value)); });
      ['bet', 'draw', 'result'].forEach((k) => v(k).addEventListener('input', () => { v('total').value = +((Number(v('bet').value) + Number(v('draw').value) + Number(v('result').value)) / 60).toFixed(2); }));
    }
    if (timingPlan) {
      $('timingsPlan').textContent = 'Aujourd’hui (mises/tirage/résultat) : ' + tmText(timingPlan.today)
        + (JSON.stringify(timingPlan.today) === JSON.stringify(timingPlan.tomorrow) ? '. Demain : pareil.' : '. Demain : ' + tmText(timingPlan.tomorrow) + '.');
    }
  }
  const readTimings = () => {
    const out = {};
    for (const g of Object.keys(GAMES)) out[g] = { bet: Number($('tm:' + g + ':bet').value), draw: Number($('tm:' + g + ':draw').value), result: Number($('tm:' + g + ':result').value) };
    return out;
  };

  function fillSettings(s) {
    $('fPos').value = s.pointOfSale; $('fIssuer').value = s.issuer;
    terminals = s.terminals.slice(); renderTerminals();
    $('fStakes').value = s.stakesCents.map(htg).join(', ');
    $('fMin').value = htg(s.minStakeCents); $('fMax').value = htg(s.maxStakeCents); $('fTicket').value = htg(s.maxTicketCents);
    $('fPayout').value = htg(s.maxPayoutCents); $('fApproval').value = htg(s.approvalThresholdCents);
    $('fNumberStake').value = htg(s.maxNumberStakeCents); $('fRoundPayout').value = htg(s.maxRoundPayoutCents);
    $('fTop').checked = s.topLineEnabled;
    renderTimings(s.timings);
    document.querySelectorAll('#setForm input').forEach((el) => { if (!el.closest('.terms')) el.disabled = !canEdit(); });
  }

  /* Enregistrement automatique : chaque modification valide est envoyée ~0,7 s plus tard (une seule requête à la fois).
     Les champs ne sont pas réécrits après l'enregistrement, pour ne pas voler le focus pendant la saisie. */
  let chain = Promise.resolve();
  function save(patch, msgEl) {
    chain = chain.then(async () => {
      const { version, createdAt, ...base } = settings;
      try {
        const r = await A.call('PUT', '/admin/shop/settings', { ...base, ...patch });
        timingPlan = r.timings; settings = r.settings; renderRtp(r.rtp); showRouletteOdds(settings);
        $('timingsPlan').textContent = 'Aujourd’hui (mises/tirage/résultat) : ' + tmText(timingPlan.today)
          + (JSON.stringify(timingPlan.today) === JSON.stringify(timingPlan.tomorrow) ? '. Demain : pareil.' : '. Demain : ' + tmText(timingPlan.tomorrow) + '.');
        flash(msgEl, 'Enregistré automatiquement à ' + new Date().toLocaleTimeString('fr-FR') + ' (version ' + settings.version + '). Écrans et caisse : au prochain rechargement ; nouveaux temps de jeu : demain 00:00.', true);
      } catch (e) { flash(msgEl, 'Non enregistré : ' + errorText(e), false); }
    });
    return chain;
  }
  const autosave = (form, build, msgEl) => {
    let timer = null;
    const run = () => {
      if (!canEdit() || !settings) return;
      if (!form.checkValidity()) return flash(msgEl, 'Valeur incomplète ou invalide : pas encore enregistré.', false);
      const r = build();
      if (typeof r === 'string') return flash(msgEl, r, false);
      save(r, msgEl);
    };
    const later = () => { clearTimeout(timer); flash(msgEl, 'Enregistrement…', true); timer = setTimeout(run, 700); };
    form.addEventListener('change', later);
    form.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(timer); run(); });
    return later;
  };
  const settingsPatch = () => {
    const names = terminals.map((t) => t.trim().toUpperCase());
    if (names.some((n) => !n) || new Set(names).size !== names.length) return 'Chaque caisse doit avoir un nom différent.';
    return {
      pointOfSale: $('fPos').value.trim(), issuer: $('fIssuer').value.trim(), terminals: names, stakesCents: $('fStakes').value.split(/[,;s]+/).filter(Boolean).map(toCents),
      minStakeCents: toCents($('fMin').value), maxStakeCents: toCents($('fMax').value), maxTicketCents: toCents($('fTicket').value),
      maxPayoutCents: toCents($('fPayout').value), approvalThresholdCents: toCents($('fApproval').value),
      maxNumberStakeCents: toCents($('fNumberStake').value), maxRoundPayoutCents: toCents($('fRoundPayout').value), topLineEnabled: $('fTop').checked, timings: readTimings(),
    };
  };
  const saveSettingsLater = autosave($('setForm'), settingsPatch, $('setMsg'));
  // Ajouter / retirer une caisse n'émet pas d'événement « change » : on déclenche l'enregistrement à la main.
  $('terms').addEventListener('click', (e) => { if (e.target.closest('[data-del]')) saveSettingsLater(); });
  $('termAdd').addEventListener('click', saveSettingsLater);

  /* ---------- Taux de gain ---------- */
  const rateBox = (label, name, value) => `<label class="rate">${label}<input type="number" min="0" step="any" name="${name}" value="${value === undefined ? '' : value}" ${canEdit() ? '' : 'disabled'}></label>`;
  /* Keno 20/80 : probabilité exacte de trouver h numéros sur n choisis (loi hypergéométrique). */
  const choose = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; };
  const kenoP = (n, h) => choose(20, h) * choose(60, n - h) / choose(80, n);
  /** Premier nombre de numéros trouvés qui gagne, selon le nombre de numéros choisis (usage des tables internationales). */
  const KENO_FROM = { 1: 1, 2: 2, 3: 2, 4: 2, 5: 3, 6: 3, 7: 3, 8: 4, 9: 4, 10: 5 };
  const KENO_DECAY = 0.55;
  const floorTo = (c) => { const step = c < 1 ? 0.01 : c < 10 ? 0.1 : c < 100 ? 0.5 : c < 1000 ? 1 : 5; return Math.round(Math.floor(c / step) * step * 100) / 100; };

  /** Coefficients d'une ligne : le retour visé est réparti sur les niveaux gagnants (les plus fréquents en reçoivent le plus), arrondis vers le bas. */
  function kenoRow(n, rtp) {
    const from = KENO_FROM[n], weights = {};
    let total = 0;
    for (let h = from; h <= n; h++) { weights[h] = Math.pow(KENO_DECAY, h - from); total += weights[h]; }
    const row = {};
    for (let h = from; h <= n; h++) { const c = floorTo(rtp * (weights[h] / total) / kenoP(n, h)); if (c > 0) row[h] = c; }
    return row;
  }
  const kenoRtpOf = (n, row) => Object.entries(row).reduce((s, [h, c]) => s + kenoP(n, +h) * c, 0) * 100;
  function showKenoRtp(n) {
    const row = {};
    for (let h = 0; h <= n; h++) { const v = Number($('rateForm').elements[`k:${n}:${h}`].value); if (v > 0) row[h] = v; }
    const r = kenoRtpOf(n, row), el = document.getElementById('kr' + n);
    el.textContent = 'RTP ' + r.toFixed(1) + ' %'; el.className = 'krtp ' + (r > 100 ? 'rtp-bad' : 'rtp-ok');
  }
  $('kenoAuto').addEventListener('click', () => {
    const rtp = Number($('kenoRtp').value) / 100;
    if (!(rtp >= 0.01 && rtp < 1)) return flash($('rateMsg'), 'RTP visé : entre 1 et 99 %.', false);
    for (let n = 1; n <= 10; n++) {
      const row = kenoRow(n, rtp);
      for (let h = 0; h <= n; h++) $('rateForm').elements[`k:${n}:${h}`].value = row[h] === undefined ? '' : row[h];
      showKenoRtp(n);
    }
    flash($('rateMsg'), 'Taux calculés pour un RTP visé de ' + $('kenoRtp').value + ' %. Enregistrement automatique…', true);
  });
  $('kenoRates').addEventListener('input', (e) => { const m = /^k:(d+):/.exec(e.target.name || ''); if (m) showKenoRtp(+m[1]); });

  const ROULETTE_NAMES = { n: 'Numéro plein', sp: 'Cheval', st: 'Street', co: 'Carré', six: 'Six lignes', col: 'Colonne', doz: 'Douzaine', red: 'Rouge/Noir/Pair/Impair/Manque/Passe', basket: 'Top line' };
  function showRouletteOdds(s) {
    const r = s.paytables.roulette;
    $('rouletteRtp').value = r ? r.targetRtp : 40;
    $('rouletteOdds').textContent = r ? 'Cotes actuelles : ' + Object.entries(ROULETTE_NAMES).map(([k, name]) => name + ' ' + r.odds[k]).join(' · ') + '.' : 'Cotes d’avant la configuration par RTP (anciennes constantes).';
  }
  function fillRates(s) {
    const p = s.paytables;
    showRouletteOdds(s);
    $('kenoRates').innerHTML = Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `<div class="krow"><b>${n} numéro${n > 1 ? 's' : ''}<span class="krtp" id="kr${n}"></span></b><div class="rates">${
      Array.from({ length: n + 1 }, (_, h) => rateBox(h + ' trouvé' + (h > 1 ? 's' : ''), `k:${n}:${h}`, p.keno[n] && p.keno[n][h])).join('')}</div></div>`).join('');
    for (let n = 1; n <= 10; n++) showKenoRtp(n);
    $('ls6Rates').innerHTML = p.luckysix.map((v, i) => rateBox('boule ' + (i + 6), 'l:' + i, v)).join('');
    if (p.luckyx.ladders) {
      /* Barème par rang de la dernière boule choisie (écran de référence, RTP ≈ 90 %) : affiché ici, modifié par migration. */
      const lad = p.luckyx.ladders, pay = (n, x) => (lad[n] && lad[n][x - n]) || 0;
      $('lxRates').innerHTML = '<p class="hint">Les N numéros choisis doivent tous sortir parmi les 36 boules ; le gain dépend du rang de la boule qui complète la sélection (ligne). Tableau en lecture seule.</p><div style="overflow:auto"><table class="tbl"><thead><tr><th>Rang</th>'
        + Array.from({ length: 10 }, (_, i) => '<th>' + (i + 1) + ' boule' + (i ? 's' : '') + '</th>').join('') + '</tr></thead><tbody>'
        + Array.from({ length: 36 }, (_, x) => '<tr><td>' + (x + 1) + '</td>' + Array.from({ length: 10 }, (_, i) => { const v = pay(i + 1, x + 1); return '<td>' + (v ? PP.short(v) : '–') + '</td>'; }).join('') + '</tr>').join('') + '</tbody></table></div>';
    } else {
      $('lxRates').innerHTML = rateBox('1 numéro (6 premières boules)', 'x:single', p.luckyx.single)
        + Array.from({ length: 9 }, (_, i) => i + 2).map((n) => rateBox(n + ' boules', 'x:' + n, p.luckyx.tiers[n])).join('');
    }
  }
  const ratesPatch = () => {
    const val = (name) => { const v = $('rateForm').elements[name].value; return v === '' ? 0 : Number(v); };
    const keno = {};
    for (let n = 1; n <= 10; n++) { keno[n] = {}; for (let h = 0; h <= n; h++) { const v = val(`k:${n}:${h}`); if (v > 0) keno[n][h] = v; } }
    const lx = settings.paytables.luckyx.ladders ? settings.paytables.luckyx : null, tiers = {};
    if (!lx) for (let n = 2; n <= 10; n++) tiers[n] = val('x:' + n);
    const target = Number($('rouletteRtp').value);
    return { ...(target >= 1 && target <= 100 ? { rouletteTargetRtp: target } : {}), paytables: { keno, luckysix: settings.paytables.luckysix.map((_, i) => val('l:' + i)), luckyx: lx || { single: val('x:single'), tiers } } };
  };
  const saveRatesLater = autosave($('rateForm'), ratesPatch, $('rateMsg'));
  $('kenoAuto').addEventListener('click', saveRatesLater);

  function renderRtp(list) {
    const cls = (v) => v > 100 ? 'rtp-bad' : 'rtp-ok';
    $('rtpTbl').innerHTML = '<thead><tr><th>Jeu</th><th>Ligne de gain</th><th>RTP</th></tr></thead><tbody>'
      + list.map((r) => `<tr><td>${GAMES[r.game] || esc(r.game)}</td><td>${esc(r.line)}</td><td class="${cls(r.rtpPercent)}">${r.rtpPercent.toFixed(2)} %</td></tr>`).join('') + '</tbody>';
  }

  /* ---------- Rapport caissier (un par déconnexion) : un caissier ou tous, sur une période ---------- */
  let shiftRows = [];
  async function loadShiftCashiers() {
    try {
      const keep = $('shiftWho').value;
      const list = await A.call('GET', '/admin/shop/cashiers');
      $('shiftWho').innerHTML = '<option value="">Tous les caissiers</option>'
        + list.map((c) => `<option value="${esc(c.id)}">${esc(c.email)}${c.deleted ? ' (supprimé)' : ''}</option>`).join('');
      $('shiftWho').value = keep;
    } catch (e) { /* la liste reste celle du dernier chargement : le rapport s'affiche quand même */ }
  }
  async function loadShifts() {
    let from = $('shiftFrom').value, to = $('shiftTo').value;
    if (from && to && from > to) { [from, to] = [to, from]; $('shiftFrom').value = from; $('shiftTo').value = to; }
    const qs = new URLSearchParams();
    if ($('shiftWho').value) qs.set('staffId', $('shiftWho').value);
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    try {
      const list = shiftRows = await A.call('GET', '/admin/shop/cashier-reports' + (qs.toString() ? '?' + qs : ''));
      const who = $('shiftWho').value ? $('shiftWho').selectedOptions[0].textContent : 'tous les caissiers';
      const sum = { tickets: 0, stakesCents: 0, payouts: 0, payoutsCents: 0, gap: 0, gapCount: 0 };
      const row = (r) => {
        const net = r.stakesCents - r.payoutsCents;
        const known = r.openingCents !== null && r.closingCents !== null;
        const expected = known ? r.openingCents + net : null, gap = known ? r.closingCents - expected : null;
        sum.tickets += r.tickets; sum.stakesCents += Number(r.stakesCents); sum.payouts += r.payouts; sum.payoutsCents += Number(r.payoutsCents);
        if (known) { sum.gap += gap; sum.gapCount++; }
        return `<tr><td>${esc(r.email)}</td><td>${esc(r.terminal || '—')}</td><td>${PP.dateTime(Date.parse(r.startedAt), false)}</td><td>${PP.dateTime(Date.parse(r.endedAt), false)}</td>`
          + `<td>${r.tickets}</td><td>${cents(r.stakesCents)}</td><td>${r.payouts}</td><td>${cents(r.payoutsCents)}</td><td class="${net < 0 ? 'neg' : ''}">${cents(net)}</td>`
          + `<td>${r.openingCents === null ? '—' : cents(r.openingCents)}</td><td>${known ? cents(expected) : '—'}</td><td>${r.closingCents === null ? '—' : cents(r.closingCents)}</td>`
          + `<td class="${gap === null ? '' : gap < 0 ? 'neg' : gap > 0 ? 'pos' : ''}">${gap === null ? '—' : (gap > 0 ? '+' : '') + cents(gap)}</td></tr>`;
      };
      const body = list.map(row).join('');
      const net = sum.stakesCents - sum.payoutsCents;
      $('shiftTbl').innerHTML = '<thead><tr><th>Caissier</th><th>Caisse</th><th>Connexion</th><th>Déconnexion</th><th>Tickets vendus</th><th>Ventes</th><th>Gains payés (nb)</th><th>Gains payés</th><th>Net en caisse</th><th>Début</th><th>Attendu</th><th>Fin déclarée</th><th>Écart</th></tr></thead><tbody>'
        + (list.length ? body + `<tr class="sum"><td colspan="4">Total (${list.length} session${list.length > 1 ? 's' : ''})</td><td>${sum.tickets}</td><td>${cents(sum.stakesCents)}</td><td>${sum.payouts}</td><td>${cents(sum.payoutsCents)}</td><td class="${net < 0 ? 'neg' : ''}">${cents(net)}</td><td colspan="3"></td><td class="${sum.gap < 0 ? 'neg' : sum.gap > 0 ? 'pos' : ''}">${sum.gapCount ? (sum.gap > 0 ? '+' : '') + cents(sum.gap) : '—'}</td></tr>`
          : '<tr><td colspan="13">Aucun rapport pour ce choix : il apparaît quand un caissier se déconnecte.</td></tr>') + '</tbody>';
      const kpi = (label, value, cls) => `<div class="kpi"><span>${label}</span><b class="${cls || ''}">${value}</b></div>`;
      $('shiftKpis').innerHTML = list.length ? kpi('Sessions', list.length) + kpi('Tickets vendus', sum.tickets) + kpi('Ventes', cents(sum.stakesCents))
        + kpi('Gains payés', cents(sum.payoutsCents)) + kpi('Net en caisse', cents(net), net < 0 ? 'neg' : 'pos')
        + kpi('Écart de caisse', sum.gapCount ? (sum.gap > 0 ? '+' : '') + cents(sum.gap) : '—', sum.gap < 0 ? 'neg' : sum.gap > 0 ? 'pos' : '') : '';
      $('shiftInfo').textContent = `${who}, ${from ? 'du ' + from : 'depuis le début'}${to ? ' au ' + to : ''} (sessions terminées dans cette période).`
        + (list.length >= 1000 ? ' Seules les 1 000 plus récentes sont affichées : réduisez la période.' : '');
    } catch (e) { shiftRows = []; $('shiftKpis').innerHTML = ''; $('shiftTbl').innerHTML = `<tr><td class="neg">${esc(A.message(e))}</td></tr>`; }
  }
  $('shiftGo').addEventListener('click', () => { loadShiftCashiers(); loadShifts(); });
  $('shiftWho').addEventListener('change', loadShifts);
  $('shiftFrom').addEventListener('change', loadShifts);
  $('shiftTo').addEventListener('change', loadShifts);
  $('shiftCsv').addEventListener('click', () => {
    const csvText = (v) => { const s = String(v ?? ''); return /^[=+\-@]/.test(s) ? "'" + s : s; };   // pas de formule dans un tableur
    const head = 'caissier;caisse;connexion;deconnexion;tickets;ventes_htg;gains_payes_nb;gains_payes_htg;net_htg;debut_htg;fin_declaree_htg';
    const htg = (c) => (c === null ? '' : Number(c) / 100);
    const csv = [head].concat(shiftRows.map((r) => [csvText(r.email), csvText(r.terminal), r.startedAt, r.endedAt, r.tickets, htg(r.stakesCents), r.payouts, htg(r.payoutsCents),
      (r.stakesCents - r.payoutsCents) / 100, htg(r.openingCents), htg(r.closingCents)].join(';'))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `rapport-caissier_${$('shiftFrom').value || 'debut'}_${$('shiftTo').value || 'fin'}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  /* ---------- Caissiers ---------- */
  /* Noms enregistrés sur le serveur (et non ceux en cours de saisie) : un compte lié à un nom non enregistré serait refusé à la vente. */
  function cashTermOptions(selected) {
    const names = settings ? settings.terminals : terminals;
    return [`<option value="">— aucune —</option>`].concat(names.map((t) => `<option${t === selected ? ' selected' : ''}>${esc(t)}</option>`)).join('');
  }
  async function loadCashiers() {
    $('cTerm').innerHTML = cashTermOptions();
    try {
      const list = await A.call('GET', '/admin/cashiers');
      $('cashTbl').innerHTML = '<thead><tr><th>E-mail</th><th>Caisse</th><th>Accès</th><th>Actions</th></tr></thead><tbody>'
        + (list.length ? list.map((c) => {
          const badge = c.active ? '<span class="tag ok">Autorisé</span>' : '<span class="tag off">Bloqué</span>';
          const lock = c.locked ? ' <span class="tag off">verrouillé</span>' : '';
          return `<tr data-id="${c.id}" data-email="${esc(c.email)}"><td>${esc(c.email)}</td><td><select data-term aria-label="Caisse attribuée à ${esc(c.email)}">${cashTermOptions(c.terminal)}</select></td>`
            + `<td>${badge}${lock}</td><td class="acts"><button class="ghost" data-act="${c.active ? 'block' : 'allow'}">${c.active ? 'Bloquer' : 'Autoriser'}</button>`
            + `<button class="ghost" data-act="pass">Mot de passe</button><button class="ghost danger" data-act="del">Supprimer</button></td></tr>`;
        }).join('') : '<tr><td colspan="4">Aucun caissier. Créez-en un ci-dessus.</td></tr>') + '</tbody>';
    } catch (e) { $('cashTbl').innerHTML = `<tr><td class="neg">${esc(A.message(e))}</td></tr>`; }
  }
  $('cashForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const pass = cleanPass($('cPass').value);
      const r = await A.call('POST', '/admin/cashiers', { email: $('cEmail').value.trim(), password: pass, terminal: $('cTerm').value || undefined });
      const totp = PP.STAFF_TOTP && r.totpSecret ? ` Code d’authentification à configurer dans son application : ${r.totpSecret}` : '';
      flash($('cashMsg'), 'Caissier créé (bloqué). Cliquez « Autoriser » pour lui ouvrir l’accès.' + savedPass(pass) + totp, true);
      $('cEmail').value = ''; $('cPass').value = '';
      loadCashiers();
    } catch (err) { flash($('cashMsg'), err.code === 'EMAIL_TAKEN' ? 'Cet e-mail est déjà utilisé.' : errorText(err), false); }
  });

  /* ---------- Administrateurs ---------- */
  const ROLE_LABEL = { super_admin: 'Accès complet', auditor: 'Consultation', finance: 'Consultation (finance)', support: 'Consultation (support)' };
  async function loadAdmins() {
    try {
      const list = await A.call('GET', '/admin/admins');
      $('admTbl').innerHTML = '<thead><tr><th>E-mail</th><th>Accès</th><th>État</th><th>Actions</th></tr></thead><tbody>'
        + list.map((a) => {
          const me = String(a.id) === String(myId);
          const badge = a.active ? '<span class="tag ok">Autorisé</span>' : '<span class="tag off">Bloqué</span>';
          const acts = me ? '<em>vous</em>' : `<button class="ghost" data-act="${a.active ? 'block' : 'allow'}">${a.active ? 'Bloquer' : 'Autoriser'}</button><button class="ghost" data-act="pass">Mot de passe</button><button class="ghost danger" data-act="del">Supprimer</button>`;
          return `<tr data-id="${a.id}" data-email="${esc(a.email)}"><td>${esc(a.email)}</td><td>${ROLE_LABEL[a.role] || esc(a.role)}</td><td>${badge}${a.locked ? ' <span class="tag off">verrouillé</span>' : ''}</td><td class="acts">${acts}</td></tr>`;
        }).join('') + '</tbody>';
    } catch (e) { $('admTbl').innerHTML = `<tr><td class="neg">${esc(A.message(e))}</td></tr>`; }
  }
  $('admForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const pass = cleanPass($('aPass').value);
      const r = await A.call('POST', '/admin/admins', { email: $('aEmail').value.trim(), password: pass, role: $('aRole').value });
      const totp = PP.STAFF_TOTP && r.totpSecret ? ` Code d’authentification à configurer dans son application : ${r.totpSecret}` : '';
      flash($('admMsg'), 'Administrateur ajouté : il peut se connecter tout de suite.' + savedPass(pass) + totp, true);
      $('aEmail').value = ''; $('aPass').value = '';
      loadAdmins();
    } catch (err) { flash($('admMsg'), err.code === 'EMAIL_TAKEN' ? 'Cet e-mail est déjà utilisé.' : err.code === 'VALIDATION_ERROR' ? 'E-mail ou mot de passe trop faible (8 caractères minimum, évitez les suites et les mots courants).' : errorText(err), false); }
  });
  $('admTbl').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const tr = b.closest('tr'), id = tr.dataset.id, email = tr.dataset.email;
    try {
      if (b.dataset.act === 'del') {
        if (!confirm('Supprimer l’administrateur ' + email + ' ? Cette action est définitive.')) return;
        await A.call('DELETE', `/admin/admins/${id}`);
        flash($('admMsg'), email + ' supprimé.', true);
      } else if (b.dataset.act === 'pass') {
        const pass = await askPassword(email);
        if (!pass) return;
        await A.call('PATCH', `/admin/admins/${id}/password`, { password: pass });
        flash($('admMsg'), `Mot de passe de ${email} changé ; ses sessions sont coupées.` + savedPass(pass), true);
      } else {
        await A.call('PATCH', `/admin/admins/${id}/access`, { active: b.dataset.act === 'allow' });
        flash($('admMsg'), b.dataset.act === 'allow' ? email + ' est autorisé.' : email + ' est bloqué ; sa session est coupée.', true);
      }
      loadAdmins();
    } catch (err) { flash($('admMsg'), errorText(err), false); if (b.dataset.act === 'del') alert('Suppression impossible : ' + errorText(err)); }
  });

  // Le propriétaire change son propre mot de passe : l'actuel est exigé ; on se reconnecte ensuite.
  $('pwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if ($('pwNew').value !== $('pwNew2').value) return flash($('pwMsg'), 'Les deux nouveaux mots de passe ne correspondent pas.', false);
    try {
      await A.call('PATCH', '/admin/auth/password', { currentPassword: $('pwCur').value, newPassword: $('pwNew').value });
      flash($('pwMsg'), 'Mot de passe changé. Reconnexion…', true);
      $('pwForm').reset();
      setTimeout(() => { A.logout(); location.reload(); }, 1600);
    } catch (err) {
      flash($('pwMsg'), err.code === 'INVALID_CREDENTIALS' ? 'Mot de passe actuel incorrect.'
        : err.code === 'VALIDATION_ERROR' ? 'Nouveau mot de passe trop faible (8 caractères minimum, évitez les suites et les mots courants).' : errorText(err), false);
    }
  });

  // Le propriétaire change sa propre adresse e-mail (le mot de passe actuel est exigé). La session reste ouverte.
  $('emForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await A.call('PATCH', '/admin/auth/email', { currentPassword: $('emPass').value, newEmail: $('emNew').value.trim() });
      flash($('emMsg'), 'E-mail changé. Utilisez-le à la prochaine connexion.', true);
      $('emForm').reset();
    } catch (err) {
      flash($('emMsg'), err.code === 'INVALID_CREDENTIALS' ? 'Mot de passe actuel incorrect.'
        : err.code === 'EMAIL_TAKEN' ? 'Cet e-mail est déjà utilisé.'
        : err.code === 'VALIDATION_ERROR' ? 'Adresse e-mail invalide.' : errorText(err), false);
    }
  });
  // Changer la caisse attribuée à un caissier (ou « aucune » : il choisit sa caisse à la connexion).
  $('cashTbl').addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-term]'); if (!sel) return;
    const tr = sel.closest('tr');
    try {
      await A.call('PATCH', `/admin/cashiers/${tr.dataset.id}/terminal`, { terminal: sel.value || null });
      flash($('cashMsg'), sel.value ? `${tr.dataset.email} : caisse ${sel.value}.` : `${tr.dataset.email} : aucune caisse attribuée, il choisit à la connexion.`, true);
    } catch (err) { flash($('cashMsg'), errorText(err), false); loadCashiers(); }
  });
  $('cashTbl').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const tr = b.closest('tr'), id = tr.dataset.id, email = tr.dataset.email, act = b.dataset.act;
    try {
      if (act === 'del') {
        if (!confirm(`Supprimer le caissier ${email} ? Cette action est définitive.`)) return;
        await A.call('DELETE', `/admin/cashiers/${id}`);
        flash($('cashMsg'), `${email} supprimé.`, true);
      } else if (act === 'allow' || act === 'block') {
        await A.call('PATCH', `/admin/cashiers/${id}/access`, { active: act === 'allow' });
        flash($('cashMsg'), `${email} ${act === 'allow' ? 'autorisé' : 'bloqué'}.`, true);
      } else {
        const pass = await askPassword(email);
        if (!pass) return;
        await A.call('PATCH', `/admin/cashiers/${id}/password`, { password: pass });
        flash($('cashMsg'), `Mot de passe de ${email} changé ; ses sessions sont coupées.` + savedPass(pass), true);
      }
      loadCashiers();
    } catch (err) { flash($('cashMsg'), errorText(err), false); if (act === 'del') alert('Suppression impossible : ' + errorText(err)); }
  });

  /* ---------- Démarrage ---------- */
  async function start() {
    role = roleOf(); myId = idOf();
    $('logoutBtn').classList.remove('hidden');
    $('who').textContent = 'Rôle : ' + role + (canEdit() ? '' : ' (consultation seulement)');
    $('tabCashiers').classList.toggle('hidden', !canEdit());
    try {
      const r = await A.call('GET', '/admin/shop/settings');
      timingPlan = r.timings; settings = r.settings;
      $('shopName').textContent = settings.pointOfSale;
      fillSettings(settings); fillRates(settings); renderRtp(r.rtp);
      $('login').classList.add('hidden'); // l'écran de connexion reste affiché tant que la session n'est pas validée
      if (canEdit()) { loadCashiers(); loadAdmins(); }
      loadShiftCashiers(); loadShifts();
    } catch (e) {
      if (e.status !== 401) { A.logout(); showLogin(e.status === 403 ? 'Ce compte n’a pas accès à l’administration (compte propriétaire requis).' : A.message(e)); }
      return;
    }
    $('repDay').value = today(); $('rngTo').value = today(); $('rngFrom').value = addDays(today(), -6);
    loadReport(); loadRange();
  }

  if (!PP.online) showLogin();
  else if (A.token) start();
  else showLogin();
});

/* Application installable sur téléphone (ici et non dans la page : la politique de sécurité du serveur refuse les scripts en ligne). */
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw-admin.js').catch(() => {});
