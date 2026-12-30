// Practice mode: made-up people, saved only in this browser.
import { add, monday, today, clash, say, time } from './util.js';
const KEY = 'covered-practice-1';
const fail = (m) => { throw new Error(m); };
const label = (s) => say(s.day, { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + time(s.starts);
function seed() {
  const people = [['Marco', 'Busser'], ['Dani', 'Busser'], ['Luis', 'Busser'], ['Kim', 'Expediter'], ['Ana', 'Waiter'], ['Joel', 'Waiter'], ['Priya', 'Bartender'], ['Sean', 'Barback'], ['Hugo', 'Cook'], ['Tess', 'Prep cook'], ['Rosa', 'Manager']];
  const staff = people.map(([name, role], i) => ({ id: 'p' + i, name, role, is_admin: role === 'Manager', wants_more: name === 'Luis', learning: false, joined: true }));
  const shifts = []; let n = 0;
  const m = monday(today());
  for (const w of [0, 7]) staff.forEach((p, i) => { if (p.role === 'Manager') return; for (const d of [1, 3, 4, 5, 6]) if ((i + d) % 3) shifts.push({ id: 's' + n++, staff_id: p.id, day: add(m, w + d), starts: d === 6 ? 600 : 1020, ends: d === 6 ? 960 : 1380, role: p.role, status: 'held', offered_to: null }); });
  const future = shifts.filter((s) => s.day > today());
  for (const id of ['p1', 'p4', 'p7']) { const s = future.find((x) => x.staff_id === id && (id !== 'p1' || !shifts.some((y) => y.staff_id === 'p0' && clash(x, y)))); if (s) s.status = 'open'; }
  return { me: 'p0', staff, shifts, history: [], join_code: 'practice', n };
}
export function demoStore() {
  let db; try { db = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!db || !db.shifts.some((s) => s.day >= today())) db = seed();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };
  const me = () => db.staff.find((p) => p.id === db.me);
  const S = (id) => db.shifts.find((s) => s.id === id) || fail('That shift is gone.');
  const name = (id) => (db.staff.find((p) => p.id === id) || {}).name;
  const log = (note) => db.history.unshift({ at: new Date().toISOString(), note });
  const mine = (s) => { if (s.staff_id !== db.me) fail('That shift is not yours anymore.'); };
  const act = (f) => async (...a) => { const r = f(...a); save(); return r; };
  return {
    live: false, photoReading: false,
    load: async () => structuredClone(db), be: act((id) => { db.me = id; }), restart: act(() => { db = seed(); }),
    drop: act((id) => { const s = S(id); mine(s); s.status = 'open'; s.offered_to = null; log(me().name + ' put ' + label(s) + ' up for grabs'); }),
    keep: act((id) => { const s = S(id); mine(s); s.status = 'held'; s.offered_to = null; }),
    offer: act((id, to) => { const s = S(id); mine(s); s.status = 'offered'; s.offered_to = to; log(me().name + ' offered ' + label(s) + ' to ' + name(to)); }),
    take: act((id) => { const s = S(id), p = me(); if (s.status === 'held') fail('Someone beat you to it.'); if (s.role !== p.role) fail('That shift is for a ' + s.role.toLowerCase() + '.'); if (db.shifts.some((x) => x.staff_id === p.id && x.id !== id && clash(s, x))) fail('You already work then.'); log(p.name + ' took ' + label(s) + ' from ' + name(s.staff_id)); s.staff_id = p.id; s.status = 'held'; s.offered_to = null; }),
    decline: act((id) => { const s = S(id); s.status = 'held'; s.offered_to = null; }),
    wishes: act((more, learning) => { Object.assign(me(), { wants_more: more, learning }); }),
    savePerson: act((p) => { if (db.staff.some((x) => x.id !== p.id && x.name.toLowerCase() === p.name.trim().toLowerCase())) fail('Someone already has that name. Add a last initial.'); if (p.id) Object.assign(db.staff.find((x) => x.id === p.id), { name: p.name.trim(), role: p.role, is_admin: p.is_admin }); else db.staff.push({ id: 'p' + ++db.n + 'x', name: p.name.trim(), role: p.role, is_admin: !!p.is_admin, wants_more: false, learning: false, joined: false }); }),
    removePerson: act((id) => { if (id === db.me) fail('You can’t remove yourself.'); db.staff = db.staff.filter((p) => p.id !== id); db.shifts = db.shifts.filter((s) => s.staff_id !== id); }),
    resetPerson: act((id) => { db.staff.find((p) => p.id === id).joined = false; }), newCode: act(() => {}),
    saveWeek: act((m, rows) => {
      const keep = new Set();
      for (const r of rows) {
        let p = db.staff.find((x) => x.name.toLowerCase() === r.name.trim().toLowerCase());
        if (!p) db.staff.push(p = { id: 'p' + ++db.n + 'x', name: r.name.trim(), role: r.role, is_admin: false, wants_more: false, learning: false, joined: false });
        let s = db.shifts.find((x) => !keep.has(x.id) && x.staff_id === p.id && x.day === r.day && x.starts === r.starts && x.ends === r.ends);
        if (!s) db.shifts.push(s = { id: 's' + ++db.n + 'x', staff_id: p.id, day: r.day, starts: r.starts, ends: r.ends, role: p.role, status: 'held', offered_to: null });
        keep.add(s.id);
      }
      db.shifts = db.shifts.filter((s) => s.day < m || s.day > add(m, 6) || keep.has(s.id)).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.starts - b.starts);
      log(me().name + ' saved the schedule for the week of ' + say(m, { month: 'short', day: 'numeric' }));
    })
  };
}
