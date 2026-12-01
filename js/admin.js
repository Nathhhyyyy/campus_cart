const app = $('#app');
const field = (label, input) => h('div', {}, h('label', {}, label), input);
const ROLE = 'admin';

function offlineView() {
  app.replaceChildren(h('div', { class: 'panel' }, h('h2', {}, "Can't reach the database"),
    h('p', { class: 's' }, 'Check your connection, then try again.'),
    h('div', { class: 'row' }, h('button', { class: 'p', onclick: () => load() }, 'Retry'))));
}

// First-time setup: nobody is an admin yet, so the first visitor creates the admin account.
function setupView() {
  const email = h('input', { type: 'email', autocomplete: 'email' }), pw = h('input', { type: 'password', autocomplete: 'new-password' });
  const create = async e => {
    e.target.disabled = true;
    try {
      const mail = normEmail(email.value);
      if (!mail) throw new Error('Enter an email');
      if (pw.value.length < 6) throw new Error('Password must be at least 6 characters');
      const fields = await makePasswordFields(pw.value);
      const user = await DB.update(d => {
        if (d.admins.length) throw new Error('An admin already exists. Please log in.');
        let u = d.users.find(x => x.email === mail);
        if (u) Object.assign(u, fields); else { u = { id: generateId(), email: mail, ...fields, created_at: new Date().toISOString() }; d.users.push(u); }
        d.admins.push(u.id);
        return u;
      });
      setUser({ id: user.id, email: user.email }, ROLE);
      toast('Admin account created'); load();
    } catch (err) { toast(err.message); e.target.disabled = false; }
  };
  app.replaceChildren(h('div', { class: 'panel' }, h('h2', {}, 'Create admin account'),
    h('p', { class: 's' }, 'First-time setup. Choose the email and password you will use to approve businesses.'),
    field('Email', email), field('Password (min 6 chars)', pw),
    h('div', { class: 'row' }, h('button', { class: 'p', onclick: create }, 'Create admin'))));
}

function loginView() {
  const email = h('input', { type: 'email', autocomplete: 'email' }), pw = h('input', { type: 'password', autocomplete: 'current-password' });
  const login = async e => {
    e.target.disabled = true;
    try {
      if (!(await DB.load())) throw new Error("Can't reach the database");
      const mail = normEmail(email.value);
      const found = DB.getUsers().find(u => u.email === mail);
      if (!found || !(await passwordMatches(found, pw.value))) throw new Error('Invalid email or password');
      if (!DB.getAdmins().includes(found.id)) throw new Error('Not an admin account');
      await upgradePasswordIfNeeded(found, pw.value);
      setUser({ id: found.id, email: found.email }, ROLE);
      load();
    } catch (err) { toast(err.message); e.target.disabled = false; }
  };
  app.replaceChildren(h('div', { class: 'panel' }, h('h2', {}, 'Admin Login'), h('p', { class: 's' }, 'Log in to approve businesses.'),
    field('Email', email), field('Password', pw),
    h('div', { class: 'row' }, h('button', { class: 'p', onclick: login }, 'Log in'))));
}

async function setStatus(id, status, msg) {
  try {
    await DB.update(d => { const b = d.businesses.find(x => x.id === id); if (b) b.status = status; });
    toast(msg);
  } catch (err) { toast(err.message); }
  load();
}

function bizSection(title, status, emptyText, actions) {
  const list = DB.getBusinesses().filter(b => b.status === status);
  const box = h('div', { class: 'panel' }, h('h2', {}, `${title} (${list.length})`));
  if (!list.length) box.append(h('div', { class: 'empty' }, emptyText));
  list.forEach(b => {
    const owner = DB.getUsers().find(u => u.id === b.owner_id);
    box.append(h('div', { class: 'item' },
      h('div', { class: 't' }, h('b', {}, b.name), h('div', { class: 's' }, b.category + (owner ? ' · ' + owner.email : '')), h('div', {}, b.description || '')),
      h('div', { class: 'row' }, ...actions(b))));
  });
  return box;
}

function adminDashboard() {
  return [
    bizSection('Pending approvals', 'pending', 'No pending businesses.', b => [
      h('button', { class: 'p', onclick: () => setStatus(b.id, 'approved', 'Approved') }, 'Approve'),
      h('button', { class: 'danger', onclick: () => { if (confirm('Reject this business?')) setStatus(b.id, 'rejected', 'Rejected'); } }, 'Reject')]),
    bizSection('Approved', 'approved', 'No approved businesses yet.', b => [
      h('button', { class: 'danger', onclick: () => { if (confirm('Remove this business from the storefront and map?')) setStatus(b.id, 'rejected', 'Business removed'); } }, 'Revoke')]),
    bizSection('Rejected', 'rejected', 'No rejected businesses.', b => [
      h('button', { onclick: () => setStatus(b.id, 'approved', 'Approved') }, 'Approve')])
  ];
}

function changePasswordView() {
  const currentPw = h('input', { type: 'password', autocomplete: 'current-password' }), newPw = h('input', { type: 'password', autocomplete: 'new-password' });
  return h('div', { class: 'panel' }, h('h3', {}, 'Change Password'),
    field('Current Password', currentPw), field('New Password (min 6 chars)', newPw),
    h('button', { class: 'p', onclick: async e => {
      e.target.disabled = true;
      try {
        const me = getUser(ROLE);
        if (!(await DB.load())) throw new Error("Can't reach the database");
        const found = DB.getUsers().find(u => u.id === me.id);
        if (!found || !(await passwordMatches(found, currentPw.value))) throw new Error('Current password incorrect');
        if (newPw.value.length < 6) throw new Error('Password must be at least 6 characters');
        const fields = await makePasswordFields(newPw.value);
        await DB.update(d => { const u = d.users.find(x => x.id === me.id); if (u) Object.assign(u, fields); });
        toast('Password changed'); currentPw.value = ''; newPw.value = '';
      } catch (err) { toast(err.message); }
      e.target.disabled = false;
    } }, 'Change Password'));
}

async function load() {
  const ok = await DB.load();
  const out = $('#out');
  if (!ok) { out.hidden = true; return offlineView(); }
  if (!DB.getAdmins().length) { out.hidden = true; return setupView(); }
  const user = getUser(ROLE);
  if (!user || !DB.getAdmins().includes(user.id)) { clearUser(ROLE); out.hidden = true; return loginView(); }
  out.hidden = false;
  app.replaceChildren(...adminDashboard(), changePasswordView());
}

$('#out').onclick = () => { clearUser(ROLE); load(); };
load();
