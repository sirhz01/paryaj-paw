/* Écran TV : American Roulette.
   bet    → table à gauche, roue sur le côté, bandeau des types de mise
   draw   → la roue vient au CENTRE de l'écran et tourne
   result → numéro gagnant + mises gagnantes sur la table */
PP.ready.then(function () {
  const R = PP.R, $ = (id) => document.getElementById(id);
  const stage = $('stage'), tableEl = $('table'), hub = $('hub'), clock = $('wClock');
  const setTop = PP.topbar('AMERICAN ROULETTE');

  R.buildTable(tableEl);
  const wheel = R.buildWheel($('wheel'));
  const th = wheel.step;

  /* Bandeau des mises, comme sur l'écran de référence : il passe en revue chaque mise précise avec son code (celui que le
     joueur recopie et que la caisse saisit) et sa cote, toujours dans le même ordre : pari simple, colonnes, douzaines,
     chances simples, chevaux, streets, carrés, six lignes, trios, top line. Le dernier (B1) finit avec les mises.
     Environ 3 s par mise ; les exemples (numéros, chevaux…) changent à chaque tour, les mêmes sur tous les écrans. */
  const ORD = ['FIRST', 'SECOND', 'THIRD'];
  const SAMPLED = {
    n: { grp: 'INSIDE BETTINGS', name: 'STRAIGHT UP', desc: 'PICK ANY NUMBER ON THE TABLE', pool: R.ORDER.map((n) => 'n:' + n) },
    sp: { grp: 'INSIDE BETTINGS', name: 'SPLIT', desc: 'PICK 2 ADJACENT NUMBERS', pool: [...R.SPLITS].map((v) => 'sp:' + v) },
    st: { grp: 'INSIDE BETTINGS', name: 'STREET', desc: 'PICK 3 NUMBERS IN A VERTICAL LINE', pool: Array.from({ length: 12 }, (_, i) => 'st:' + (3 * i + 1)) },
    co: { grp: 'INSIDE BETTINGS', name: 'CORNER', desc: 'PICK 4 NUMBERS IN A SQUARE', pool: Array.from({ length: 32 }, (_, i) => i + 1).filter((x) => x % 3).map((x) => 'co:' + x) },
    six: { grp: 'INSIDE BETTINGS', name: 'DOUBLE STREET', desc: 'PICK 2 VERTICAL LINES', pool: Array.from({ length: 11 }, (_, i) => 'six:' + (3 * i + 1)) },
  };
  const FIXED = [
    ...[1, 2, 3].map((i) => ({ grp: 'OUTSIDE BETTINGS', name: 'COLUMN', desc: `PICK ALL NUMBERS IN ${ORD[i - 1]} HORIZONTAL LINE`, key: 'col:' + i })),
    ...[1, 2, 3].map((i) => ({ grp: 'OUTSIDE BETTINGS', name: 'DOZEN', desc: `PICK ${ORD[i - 1]} DOZEN (12 NUMBERS)`, key: 'doz:' + i })),
    { grp: 'OUTSIDE BETTINGS', name: 'ODD', desc: 'PICK ALL ODD NUMBERS', key: 'odd' },
    { grp: 'OUTSIDE BETTINGS', name: 'EVEN', desc: 'PICK ALL EVEN NUMBERS', key: 'even' },
    { grp: 'OUTSIDE BETTINGS', name: 'RED', desc: 'PICK ALL RED NUMBERS', key: 'red' },
    { grp: 'OUTSIDE BETTINGS', name: 'BLACK', desc: 'PICK ALL BLACK NUMBERS', key: 'black' },
    { grp: 'OUTSIDE BETTINGS', name: 'LOW', desc: 'PICK NUMBERS FROM 1 TO 18', key: 'low' },
    { grp: 'OUTSIDE BETTINGS', name: 'HIGH', desc: 'PICK NUMBERS FROM 19 TO 36', key: 'high' },
  ];
  const TAIL = [
    { grp: 'INSIDE BETTINGS', name: 'TRIO', desc: 'PICK 0, 1 AND 2 WITH ZERO', key: 'st:0' },
    { grp: 'INSIDE BETTINGS', name: 'TRIO', desc: 'PICK 00, 2 AND 3 WITH DOUBLE ZERO', key: 'st:00' },
    ...(PP.TOP_LINE !== false ? [{ grp: 'INSIDE BETTINGS', name: 'BASKET', desc: 'PICK ZERO, DOUBLE ZERO, 1, 2 AND 3', key: 'basket' }] : []),
  ];
  /* Tirage pseudo-aléatoire initialisé par le numéro du tour : tous les écrans montrent les mêmes exemples. */
  function rng(seedText) {
    let h = 2166136261;
    for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  }
  function pick(pool, k, rand) {
    const a = pool.slice();
    for (let i = 0; i < k && i < a.length; i++) { const j = i + Math.floor(rand() * (a.length - i)); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, k).sort((x, y) => R.keyNumbers(x).map(Number)[0] - R.keyNumbers(y).map(Number)[0] || x.length - y.length);
  }
  let seq = [], seqFor = '';
  function sequence(s) {
    const id = s.day + ':' + s.round + ':' + s.dur;
    if (id === seqFor) return seq;
    const rand = rng(id), total = Math.max(FIXED.length + TAIL.length + 5, Math.floor(s.dur / 3));
    const kinds = ['n', 'sp', 'st', 'co', 'six'], count = {};
    kinds.forEach((k, i) => { count[k] = Math.floor((total - FIXED.length - TAIL.length) / 5) + (i < (total - FIXED.length - TAIL.length) % 5 ? 1 : 0); });
    const sampled = (k) => pick(SAMPLED[k].pool, count[k], rand).map((key) => ({ ...SAMPLED[k], key }));
    seq = [...sampled('n'), ...FIXED, ...sampled('sp'), ...sampled('st'), ...sampled('co'), ...sampled('six'), ...TAIL];
    seqFor = id;
    return seq;
  }
  const money2 = (x) => x.toFixed(2).replace('.', ',');
  let infoIdx = -1, cur = '';
  function showInfo(f, i) {
    if (i === infoIdx) return;
    infoIdx = i;
    $('infoGrp').textContent = f.grp; $('infoName').textContent = f.name; $('infoCode').textContent = R.code(f.key);
    $('infoDesc').textContent = f.desc; $('infoWager').textContent = 'WAGER X ' + money2(R.odds(f.key));
    $('info').classList.add('on');   // la barre n'apparaît qu'une fois remplie : plus de barre vide au démarrage
    tableEl.classList.add('focus');
    const k = f.key.split(':')[0];
    const cells = new Set(['n', 'sp', 'st', 'co', 'six', 'basket'].includes(k) ? R.keyNumbers(f.key).map((n) => 'n:' + n) : [f.key]);
    tableEl.querySelectorAll('.rc').forEach((c) => c.classList.toggle('hl', cells.has(c.dataset.key)));
  }
  function clearFocus() { infoIdx = -1; tableEl.classList.remove('focus'); tableEl.querySelectorAll('.rc').forEach((c) => c.classList.remove('hl', 'win')); }

  /* ---- Roue ---- */
  let rotorAngle = 0;   // angle visuel (mod 360) après le dernier tirage
  const setT = (el, dur, ease) => { el.style.transition = dur ? `transform ${dur}s ${ease}` : 'none'; };

  /* Pendant les mises la roue, rangée sur le côté droit, tourne doucement (6° par seconde) ; le tirage repart de cet angle. */
  let idleOn = false, idleLast = 0;
  function idleFrame(ts) {
    if (!idleOn) return;
    if (idleLast) {
      rotorAngle += ((ts - idleLast) / 1000) * 6;
      wheel.rotor.style.transform = `rotate(${rotorAngle}deg)`;
    }
    idleLast = ts;
    requestAnimationFrame(idleFrame);
  }
  function setIdle(on) {
    if (on === idleOn) return;
    idleOn = on; idleLast = 0;
    if (on) { stopDraw(); setT(wheel.rotor, 0); setT(wheel.ball, 0); wheel.ball.style.transform = 'rotate(0deg)'; requestAnimationFrame(idleFrame); }
  }

  /* Tirage : la roue tourne lentement et régulièrement, un tour en 18 s (WHEEL_SPEED, vitesse de la roulette de référence) ;
     la bille, lancée en sens inverse (BALL_START), ralentit sur la piste sans jamais repartir en arrière. La roue ralentit
     en douceur à partir de WHEEL_SLOW_AT secondes avant la fin et s'arrête quand la bille tombe ; la bille finit de ralentir
     à partir de SLOW_AT (BALL_SLOW → 0) et s'arrête juste au-dessus de la case du numéro tiré. CATCH secondes avant la fin
     elle tombe tout droit dans cette case (LAND : elle y est) ; ensuite plus rien ne bouge, résultat compris : la bille ne
     revient pas en arrière avec la roue. Comme avant, la chute a lieu en haut de la roue (END_ANGLE) : la bille arrive
     du haut de l'écran dans sa case. Tout est
     calculé d'après l'heure : un écran ouvert en cours de tirage ou de résultat est au bon endroit. Le début du tirage est
     caché par l'écran du logo : roue et bille y prennent leur position de départ. */
  const WHEEL_SPEED = 20, BALL_START = 450, BALL_SLOW = 120, END_ANGLE = 0;   // degrés par seconde ; la chute se fait en haut
  const WHEEL_SLOW_AT = 8, SLOW_AT = 5.5, CATCH = 4, LAND = 3;   // secondes avant la fin du tirage (voir #ball.drop dans le CSS)
  const DROP_ANIM_AT = CATCH;
  let drawAnim = 0;
  function stopDraw() { if (drawAnim) cancelAnimationFrame(drawAnim); drawAnim = 0; }
  /** Angles de la roue et de la bille au temps t (secondes depuis le début du tirage ; au-delà de T pendant le résultat). */
  function drawPose(k, T, t) {
    const W = WHEEL_SPEED, B0 = BALL_START, Bd = BALL_SLOW;
    const tc = Math.max(1, T - CATCH), td = Math.min(tc - .3, Math.max(.5, T - SLOW_AT)), ts = Math.min(td, Math.max(0, T - WHEEL_SLOW_AT));
    const S = tc - ts, L = tc - td;
    /* chemin de la roue : vitesse W, puis W·(1 + cos)/2 jusqu'à l'arrêt en tc */
    const wheelPath = (u) => (u <= ts ? W * u
      : u >= tc ? W * ts + W * S / 2
      : W * ts + W * ((u - ts) + (S / Math.PI) * Math.sin(Math.PI * (u - ts) / S)) / 2);
    /* chemin de la bille : de B0 à BALL_SLOW sur la piste, puis jusqu'à l'arrêt en tc (toujours vers l'avant) */
    const ballPath = (u) => (u <= td
      ? B0 * u + (Bd - B0) * u * u / (2 * td)
      : B0 * td + (Bd - B0) * td / 2 + Bd * L * (1 - Math.pow(1 - Math.min(1, (u - td) / L), 3)) / 3);
    const r = END_ANGLE - k * th + wheelPath(T) - wheelPath(Math.min(t, T));   // à tc, la case du numéro est à END_ANGLE
    const b = END_ANGLE - ballPath(tc) + ballPath(Math.min(t, tc));            // à tc, la bille est au-dessus, arrêtée
    return { r, b };
  }
  function runDraw(k, T, t0) {
    stopDraw();
    const rotor = wheel.rotor, ball = wheel.ball, start = performance.now() - t0 * 1000;
    setT(rotor, 0); setT(ball, 0);
    rotorAngle = -k * th;
    const frame = (now) => {
      const p = drawPose(k, T, (now - start) / 1000);
      rotor.style.transform = `rotate(${p.r}deg)`;
      ball.style.transform = `rotate(${p.b}deg)`;
      drawAnim = requestAnimationFrame(frame);
    };
    frame(performance.now());
  }
  function spin(s, n) {
    wheel.ballDot.classList.remove('in', 'drop');
    runDraw(R.ORDER.indexOf(n), s.dur, s.t);
  }
  /* Écran ouvert pendant le résultat : la bille est déjà dans sa case, la roue continue de tourner. */
  function settle(n, s) {
    runDraw(R.ORDER.indexOf(n), PP.GAMES.roulette.draw, PP.GAMES.roulette.draw + s.t);
    wheel.ballDot.style.animationDelay = '';
    wheel.ballDot.classList.add('in');
  }

  /* Derniers résultats, et sur la roue le nombre de sorties de chaque numéro (400 derniers tirages) : chaque boule
     sortie ajoute 1 à son numéro, allonge sa barre et peut changer sa couleur. */
  let statsKey = '';
  function renderLatest(s) {
    PP.recent('roulette', s, 10).then((list) => {
      $('latest').innerHTML = '<span>LATEST RESULTS</span>' + list.slice(0, 10).map((r) => `<span class="chip ${R.color(r.n)}">${r.n}</span>`).join('');
    });
    const key = (statsKey = s.day + ':' + s.round + ':' + s.phase);
    PP.rouletteStats(s).then((st) => { if (st && key === statsKey) wheel.setStats(st.counts, st.draws); });
  }

  /* Le résultat vient du serveur au début du tirage ; on applique la phase d'après l'heure d'arrivée. */
  function show(res, first) {
    const s = PP.state('roulette');
    if (s.phase === 'draw') { clearFocus(); spin(s, res.n); }
    if (s.phase === 'result') {
      if (first) settle(res.n, s); else wheel.ballDot.classList.add('in');
      const keys = new Set(R.winKeys(res.n));
      tableEl.classList.remove('focus');   // résultat : toute la table reste visible, les mises gagnantes ressortent
      tableEl.querySelectorAll('.rc').forEach((c) => { const w = keys.has(c.dataset.key); c.classList.toggle('win', w); c.classList.toggle('hl', w); });
      const num = $('resNum'); num.textContent = res.n; num.className = 'num ' + R.color(res.n);
    }
  }

  PP.run('roulette', {
    onPhase(s, first) {
      stage.dataset.phase = s.phase;
      renderLatest(s);
      setIdle(s.phase === 'bet');
      if (s.phase === 'bet') { clearFocus(); wheel.ballDot.classList.remove('in', 'drop'); wheel.ballDot.style.animationDelay = ''; return; }
      const key = (cur = s.day + ':' + s.round);
      PP.load('roulette', s.day, s.round).then((res) => { if (res && cur === key) show(res, first); });
    },
    onTick(s) {
      setTop(s);
      /* Compte à rebours des mises : au-dessus de la roue, puis dans son cœur pendant les 20 dernières secondes. */
      const inside = s.phase === 'bet' && s.left <= 20, above = s.phase === 'bet' && s.left > 20;
      if (s.phase === 'bet') { const list = sequence(s); const i = Math.min(list.length - 1, Math.floor(s.t / (s.dur / list.length))); showInfo(list[i], s.day + ':' + s.round + ':' + i); }
      /* Écran du logo, comme sur l'écran de référence : à l'ouverture du tirage, puis entre la fin du résultat et les mises suivantes. */
      $('splash').classList.toggle('on', (s.phase === 'draw' && s.t < 3.5) || (s.phase === 'result' && s.left < 1.4) || (s.phase === 'bet' && s.t < 0.8));
      hub.textContent = inside ? PP.clock(s.left) : '';
      hub.classList.toggle('on', inside);
      clock.textContent = above ? PP.clock(s.left) : '';
      clock.classList.toggle('on', above);
      /* La bille rebondit sur les butées puis tombe dans la case sur les dernières secondes du tirage. */
      /* La bille quitte la piste DROP_AT s avant la fin ; un écran ouvert pendant la descente la reprend au bon moment. */
      if (s.phase === 'draw' && s.left < DROP_ANIM_AT && !wheel.ballDot.classList.contains('drop')) {
        wheel.ballDot.style.animationDelay = Math.min(0, s.left - DROP_ANIM_AT) + 's';
        wheel.ballDot.classList.add('drop');
      }
      if (s.phase === 'draw' && s.left < LAND) wheel.ballDot.classList.add('in');
    },
  });
});
