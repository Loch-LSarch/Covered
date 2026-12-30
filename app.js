import config from './config.js';
import { ROLES, NEXT, esc, time, span, add, say, today, monday, weekName, clash, toInput, fromInput } from './util.js';
import { liveStore } from './store-live.js';
import { demoStore } from './store-demo.js';

const $ = (s) => document.querySelector(s);
const live = !!(config.supabaseUrl && config.supabaseKey);
const store = live ? liveStore(window.supabase.createClient(config.supabaseUrl, config.supabaseKey), config.photoReading) : demoStore();
document.title = config.appName + ' · ' + config.place;

const PATHS = {
  Host: 'M5 21V9L12 4L19 9V21M10 21V14H14V21', Busser: 'M3 18H21M5 18V11H10V18M13 18V7H18V18', Expediter: 'M4 18H20M6 18A6 6 0 0 1 18 18M12 12V8M10 8H14', Waiter: 'M6 4H18V20H6ZM9 9H15M9 13H15M9 17H12',
  Barback: 'M10 3H14V8L16 11V21H8V11L10 8ZM8 15H16', Bartender: 'M4 5H20L12 14ZM12 14V20M8 20H16', 'Prep cook': 'M4 20L12 12M12 12L20 4C21 9 19 13 15 15Z', Cook: 'M2 10H15V13A4 4 0 0 1 11 17H6A4 4 0 0 1 2 13ZM15 11H22',
  Dishwasher: 'M12 3C8 8 6 11 6 14A6 6 0 0 0 18 14C18 11 16 8 12 3Z', Manager: 'M6 5H18V21H6ZM9 3H15V7H9ZM9 14L11 16L15 12',
  week: 'M4 6H20V20H4ZM4 10H20M8 3V7M16 3V7', open: 'M5 3H19V21L16 19L12 21L8 19L5 21ZM12 7V15M8 11H16', crew: 'M9 11A3.5 3.5 0 1 0 9 4A3.5 3.5 0 0 0 9 11ZM2 20A7 7 0 0 1 16 20M16 11A3 3 0 1 0 15 5M18 14A6 6 0 0 1 22 20'
};
const svg = (k, n = 24) => `<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${PATHS[k]}"/></svg>`;
const dome = '<svg aria-hidden="true" width="44" height="33" viewBox="0 0 48 36"><path d="M5 27A19 19 0 0 1 43 27Z" fill="#D9B23A"/><circle cx="24" cy="5" r="3.5" fill="#D9B23A"/><rect x="1" y="30" width="46" height="5" rx="2.5" fill="#FBF8F2"/></svg>';

let S = null, tab = 'week', week = monday(today()), draft = null, joinCode = '', names = null, pick = null, busy = false, last = '';
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('join')) { joinCode = hash.get('join'); try { localStorage.setItem('covered-join', joinCode); } catch {} } else { try { joinCode = localStorage.getItem('covered-join') || ''; } catch {} }
let setup = hash.has('setup');
if (location.hash) history.replaceState(null, '', location.pathname);

const me = () => S.staff.find((p) => p.id === S.me);
const person = (id) => S.staff.find((p) => p.id === id) || { name: 'Someone', role: '' };
const shift = (id) => S.shifts.find((s) => s.id === id);
const mine = () => S.shifts.filter((s) => s.staff_id === S.me);
const offersToMe = () => S.shifts.filter((s) => s.status === 'offered' && s.offered_to === S.me && s.day >= today());
const openShifts = () => S.shifts.filter((s) => s.status === 'open' && s.day >= today());
const longDay = (d) => d === today() ? 'Today' : d === add(today(), 1) ? 'Tomorrow' : say(d, { weekday: 'long', month: 'long', day: 'numeric' });
let toastTimer;
function toast(t) { $('#toast').textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 5000); }

