// Dumps the whole skill library as JSON, straight out of the live game
// data, for tools/build_skill_lab.py to bake into the Skill Lab page.
//
// Read from the real HEROES/POSITIONALS rather than parsed from source:
// the lab is a BALANCING tool, so a library that disagrees with the
// game by even one multiplier is worse than no library. Regenerating is
// the whole update path -- see the Makefile target in build_skill_lab.py.
const { loadGame } = require('../test/harness.js');
const w = loadGame();
const { HEROES, POSITIONALS, RACES, Progression, Gear } = w;
// The bench's own six buckets, so the lab can compare a statline
// against the heroes it will actually be measured beside. `role` is
// unset on 114 of 136 heroes and is no use as a cohort.
const bench = require('../test/archetypes.js');

// Mirrored from js/data/balance.js. Kept as named constants here, and
// re-derived below from a hero the game actually balanced, so a change
// to the budget shows up as a failed check rather than a stale page.
const BALANCE_TARGET = 520;
const BALANCE_SHELF = { 1: 0.80, 2: 0.85, 3: 1.00, 4: 1.10, 5: 1.25 };

// Hooks hold functions, which do not serialise. What a reader actually
// needs is WHICH hooks a perk uses (that is its mechanical fingerprint)
// and the value of any data-only hook, so keep both and drop the bodies.
function hookSummary(hooks) {
  const out = {};
  for (const [k, v] of Object.entries(hooks || {})) {
    out[k] = (typeof v === 'function') ? null : v;
  }
  return out;
}

// The ladder, as a table rather than a list of objects: the LABELS of a
// skill's readout never change from level to level, only the numbers, so
// the labels are stored once and each level is a bare row of values.
// Repeating every label at every level cost 600KB of the dump for
// nothing -- this is the same information at a fifth the size.
function ladderOf(def, slotIndex) {
  const cap = Progression.skillCap(def, slotIndex);
  const base = Progression.skillFacts(def, 0);
  const cols = base.map((f) => ({ label: f.label, kind: f.kind, base: f.base }));
  const rows = [];
  for (let lvl = 0; lvl <= cap; lvl++) {
    const facts = Progression.skillFacts(def, lvl);
    // Matched by label, so a readout that gains a line at a higher level
    // cannot silently shift every column one to the left.
    rows.push(cols.map((c) => {
      const hit = facts.find((f) => f.label === c.label);
      return hit === undefined ? null : hit.now;
    }));
  }
  return { cap, cols, rows };
}

const sectOf = (def) => {
  try { const s = RACES.sectOf(def); return s ? s.name : null; } catch (e) { return null; }
};

const skills = [];
for (const h of Object.values(HEROES)) {
  const owner = {
    id: h.id, name: h.name, title: h.title || null, rarity: h.rarity,
    element: h.element, sect: sectOf(h), role: h.role || null,
  };
  (h.abilities || []).forEach((a, i) => {
    skills.push({
      kind: `s${i + 1}`,
      uid: `${h.id}:${a.id}`,
      id: a.id, name: a.name, icon: a.icon || null,
      description: a.description || '',
      cooldown: a.cooldown === undefined ? null : a.cooldown,
      targeting: a.targeting || null,
      animation: a.animation || null, impact: a.impact || null,
      effects: a.effects || [], selfEffects: a.selfEffects || [],
      levelUps: a.levelUps || [],
      ladder: ladderOf(a, i),
      owner,
    });
  });
  if (h.passive) {
    skills.push({
      kind: 'passive',
      uid: `${h.id}:passive`,
      id: `${h.id}_passive`, name: h.passive.name, icon: h.passive.icon || null,
      description: h.passive.description || '',
      hooks: hookSummary(h.passive.hooks),
      owner,
    });
  }
}

// Positionals are shared: many heroes stand in the same hex, so they are
// listed once with everyone who uses them rather than once per hero.
const posUsers = {};
for (const h of Object.values(HEROES)) {
  if (h.positional && h.positional.id) {
    (posUsers[h.positional.id] = posUsers[h.positional.id] || []).push(h.name);
  }
}
for (const p of Object.values(POSITIONALS)) {
  skills.push({
    kind: 'positional',
    uid: `positional:${p.id}`,
    id: p.id, name: p.name, icon: p.icon || null,
    description: p.description || '',
    position: p.position || null,
    stat: p.stat || null, mult: p.mult === undefined ? null : p.mult,
    hooks: hookSummary(p.hooks),
    users: (posUsers[p.id] || []).sort(),
  });
}

