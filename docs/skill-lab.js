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
    stats: { hp: 1400, atk: 180, def: 120, speed: 110 },
    slots: { s1: null, s2: null, s3: null, passive: null, positional: null } });
  let T = blank();

  const allSkills = () => DATA.skills.concat(drafts);
  const byUid = (uid) => allSkills().find((s) => s.uid === uid) || null;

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
    body.appendChild(name);
    body.appendChild(el('div', 'cdesc', s.description));
    const bits = [];
    if (s.cooldown !== null && s.cooldown !== undefined) bits.push(`cd ${s.cooldown}`);
    if (s.targeting) bits.push(s.targeting);
    if (s.ladder) bits.push(`Lv0–${s.ladder.cap}`);
    if (s.hooks && Object.keys(s.hooks).length) bits.push(Object.keys(s.hooks).join(' '));
    if (s.kind === 'positional' && s.users && s.users.length) {
      bits.push(`${s.users.length} user${s.users.length === 1 ? '' : 's'}`);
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
      inp.oninput = () => { T.stats[k] = Number(inp.value); renderChecks(); };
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
      if (r && (T.stats[k] < r.min || T.stats[k] > r.max)) {
        add('warn', `${k.toUpperCase()} ${T.stats[k]} is outside the roster's ${r.min}–${r.max}`);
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

  function renderBench() { renderSlots(); renderChecks(); }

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
      sect: h.sect || '', role: h.role || '', stats: { ...h.stats },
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
    $('t-rarity').onchange = (e) => { T.rarity = Number(e.target.value); renderChecks(); };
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
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
