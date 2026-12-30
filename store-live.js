// The shared schedule. Every rule is enforced in the database (supabase/1-setup.sql), not here.
export function liveStore(client, photoReading) {
  const call = async (fn, args) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(/fetch|network|load failed/i.test(error.message) ? 'No connection. Try again in a moment.' : error.message);
    return data;
  };
  const signIn = async () => {
    const { data } = await client.auth.getSession();
    if (data.session) return;
    const { error } = await client.auth.signInAnonymously();
    if (error) throw new Error('Could not connect: ' + error.message);
  };
  return {
    live: true, photoReading,
    load: async () => { const { data } = await client.auth.getSession(); return data.session ? call('get_state') : null; },
    roster: async (code) => { await signIn(); return call('roster', { p_code: code }); },
    join: (code, id, pin) => call('join_crew', { p_code: code, p_staff: id, p_pin: pin }),
    startAdmin: async (code, name, role, pin) => { await signIn(); return call('start_admin', { p_code: code, p_name: name, p_role: role, p_pin: pin }); },
    drop: (id) => call('drop_shift', { p_shift: id }), keep: (id) => call('keep_shift', { p_shift: id }),
    offer: (id, to) => call('offer_shift', { p_shift: id, p_to: to }), take: (id) => call('take_shift', { p_shift: id }), decline: (id) => call('decline_offer', { p_shift: id }),
    wishes: (more, learning) => call('set_wishes', { p_more: more, p_learning: learning }),
    savePerson: (p) => call('save_person', { p_id: p.id || null, p_name: p.name, p_role: p.role, p_admin: p.is_admin }),
    removePerson: (id) => call('remove_person', { p_id: id }), resetPerson: (id) => call('reset_person', { p_id: id }), newCode: () => call('new_join_code'),
    saveWeek: (monday, rows) => call('save_week', { p_monday: monday, p_rows: rows }),
    readPhoto: async (image, monday) => {
      const { data, error } = await client.functions.invoke('read-schedule', { body: { image, monday } });
      if (error) { let m = ''; try { m = (await error.context.json()).error; } catch {} throw new Error(m || 'The photo reader is not working. You can type the shifts in instead.'); }
      return data.shifts;
    }
  };
}
