const app = $('#app'); let user = null, biz = null;
const field = (label, input) => h('div', {}, h('label', {}, label), input);
const CATS = ['Food & Drinks', 'Uniforms', 'School Supplies', 'Services', 'Other'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function offlineView() {
  app.replaceChildren(h('div', { class: 'panel' }, h('h2', {}, "Can't reach the database"),
    h('p', { class: 's' }, 'Check your connection, then try again.'),
    h('div', { class: 'row' }, h('button', { class: 'p', onclick: () => load() }, 'Retry'))));
}

function authView() {
  const email = h('input', { type: 'email', autocomplete: 'email' }), pw = h('input', { type: 'password', autocomplete: 'current-password' });
  const login = async e => {
    e.target.disabled = true;
    try {
      if (!(await DB.load())) throw new Error("Can't reach the database");
      const found = DB.getUsers().find(u => u.email === normEmail(email.value));
      if (!found || !(await passwordMatches(found, pw.value))) throw new Error('Invalid email or password');
      await upgradePasswordIfNeeded(found, pw.value);
      setUser({ id: found.id, email: found.email });
      load();
    } catch (err) { toast(err.message); e.target.disabled = false; }
  };
  const reg = async e => {
    e.target.disabled = true;
    try {
      const mail = normEmail(email.value);
      if (!mail || !mail.includes('@')) throw new Error('Enter a valid email');
      if (pw.value.length < 6) throw new Error('Password must be at least 6 characters');
      const fields = await makePasswordFields(pw.value);
      const newUser = { id: generateId(), email: mail, ...fields, created_at: new Date().toISOString() };
      await DB.update(d => {
        if (d.users.find(u => u.email === mail)) throw new Error('Email already registered');
        d.users.push(newUser);
      });
      setUser({ id: newUser.id, email: newUser.email });
      toast('Account created!'); load();
    } catch (err) { toast(err.message); e.target.disabled = false; }
  };
  app.replaceChildren(h('div', { class: 'panel' }, h('h2', {}, 'Sell on CampusMart'), h('p', { class: 's' }, 'Log in or create a seller account.'),
    field('Email', email), field('Password (min 6 chars)', pw),
    h('div', { class: 'row' }, h('button', { class: 'p', onclick: login }, 'Log in'), h('button', { onclick: reg }, 'Register'))));
}

function bizView() {
  const nodes = Object.entries(DB.getMapData().nodes);
  const name = h('input', { value: biz?.name || '' }), desc = h('textarea', { value: biz?.description || '' }),
    cat = h('select', {}, CATS.map(c => h('option', { value: c, selected: c === biz?.category }, c))),
    contact = h('input', { value: biz?.contact || '', placeholder: 'Phone, Messenger or booth location' }),
    openTime = h('input', { type: 'time', value: biz?.open_time || '08:00' }),
    closeTime = h('input', { type: 'time', value: biz?.close_time || '17:00' }),
    mapX = h('input', { type: 'number', value: biz?.map_x ?? '', placeholder: 'X coordinate' }),
    mapY = h('input', { type: 'number', value: biz?.map_y ?? '', placeholder: 'Y coordinate' }),
    nearNode = h('select', {}, nodes.map(([id, [, , label]]) => h('option', { value: id, selected: biz?.near_node === id }, label))),
    where = h('input', { value: biz?.where || '', placeholder: 'Location description (e.g., "Near the canteen entrance")' });
  const existingDays = biz?.days || [1, 2, 3, 4, 5]; // default Mon–Fri
  const dayBoxes = DAY_NAMES.map((day, idx) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: existingDays.includes(idx) }), day));

  // Fill the location fields from the last spot clicked on the Map page
  const usePick = () => {
    let pick = null;
    try { pick = JSON.parse(localStorage.getItem('campusmart_map_location') || 'null'); } catch { }
    if (!pick) return toast('Open the Map page and click your spot first');
    mapX.value = pick.x; mapY.value = pick.y; nearNode.value = pick.near_node;
    toast('Location filled in from the map');
  };

  const save = async e => {
    if (!name.value.trim()) return toast('Name is required');
    const days = dayBoxes.map((l, i) => l.querySelector('input').checked ? i : -1).filter(d => d >= 0);
    if (!days.length) return toast('Pick at least one operating day');
    e.target.disabled = true;
    const row = {
      name: name.value.trim(), description: desc.value, category: cat.value, contact: contact.value,
      open_time: openTime.value, close_time: closeTime.value, days,
      map_x: mapX.value !== '' ? Number(mapX.value) : null, map_y: mapY.value !== '' ? Number(mapY.value) : null,
      near_node: nearNode.value, where: where.value
    };
    try {
      await DB.update(d => {
        const mine = d.businesses.find(b => b.owner_id === user.id);
        if (mine) {
          Object.assign(mine, row);
          if (mine.status === 'rejected') mine.status = 'pending'; // editing a rejected business resubmits it
        } else d.businesses.push({ ...row, id: generateId(), owner_id: user.id, status: 'pending', created_at: new Date().toISOString() });
      });
      toast('Saved');
    } catch (err) { toast(err.message); }
    load();
  };

  const statusText = { pending: 'Awaiting school approval', approved: 'Approved', rejected: 'Rejected — edit and save to resubmit' };
  return h('div', { class: 'panel' }, h('h2', {}, biz ? 'Your business ' : 'Register your business'),
    biz ? h('span', { class: 'badge ' + biz.status }, statusText[biz.status] || biz.status) : '',
    field('Business name', name), field('Category', cat), field('Description', desc), field('Contact', contact),
    h('div', {}, h('label', {}, 'Operating Hours'), h('div', { class: 'row' }, openTime, closeTime)),
    h('div', {}, h('label', {}, 'Operating Days'), h('div', { class: 'row' }, ...dayBoxes)),
    h('div', {}, h('label', {}, 'Map Location'),
      h('div', { class: 'row' }, mapX, mapY),
      h('div', { class: 'row' }, h('button', { onclick: usePick }, 'Use spot picked on the map'), h('a', { class: 'btn', href: 'map.html', target: '_blank', rel: 'noopener' }, 'Open map'))),
    h('div', {}, h('label', {}, 'Nearest Walkway Node'), nearNode),
    field('Location Description', where),
    h('div', { class: 'row' }, h('button', { class: 'p', onclick: save }, 'Save')));
}

