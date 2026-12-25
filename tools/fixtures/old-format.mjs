// SPDX-License-Identifier: AGPL-3.0-or-later
// Turns a generated folder back into the 1.2 format, for the tests of the migration to 1.3
// (crates/maatwerk-cli/tests/migrate.rs): sectie keys and wiskunde subcategories instead of
// vakcodes, one number series per jaarlaag. Klassieke talen did not exist in 1.2 and goes, as do
// the eindtermen and what else is of 1.5.

import fs from 'node:fs';
import path from 'node:path';
import { writeJson } from './common.mjs';
import { WIS_OB } from './vakken.mjs';

const OLD = {
  1023: 'nat',
  1018: 'bio',
  1028: 'schk',
  [WIS_OB]: 'wisob',
  1024: 'wisa',
  1025: 'wisb',
  1026: 'wisc',
  1027: 'wisd',
};
const SECTIES = ['nat', 'bio', 'schk', 'wi'];
const oldSub = (vak) => (vak === WIS_OB ? 'onderbouw' : OLD[vak]);

export function toOldFormat(root) {
  const at = (rel) => path.join(root, rel);
  const names = (rel) => (fs.existsSync(at(rel)) ? fs.readdirSync(at(rel)).sort() : []);
  const read = (rel) => JSON.parse(fs.readFileSync(at(rel), 'utf8'));
  const change = (rel, fn) => {
    const next = fn(read(rel));
    if (next) writeJson(root, rel, next);
    else fs.rmSync(at(rel));
    return next;
  };

  change('school.json', ({ vakken: _, periodes: __, secties, ...school }) => {
    const kept = {};
    for (const key of SECTIES) {
      const { voorzitter, secretaris } = secties[key] ?? {};
      if (voorzitter || secretaris) kept[key] = { voorzitter, secretaris };
    }
    return {
      ...school,
      minAppVersion: '0.47.0',
      ...(Object.keys(kept).length ? { secties: kept } : {}),
    };
  });
  for (const dir of ['eindtermen', 'leerlijn'])
    fs.rmSync(at(dir), { recursive: true, force: true });
  for (const f of names('gebruikers'))
    change(`gebruikers/${f}`, (u) => {
      const vakken = u.vakken.filter((v) => SECTIES.includes(v));
      return vakken.length ? { ...u, vakken } : null;
    });
  const keys = (list) => [...new Set(list.map((v) => OLD[v]).filter(Boolean))];
  for (const f of names('observaties'))
    change(`observaties/${f}`, (o) => {
      const subjects = keys(o.subjects);
      return subjects.length ? { ...o, subjects } : null;
    });
  for (const dir of names('opdrachten'))
    change(`opdrachten/${dir}/opdracht.json`, ({ onderwerpen: _, ...o }) => ({
      ...o,
      vakken: keys(o.vakken),
    }));
  for (const f of names('templates/rtti')) {
    const [vak, rest] = [f.slice(0, f.lastIndexOf('_')), f.slice(f.lastIndexOf('_'))];
    fs.renameSync(at(`templates/rtti/${f}`), at(`templates/rtti/${OLD[vak]}${rest}`));
  }
  for (const year of names('.').filter((n) => /^\d{4}-\d{4}$/.test(n))) {
    fs.rmSync(at(`${year}/scores/kt`), { recursive: true, force: true });
    for (const f of names(`${year}/groups`))
      change(`${year}/groups/${f}`, ({ vak, ...g }) => {
        if (!SECTIES.includes(g.subject)) return null;
        return g.subject === 'wi' && vak ? { ...g, subcategory: oldSub(vak) } : g;
      });
    const next = {};
    const numbers = {};
    const files = names(`${year}/exams`);
    const exams = files.map((f) => read(`${year}/exams/${f}`));
    for (const e of exams.filter((x) => !x.parent_id)) {
      const key = `${e.subject}-${e.jaarlaag}`;
      next[key] = (next[key] ?? 0) + 1;
      numbers[e.id] = Number(e.jaarlaag) * 100 + next[key];
    }
    for (const f of files)
      change(`${year}/exams/${f}`, ({ vakken, groepen: _, ...e }) => {
        if (!SECTIES.includes(e.subject)) return null;
        const subs = e.subject === 'wi' ? vakken.map(oldSub) : [];
        return {
          ...e,
          questions: e.questions.map(({ type: _, opties: __, onderwerpen: ___, ...q }) => q),
          volgnummer: numbers[e.parent_id ?? e.id],
          ...(subs.length === 1 ? { subcategory: subs[0] } : {}),
          ...(subs.length > 1 ? { subcategories: subs } : {}),
        };
      });
  }
}
