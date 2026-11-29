/* Skill Lab — a development tool, not part of the game.
 *
 * The library half is GENERATED from the live game data (see
 * tools/dump_skills.js and tools/build_skill_lab.py); this file is the
 * logic and is written by hand. Keeping them apart means regenerating
 * the data after a balance pass does not churn a thousand lines of
 * behaviour, and editing behaviour does not need a regenerate.
 *
 * Everything you make here lives in localStorage until you export it.
 * The lab never writes to the game: it produces a spec, and the spec is
 * what gets implemented.
 */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const esc = (s) => String(s == null ? '' : s);
  const KINDS = [
    ['s1', '1st skill'], ['s2', '2nd skill'], ['s3', '3rd skill'],
    ['passive', 'Passive'], ['positional', 'Positional'], ['draft', 'My drafts'],
  ];
  const SLOT_ORDER = ['s1', 's2', 's3', 'passive', 'positional'];
  const SLOT_LABEL = { s1: '1st skill', s2: '2nd skill', s3: '3rd skill',
    passive: 'Passive', positional: 'Positional' };
  const STATS = ['hp', 'atk', 'def', 'speed'];
  const LS = { drafts: 'skilllab_drafts', templates: 'skilllab_templates' };

  const readLS = (k, fallback) => {
    try { return JSON.parse(localStorage.getItem(k)) ?? fallback; }
    catch (e) { return fallback; }
  };
  const writeLS = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full/blocked */ }
  };

  // ---- state ------------------------------------------------------
  let drafts = readLS(LS.drafts, []);          // skills invented here
  let templates = readLS(LS.templates, {});    // saved hero templates
  let filter = { kind: 's1', q: '', element: '', sect: '', rarity: '' };
  let picked = null;                           // click-to-place fallback
  const blank = () => ({ name: '', rarity: 3, element: '', sect: '', role: '',
    // `source` is the hero this statline came from, if it is still
    // untouched. A loaded hero's stats are what js/data/balance.js
    // ALREADY produced, so running the pass over them again would round
    // HP to the nearest 5 a second time -- which at Lv100 10-star is a
    // visible 140 HP of drift on a number that is supposed to BE the
    // game's. While the line is pristine the lab shows the real values
    // and skips the pass; the moment you edit one, the pass is exactly
    // what you want to see.
    source: null,
    stats: { hp: 1400, atk: 180, def: 120, speed: 110 },
    slots: { s1: null, s2: null, s3: null, passive: null, positional: null } });
  let T = blank();

  const allSkills = () => DATA.skills.concat(drafts);
  const byUid = (uid) => allSkills().find((s) => s.uid === uid) || null;

  // ---- the game's own arithmetic ----------------------------------
  // Mirrors js/progression.js and js/data/balance.js. The CONSTANTS are
  // not copied -- they ride in DATA.balance, read off the live modules
  // when the page was built -- so a retune moves this preview with it.
  const B = DATA.balance;

  function power(st) {
    const offence = (st.atk || 1) *
      (1 + (st.critChance ?? B.critChance) * ((st.critDamage ?? B.critDamage) - 1));
    const durability = (st.hp || 1) * (1 + (st.def || 0) / 300);
    return Math.round(Math.sqrt(offence * durability) * ((st.speed || 100) / 100));
  }
  const statMult = (level, stars) =>
    (1 + B.perLevel * (level - 1)) * Math.pow(B.perStar, stars - B.anchor);
  const scaled = (st, level, stars) => {
    const m = statMult(level, stars);
    return { hp: Math.round(st.hp * m), atk: Math.round(st.atk * m),
      def: Math.round(st.def * m), speed: st.speed };
  };

  // js/data/balance.js REWRITES what you author. HP/ATK/DEF are scaled
  // together until the hero lands on one shared budget, then multiplied
  // by what the shelf is worth; speed is left alone and the ratios
  // survive both steps. Solved by bisection because power is a
  // geometric mean, so it is not linear in the stats -- the same way
  // the game solves it.
  function balanced(st, rarity) {
    const shelf = B.shelf[String(rarity)] ?? 1;
    let lo = 0.2;
    let hi = 5;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const at = power({ ...st, hp: st.hp * mid, atk: st.atk * mid, def: st.def * mid });
      if (at < B.target) lo = mid; else hi = mid;
    }
    const f = ((lo + hi) / 2) * shelf;
    return { hp: Math.round((st.hp * f) / 5) * 5, atk: Math.round(st.atk * f),
      def: Math.round(st.def * f), speed: st.speed };
  }

  // ---- formatting -------------------------------------------------
  const pct = (n) => `${Math.round(n * 1000) / 10}%`;
  function factText(kind, v) {
    if (v === null || v === undefined) return '—';
    if (kind === 'pct') return pct(v);
    if (kind === 'signed') return (v < 1 ? '-' : '+') + pct(Math.abs(1 - v));
    if (kind === 'turns') return `${v}t`;
    return String(v);
  }
  const kindTag = (k) => (k === 'draft' ? 'DRAFT' : (SLOT_LABEL[k] || k).toUpperCase());

  // Positionals ship without art -- a hex is a place, not a spell -- so
  // they get a lettered tile rather than an <img>. An empty src is NOT
  // the same as no image: the browser re-requests the page itself for
  // one, which is a wasted round trip and a 404 in the console.
  function thumb(s, size) {
    const px = size || 30;
    if (s.icon) {
      const img = el('img', 'ic');
      img.src = `../${s.icon}`;
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = () => { img.style.visibility = 'hidden'; };
      if (size) img.style.cssText = `width:${px}px;height:${px}px;flex-basis:${px}px`;
      return img;
    }
    const box = el('div', 'ic', (s.position || s.kind || '?')[0].toUpperCase());
    box.style.cssText = `width:${px}px;height:${px}px;flex-basis:${px}px;display:flex;` +
      `align-items:center;justify-content:center;font-family:var(--mono);` +
      `font-size:${Math.round(px / 2.2)}px;color:var(--positional);` +
      'border:1px solid var(--line)';
    return box;
  }

  // ---- library ----------------------------------------------------
  function matches(s) {
    if (filter.kind && (s.kind !== filter.kind)) return false;
    if (filter.element && (!s.owner || s.owner.element !== filter.element)) return false;
    if (filter.sect && (!s.owner || s.owner.sect !== filter.sect)) return false;
    if (filter.rarity && (!s.owner || String(s.owner.rarity) !== filter.rarity)) return false;
    const q = filter.q.trim().toLowerCase();
    if (!q) return true;
    const hay = [s.name, s.description, s.id, s.targeting, s.position,
      s.owner && s.owner.name, s.owner && s.owner.sect,
      ...(s.users || []),          // a hex belongs to everyone standing in it

      ...(s.effects || []).map((e) => e.type),
      ...(s.selfEffects || []).map((e) => e.type),
      ...Object.keys(s.hooks || {}),
      ...(s.levelUps || []).flatMap((r) => Object.keys(r))].join(' ').toLowerCase();
    return hay.includes(q);
  }

  function skillCard(s) {
    const c = el('div', `card k-${s.kind}`);
    c.draggable = true;
    c.dataset.uid = s.uid;
    c.appendChild(thumb(s));
    const body = el('div', 'cbody');
    const name = el('div', 'cname');
    name.appendChild(el('span', null, s.name));
    name.appendChild(el('span', 'tag', kindTag(s.kind)));
    if (s.owner) name.appendChild(el('span', 'tag', `${s.owner.name} ${s.owner.rarity}★`));
    if (s.kind === 'positional' && s.position) name.appendChild(el('span', 'tag', s.position));
    // A positional is shared -- one hex, up to six heroes stand in it --
    // so it has `users` where a skill has an `owner`. It used to say
    // only "3 users", which named nobody; the whole point of the
    // library is knowing who a thing belongs to.
    if (s.kind === 'positional' && s.users && s.users.length) {
      name.appendChild(el('span', 'tag',
        s.users.length === 1 ? s.users[0] : `${s.users.length} heroes`));
    }
    body.appendChild(name);
    body.appendChild(el('div', 'cdesc', s.description));
    const bits = [];
    if (s.cooldown !== null && s.cooldown !== undefined) bits.push(`cd ${s.cooldown}`);
    if (s.targeting) bits.push(s.targeting);
    if (s.ladder) bits.push(`Lv0–${s.ladder.cap}`);
    if (s.hooks && Object.keys(s.hooks).length) bits.push(Object.keys(s.hooks).join(' '));
    // With more than one, the chip above carries the count and the
    // names go here in full -- six is the most any hex has.
    if (s.kind === 'positional' && s.users && s.users.length > 1) {
      bits.push(s.users.join(', '));
    }
    if (bits.length) body.appendChild(el('div', 'cmeta', bits.join(' · ')));
    c.appendChild(body);

    c.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', s.uid);
      e.dataTransfer.effectAllowed = 'copy';
      c.classList.add('dragging');
    });
    c.addEventListener('dragend', () => c.classList.remove('dragging'));
    // Click selects (so a slot can be clicked next) and shows detail on
    // the second click -- drag is unavailable on touch, and a tool you
    // cannot use on a tablet is a tool you use less.
    c.addEventListener('click', () => {
      if (picked === s.uid) { showDetail(s); return; }
      picked = s.uid;
      renderList();
    });
    if (picked === s.uid) c.classList.add('sel');
    return c;
  }

  function renderList() {
    const list = $('list');
    list.textContent = '';
    const hits = allSkills().filter(matches);
    $('listcount').textContent =
      `${hits.length} of ${allSkills().length} — ${picked ? 'click a slot to place, or click again for detail' : 'drag onto a slot, or click to pick'}`;
    const frag = document.createDocumentFragment();
    for (const s of hits.slice(0, 400)) frag.appendChild(skillCard(s));
    if (hits.length > 400) {
      frag.appendChild(el('div', 'cmeta', `…and ${hits.length - 400} more — narrow the search`));
    }
    list.appendChild(frag);
  }

  function renderKinds() {
    const box = $('kinds');
    box.textContent = '';
    for (const [k, label] of KINDS) {
      const n = (k === 'draft' ? drafts : DATA.skills).filter((s) => s.kind === k ||
        (k === 'draft' && s.kind === 'draft')).length;
      const b = el('button', `chip${filter.kind === k ? ' on' : ''}`, `${label} ${n}`);
      b.onclick = () => { filter.kind = k; renderKinds(); renderList(); };
      box.appendChild(b);
    }
  }

  // ---- detail -----------------------------------------------------
  function showDetail(s) {
    $('d-title').textContent = s.name;
    const b = $('d-body');
    b.textContent = '';
    const head = el('div', 'row');
    head.appendChild(thumb(s, 44));
    const meta = el('div');
    meta.appendChild(el('div', null, s.description));
    const bits = [kindTag(s.kind)];
    if (s.owner) bits.push(`${s.owner.name} · ${s.owner.rarity}★ · ${s.owner.element}` +
      (s.owner.sect ? ` · ${s.owner.sect}` : ''));
    if (s.cooldown !== null && s.cooldown !== undefined) bits.push(`cooldown ${s.cooldown}`);
    if (s.targeting) bits.push(s.targeting);
    if (s.position) bits.push(`${s.position} hex`);
    meta.appendChild(el('div', 'cmeta', bits.join(' · ')));
    head.appendChild(meta);
    b.appendChild(head);

    if (s.ladder && s.ladder.cols.length) {
      b.appendChild(el('h3', null, 'Level ladder'));
      const t = el('table');
      const thead = el('thead');
      const hr = el('tr');
      hr.appendChild(el('th', null, 'Lv'));
      for (const c of s.ladder.cols) hr.appendChild(el('th', null, c.label));
      thead.appendChild(hr); t.appendChild(thead);
      const tb = el('tbody');
      s.ladder.rows.forEach((row, lvl) => {
        const tr = el('tr');
        tr.appendChild(el('td', null, String(lvl)));
        row.forEach((v, i) => {
          const prev = lvl ? s.ladder.rows[lvl - 1][i] : v;
          const td = el('td', v !== prev ? 'up' : null, factText(s.ladder.cols[i].kind, v));
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      });
      t.appendChild(tb);
      b.appendChild(t);
    }
    if (s.levelUps && s.levelUps.length) {
      b.appendChild(el('h3', null, 'Rungs'));
      b.appendChild(el('div', 'cmeta', s.levelUps
        .map((r, i) => `${i + 1}. ${Object.entries(r).map(([k, v]) => `${k} ${v}`).join(', ')}`)
        .join('  ·  ')));
    }
    if (s.users && s.users.length) {
      b.appendChild(el('h3', null, `Stood in by ${s.users.length}`));
      b.appendChild(el('div', 'cmeta', s.users.join(', ')));
    }
    b.appendChild(el('h3', null, 'Definition'));
    const defn = { id: s.id, name: s.name, icon: s.icon, description: s.description };
    if (s.cooldown !== null && s.cooldown !== undefined) defn.cooldown = s.cooldown;
    if (s.targeting) defn.targeting = s.targeting;
    if (s.animation) defn.animation = s.animation;
    if (s.impact) defn.impact = s.impact;
    if (s.effects && s.effects.length) defn.effects = s.effects;
    if (s.selfEffects && s.selfEffects.length) defn.selfEffects = s.selfEffects;
    if (s.levelUps && s.levelUps.length) defn.levelUps = s.levelUps;
    if (s.hooks) defn.hooks = s.hooks;
    if (s.position) defn.position = s.position;
    b.appendChild(Object.assign(el('pre'), { textContent: JSON.stringify(defn, null, 2) }));
    $('dlg-detail').showModal();
  }

  // ---- bench ------------------------------------------------------
  function place(slot, uid) {
    const s = byUid(uid);
    if (!s) return;
    // A positional is not a passive and a 3rd skill is not a 1st: the
    // slot only takes its own kind, so a drag cannot quietly produce a
    // template that could never be built.
    const want = slot === 'passive' ? ['passive'] : slot === 'positional' ? ['positional']
      : ['s1', 's2', 's3'];
    if (!want.includes(s.kind) && s.kind !== 'draft') return flash(slot);
    if (s.kind === 'draft' && s.slotKind && !want.includes(s.slotKind)) return flash(slot);
    T.slots[slot] = uid;
    picked = null;
    renderBench(); renderList();
  }
  function flash(slot) {
    const n = document.querySelector(`[data-slot="${slot}"]`);
    if (!n) return;
    n.style.borderColor = 'var(--danger)';
    setTimeout(() => { n.style.borderColor = ''; }, 400);
  }

  function renderSlots() {
    const box = $('slots');
    box.textContent = '';
    for (const slot of SLOT_ORDER) {
      const wrap = el('div', 'slot');
      wrap.dataset.slot = slot;
      const head = el('div', 'slot-head');
      head.appendChild(el('span', null, SLOT_LABEL[slot]));
      const uid = T.slots[slot];
      if (uid) {
        const x = el('button', null, '✕');
        x.style.padding = '0 6px';
        x.onclick = () => { T.slots[slot] = null; renderBench(); };
        head.appendChild(x);
      }
      wrap.appendChild(head);
      const s = uid ? byUid(uid) : null;
      if (s) {
        wrap.classList.add('filled');
        const c = skillCard(s);
        c.draggable = false;
        c.style.cursor = 'pointer';
        wrap.appendChild(c);
      } else {
        wrap.appendChild(el('div', 'slot-empty', 'drop a skill here'));
      }
      wrap.addEventListener('dragover', (e) => { e.preventDefault(); wrap.classList.add('over'); });
      wrap.addEventListener('dragleave', () => wrap.classList.remove('over'));
      wrap.addEventListener('drop', (e) => {
        e.preventDefault(); wrap.classList.remove('over');
        place(slot, e.dataTransfer.getData('text/plain'));
      });
      wrap.addEventListener('click', () => { if (picked) place(slot, picked); });
      box.appendChild(wrap);
    }
  }

  function renderStats() {
    const box = $('stats');
    box.textContent = '';
    for (const k of STATS) {
      const lab = el('label', null, k.toUpperCase());
      const inp = el('input');
      inp.type = 'number';
      inp.value = T.stats[k];
      inp.oninput = () => {
        T.stats[k] = Number(inp.value);
        T.source = null;            // edited: the balance pass applies again
        renderPreview(); renderBudget(); renderChecks();
      };
      lab.appendChild(inp);
      const r = DATA.statRanges[k];
      if (r) lab.appendChild(el('span', 'hint', `roster ${r.min}–${r.max}`));
      box.appendChild(lab);
    }
  }

  // ---- the house rules --------------------------------------------
  // These are the project's own conventions, checked here so a template
  // is judged before it becomes code rather than after.
  function checks() {
    const out = [];
    const add = (state, text) => out.push({ state, text });
    const filled = SLOT_ORDER.filter((k) => k !== 'passive' && k !== 'positional')
      .map((k) => T.slots[k]).filter(Boolean);
    const want = T.rarity <= 1 ? 1 : T.rarity === 2 ? 2 : 3;
    add(filled.length === want ? 'pass' : 'fail',
      `${T.rarity}★ wants ${want} skill${want === 1 ? '' : 's'}; ${filled.length} placed`);

    const s1 = T.slots.s1 ? byUid(T.slots.s1) : null;
    if (s1) {
      add(s1.cooldown === 0 ? 'pass' : 'fail',
        `1st skill cooldown is ${s1.cooldown} (must be 0 — it is the filler)`);
    }
    for (const slot of ['s1', 's2', 's3']) {
      const s = T.slots[slot] ? byUid(T.slots[slot]) : null;
      if (!s || !s.levelUps) continue;
      const want2 = { s1: 5, s2: 6, s3: 7 }[slot];
      add(s.levelUps.length === want2 ? 'pass' : 'warn',
        `${SLOT_LABEL[slot]} has ${s.levelUps.length} rungs (slot wants ${want2})`);
      const cd = s.levelUps.filter((r) => r.cooldown !== undefined)
        .reduce((n, r) => n + r.cooldown, 0);
      if (cd) {
        const floor = (s.cooldown || 0) + cd;
        add(cd === -2 ? 'pass' : 'warn', `${SLOT_LABEL[slot]} cooldown rungs total ${cd} (want -2)`);
        add(floor > 0 ? 'pass' : 'fail',
          `${SLOT_LABEL[slot]} cooldown floors at ${floor} (must stay above 0)`);
      }
      for (const e of [...(s.effects || []), ...(s.selfEffects || [])]) {
        if (e.chance !== undefined && Math.abs(e.chance - 0.5) > 1e-9) {
          add('warn', `${SLOT_LABEL[slot]}: a gate opens at ${e.chance}, house rule is 0.5`);
        }
        if ('defIgnore' in e) add('fail', `${SLOT_LABEL[slot]}: defIgnore is a dead key — use ignoreDef`);
        if (e.type === 'dot' && e.flavor === 'burn' && e.targetHpPct !== 0.03) {
          add('fail', `${SLOT_LABEL[slot]}: every burn ticks 3% of target max HP`);
        }
      }
      const gate = s.levelUps.filter((r) => r.debuffChance !== undefined)
        .reduce((n, r) => n + r.debuffChance, 0);
      const base = (s.effects || []).find((e) => e.chance !== undefined);
      if (gate && base) {
        const top = Math.round((base.chance + gate) * 100) / 100;
        add(top === 1 ? 'pass' : 'warn',
          `${SLOT_LABEL[slot]}: gate ladders to ${Math.round(top * 100)}% (want exactly 100%)`);
      }
      // 5% steps, except HP-priced ticks, which move in 1% steps.
      for (const r of s.levelUps) {
        for (const [k, v] of Object.entries(r)) {
          if (k === 'cooldown' || k === 'duration' || typeof v !== 'number') continue;
          const hpPriced = (s.effects || []).some((e) => e.targetHpPct !== undefined);
          const step = hpPriced && k === 'debuffPower' ? 0.01 : 0.05;
          if (Math.abs((v / step) - Math.round(v / step)) > 1e-9) {
            add('warn', `${SLOT_LABEL[slot]}: rung ${k} ${v} is not a multiple of ${step}`);
          }
        }
      }
    }
    add(T.slots.passive ? 'pass' : 'warn', T.slots.passive ? 'passive set' : 'no passive');
    add(T.slots.positional ? 'pass' : 'warn',
      T.slots.positional ? 'positional set' : 'no positional hex');

    // A name already on the roster is a collision the suite will catch
    // later; catching it here is cheaper.
    const names = new Set(DATA.skills.map((s) => s.name.toLowerCase()));
    for (const slot of SLOT_ORDER) {
      const s = T.slots[slot] ? byUid(T.slots[slot]) : null;
      if (s && s.kind === 'draft' && names.has(s.name.toLowerCase())) {
        add('fail', `"${s.name}" is already a skill name on the roster`);
      }
    }
    for (const k of STATS) {
      const r = DATA.statRanges[k];
      if (!(T.stats[k] > 0)) {
        // The balance pass solves for a scale factor on HP/ATK/DEF; a
        // zero among them cannot be scaled into anything and the
        // statline has no ratio left to preserve.
        add('fail', `${k.toUpperCase()} is ${T.stats[k]} — the budget pass has nothing to scale`);
      } else if (r && (T.stats[k] < r.min || T.stats[k] > r.max)) {
        add('warn', `${k.toUpperCase()} ${T.stats[k]} is outside the roster's ${r.min}–${r.max}`);
      }
    }
    // The budget cannot be OVERSPENT -- the pass sees to that -- so the
    // check is whether the line lands where its shelf-mates land, and
    // whether the points are spread like the bucket it will be measured
    // in. Bands are read off the roster: the 520-times-shelf formula is
    // only exact at 3 stars, because the shelf scales stats and power
    // is superlinear in that scale.
    if (STATS.every((k) => T.stats[k] > 0)) {
      const balStats = pristineHero() ? pristineHero().stats : balanced(T.stats, T.rarity);
      const band = shelfBand(T.rarity);
      if (band) {
        const got = power(balStats);
        add(got >= band.min - 2 && got <= band.max + 2 ? 'pass' : 'warn',
          `lands at ${got} power; the ${T.rarity}★ shelf sits at ${band.min}–${band.max}`);
      }
      const co = cohortOf();
      for (const k of STATS) {
        if (!co.med[k]) continue;
        const ratio = balStats[k] / co.med[k];
        if (ratio > 1.6 || ratio < 0.625) {
          add('warn', `${k.toUpperCase()} is ×${ratio.toFixed(2)} the ${co.label} median`);
        }
      }
    }
    return out;
  }

  function renderChecks() {
    const box = $('checks');
    box.textContent = '';
    for (const c of checks()) {
      const row = el('div', `check ${c.state}`);
      row.appendChild(el('span', 'mark', c.state === 'pass' ? '✓' : c.state === 'fail' ? '✕' : '!'));
      row.appendChild(el('span', null, c.text));
      box.appendChild(row);
    }
  }

  // ---- stat & power preview ----------------------------------------
  let grade = { level: B.grade.level, stars: B.grade.stars };

  // The hero this template is still an untouched copy of, or null.
  function pristineHero() {
    if (!T.source) return null;
    const h = DATA.heroes.find((x) => x.id === T.source);
    if (!h || h.rarity !== T.rarity) return null;
    const same = STATS.every((k) => Number(T.stats[k]) === Number(h.stats[k]));
    return same ? h : null;
  }

  function renderPreview() {
    const box = $('preview');
    box.textContent = '';
    const wrap = el('div', 'prev');

    const head = el('div', 'prev-head');
    head.appendChild(el('span', null, 'Preview at'));
    const lv = Object.assign(el('input'), { type: 'number', value: grade.level, min: 1, max: 100 });
    const st = Object.assign(el('input'), { type: 'number', value: grade.stars, min: 1, max: 10 });
    const regrade = () => {
      renderPreview(); renderCurve(); renderLanes();
      if (rosterOpen()) renderRoster();
    };
    lv.oninput = () => { grade.level = Math.max(1, Number(lv.value) || 1); regrade(); };
    st.oninput = () => { grade.stars = Math.max(1, Number(st.value) || 1); regrade(); };
    head.append(lv, el('span', null, 'Lv'), st, el('span', null, 'star'));
    wrap.appendChild(head);

    // What you typed, what the balance pass makes of it, and what that
    // is worth at the grade above -- unless this is still an untouched
    // copy of a real hero, in which case the stats ARE the pass's own
    // output and are used as they stand.
    const authored = T.stats;
    const live = pristineHero();
    const bal = live ? { ...live.stats } : balanced(authored, T.rarity);
    const top = scaled(bal, grade.level, grade.stars);
    const pw = power(top);
    head.appendChild(el('span', 'cmeta',
      live ? `· ${live.name} as the game has them` : '· after the balance pass'));

    const grid = el('div', 'prev-grid');
    for (const k of STATS) {
      const cell = el('div', 'pv');
      cell.appendChild(el('div', 'k', k));
      cell.appendChild(el('div', 'v', top[k].toLocaleString()));
      // Speed is identity through the whole pipeline; the other three
      // get rewritten, so say by how much rather than quietly differing
      // from the number in the box above.
      if (k === 'speed') {
        cell.appendChild(el('div', 'd', 'as authored'));
      } else if (live) {
        cell.appendChild(el('div', 'd', `base ${bal[k].toLocaleString()}`));
      } else {
        const delta = Math.round((bal[k] / authored[k] - 1) * 100);
        const d = el('div', 'd', `base ${bal[k].toLocaleString()} (${delta >= 0 ? '+' : ''}${delta}%)`);
        d.className = `d`;
        cell.appendChild(d);
      }
      grid.appendChild(cell);
    }
    const pcell = el('div', 'pv power');
    pcell.appendChild(el('div', 'k', 'power'));
    pcell.appendChild(el('div', 'v', pw.toLocaleString()));

    // Where that sits on the roster, at the same grade, so the number
    // means something without a second tab open.
    const peers = DATA.heroes.map((h) => power(scaled(h.stats, grade.level, grade.stars)))
      .sort((a, b) => b - a);
    const rank = peers.filter((x) => x > pw).length + 1;
    const cohort = DATA.heroes.filter((h) => h.rarity === T.rarity);
    const cMed = cohort.length
      ? cohort.map((h) => power(scaled(h.stats, grade.level, grade.stars)))
        .sort((a, b) => a - b)[Math.floor(cohort.length / 2)]
      : 0;
    const vs = cMed ? Math.round((pw / cMed - 1) * 100) : 0;
    pcell.appendChild(el('div', 'd',
      `#${rank} of ${peers.length} · ${vs >= 0 ? '+' : ''}${vs}% vs ${T.rarity}★ median`));
    const bar = el('div', 'bar');
    const fill = el('i');
    fill.style.width = `${Math.max(2, Math.min(100, 100 - (rank / peers.length) * 100))}%`;
    bar.appendChild(fill);
    pcell.appendChild(bar);
    grid.appendChild(pcell);

    wrap.appendChild(grid);
    box.appendChild(wrap);
  }

  // ---- stat budget --------------------------------------------------
  // js/data/balance.js solves every hero onto ONE power budget and then
  // multiplies the finished stats by what their shelf is worth. So the
  // magnitudes you type are not what ships: what survives the pass is
  // the RATIO between HP, ATK and DEF, and speed, which the pass leaves
  // alone and which is therefore paid for entirely out of the other
  // three.
  //
  // The shelf multiplies STATS, not power, and power is superlinear in
  // that scale because durability carries a (1 + def/300) term. So a
  // 5-star does NOT land on 520 x 1.25: measured, the shelf sits at
  // 662-688. Every band here is therefore read off the roster rather
  // than computed from the formula, which is only exact at 3 stars.
  function shelfBand(rarity) {
    const v = DATA.heroes.filter((h) => h.rarity === rarity)
      .map((h) => power(h.stats)).sort((a, b) => a - b);
    if (!v.length) return null;
    return { n: v.length, min: v[0], max: v[v.length - 1], med: v[Math.floor(v.length / 2)] };
  }

  function cohortOf() {
    const live = pristineHero();
    const arch = live ? live.archetype : null;
    const heroes = DATA.heroes.filter((h) => (arch ? h.archetype === arch : h.rarity === T.rarity));
    const med = {};
    for (const k of STATS) {
      const v = heroes.map((h) => h.stats[k]).sort((a, b) => a - b);
      med[k] = v.length ? v[Math.floor(v.length / 2)] : 0;
    }
    return { label: arch ? arch.replace('_', ' ') : `${T.rarity}\u2605`, n: heroes.length, med };
  }

  function renderBudget() {
    const box = $('budget');
    if (!box) return;
    box.textContent = '';
    const wrap = el('div', 'bud');
    wrap.appendChild(el('h4', null, 'Stat budget'));

    const authored = T.stats;
    const live = pristineHero();
    const bal = live ? { ...live.stats } : balanced(authored, T.rarity);
    const got = power(bal);
    const band = shelfBand(T.rarity);
    const scale = authored.hp ? bal.hp / authored.hp : 1;

    const line = (k, v, cls) => {
      const r = el('div', 'budline');
      r.appendChild(el('span', null, k));
      r.appendChild(el('b', cls || null, v));
      wrap.appendChild(r);
    };

    const inBand = band && got >= band.min - 2 && got <= band.max + 2;
    line('Your line lands at', `${got} power`, inBand ? 'lift' : 'cut');
    if (band) {
      line(`The ${T.rarity}\u2605 shelf sits at`, `${band.min}\u2013${band.max} (median ${band.med})`);
    }
    line('Pass rescales you by', `\u00d7${scale.toFixed(3)}`);
    wrap.appendChild(el('div', 'cmeta',
      'Solved onto one budget, then the finished stats are multiplied by the shelf. ' +
      'The magnitudes you type are rewritten; the ratios and speed are what you own.'));

    // What speed costs, in the only currency the budget has.
    const lo = DATA.statRanges.speed.min;
    const hi = DATA.statRanges.speed.max;
    const atLo = balanced({ ...authored, speed: lo }, T.rarity);
    const atHi = balanced({ ...authored, speed: hi }, T.rarity);
    const mine = balanced({ ...authored, speed: authored.speed }, T.rarity);
    const spent = atLo.hp ? (1 - mine.hp / atLo.hp) : 0;
    const full = atLo.hp ? (1 - atHi.hp / atLo.hp) : 0;
    wrap.appendChild(el('h4', null, 'What speed costs'));
    line(`Speed ${authored.speed}`, `\u2212${Math.round(spent * 100)}% HP/ATK/DEF`);
    wrap.appendChild(el('div', 'cmeta',
      `Speed is the one stat the pass does not rewrite, and it is not free: the solver ` +
      `holds power at the budget, so every point comes out of the other three. Across the ` +
      `roster's ${lo}\u2013${hi} band the trade is worth ${Math.round(full * 100)}% of them.`));

    // Where the points went, against the bucket this hero is measured
    // in. Each stat as a multiple of that cohort's median -- the ratios
    // are what the pass preserves, so this is the part you actually
    // control.
    const co = cohortOf();
    wrap.appendChild(el('h4', null, `Allocation \u2014 vs ${co.label} median (${co.n})`));
    for (const k of STATS) {
      const ratio = co.med[k] ? bal[k] / co.med[k] : 1;
      const r = el('div', 'budline');
      r.appendChild(el('span', null, `${k.toUpperCase()} ${bal[k].toLocaleString()}`));
      const off = Math.abs(ratio - 1);
      r.appendChild(el('b', off > 0.4 ? 'cut' : null,
        `\u00d7${ratio.toFixed(2)} of ${co.med[k].toLocaleString()}`));
      wrap.appendChild(r);
      const bar = el('div', 'cohort');
      const you = el('i');
      // 1.0x sits mid-bar; the scale runs 0x to 2x.
      you.style.left = `${Math.max(0, Math.min(99, (ratio / 2) * 100))}%`;
      const mid = el('u');
      mid.style.left = '50%';
      bar.append(mid, you);
      wrap.appendChild(bar);
    }

    box.appendChild(wrap);
  }

  function renderBench() { renderSlots(); renderPreview(); renderBudget(); renderChecks(); }

  // ---- spec / export ----------------------------------------------
  function specText() {
    const lines = [];
    lines.push(`# Hero template — ${T.name || '(unnamed)'}`);
    lines.push(`${T.rarity}★ ${T.element || '?'}${T.role ? ' ' + T.role : ''}` +
      `${T.sect ? ' · ' + T.sect : ''}`);
    lines.push(`stats: ${STATS.map((k) => `${k} ${T.stats[k]}`).join(', ')}`);
    lines.push('');
    for (const slot of SLOT_ORDER) {
      const s = T.slots[slot] ? byUid(T.slots[slot]) : null;
      if (!s) { lines.push(`${SLOT_LABEL[slot]}: —`); continue; }
      const from = s.kind === 'draft' ? 'NEW (drafted in the lab)'
        : `copied from ${s.owner ? s.owner.name : 'the library'}`;
      lines.push(`${SLOT_LABEL[slot]}: ${s.name} [${from}]`);
      lines.push(`  ${s.description}`);
      if (s.cooldown !== null && s.cooldown !== undefined) {
        lines.push(`  cooldown ${s.cooldown}${s.targeting ? ', targeting ' + s.targeting : ''}`);
      }
      if (s.effects && s.effects.length) lines.push(`  effects: ${JSON.stringify(s.effects)}`);
      if (s.selfEffects && s.selfEffects.length) {
        lines.push(`  selfEffects: ${JSON.stringify(s.selfEffects)}`);
      }
      if (s.levelUps && s.levelUps.length) lines.push(`  levelUps: ${JSON.stringify(s.levelUps)}`);
      if (s.hooks && Object.keys(s.hooks).length) lines.push(`  hooks: ${JSON.stringify(s.hooks)}`);
    }
    const bad = checks().filter((c) => c.state !== 'pass');
    if (bad.length) {
      lines.push('', 'Checks not passing:');
      for (const c of bad) lines.push(`  ${c.state === 'fail' ? 'FAIL' : 'warn'}: ${c.text}`);
    }
    lines.push('', `(from the Skill Lab, library generated ${DATA.generated})`);
    return lines.join('\n');
  }

  function openText(title, text, actionLabel, onAction, note) {
    $('x-title').textContent = title;
    $('x-area').value = text;
    const btn = $('x-action');
    btn.textContent = actionLabel;
    btn.onclick = onAction;
    $('x-note').textContent = note || '';
    $('dlg-text').showModal();
  }

  // ---- authoring ---------------------------------------------------
  function openNew() {
    const b = $('n-body');
    b.textContent = '';
    const draft = { kind: 'draft', slotKind: 's2', uid: `draft:${Date.now()}`,
      id: '', name: '', icon: null, description: '', cooldown: 4, targeting: 'enemy',
      effects: [], levelUps: [], hooks: {} };

    const field = (label, node) => {
      const l = el('label', null, label);
      l.style.cssText = 'display:flex;flex-direction:column;gap:3px;font-size:10px;' +
        'letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin-bottom:8px';
      l.appendChild(node);
      b.appendChild(l);
      return node;
    };
    const sel = (opts, val) => {
      const s = el('select');
      for (const o of opts) {
        const op = el('option', null, o);
        op.value = o;
        if (o === val) op.selected = true;
        s.appendChild(op);
      }
      return s;
    };

    const kindSel = field('Slot', sel(['s1', 's2', 's3', 'passive', 'positional'], 's2'));
    const nameIn = field('Name', el('input'));
    const descIn = field('Description (the card text players read)', el('textarea'));
    descIn.rows = 2;
    const cdIn = field('Cooldown', Object.assign(el('input'), { type: 'number', value: 4 }));
    const targSel = field('Targeting', sel(DATA.vocab.targeting, 'enemy'));
    const posSel = field('Hex (positionals)', sel(['', ...DATA.vocab.positions], ''));

    b.appendChild(el('div', 'cmeta', 'Effects — type plus a JSON body, e.g. {"mult":1.25}'));
    const fxBox = el('div');
    b.appendChild(fxBox);
    const addFx = (type = 'damage', body = '{"mult":1.0}') => {
      const row = el('div', 'fx');
      const t = sel(DATA.vocab.effectTypes, type);
      const j = el('input');
      j.value = body;
      const x = el('button', 'danger', '✕');
      x.onclick = () => row.remove();
      row.append(t, j, x);
      fxBox.appendChild(row);
    };
    const addFxBtn = el('button', null, '+ effect');
    addFxBtn.onclick = () => addFx();
    b.appendChild(addFxBtn);

    b.appendChild(el('div', 'cmeta', 'Rungs — one per level-up, in order'));
    const rgBox = el('div');
    b.appendChild(rgBox);
    const addRung = (key = 'mult', val = '0.1') => {
      const row = el('div', 'fx');
      const k = sel(DATA.vocab.rungs, key);
      const v = el('input');
      v.value = val;
      const x = el('button', 'danger', '✕');
      x.onclick = () => row.remove();
      row.append(k, v, x);
      rgBox.appendChild(row);
    };
    const addRungBtn = el('button', null, '+ rung');
    addRungBtn.onclick = () => addRung();
    b.appendChild(addRungBtn);

    b.appendChild(el('div', 'cmeta', 'Hooks (passives and positionals) — key: value JSON'));
    const hookIn = el('input');
    hookIn.value = '{}';
    b.appendChild(hookIn);

    b.appendChild(el('div', 'cmeta', 'Icon'));
    const iconBox = el('div', 'iconpick');
    const iconSearch = el('input');
    iconSearch.placeholder = 'icon number, e.g. 1026';
    b.appendChild(iconSearch);
    b.appendChild(iconBox);
    let chosenIcon = null;
    const paintIcons = () => {
      iconBox.textContent = '';
      const q = iconSearch.value.trim();
      const pool = q ? DATA.icons.filter((i) => i.includes(q)) : DATA.icons.slice(0, 120);
      for (const name of pool.slice(0, 160)) {
        const img = el('img');
        img.src = `../assets/icons/${name}`;
        img.title = name;
        img.loading = 'lazy';
        if (chosenIcon === name) img.className = 'sel';
        img.onclick = () => { chosenIcon = name; paintIcons(); };
        iconBox.appendChild(img);
      }
    };
    iconSearch.oninput = paintIcons;
    paintIcons();

    const save = el('button', 'primary', 'Save to My drafts');
    save.style.marginTop = '10px';
    save.onclick = () => {
      draft.slotKind = kindSel.value;
      draft.kind = 'draft';
      draft.name = nameIn.value.trim();
      if (!draft.name) { nameIn.focus(); return; }
      draft.id = draft.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      draft.description = descIn.value.trim();
      draft.icon = chosenIcon ? `assets/icons/${chosenIcon}` : null;
      const isPerk = draft.slotKind === 'passive' || draft.slotKind === 'positional';
      draft.cooldown = isPerk ? null : Number(cdIn.value);
      draft.targeting = isPerk ? null : targSel.value;
      draft.position = draft.slotKind === 'positional' ? (posSel.value || null) : null;
      draft.effects = [...fxBox.children].map((row) => {
        let body = {};
        try { body = JSON.parse(row.children[1].value || '{}'); } catch (e) { body = {}; }
        return Object.assign({ type: row.children[0].value }, body);
      });
      draft.levelUps = [...rgBox.children].map((row) =>
        ({ [row.children[0].value]: Number(row.children[1].value) }));
      try { draft.hooks = JSON.parse(hookIn.value || '{}'); } catch (e) { draft.hooks = {}; }
      drafts.push(draft);
      writeLS(LS.drafts, drafts);
      filter.kind = 'draft';
      renderKinds(); renderList();
      $('dlg-new').close();
    };
    b.appendChild(save);
    $('dlg-new').showModal();
  }

  // ---- roster: every hero and the kit they are actually carrying ----
  let rfilter = { q: '', element: '', rarity: '', sort: 'power' };

  function kitOf(h) {
    return [
      ['s1', h.skills[0]], ['s2', h.skills[1]], ['s3', h.skills[2]],
      ['passive', h.passive],
      ['positional', h.positional ? `positional:${h.positional}` : null],
    ];
  }

  function heroRow(h) {
    const row = el('div', 'hrow');
    const head = el('div', 'hrow-head');
    head.appendChild(el('span', 'hrow-name', h.name));
    head.appendChild(el('span', 'tag', `${h.rarity}★`));
    head.appendChild(el('span', 'tag', h.element));
    if (h.sect) head.appendChild(el('span', 'tag', h.sect));
    if (h.role) head.appendChild(el('span', 'tag', h.role));
    if (h.title) head.appendChild(el('span', 'cmeta', h.title));
    const pw = power(scaled(h.stats, grade.level, grade.stars));
    head.appendChild(el('span', 'hrow-pow', pw.toLocaleString()));
    row.appendChild(head);
    row.appendChild(el('div', 'cmeta',
      STATS.map((k) => `${k} ${h.stats[k]}`).join(' · ')));

    const kit = el('div', 'kit');
    for (const [slot, uid] of kitOf(h)) {
      const sk = uid ? byUid(uid) : null;
      const cell = el('div', `kitslot k-${slot}${sk ? '' : ' empty'}`);
      cell.title = sk ? `${SLOT_LABEL[slot]}: ${sk.name} — ${sk.description}`
        : `${SLOT_LABEL[slot]}: none`;
      if (sk) cell.appendChild(thumb(sk, 20));
      cell.appendChild(el('span', null, sk ? sk.name : '—'));
      if (sk) {
        cell.style.cursor = 'pointer';
        cell.onclick = (e) => { e.stopPropagation(); showDetail(sk); };
      }
      kit.appendChild(cell);
    }
    row.appendChild(kit);
    row.onclick = () => { loadHero(h.id); $('t-load').value = h.id; };
    return row;
  }

  function renderRoster() {
    const box = $('roster');
    box.textContent = '';
    const q = rfilter.q.trim().toLowerCase();
    let hits = DATA.heroes.filter((h) => {
      if (rfilter.element && h.element !== rfilter.element) return false;
      if (rfilter.rarity && String(h.rarity) !== rfilter.rarity) return false;
      if (!q) return true;
      const kit = kitOf(h).map(([, uid]) => {
        const sk = uid ? byUid(uid) : null;
        return sk ? `${sk.name} ${sk.description}` : '';
      }).join(' ');
      return `${h.name} ${h.title || ''} ${h.sect || ''} ${h.role || ''} ${kit}`
        .toLowerCase().includes(q);
    });
    const pw = (h) => power(scaled(h.stats, grade.level, grade.stars));
    hits = hits.slice().sort((a, b) => {
      if (rfilter.sort === 'name') return a.name.localeCompare(b.name);
      if (rfilter.sort === 'rarity') return b.rarity - a.rarity || a.name.localeCompare(b.name);
      if (rfilter.sort === 'sect') {
        return String(a.sect).localeCompare(String(b.sect)) || a.name.localeCompare(b.name);
      }
      return pw(b) - pw(a);
    });
    $('roscount').textContent =
      `${hits.length} of ${DATA.heroes.length} heroes · power at Lv${grade.level} ${grade.stars}★ · click a hero to load them onto the bench`;
    const frag = document.createDocumentFragment();
    for (const h of hits) frag.appendChild(heroRow(h));
    box.appendChild(frag);
  }

  const rosterOpen = () => $('roster').style.display !== 'none';

  function setMode(mode) {
    const lib = mode === 'lib';
    $('mode-lib').classList.toggle('on', lib);
    $('mode-ros').classList.toggle('on', !lib);
    $('lib-controls').style.display = lib ? 'flex' : 'none';
    $('list').style.display = lib ? '' : 'none';
    $('ros-controls').style.display = lib ? 'none' : 'flex';
    $('roster').style.display = lib ? 'none' : '';
    if (!lib) renderRoster();
  }

  // ---- power curve --------------------------------------------------
  // Every hero sorted by power, one dot each, coloured by rarity.
  //
  // Rarity is ORDINAL, so the colour is a single-hue ramp with monotone
  // lightness rather than five unrelated hues: the reader sees the
  // order in the colour, and a five-way colourblind collapse cannot
  // happen because there is only one hue. The steps are the documented
  // blue ramp, validated against this page's plot surface.
  //
  // The y-axis starts at ZERO. The powers span roughly 26k to 78k, so
  // nothing is squashed by it, and a scatter whose baseline floats is
  // a scatter whose gaps are whatever the author chose them to be.
  const RARITY_INK = ['', 'var(--r1)', 'var(--r2)', 'var(--r3)', 'var(--r4)', 'var(--r5)'];
  const SVG = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    return n;
  };
  const compact = (n) => (n >= 1000 ? `${Math.round(n / 1000)}K` : String(n));

  function curveData() {
    return DATA.heroes
      .map((h) => ({ h, pw: power(scaled(h.stats, grade.level, grade.stars)) }))
      .sort((a, b) => a.pw - b.pw);
  }

  function renderCurve() {
    const host = $('curve');
    if (!host) return;
    host.textContent = '';
    const rows = curveData();
    if (!rows.length) return;

    // Measured, not a viewBox: a scaled viewBox would shrink every dot
    // below the 8px it needs to stay a target you can hit.
    const W = Math.max(320, host.clientWidth || 900);
    const H = 300;
    const M = { t: 14, r: 18, b: 26, l: 52 };
    const iw = W - M.l - M.r;
    const ih = H - M.t - M.b;
    const top = Math.max(...rows.map((r) => r.pw));
    const yMax = Math.ceil(top / 10000) * 10000;
    const x = (i) => M.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
    const y = (v) => M.t + ih - (v / yMax) * ih;

    const svg = svgEl('svg', { width: W, height: H, role: 'img',
      'aria-label': `Power of all ${rows.length} heroes, sorted, coloured by rarity` });

    // Recessive grid and ticks first, so marks sit on top of them.
    for (let v = 0; v <= yMax; v += yMax / 4) {
      svg.appendChild(svgEl('line', { x1: M.l, x2: M.l + iw, y1: y(v), y2: y(v),
        stroke: 'var(--grid)', 'stroke-width': 1 }));
      const t = svgEl('text', { x: M.l - 8, y: y(v) + 3.5, fill: 'var(--muted)',
        'text-anchor': 'end', 'font-size': 10, 'font-family': 'var(--mono)' });
      t.textContent = compact(v);
      svg.appendChild(t);
    }

    // The curve itself, under the dots and deliberately quiet: it is
    // the shape, the dots are the data.
    svg.appendChild(svgEl('polyline', {
      points: rows.map((r, i) => `${x(i)},${y(r.pw)}`).join(' '),
      fill: 'none', stroke: 'var(--grid)', 'stroke-width': 2,
    }));

    // The per-rarity medians used to be ticked along this right edge.
    // They were five labels inside a band a few pixels tall, and the
    // lanes chart below does the same job with room to breathe -- so
    // they are gone rather than printed twice, badly.
    const byRarity = new Map();
    for (const r of rows) {
      if (!byRarity.has(r.h.rarity)) byRarity.set(r.h.rarity, []);
      byRarity.get(r.h.rarity).push(r.pw);
    }

    // Dots last. 8px across with a 2px surface ring, so where they
    // crowd you can still see one from the next.
    rows.forEach((r, i) => {
      svg.appendChild(svgEl('circle', { cx: x(i), cy: y(r.pw), r: 4,
        fill: RARITY_INK[r.h.rarity], stroke: 'var(--plot)', 'stroke-width': 2 }));
    });

    const xl = svgEl('text', { x: M.l, y: H - 6, fill: 'var(--muted)',
      'font-size': 10, 'font-family': 'var(--mono)' });
    xl.textContent = `weakest \u2192 strongest (${rows.length} heroes)`;
    svg.appendChild(xl);
    host.appendChild(svg);

    // Hover: the dots are 8px but the hit area is the whole column, so
    // you never have to land on one dead centre.
    const tip = el('div', 'ctip');
    host.appendChild(tip);
    const hit = svgEl('rect', { x: M.l, y: M.t, width: iw, height: ih, fill: 'transparent' });
    svg.appendChild(hit);
    const ring = svgEl('circle', { r: 7, fill: 'none', stroke: 'var(--ink)',
      'stroke-width': 2, opacity: 0 });
    svg.appendChild(ring);
    hit.addEventListener('mousemove', (e) => {
      const b = svg.getBoundingClientRect();
      const i = Math.max(0, Math.min(rows.length - 1,
        Math.round(((e.clientX - b.left - M.l) / iw) * (rows.length - 1))));
      const r = rows[i];
      ring.setAttribute('cx', x(i));
      ring.setAttribute('cy', y(r.pw));
      ring.setAttribute('opacity', 1);
      tip.textContent = `${r.h.name} · ${r.h.rarity}\u2605 · ` +
        `${r.pw.toLocaleString()} · #${rows.length - i} of ${rows.length}`;
      tip.style.left = `${x(i)}px`;
      tip.style.top = `${y(r.pw)}px`;
      tip.classList.add('on');
    });
    hit.addEventListener('mouseleave', () => {
      tip.classList.remove('on');
      ring.setAttribute('opacity', 0);
    });

    $('curve-head').textContent =
      `At Lv${grade.level} ${grade.stars}\u2605 — the grade set on the bench. ` +
      'Ranks are the same at every grade: levelling multiplies everyone alike.';

    // Legend: five series, so a legend is always present.
    const leg = $('curve-legend');
    leg.textContent = '';
    for (const [rarity, vals] of [...byRarity].sort((a, b) => b[0] - a[0])) {
      const sp = el('span');
      const dot = el('i');
      dot.style.background = RARITY_INK[rarity];
      sp.appendChild(dot);
      sp.appendChild(el('span', null, `${rarity}\u2605 — ${vals.length}`));
      leg.appendChild(sp);
    }

    // The table view, which is also where the per-rarity numbers live.
    const tbl = el('table');
    const th = el('tr');
    for (const h of ['Rarity', 'Heroes', 'Median', 'Min', 'Max', 'vs 3★']) {
      th.appendChild(el('th', null, h));
    }
    const thead = el('thead');
    thead.appendChild(th);
    tbl.appendChild(thead);
    const tb = el('tbody');
    const med3 = (() => {
      const v = (byRarity.get(3) || []).slice().sort((a, b) => a - b);
      return v.length ? v[Math.floor(v.length / 2)] : 0;
    })();
    for (const [rarity, vals] of [...byRarity].sort((a, b) => b[0] - a[0])) {
      const v = vals.slice().sort((a, b) => a - b);
      const med = v[Math.floor(v.length / 2)];
      const tr = el('tr');
      tr.appendChild(el('td', null, `${rarity}\u2605`));
      tr.appendChild(el('td', null, String(v.length)));
      tr.appendChild(el('td', null, med.toLocaleString()));
      tr.appendChild(el('td', null, v[0].toLocaleString()));
      tr.appendChild(el('td', null, v[v.length - 1].toLocaleString()));
      tr.appendChild(el('td', null,
        med3 ? `${med >= med3 ? '+' : ''}${Math.round((med / med3 - 1) * 100)}%` : '—'));
      tb.appendChild(tr);
    }
    tbl.appendChild(tb);
    const tw = $('curve-table');
    tw.textContent = '';
    tw.appendChild(tbl);
  }

  // One lane per rarity, sharing the curve's scale. The curve above
  // shows the SHAPE; this shows the BANDS, and it encodes rarity as
  // position rather than leaning on five steps of one hue to carry it
  // at eight pixels across. Where two lanes overlap on the x-axis,
  // that overlap is the finding.
  function renderLanes() {
    const host = $('lanes');
    if (!host) return;
    host.textContent = '';
    const rows = curveData();
    if (!rows.length) return;
    const rarities = [...new Set(rows.map((r) => r.h.rarity))].sort((a, b) => b - a);

    const W = Math.max(320, host.clientWidth || 900);
    const LANE = 30;
    const M = { t: 10, r: 54, b: 24, l: 52 };
    const H = M.t + M.b + rarities.length * LANE;
    const iw = W - M.l - M.r;
    const top = Math.max(...rows.map((r) => r.pw));
    const xMax = Math.ceil(top / 10000) * 10000;
    const x = (v) => M.l + (v / xMax) * iw;

    const svg = svgEl('svg', { width: W, height: H, role: 'img',
      'aria-label': 'Power of every hero, one lane per rarity' });

    for (let v = 0; v <= xMax; v += xMax / 4) {
      svg.appendChild(svgEl('line', { x1: x(v), x2: x(v), y1: M.t, y2: H - M.b,
        stroke: 'var(--grid)', 'stroke-width': 1 }));
      const t = svgEl('text', { x: x(v), y: H - 8, fill: 'var(--muted)',
        'text-anchor': 'middle', 'font-size': 10, 'font-family': 'var(--mono)' });
      t.textContent = compact(v);
      svg.appendChild(t);
    }

    rarities.forEach((rarity, li) => {
      const cy = M.t + li * LANE + LANE / 2;
      const mine = rows.filter((r) => r.h.rarity === rarity);
      const vals = mine.map((r) => r.pw).sort((a, b) => a - b);
      const med = vals[Math.floor(vals.length / 2)];

      const lab = svgEl('text', { x: M.l - 8, y: cy + 3.5, fill: 'var(--muted)',
        'text-anchor': 'end', 'font-size': 11, 'font-family': 'var(--mono)' });
      lab.textContent = `${rarity}\u2605`;
      svg.appendChild(lab);

      // The span of the shelf, under its dots.
      svg.appendChild(svgEl('line', { x1: x(vals[0]), x2: x(vals[vals.length - 1]),
        y1: cy, y2: cy, stroke: 'var(--grid)', 'stroke-width': 2 }));
      for (const r of mine) {
        svg.appendChild(svgEl('circle', { cx: x(r.pw), cy, r: 4,
          fill: RARITY_INK[rarity], stroke: 'var(--plot)', 'stroke-width': 2 }));
      }
      // Median, called out because it is the number the table reports.
      svg.appendChild(svgEl('line', { x1: x(med), x2: x(med), y1: cy - 9, y2: cy + 9,
        stroke: 'var(--ink)', 'stroke-width': 2 }));
      const mt = svgEl('text', { x: M.l + iw + 8, y: cy + 3.5, fill: 'var(--muted)',
        'font-size': 9.5, 'font-family': 'var(--mono)' });
      mt.textContent = compact(med);
      svg.appendChild(mt);
    });

    host.appendChild(svg);

    const tip = el('div', 'ctip');
    host.appendChild(tip);
    for (const c of svg.querySelectorAll('circle')) {
      c.addEventListener('mouseenter', () => {
        const pw = Math.round(((Number(c.getAttribute('cx')) - M.l) / iw) * xMax);
        const near = rows.reduce((best, r) =>
          (Math.abs(r.pw - pw) < Math.abs(best.pw - pw) ? r : best), rows[0]);
        tip.textContent = `${near.h.name} \u00b7 ${near.h.rarity}\u2605 \u00b7 ` +
          near.pw.toLocaleString();
        tip.style.left = `${c.getAttribute('cx')}px`;
        tip.style.top = `${c.getAttribute('cy')}px`;
        tip.classList.add('on');
      });
      c.addEventListener('mouseleave', () => tip.classList.remove('on'));
    }
  }

  // ---- templates ---------------------------------------------------
  function refreshTemplateList() {
    const sel = $('t-drafts');
    sel.textContent = '';
    sel.appendChild(Object.assign(el('option', null, '— saved templates —'), { value: '' }));
    for (const name of Object.keys(templates).sort()) {
      sel.appendChild(Object.assign(el('option', null, name), { value: name }));
    }
  }

  function loadHero(id) {
    const h = DATA.heroes.find((x) => x.id === id);
    if (!h) { T = blank(); syncForm(); renderBench(); return; }
    T = {
      name: `${h.name} (copy)`, rarity: h.rarity, element: h.element,
      sect: h.sect || '', role: h.role || '', source: h.id, stats: { ...h.stats },
      slots: {
        s1: h.skills[0] || null, s2: h.skills[1] || null, s3: h.skills[2] || null,
        passive: h.passive, positional: h.positional ? `positional:${h.positional}` : null,
      },
    };
    syncForm(); renderBench();
  }

  function syncForm() {
    $('t-name').value = T.name;
    $('t-rarity').value = String(T.rarity);
    $('t-element').value = T.element;
    $('t-role').value = T.role;
    $('t-sect').value = T.sect;
    renderStats();
  }

  // ---- boot ---------------------------------------------------------
  function boot() {
    $('stamp').textContent =
      `${DATA.counts.heroes} heroes · ${DATA.skills.length} skills · built ${DATA.generated}`;

    for (const [id, vals] of [['f-element', DATA.vocab.elements],
      ['f-sect', DATA.vocab.sects], ['f-rarity', ['1', '2', '3', '4', '5']]]) {
      for (const v of vals) $(id).appendChild(Object.assign(el('option', null, v), { value: v }));
    }
    for (const r of [1, 2, 3, 4, 5]) {
      $('t-rarity').appendChild(Object.assign(el('option', null, `${r}★`), { value: String(r) }));
    }
    $('t-element').appendChild(Object.assign(el('option', null, '—'), { value: '' }));
    for (const e of DATA.vocab.elements) {
      $('t-element').appendChild(Object.assign(el('option', null, e), { value: e }));
    }
    for (const h of DATA.heroes.slice().sort((a, b) => a.name.localeCompare(b.name))) {
      $('t-load').appendChild(Object.assign(
        el('option', null, `${h.name} — ${h.rarity}★ ${h.element}`), { value: h.id }));
    }

    $('q').oninput = (e) => { filter.q = e.target.value; renderList(); };
    for (const [id, key] of [['f-element', 'element'], ['f-sect', 'sect'], ['f-rarity', 'rarity']]) {
      $(id).onchange = (e) => { filter[key] = e.target.value; renderList(); };
    }
    $('t-name').oninput = (e) => { T.name = e.target.value; };
    $('t-rarity').onchange = (e) => {
      T.rarity = Number(e.target.value);   // the shelf, so the whole preview moves
      T.source = null;
      renderPreview(); renderBudget(); renderChecks();
    };
    $('t-element').onchange = (e) => { T.element = e.target.value; };
    $('t-role').onchange = (e) => { T.role = e.target.value; };
    $('t-sect').oninput = (e) => { T.sect = e.target.value; };
    $('t-load').onchange = (e) => loadHero(e.target.value);
    $('t-clear').onclick = () => { T = blank(); syncForm(); renderBench(); };

    $('t-save').onclick = () => {
      const name = (T.name || '').trim() || prompt('Name this template:') || '';
      if (!name) return;
      T.name = name;
      templates[name] = JSON.parse(JSON.stringify(T));
      writeLS(LS.templates, templates);
      refreshTemplateList();
      $('t-drafts').value = name;
    };
    $('t-drafts').onchange = (e) => {
      const t = templates[e.target.value];
      if (t) { T = JSON.parse(JSON.stringify(t)); syncForm(); renderBench(); }
    };
    $('t-del').onclick = () => {
      const name = $('t-drafts').value;
      if (!name || !confirm(`Delete template "${name}"?`)) return;
      delete templates[name];
      writeLS(LS.templates, templates);
      refreshTemplateList();
    };

    for (const v of DATA.vocab.elements) {
      $('r-element').appendChild(Object.assign(el('option', null, v), { value: v }));
    }
    for (const v of ['1', '2', '3', '4', '5']) {
      $('r-rarity').appendChild(Object.assign(el('option', null, `${v}★`), { value: v }));
    }
    $('rq').oninput = (e) => { rfilter.q = e.target.value; renderRoster(); };
    $('r-element').onchange = (e) => { rfilter.element = e.target.value; renderRoster(); };
    $('r-rarity').onchange = (e) => { rfilter.rarity = e.target.value; renderRoster(); };
    $('r-sort').onchange = (e) => { rfilter.sort = e.target.value; renderRoster(); };
    $('mode-lib').onclick = () => setMode('lib');
    $('mode-ros').onclick = () => setMode('ros');

    $('btn-new').onclick = openNew;
    $('btn-spec').onclick = () => {
      const text = specText();
      navigator.clipboard && navigator.clipboard.writeText(text).catch(() => {});
      openText('Spec for Claude', text, 'Copy again',
        () => navigator.clipboard && navigator.clipboard.writeText($('x-area').value),
        'Paste this into the session.');
    };
    $('btn-export').onclick = () => openText('Export',
      JSON.stringify({ template: T, drafts, templates }, null, 2), 'Download', () => {
        const blob = new Blob([$('x-area').value], { type: 'application/json' });
        const a = el('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'skill-lab.json';
        a.click();
      }, 'Keep this beside the repo if you want it version-controlled.');
    $('btn-import').onclick = () => openText('Import', '', 'Load', () => {
      let v;
      try { v = JSON.parse($('x-area').value); } catch (e) { alert('That is not JSON.'); return; }
      if (v.drafts) { drafts = v.drafts; writeLS(LS.drafts, drafts); }
      if (v.templates) { templates = v.templates; writeLS(LS.templates, templates); }
      if (v.template) { T = v.template; syncForm(); }
      refreshTemplateList(); renderKinds(); renderList(); renderBench();
      $('dlg-text').close();
    }, 'Paste a previously exported file.');

    refreshTemplateList();
    syncForm();
    renderKinds();
    renderList();
    renderBench();
    renderCurve();
    renderLanes();
    // Measured in pixels rather than scaled by a viewBox, so a resize
    // has to re-measure or the dots drift off their own axis.
    let t = null;
    window.addEventListener('resize', () => {
      clearTimeout(t);
      t = setTimeout(() => { renderCurve(); renderLanes(); }, 120);
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