async function refresh(force) {
  const next = await store.load();
  const text = JSON.stringify(next);
  if (text === last && !force) return;
  S = next; last = text;
  if (S) S.shifts.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.starts - b.starts);
  if (S && !me().is_admin && tab === 'manage') tab = 'week';
  draw();
}
async function run(f, done) {
  if (busy) return; busy = true;
  try { await f(); await refresh(true); if (done) toast(done); }
  catch (e) { toast(e.message); try { await refresh(true); } catch {} }
  finally { busy = false; }
}

// ---------- Screens ----------
function draw() {
  if (!S) return drawJoin();
  const n = offersToMe().length + openShifts().filter((s) => s.role === me().role && s.staff_id !== S.me).length;
  const tabs = [['week', 'My week'], ['open', 'Open shifts'], ['crew', 'Crew']]; if (me().is_admin) tabs.push(['manage', 'Manage']);
  const title = { week: 'My week', open: 'Open shifts', crew: 'The crew', manage: 'Manage' }[tab];
  const sub = { week: me().name + ', ' + me().role.toLowerCase(), open: 'First to tap gets it', crew: config.place, manage: 'Only managers see this' }[tab];
  $('#app').innerHTML = (live ? '' : `<div class="practice"><div><span><b>Practice mode.</b> Made-up people. Nobody else sees this.</span><label>View as<select data-change="be">${S.staff.map((p) => `<option value="${esc(p.id)}" ${p.id === S.me ? 'selected' : ''}>${esc(p.name)}, ${esc(p.role.toLowerCase())}</option>`).join('')}</select></label></div></div>`)
    + `<header><div><div><h1>${title}</h1><p>${esc(sub)}</p></div>${dome}</div></header><div class="rail"></div><main>${{ week: viewWeek, open: viewOpen, crew: viewCrew, manage: viewManage }[tab]()}</main>`
    + `<nav aria-label="Main"><div>${tabs.map(([k, l]) => `<button data-do="tab" data-id="${k}" ${tab === k ? 'aria-current="page"' : ''}>${svg(k === 'manage' ? 'Manager' : k, 26)}<span>${l}${k === 'open' && n ? `<b>${n}</b>` : ''}</span></button>`).join('')}</div></nav>`;
}
const dateBox = (d) => `<span class="date">${say(d, { weekday: 'short' }).toUpperCase()}<b>${+d.slice(8)}</b></span>`;
function viewWeek() {
  const list = mine().filter((s) => s.day >= today()), start = monday(today());
  const group = (a, b) => list.filter((s) => s.day >= a && s.day <= b);
  const row = (s) => `<button class="ticket" data-do="shift" data-id="${esc(s.id)}">${dateBox(s.day)}<span class="what"><strong>${span(s)}</strong><br><span class="soft">${esc(s.role)}</span></span><span class="tag">${s.status === 'open' ? 'Up for grabs' : s.status === 'offered' ? 'Offered to ' + esc(person(s.offered_to).name) : ''}</span></button>`;
  const later = list.filter((s) => s.day > add(start, 6));
  const p = me(), next = NEXT[p.role];
  return offersToMe().map((s) => `<div class="ticket open"><div class="top">${dateBox(s.day)}<span class="what"><strong>${esc(person(s.staff_id).name)} needs you</strong><br>${longDay(s.day)}, ${span(s)}</span></div><div class="row"><button data-do="decline" data-id="${esc(s.id)}">Can’t</button><button class="go" data-do="take" data-id="${esc(s.id)}">I’ll take it</button></div></div>`).join('')
    + (list.length ? group(start, add(start, 6)).map(row).join('') || '<div class="empty">Nothing left this week.</div>' : '<div class="empty"><strong>No shifts coming up.</strong><p class="soft">When the schedule is posted, yours show up here.</p></div>')
    + (later.length ? '<h2 class="day">Coming up</h2>' + later.map(row).join('') : '')
    + `<div class="stack"><button class="line ${p.wants_more ? 'on' : ''}" aria-pressed="${p.wants_more}" data-do="more">${p.wants_more ? 'The crew can see you want more shifts' : 'I want more shifts'}</button>`
    + (next ? `<button class="line ${p.learning ? 'on' : ''}" aria-pressed="${p.learning}" data-do="learn">${p.learning ? 'Your manager knows you want to learn ' + next : 'I want to learn ' + next}</button>` : '') + '</div>';
}
function viewOpen() {
  const list = openShifts(), role = me().role;
  const card = (s) => {
    const own = s.staff_id === S.me, right = s.role === role, hit = !own && right && mine().find((x) => clash(x, s));
    const foot = own ? '<span class="soft">This one is yours. It stays yours until someone takes it.</span>' : !right ? '' : hit ? `<span class="soft">You already work ${span(hit)} that day.</span>` : `<button class="go" data-do="take" data-id="${esc(s.id)}">Pick it up</button>`;
    return `<div class="ticket open"><div class="top">${dateBox(s.day)}<span class="what"><strong>${span(s)}</strong><br><span class="soft">${esc(s.role)}, from ${esc(person(s.staff_id).name)}</span></span></div>${foot}</div>`;
  };
  const yours = list.filter((s) => s.role === role), rest = list.filter((s) => s.role !== role);
  return (yours.map(card).join('') || `<div class="empty"><strong>No ${esc(role.toLowerCase())} shifts right now.</strong><p class="soft">Tap “I want more shifts” in My week so people know to ask you.</p></div>`)
    + (rest.length ? '<h2 class="day">Other jobs</h2>' + rest.map(card).join('') : '');
}
const weekPicker = () => `<div class="row weeks"><button class="fit small" data-do="week" data-id="-7" aria-label="Week before">Back</button><h2>${weekName(week)}</h2><button class="fit small" data-do="week" data-id="7" aria-label="Week after">Next</button></div>`;
function viewCrew() {
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => add(week, i));
  const more = S.staff.filter((p) => p.wants_more && p.id !== S.me);
  return weekPicker() + (more.length ? `<div class="panel"><strong>Want more shifts:</strong> ${more.map((p) => esc(p.name) + ' (' + esc(p.role.toLowerCase()) + ')').join(', ')}</div>` : '')
    + (days.map((d) => { const l = S.shifts.filter((s) => s.day === d); return l.length ? `<h2 class="day">${longDay(d)}</h2><div class="panel">${l.map((s) => `<div class="person"><span class="icon">${svg(s.role, 22)}</span><div><strong>${esc(person(s.staff_id).name)}</strong><br><span class="soft">${esc(s.role)}, ${span(s)}</span></div>${s.status === 'open' ? '<span class="tag">Up for grabs</span>' : ''}</div>`).join('')}</div>` : ''; }).join('') || '<div class="panel">No schedule for this week yet.</div>');
}
function viewManage() {
  if (draft) return viewDraft();
  const link = location.origin + location.pathname + '#join=' + S.join_code;
  const learners = S.staff.filter((p) => p.learning);
  return `<div class="panel stack top-gap"><h2>Schedule</h2>${weekPicker()}
    ${store.photoReading ? '<button class="gold" data-do="photo">Take a photo of the schedule</button><input type="file" accept="image/*" id="photo" hidden data-change="photo">' : ''}
    <button class="go" data-do="edit-week">${S.shifts.some((s) => s.day >= week && s.day <= add(week, 6)) ? 'Edit this week' : 'Type in this week'}</button></div>
  <div class="panel stack"><h2>Invite the crew</h2><p>Add everyone below, then text them this link. They tap their name and pick a PIN.</p>
    ${live ? `<input readonly aria-label="Invite link" value="${esc(link)}"><div class="row"><button class="go" data-do="share-invite">Share the link</button><button data-do="new-code">Make a new link</button></div>` : '<p class="warn">The invite link appears here once the app is connected (README, step 3).</p>'}</div>
  <div class="panel"><div class="row"><h2>People</h2><button class="fit small go" data-do="person" data-id="">Add someone</button></div>
    ${S.staff.map((p) => `<div class="person"><span class="icon">${svg(p.role, 22)}</span><div><strong>${esc(p.name)}</strong><br><span class="soft">${esc(p.role)}${p.is_admin ? ', manages the app' : ''}${p.joined ? '' : ', not joined yet'}</span></div><button class="small" data-do="person" data-id="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">Edit</button></div>`).join('')}</div>
  ${learners.length ? `<div class="panel"><h2>Want to move up</h2>${learners.map((p) => `<div class="person"><div><strong>${esc(p.name)}</strong> wants to learn ${esc(NEXT[p.role] || 'something new')}</div></div>`).join('')}</div>` : ''}
  <div class="panel"><h2>What’s changed</h2>${S.history.map((h) => `<div class="history">${esc(h.note)}<br><span class="soft">${esc(new Date(h.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span></div>`).join('') || '<p class="soft">Nothing yet.</p>'}</div>`;
}
function viewDraft() {
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => add(week, i));
  return `<div class="panel top-gap"><h2>${weekName(week)}</h2>${draft.note ? `<p class="warn">${esc(draft.note)}</p>` : ''}
    <datalist id="names">${S.staff.map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>
    ${draft.rows.map((r, i) => `<div class="shift-edit" data-row="${i}"><label>Name<input list="names" maxlength="40" autocomplete="off" data-f="name" value="${esc(r.name)}"></label><label>Job<select data-f="role">${ROLES.map((x) => `<option ${x === r.role ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="wide">Day<select data-f="day">${days.map((d) => `<option value="${d}" ${d === r.day ? 'selected' : ''}>${say(d, { weekday: 'long', month: 'short', day: 'numeric' })}</option>`).join('')}</select></label>
      <label>Starts<input type="time" data-f="from" value="${esc(r.from)}"></label><label>Ends<input type="time" data-f="to" value="${esc(r.to)}"></label><button class="small wide" data-do="row-remove" data-id="${i}">Remove this shift</button></div>`).join('')}
    <button class="full" data-do="row-add">Add a shift</button></div>
    <div class="row"><button data-do="draft-cancel">Cancel</button><button class="go" data-do="draft-save">Save for everyone</button></div>`;
}
function drawJoin() {
  let body;
  if (setup) body = `<h1>Set up ${esc(config.appName)}</h1><p class="soft">You’ll be the manager. You need the setup code from Supabase.</p><label>Setup code<input id="j-code" autocomplete="off" autocapitalize="none"></label><label>Your first name<input id="j-name" maxlength="40" autocomplete="given-name"></label><label>Your job<select id="j-role">${ROLES.map((r) => `<option ${r === 'Manager' ? 'selected' : ''}>${r}</option>`).join('')}</select></label><label>Pick a 4-digit PIN<input id="j-pin" inputmode="numeric" maxlength="4" type="password" autocomplete="off"></label><button class="gold" data-do="setup">Start</button>`;
  else if (!joinCode) body = `<h1>${esc(config.appName)}</h1><p>The shift board for ${esc(config.place)}.</p><p class="soft">To get in, open the invite link your manager texted you, or paste it here.</p><label>Invite link<input id="j-link" autocomplete="off" autocapitalize="none"></label><button class="gold" data-do="paste">Continue</button>`;
  else if (pick) body = `<h1>Hi, ${esc(pick.name)}</h1><p class="soft">${pick.joined ? 'Enter your PIN.' : 'Pick a 4-digit PIN. You’ll need it if you get a new phone.'}</p><label>PIN<input id="j-pin" inputmode="numeric" maxlength="4" type="password" autocomplete="off"></label><button class="gold" data-do="join">Get in</button><button data-do="unpick">That’s not me</button>`;
  else if (names) body = `<h1>Who are you?</h1><div class="names">${names.map((p) => `<button data-do="pick" data-id="${esc(p.id)}">${esc(p.name)}<span>${esc(p.role)}</span></button>`).join('')}</div><p class="soft">Not on the list? Ask your manager to add you.</p>`;
  else body = `<h1>${esc(config.appName)}</h1><p>See your shifts, drop one, or pick one up.</p><button class="gold" data-do="roster">Find my name</button>`;
  $('#app').innerHTML = `<div class="join"><div class="stack roomy">${dome}${body}<p class="soft fine">Made for the crew. Not an official Giuseppe’s website.</p></div></div>`;
}

// ---------- Pop-ups ----------
const sheet = $('#sheet');
const show = (html) => { sheet.innerHTML = `<div class="stack">${html}</div>`; if (!sheet.open) sheet.showModal(); };
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
function shiftSheet(s) {
  const working = (p) => S.shifts.some((x) => x.staff_id === p.id && clash(x, s));
  const mates = S.staff.filter((p) => p.role === s.role && p.id !== S.me).sort((a, b) => working(a) - working(b) || b.wants_more - a.wants_more);
  show(`<h2>${longDay(s.day)}, ${span(s)}</h2><p class="soft">${esc(s.role)}</p>` + (s.status !== 'held'
    ? `<p>${s.status === 'open' ? 'This is up for grabs. It’s yours until someone takes it.' : 'Waiting for ' + esc(person(s.offered_to).name) + ' to answer. It’s yours until then.'}</p><button class="gold" data-do="share-shift" data-id="${esc(s.id)}">Text it to the crew</button><button class="go" data-do="keep" data-id="${esc(s.id)}">Keep my shift</button>`
    : `<button class="red" data-do="drop" data-id="${esc(s.id)}">Drop it: first ${esc(s.role.toLowerCase())} to tap gets it</button>${mates.length ? `<label>Or offer it to one person<select id="mate">${mates.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.wants_more ? ' (wants more shifts)' : ''}${working(p) ? ' (working then)' : ''}</option>`).join('')}</select></label><button data-do="offer" data-id="${esc(s.id)}">Send the offer</button>` : ''}`) + '<button data-do="close">Close</button>');
}
function personSheet(p) {
  show(`<h2>${p.id ? 'Edit ' + esc(p.name) : 'Add someone'}</h2><label>First name<input id="p-name" maxlength="40" autocomplete="off" value="${esc(p.name || '')}"></label><label>Job<select id="p-role">${ROLES.map((r) => `<option ${r === (p.role || 'Busser') ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    <label class="tick"><input type="checkbox" id="p-admin" ${p.is_admin ? 'checked' : ''} ${p.id === S.me ? 'disabled' : ''}>Can manage the app</label><button class="go" data-do="person-save" data-id="${esc(p.id || '')}">Save</button>
    ${p.id && p.id !== S.me ? `<button data-do="person-reset" data-id="${esc(p.id)}">Forgot PIN or new phone: reset</button><button class="line" data-do="person-remove" data-id="${esc(p.id)}">Remove ${esc(p.name)}</button>` : ''}<button data-do="close">Close</button>`);
}
const ask = (text, yes, label, id = '') => show(`<h2>${esc(text)}</h2><button class="red" data-do="${label}" data-id="${esc(id)}">${esc(yes)}</button><button data-do="close">Never mind</button>`);
async function share(text, url) {
  try { if (navigator.share) return await navigator.share(url ? { text, url } : { text }); await navigator.clipboard.writeText(url ? text + ' ' + url : text); toast('Copied. Paste it in your group text.'); }
  catch (e) { if (e.name !== 'AbortError') toast('Couldn’t share it. Copy the link from the box.'); }
}
const weekHours = (s) => { const m = monday(s.day); return (mine().filter((x) => x.day >= m && x.day <= add(m, 6)).reduce((t, x) => t + x.ends - x.starts, 0) + s.ends - s.starts) / 60; };

// ---------- Editing a week ----------
const blank = () => { const p = draft.rows.at(-1); return { name: '', role: p ? p.role : 'Busser', day: p ? p.day : week, from: p ? p.from : '17:00', to: p ? p.to : '22:00' }; };
const toRow = (s) => ({ name: person(s.staff_id).name, role: s.role, day: s.day, from: toInput(s.starts), to: toInput(s.ends) });
function readRows() {
  return draft.rows.map((r, i) => {
    const starts = fromInput(r.from); let ends = fromInput(r.to); const n = r.name.trim();
    const where = 'Shift ' + (i + 1) + (n ? ' (' + n + ')' : '');
    if (!n) throw new Error(where + ' needs a name.');
    if (starts === null || ends === null) throw new Error(where + ' needs a start and end time.');
    if (ends <= starts) ends += 1440;
    if (ends - starts > 960) throw new Error(where + ' is over 16 hours. Check AM and PM.');
    return { name: n, role: r.role, day: r.day, starts, ends };
  });
}
async function shrink(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('That photo won’t open. Try taking a new one.'); });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
async function photo(file) {
  if (busy) return; busy = true; toast('Reading the schedule. This can take up to a minute.');
  try {
    const got = await store.readPhoto(await shrink(file), week); const end = add(week, 6);
    const rows = got.filter((r) => r.day >= week && r.day <= end).map((r) => { const p = S.staff.find((x) => x.name.toLowerCase() === String(r.name).trim().toLowerCase()); return { name: String(r.name).trim(), role: p ? p.role : ROLES.includes(r.role) ? r.role : 'Busser', day: r.day, from: r.start || '', to: r.end || '' }; });
    if (!rows.length) throw new Error('I couldn’t find any shifts for this week in that photo.');
    draft = { rows, note: 'I read ' + rows.length + ' shifts. Check every one against the wall before you save. Blank times are ones I couldn’t read. Saving replaces this week, including swaps.' }; toast(''); draw(); scrollTo(0, 0);
  } catch (e) { toast(e.message); } finally { busy = false; }
}

// ---------- Taps ----------
const val = (id) => $(id).value.trim();
const DO = {
  tab: (id) => { if (draft && !confirm('Leave without saving the schedule?')) return; draft = null; tab = id; toast(''); draw(); scrollTo(0, 0); },
  week: (n) => { week = add(week, +n); draw(); },
  shift: (id) => shiftSheet(shift(id)), close: () => sheet.close(),
  drop: (id) => { sheet.close(); run(async () => { await store.drop(id); }, 'It’s up for grabs. It stays yours until someone takes it.').then(() => { const s = S && shift(id); if (live && s && s.status === 'open') shiftSheet(s); }); },
  keep: (id) => { sheet.close(); run(() => store.keep(id), 'It’s yours again.'); },
  offer: (id) => { const to = $('#mate').value, n = person(to).name; sheet.close(); run(() => store.offer(id, to), 'Sent to ' + n + '. It stays yours until they say yes.'); },
  take: (id) => { const s = shift(id), h = weekHours(s); if (h > 40) return ask('That puts you at ' + Math.round(h * 10) / 10 + ' hours this week. Did your manager OK overtime?', 'Yes, take it', 'take-now', id); DO['take-now'](id); },
  'take-now': (id) => { if (sheet.open) sheet.close(); run(() => store.take(id), 'It’s yours. The schedule is updated.'); },
  decline: (id) => run(() => store.decline(id), 'OK. They’ll see it’s still theirs.'),
  more: () => run(() => store.wishes(!me().wants_more, me().learning)), learn: () => run(() => store.wishes(me().wants_more, !me().learning)),
  'share-shift': (id) => { const s = shift(id); share(`Can anyone take my ${s.role.toLowerCase()} shift? ${longDay(s.day)}, ${span(s)}. Grab it here:`, location.origin + location.pathname); },
  'share-invite': () => share(`Join the ${config.appName} shift board for ${config.place}:`, location.origin + location.pathname + '#join=' + S.join_code),
  'new-code': () => ask('The old invite link will stop working. People who already joined stay in.', 'Make a new link', 'new-code-now'), 'new-code-now': () => { sheet.close(); run(() => store.newCode(), 'New link is ready.'); },
  person: (id) => personSheet(id ? person(id) : {}),
  'person-save': (id) => { const p = { id, name: val('#p-name'), role: $('#p-role').value, is_admin: $('#p-admin').checked }; if (!p.name) return toast('Type a name first.'); sheet.close(); run(() => store.savePerson(p), 'Saved.'); },
  'person-reset': (id) => { sheet.close(); run(() => store.resetPerson(id), 'Done. They can open the invite link and pick a new PIN.'); },
  'person-remove': (id) => ask('Remove ' + person(id).name + ' and all their shifts?', 'Remove', 'person-remove-now', id), 'person-remove-now': (id) => { sheet.close(); run(() => store.removePerson(id), 'Removed.'); },
  photo: () => $('#photo').click(),
  'edit-week': () => { draft = { rows: S.shifts.filter((s) => s.day >= week && s.day <= add(week, 6)).map(toRow) }; if (!draft.rows.length) draft.rows.push(blank()); draw(); scrollTo(0, 0); },
  'row-add': () => { draft.rows.push(blank()); draw(); const r = document.querySelectorAll('.shift-edit input[data-f=name]'); r[r.length - 1].focus(); },
  'row-remove': (i) => { draft.rows.splice(+i, 1); draw(); },
  'draft-cancel': () => { draft = null; draw(); },
  'draft-save': () => { let rows; try { rows = readRows(); } catch (e) { return toast(e.message); } if (!rows.length) return ask('Save an empty week? This clears every shift.', 'Clear the week', 'draft-now'); DO['draft-now'](); },
  'draft-now': async () => { if (sheet.open) sheet.close(); if (busy) return; busy = true; try { await store.saveWeek(week, readRows()); draft = null; await refresh(true); scrollTo(0, 0); toast('Saved. Everyone can see it now.'); } catch (e) { toast(e.message); } finally { busy = false; } },
  paste: () => { const v = val('#j-link'), c = (/join=([\w-]+)/.exec(v) || /^([\w-]{8,})$/.exec(v) || [])[1]; if (!c) return toast('That doesn’t look like the invite link.'); joinCode = c; try { localStorage.setItem('covered-join', c); } catch {} DO.roster(); },
  roster: async () => { try { names = await store.roster(joinCode); draw(); } catch (e) { if (/invite link/.test(e.message)) { joinCode = ''; try { localStorage.removeItem('covered-join'); } catch {} draw(); } toast(e.message); } },
  pick: (id) => { pick = names.find((p) => p.id === id); draw(); }, unpick: () => { pick = null; draw(); },
  join: async () => { const pin = val('#j-pin'); if (!/^\d{4}$/.test(pin)) return toast('Your PIN is 4 numbers.'); try { const r = await store.join(joinCode, pick.id, pin); if (r === 'ok') return refresh(true); toast(r === 'locked' ? 'Too many wrong tries. Ask your manager to reset your PIN.' : 'That PIN isn’t right.'); } catch (e) { toast(e.message); } },
  setup: async () => { const n = val('#j-name'), pin = val('#j-pin'); if (!n || !/^\d{4}$/.test(pin)) return toast('Fill in your name and a 4-digit PIN.'); try { await store.startAdmin(val('#j-code'), n, $('#j-role').value, pin); setup = false; tab = 'manage'; await refresh(true); } catch (e) { toast(e.message); } }
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) DO[b.dataset.do](b.dataset.id); });
document.addEventListener('input', (e) => {
  const f = e.target.dataset.f; if (!f || !draft) return; const box = e.target.closest('[data-row]'), r = draft.rows[box.dataset.row]; r[f] = e.target.value;
  if (f === 'name') { const p = S.staff.find((x) => x.name.toLowerCase() === r.name.trim().toLowerCase()); if (p) { r.role = p.role; box.querySelector('[data-f=role]').value = p.role; } }
});
document.addEventListener('change', (e) => {
  if (e.target.dataset.change === 'be') store.be(e.target.value).then(() => { tab = 'week'; draft = null; return refresh(true); });
  if (e.target.dataset.change === 'photo' && e.target.files[0]) { photo(e.target.files[0]); e.target.value = ''; }
});
const quiet = () => { if (S && !busy && !draft && !sheet.open && !document.hidden && !/INPUT|SELECT/.test(document.activeElement.tagName)) refresh().catch(() => {}); };
if (live) setInterval(quiet, 20000);
document.addEventListener('visibilitychange', quiet);
refresh(true).catch((e) => { $('#app').innerHTML = `<p class="loading">${esc(e.message)}</p>`; });