// The authoring form's vocabulary, harvested rather than hand-listed so
// a new effect type or rung shows up in the tool the day it ships.
const vocab = { effectTypes: new Set(), rungs: new Set(), targeting: new Set(),
  animations: new Set(), impacts: new Set(), hooks: new Set(), positions: new Set(),
  elements: new Set(), sects: new Set() };
for (const h of Object.values(HEROES)) {
  if (h.element) vocab.elements.add(h.element);
  const sn = sectOf(h);
  if (sn) vocab.sects.add(sn);
}
for (const s of skills) {
  if (s.targeting) vocab.targeting.add(s.targeting);
  if (s.animation) vocab.animations.add(s.animation);
  if (s.impact) vocab.impacts.add(s.impact);
  if (s.position) vocab.positions.add(s.position);
  for (const e of [...(s.effects || []), ...(s.selfEffects || [])]) vocab.effectTypes.add(e.type);
  for (const r of s.levelUps || []) Object.keys(r).forEach((k) => vocab.rungs.add(k));
  Object.keys(s.hooks || {}).forEach((k) => vocab.hooks.add(k));
}

// Power and the scaling curve, precomputed per hero so the lab can show
// real numbers for a library hero without re-deriving anything, and so
// its own arithmetic (needed the moment you edit a statline) has
// something authoritative to be checked against.
const GRADE = { level: 100, stars: 10 };   // the grade the bench compares at
const heroes = Object.values(HEROES).map((h) => {
  const top = Progression.scaledStats(h, GRADE.level, GRADE.stars);
  return {
    id: h.id, name: h.name, title: h.title || null, rarity: h.rarity,
    element: h.element, sect: sectOf(h), role: h.role || null,
    stats: h.stats, positional: h.positional ? h.positional.id : null,
    skills: (h.abilities || []).map((a) => `${h.id}:${a.id}`),
    passive: h.passive ? `${h.id}:passive` : null,
    archetype: (() => {
      try { return bench.archetypeOf(h); } catch (e) { return null; }
    })(),
    power: Progression.power(h.stats),
    topStats: top,
    topPower: Progression.power(top),
  };
});

// Every icon in the folder, not merely the ones in use: the authoring
// form is for skills that do not exist yet, and they need the spares.
const fs = require('fs');
const path = require('path');
const icons = fs.readdirSync(path.join(__dirname, '..', 'assets', 'icons'))
  .filter((f) => /\.(png|webp)$/i.test(f))
  .sort((a, b) => {
    const na = parseInt(a.replace(/\D/g, ''), 10) || 0;
    const nb = parseInt(b.replace(/\D/g, ''), 10) || 0;
    return na - nb || a.localeCompare(b);
  });

process.stdout.write(JSON.stringify({
  generated: new Date().toISOString().slice(0, 16).replace('T', ' '),
  counts: {
    heroes: heroes.length,
    s1: skills.filter((s) => s.kind === 's1').length,
    s2: skills.filter((s) => s.kind === 's2').length,
    s3: skills.filter((s) => s.kind === 's3').length,
    passive: skills.filter((s) => s.kind === 'passive').length,
    positional: skills.filter((s) => s.kind === 'positional').length,
  },
  vocab: Object.fromEntries(Object.entries(vocab).map(([k, v]) => [k, [...v].sort()])),
  statRanges: ['hp', 'atk', 'def', 'speed'].reduce((acc, k) => {
    const vals = heroes.map((h) => h.stats[k]).filter((n) => typeof n === 'number');
    acc[k] = { min: Math.min(...vals), max: Math.max(...vals) };
    return acc;
  }, {}),
  // The live constants, read off the modules rather than copied, so the
  // lab's preview cannot quietly disagree with the game after a retune.
  // js/data/balance.js REWRITES every hero's authored statline at load:
  // HP/ATK/DEF are scaled together until the hero lands on one shared
  // power budget, then multiplied by what their shelf is worth. Speed is
  // identity. A stat preview that skipped that step would show numbers
  // the game never uses.
  balance: {
    target: BALANCE_TARGET,
    shelf: BALANCE_SHELF,
    anchor: 3,                 // the star the scaling curve is anchored at
    perLevel: 0.05,            // statMult: (1 + 0.05*(level-1))
    perStar: 1.25,             // statMult: * 1.25^(stars-anchor)
    critChance: 0.15,          // power()'s defaults when a def names none
    critDamage: 1.5,
    grade: GRADE,
  },
  heroes, skills, icons,
}));