function productForm(onDone) {
  const name = h('input'), price = h('input', { type: 'number', min: 0, step: '0.01', inputMode: 'decimal' }), desc = h('textarea'),
    tags = h('input', { placeholder: 'comma, separated' }),
    file = h('input', { type: 'file', accept: 'image/*' }), stock = h('input', { type: 'checkbox', checked: true });
  return h('div', { class: 'panel' }, h('h3', {}, 'Add a product'), field('Name', name), field('Price (₱)', price), field('Description', desc),
    field('Tags', tags), field('Photo (optional — it will be shrunk automatically)', file), h('label', { class: 'check' }, stock, ' In stock'),
    h('div', { class: 'row' }, h('button', { class: 'p', onclick: async e => {
      if (!name.value.trim()) return toast('Name is required');
      e.target.disabled = true;
      try {
        const image_url = file.files[0] ? await compressImage(file.files[0]) : null;
        const prod = { id: generateId(), business_id: biz.id, name: name.value.trim(), price: +price.value || 0, description: desc.value, tags: tags.value, image_url, in_stock: stock.checked, created_at: new Date().toISOString() };
        await DB.update(d => { d.products.push(prod); });
        toast('Product added'); onDone();
      } catch (err) { toast(err.message); e.target.disabled = false; }
    } }, 'Add product')));
}

function productList() {
  const box = h('div', { class: 'panel' }, h('h3', {}, 'Your products'));
  const products = DB.getProducts().filter(p => p.business_id === biz.id);
  if (!products.length) box.append(h('div', { class: 'empty' }, 'No products yet.'));
  products.forEach(p => box.append(h('div', { class: 'item' }, p.image_url ? h('img', { src: p.image_url, alt: '' }) : h('div', { class: 'ph' }),
    h('div', { class: 't' }, h('b', {}, p.name), h('div', { class: 's' }, money(p.price) + (p.in_stock ? '' : ' · out of stock'))),
    h('button', { onclick: async () => {
      try { await DB.update(d => { const x = d.products.find(q => q.id === p.id); if (x) x.in_stock = !x.in_stock; }); } catch (err) { toast(err.message); }
      load();
    } }, p.in_stock ? 'Mark sold out' : 'Restock'),
    h('button', { class: 'danger', onclick: async () => {
      if (!confirm('Delete this product?')) return;
      try { await DB.update(d => { d.products = d.products.filter(q => q.id !== p.id); }); } catch (err) { toast(err.message); }
      load();
    } }, 'Delete'))));
  return box;
}

async function load() {
  const ok = await DB.load();
  user = getUser(); $('#out').hidden = !user;
  if (!ok) { $('#out').hidden = true; return offlineView(); } // never show "register" if we just couldn't load
  if (!user) return authView();
  if (!DB.getUsers().some(u => u.id === user.id)) { clearUser(); $('#out').hidden = true; return authView(); } // account no longer exists
  biz = DB.getBusinesses().find(b => b.owner_id === user.id) || null;
  app.replaceChildren(bizView());
  if (biz) app.append(productForm(load), productList());
}
$('#out').onclick = () => { clearUser(); load(); };
load();
