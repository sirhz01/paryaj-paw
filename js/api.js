/* Liaison avec le back-end (backend/README.md) : horloge du serveur, réglages, résultats des tours,
   vente / consultation / décaissement des tickets.
   Sans serveur joignable, les pages restent en mode démo : tirages simulés dans le navigateur, tickets en localStorage.
   Adresse de l'API : ?api=http://hôte:3000/api/v1 (mémorisée), ?api=off pour forcer la démo ;
   par défaut /api/v1 (même serveur, cf. FRONT_DIR) ou http://localhost:3000/api/v1 depuis un fichier local. */
(function () {
  const PP = window.PP;
  PP.online = false;

  /* ---------- Adresse et appels HTTP ---------- */
  const store = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* stockage bloqué */ } };
  const stored = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const param = new URLSearchParams(location.search).get('api');
  if (param) store('pp.api', param);
  const chosen = param || stored('pp.api');
  const OFF = chosen === 'off';
  const BASE = (chosen && !OFF ? chosen : location.protocol === 'file:' ? 'http://localhost:3000/api/v1' : '/api/v1').replace(/\/$/, '');

  class ApiError extends Error {
    constructor(status, body) { super(body.code || 'ERROR'); this.status = status; this.code = body.code || 'ERROR'; this.body = body; }
  }

  async function http(method, path, body, token) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetch(BASE + path, {
        method, signal: ctl.signal,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let json = {};
      try { json = text ? JSON.parse(text) : {}; } catch (e) { /* réponse non JSON */ }
      if (res.status === 503 && json.code === 'MAINTENANCE') maintenance();
      if (!res.ok) throw new ApiError(res.status, json);
      return json;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(0, { code: 'NETWORK' });
    } finally { clearTimeout(timer); }
  }

  /* ---------- Arrêt programmé du service ---------- */
  /* Le serveur répond 503 MAINTENANCE : écran bloquant (ni mode démo ni vente possible), clavier coupé,
     puis rechargement de la page dès que le serveur répond de nouveau. */
  let downScreen = null;
  function maintenance() {
    if (downScreen) return;
    downScreen = document.createElement('div');
    downScreen.id = 'maintenance';
    downScreen.setAttribute('role', 'alert');
    downScreen.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1rem;padding:2rem;text-align:center;background:#0b1020;color:#fff;font:600 1.1rem/1.5 system-ui,sans-serif';
    const lines = [['Sèvis la kanpe / Service arrêté', 'font-size:2.2rem;font-weight:800;color:#f5b301']];
    for (const [text, css] of lines) {
      const p = document.createElement('p');
      p.textContent = text;
      p.style.cssText = 'margin:0;' + css;
      downScreen.appendChild(p);
    }
    (document.body || document.documentElement).appendChild(downScreen);
    for (const type of ['keydown', 'keypress', 'keyup']) {
      window.addEventListener(type, (e) => { e.stopImmediatePropagation(); e.preventDefault(); }, true);
    }
    setInterval(async () => {
      try { if ((await fetch(BASE + '/shop/config', { cache: 'no-store' })).ok) location.reload(); } catch (e) { /* toujours arrêté */ }
    }, 60000);
  }

  /* ---------- Réglages et horloge ---------- */
  function apply(cfg) {
    PP.SHOP.pointDeVente = cfg.pointOfSale;
    PP.SHOP.emetteur = cfg.issuer;
    PP.SHOP.terminals = cfg.terminals;
    for (const g of Object.keys(cfg.timings)) Object.assign(PP.GAMES[g], cfg.timings[g]);
    PP.STAKES = cfg.stakesCents.map((c) => c / 100);
    PP.LIMITS = { min: cfg.minStakeCents / 100, max: cfg.maxStakeCents / 100, ticket: cfg.maxTicketCents / 100 };
    PP.KENO_PAY = cfg.paytables.keno;
    PP.LUCKY_LADDER = cfg.paytables.luckysix;
    if (cfg.paytables.luckyx.ladders) PP.LUCKYX_LADDERS = cfg.paytables.luckyx.ladders;
    PP.ROULETTE_ODDS = cfg.paytables.roulette ? cfg.paytables.roulette.odds : null;   // cotes réglées dans l'administration (RTP visé)
    PP.R.ORDER = cfg.wheelOrder;
    PP.CLOSE_MARGIN = cfg.closeMarginSeconds;
    PP.STAFF_TOTP = cfg.staffTotpRequired !== false;
    PP.TOP_LINE = cfg.topLineEnabled !== false;
  }

  /* Écrans TV : sans caissier connecté, le serveur ne crée aucun tour (sauf roulette et Lucky Six, qui tournent toujours).
     Un bandeau l'explique sur les écrans en pause ; l'interrogation du serveur relance aussi les tours dès qu'un
     caissier se connecte. */
  function watchPause() {
    if (!document.getElementById('topbar')) return;   // seulement les écrans de jeu
    const bar = document.createElement('div');
    bar.id = 'pausebar';
    bar.hidden = true;
    bar.textContent = 'Tirages en pause : en attente de la connexion d\u2019un caissier. Ils reprennent au tour suivant.';
    // Dans le cadre 16:9 de l'écran (body.tv), taille en rem : le bandeau suit l'écran et son texte n'en déborde jamais.
    bar.style.cssText = 'position:absolute;left:0;right:0;bottom:0;z-index:50;padding:.45rem 1rem;text-align:center;font-weight:700;font-size:.85rem;line-height:1.3;background:#b45f06;color:#fff';
    document.body.appendChild(bar);
    const game = (location.pathname.match(/(roulette|keno|luckysix|luckyx)\.html$/) || [])[1];
    const poll = async () => {
      try {
        const st = await http('GET', '/shop/state'), g = game && st.games && st.games[game];
        bar.hidden = !(g && typeof g.paused === 'boolean' ? g.paused : st.paused);
      } catch (e) { /* serveur injoignable : on garde l'état affiché */ }
    };
    poll();
    setInterval(poll, 10000);
  }

  /* Les scripts des pages démarrent après PP.ready : réglages et horloge du serveur déjà en place. */
  PP.ready = (OFF ? Promise.reject(new Error('démo forcée')) : (async () => {
    const t0 = Date.now(), cfg = await http('GET', '/shop/config'), t1 = Date.now();
    PP.offset = cfg.serverTime - (t0 + t1) / 2;
    apply(cfg);
    PP.online = true;
    watchPause();
    // Les durées des jeux changent à minuit (jour suivant) : la page se recharge alors pour les prendre.
    setTimeout(() => location.reload(), Math.max(1000, PP.dayEnd(PP.dayStartOfKey(PP.dayKey(PP.now()))) - PP.now() + 3000));
  })()).catch((e) => {
    // Service arrêté : la page ne démarre pas du tout (surtout pas en mode démo, qui vendrait des tickets locaux).
    if (e.code === 'MAINTENANCE') return new Promise(() => {});
    console.info('Mode démo (tirages simulés, tickets locaux) :', e.message);
  });

  /* ---------- Résultats des tours ---------- */
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const inflight = {};
  PP.seeds = {};

  function remember(game, r) {
    const key = game + '|' + r.day + '|' + r.round;
    if (r.result) PP.cache[key] = r.result;
    PP.seeds[key] = { hash: r.serverSeedHash, seed: r.serverSeed };
  }

  /** Résultat d'un tour (promesse). Le serveur le publie au début du tirage : on réessaie quelques secondes. null si le tour n'existe pas. */
  PP.load = function (game, day, round) {
    if (!PP.online) return Promise.resolve(PP.result(game, day, round));
    const key = PP.roundKey(game, day, round);
    if (PP.cache[key]) return Promise.resolve(PP.cache[key]);
    return inflight[key] || (inflight[key] = (async () => {
      try {
        for (let i = 0; i < 40; i++) {
          let r;
          try { r = await http('GET', `/shop/rounds/${game}/${PP.dayKey(day)}/${round}`); } catch (e) { if (e.status === 404) return null; r = {}; }
          if (r.result) { remember(game, r); return r.result; }
          await wait(250);
        }
        return null;
      } finally { delete inflight[key]; }
    })());
  };

  /** Résultats des `count` derniers tours terminés, du plus récent au plus ancien (promesse de tableau). */
  PP.recent = async function (game, s, count) {
    if (!PP.online) {
      const last = s.phase === 'result' ? s.round : s.round - 1, out = [];
      for (let r = last; r > 0 && r > last - count; r--) out.push(PP.result(game, s.day, r));
      return out;
    }
    const expect = s.phase === 'result' ? s.round : s.round - 1;
    for (let i = 0; i < 4; i++) {
      try {
        const { rounds } = await http('GET', `/shop/rounds/${game}/latest?limit=${count}`);
        rounds.forEach((r) => remember(game, r));
        if (!expect || rounds.some((r) => r.round === expect && r.day === PP.dayKey(s.day)) || i === 3) return rounds.map((r) => r.result);
      } catch (e) { if (i === 3) return []; }
      await wait(400);
    }
    return [];
  };

  /* Roue de la roulette : sorties de chaque numéro sur les 400 derniers tirages terminés (comme la roulette de référence).
     On attend que le tirage qui vient de finir soit compté (le serveur peut avoir une fraction de seconde de retard). */
  PP.STATS_WINDOW = 400;
  PP.rouletteStats = async function (s) {
    const expect = s.phase === 'result' ? s.round : s.round - 1;
    if (!PP.online) {
      const counts = {};
      let draws = 0;
      for (let r = expect; r > 0 && draws < PP.STATS_WINDOW; r--, draws++) { const n = PP.result('roulette', s.day, r).n; counts[n] = (counts[n] || 0) + 1; }
      return { draws, counts };
    }
    for (let i = 0; i < 4; i++) {
      try {
        const st = await http('GET', `/shop/rounds/roulette/stats?window=${PP.STATS_WINDOW}`);
        if (!expect || (st.last && st.last.round === expect && st.last.day === PP.dayKey(s.day)) || i === 3) return st;
      } catch (e) { if (i === 3) return null; }
      await wait(400);
    }
    return null;
  };

  /* ---------- Caissier ---------- */
  const MESSAGES = {
    NETWORK: 'Serveur injoignable.',
    UNAUTHORIZED: 'Session expirée : se reconnecter.',
    FORBIDDEN: 'Action non autorisée pour ce compte.',
    INVALID_CREDENTIALS: 'E-mail ou mot de passe incorrect. Le mot de passe se tape exactement comme il a été créé : majuscules et minuscules comptent (vérifiez la touche Verr. Maj). Sinon, le responsable peut le changer dans l’administration.',
    INVALID_TOTP: 'Code à 6 chiffres incorrect ou déjà utilisé.',
    INVALID_BET: 'Mise invalide.',
    STAKE_TOO_LOW: 'Mise trop basse.',
    STAKE_TOO_HIGH: 'Mise trop élevée.',
    TICKET_TOO_HIGH: 'Total du ticket trop élevé.',
    PAYOUT_LIMIT: 'Gain possible au-dessus du plafond.',
    UNKNOWN_TERMINAL: 'Caisse inconnue : rechargez la page (les caisses ont changé) puis choisissez votre caisse.',
    TERMINAL_NOT_ALLOWED: 'Ce compte est lié à une autre caisse.',
    ACCOUNT_LOCKED: 'Trop d’échecs : compte bloqué 15 minutes.',
    TOO_MANY_REQUESTS: 'Trop d’essais : attendez une minute, puis réessayez.',
    ACCOUNT_NOT_AUTHORIZED: 'Accès non autorisé : demandez au responsable de vous autoriser.',
    ROUND_CLOSED: 'Mises fermées pour ce tour.',
    TICKET_NOT_FOUND: 'Ticket introuvable.',
    ROUND_PENDING: 'Tour pas encore terminé.',
    TICKET_LOST: 'Ticket perdant.',
    ALREADY_PAID: 'Ticket déjà payé.',
    TICKET_VOIDED: 'Ticket annulé.',
    VOID_TOO_LATE: 'Trop tard : le tirage de ce tour a commencé, le ticket ne peut plus être annulé.',
    NOT_YOUR_TICKET: 'Ce ticket a été vendu par un autre caissier.',
    APPROVAL_REQUIRED: 'Gain au-dessus du seuil : un responsable doit décaisser.',
    VALIDATION_ERROR: 'Données invalides.',
  };

  const money = (c) => PP.money(c / 100);
  const A = PP.api = {
    base: BASE,
    get token() { try { return sessionStorage.getItem('pp.token'); } catch (e) { return null; } },
    set token(v) { try { v ? sessionStorage.setItem('pp.token', v) : sessionStorage.removeItem('pp.token'); } catch (e) { /* stockage bloqué */ } },
    message(e) {
      if (e.code === 'TOO_MANY_REQUESTS' && e.body.retryAfterSeconds) return `Trop d’essais : réessayez dans ${e.body.retryAfterSeconds} secondes.`;
      if (e.code === 'STAKE_TOO_LOW') return `Mise trop basse (minimum ${money(e.body.minCents)}).`;
      if (e.code === 'STAKE_TOO_HIGH') return `Mise trop élevée (maximum ${money(e.body.maxCents)}).`;
      if (e.code === 'TICKET_TOO_HIGH') return `Total du ticket au-dessus de ${money(e.body.maxCents)}.`;
      if (e.code === 'NUMBER_LIMIT') {
        const where = e.body.round ? ` (tour ${e.body.round} de la fiche)` : '';
        return e.body.remainingCents > 0
          ? `Numéro ${e.body.number} : trop de mises sur ce tirage${where}. Encore ${money(e.body.remainingCents)} au plus sur ce numéro.`
          : `Numéro ${e.body.number} complet pour ce tirage${where} : choisissez un autre numéro ou le tirage suivant.`;
      }
      if (e.code === 'ROUND_LIMIT') return `Tirage complet${e.body.round ? ` (tour ${e.body.round} de la fiche)` : ''} : le gain à payer dépasserait ${money(e.body.maxCents)}. Choisissez une autre mise ou le tirage suivant.`;
      if (e.code === 'INVALID_BET' && e.body.reason) return 'Mise invalide : ' + e.body.reason + '.';
      if (e.code === 'ALREADY_PAID' && e.body.paidAt) return 'Ticket déjà payé le ' + PP.dateTime(e.body.paidAt, false) + '.';
      return MESSAGES[e.code] || 'Erreur ' + (e.code || e.message);
    },
    async login(email, password, totp) {
      const r = await http('POST', '/admin/auth/login', { email, password, ...(totp ? { totp } : {}) });
      A.token = r.accessToken;
      return r;
    },
    logout() { A.token = null; },
    /** Fin de service du caissier : le serveur enregistre son rapport de session, puis le jeton est effacé. */
    async endShift(closingCents) {
      try { await http('POST', '/shop/logout', closingCents === undefined ? {} : { closingCents }, A.token); } catch (e) { /* hors ligne ou session déjà expirée */ }
      A.token = null;
    },
    /** Début de service : argent que le caissier a en caisse (centimes). */
    openShift: (cents) => A.call('POST', '/shop/shift/open', { cents }),
    shiftCurrent: () => A.call('GET', '/shop/shift/current'),
    /** Un 401 efface la session : l'écran de connexion revient. */
    async call(method, path, body) {
      try { return await http(method, path, body, A.token); } catch (e) { if (e.status === 401) { A.token = null; if (A.onExpire) A.onExpire(); } throw e; }
    },
    sell: (game, terminal, lines, idempotencyKey, later) => A.call('POST', '/shop/tickets', { game, terminal, lines, idempotencyKey, ...(later && later.length ? { later } : {}) }),
    ticket: (id) => A.call('GET', '/shop/tickets/' + encodeURIComponent(id.trim().toUpperCase())),
    pay: (id, terminal) => A.call('POST', `/shop/tickets/${encodeURIComponent(id)}/pay`, { terminal }),
    void: (id) => A.call('POST', `/shop/tickets/${encodeURIComponent(id)}/void`),
    list: (limit) => A.call('GET', '/shop/tickets?limit=' + limit),
    /** Boules sorties d'un jeu pour un jour d'Haïti (tirages terminés). */
    results: (game, day) => http('GET', `/shop/results?game=${encodeURIComponent(game)}&day=${encodeURIComponent(day)}`),
    report: (day) => A.call('GET', '/shop/report' + (day ? '?day=' + day : '')),
  };

  /** Ticket du serveur (centimes, jour AAAA-MM-JJ) → ticket de l'écran (HTG, jour en ms), pour PP.ticketHTML. */
  PP.fromServerTicket = (t) => ({
    id: t.id, game: t.game, gameTicket: PP.GAMES[t.game].ticket, round: t.round, day: PP.dayStartOfKey(t.day),
    time: t.issuedAt, caisse: t.terminal, status: t.status === 'paid' ? 'paid' : 'open', serverStatus: t.status,
    win: t.winCents === undefined ? undefined : t.winCents / 100,
    /* Total payé pour le ticket (tous les tours d'une fiche multi-tours). */
    totalStake: t.stakeCents / 100,
    /* Fiche multi-tours : état de chaque tour ; null pour un ticket ordinaire. */
    bundle: t.bundle ? {
      count: t.bundle.count, pending: t.bundle.pendingRounds, payable: t.bundle.payableCents / 100, paid: t.bundle.paidCents / 100,
      rounds: t.bundle.rounds.map((r) => ({ id: r.id, round: r.round, day: PP.dayStartOfKey(r.day), stake: r.stakeCents / 100, possible: r.possibleCents / 100, status: r.status, win: r.winCents === undefined ? undefined : r.winCents / 100 })),
    } : null,
    lines: t.lines.map((l) => ({ key: l.key, label: l.label, picks: l.picks, odds: l.odds, stake: l.stakeCents / 100, possible: l.possibleCents / 100 })),
  });
})();
