let mapData = DB.getDefaultMap();
const svg = $('#campusMap');
const gateSelect = $('#gateSelect');
const directionsDiv = $('#directions');
const NS = 'http://www.w3.org/2000/svg';
let selectedGate = 'main';
let selectedStall = null;
let businesses = [];

function el(name, attrs = {}, text) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

// Dijkstra's algorithm for the shortest walkway route. Returns [] if there is no route.
function dijkstra(startId, endId) {
  const { nodes, paths } = mapData;
  if (!nodes[startId] || !nodes[endId]) return [];
  const dist = {}, prev = {}, queue = new Set(Object.keys(nodes));
  queue.forEach(id => dist[id] = Infinity);
  dist[startId] = 0;
  while (queue.size) {
    let cur = null;
    queue.forEach(id => { if (cur === null || dist[id] < dist[cur]) cur = id; });
    if (dist[cur] === Infinity || cur === endId) break;
    queue.delete(cur);
    paths.forEach(([a, b]) => {
      const nb = a === cur ? b : b === cur ? a : null;
      if (!nb || !queue.has(nb)) return;
      const alt = dist[cur] + Math.hypot(nodes[nb][0] - nodes[cur][0], nodes[nb][1] - nodes[cur][1]);
      if (alt < dist[nb]) { dist[nb] = alt; prev[nb] = cur; }
    });
  }
  if (dist[endId] === Infinity) return [];
  const path = [];
  for (let c = endId; c !== undefined; c = prev[c]) path.unshift(c);
  return path;
}

// Compass heading for the first step (screen y grows downward, so "up" is north)
function heading(dx, dy) {
  const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return dirs[Math.round(Math.atan2(dy, dx) / (Math.PI / 4) + 8) % 8];
}

// Turn-by-turn directions
function generateDirections(path, stallWhere) {
  if (path.length < 1) return [];
  if (path.length === 1) return [`You are already at ${mapData.nodes[path[0]][2]}`, stallWhere || 'Arrive at destination'];
  const steps = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [cx, cy, , ] = mapData.nodes[path[i]];
    const next = mapData.nodes[path[i + 1]];
    const v2x = next[0] - cx, v2y = next[1] - cy;
    if (i === 0) {
      steps.push(`Start at ${mapData.nodes[path[0]][2]} and head ${heading(v2x, v2y)} toward ${next[2]}`);
    } else {
      const [px, py] = mapData.nodes[path[i - 1]];
      const v1x = cx - px, v1y = cy - py;
      // normalised cross product: ~0 means straight; positive = right turn on screen (y down)
      const cross = (v1x * v2y - v1y * v2x) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y));
      if (Math.abs(cross) < 0.2) steps.push(`Continue straight to ${next[2]}`);
      else steps.push(`Turn ${cross > 0 ? 'right' : 'left'} toward ${next[2]}`);
    }
  }
  steps.push(stallWhere || 'Arrive at destination');
  return steps;
}

function renderMap() {
  svg.replaceChildren();

  mapData.buildings.forEach(([label, x, y, w, ht]) => {
    svg.append(el('rect', { x, y, width: w, height: ht, fill: '#e8e8e8', stroke: '#999', 'stroke-width': 2 }));
    svg.append(el('text', { x: x + w / 2, y: y + ht / 2, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 12, class: 'bldg' }, label));
  });

  mapData.paths.forEach(([a, b]) => {
    const [x1, y1] = mapData.nodes[a], [x2, y2] = mapData.nodes[b];
    svg.append(el('line', { x1, y1, x2, y2, stroke: '#ccc', 'stroke-width': 3 }));
  });

  // Highlighted route (drawn under the pins)
  const stall = businesses.find(b => b.id === selectedStall);
  if (stall && stall.near_node) {
    const path = dijkstra(selectedGate, stall.near_node);
    for (let i = 0; i < path.length - 1; i++) {
      const [x1, y1] = mapData.nodes[path[i]], [x2, y2] = mapData.nodes[path[i + 1]];
      svg.append(el('line', { x1, y1, x2, y2, stroke: '#1f5fd0', 'stroke-width': 4, 'stroke-dasharray': '8,4' }));
    }
    if (path.length && stall.map_x != null && stall.map_y != null) {
      const [lx, ly] = mapData.nodes[path[path.length - 1]];
      svg.append(el('line', { x1: lx, y1: ly, x2: stall.map_x, y2: stall.map_y, stroke: '#1f5fd0', 'stroke-width': 3, 'stroke-dasharray': '4,4' }));
    }
  }

  mapData.gates.forEach(gateId => {
    const [x, y, name] = mapData.nodes[gateId];
    const c = el('circle', { cx: x, cy: y, r: 12, fill: gateId === selectedGate ? '#1f5fd0' : '#666', stroke: '#fff', 'stroke-width': 2 });
    c.style.cursor = 'pointer';
    c.addEventListener('click', ev => {
      ev.stopPropagation();
      selectedGate = gateId; gateSelect.value = gateId;
      renderMap(); if (selectedStall) showDirections();
    });
    svg.append(c, el('text', { x, y: y - 18, 'text-anchor': 'middle', 'font-size': 11, class: 'lbl' }, name));
  });

  businesses.forEach((b, idx) => {
    if (b.map_x == null || b.map_y == null) return;
    const sel = selectedStall === b.id;
    const c = el('circle', { cx: b.map_x, cy: b.map_y, r: sel ? 12 : 8, fill: sel ? '#14231f' : '#e4572e', stroke: '#fff', 'stroke-width': 2 });
    c.style.cursor = 'pointer';
    c.addEventListener('click', ev => { ev.stopPropagation(); selectBusiness(b); });
    svg.append(c, el('text', { x: b.map_x, y: b.map_y - 14, 'text-anchor': 'middle', 'font-size': 10, class: 'lbl' }, String(idx + 1)));
  });
}

function selectBusiness(b) {
  selectedStall = b.id;
  renderMap(); renderList(); showDirections(b);
}

// Sidebar list so pin numbers can be matched to business names
function renderList() {
  const box = $('#bizList');
  const placed = businesses.map((b, i) => ({ b, n: i + 1 })).filter(({ b }) => b.map_x != null && b.map_y != null);
  if (!placed.length) { box.replaceChildren(h('p', { class: 's' }, 'No businesses are on the map yet.')); return; }
  box.replaceChildren(h('h3', {}, 'Businesses'), ...placed.map(({ b, n }) =>
    h('button', { class: 'biz-btn' + (b.id === selectedStall ? ' on' : ''), onclick: () => selectBusiness(b) },
      `${n}. ${b.name}`, isOpenNow(b) ? ' · Open' : ' · Closed')));
}

function showDirections(business) {
  business = business || businesses.find(b => b.id === selectedStall);
  if (!business || !business.near_node) {
    directionsDiv.replaceChildren(h('p', { class: 's' }, 'Select a business to see directions'));
    return;
  }
  const path = dijkstra(selectedGate, business.near_node);
  if (path.length < 1) { directionsDiv.replaceChildren(h('p', { class: 's' }, 'No walkway route found from this gate.')); return; }
  const steps = generateDirections(path, business.where || `Arrive at ${business.name}`);
  // Built with DOM nodes (not innerHTML) so business names can never inject markup
  directionsDiv.replaceChildren(
    h('h3', {}, 'Directions to ' + business.name),
    h('ol', {}, steps.map(s => h('li', {}, s))),
    h('p', { class: 's' }, `Open: ${business.open_time || 'N/A'} - ${business.close_time || 'N/A'}`));
}

gateSelect.addEventListener('change', () => {
  selectedGate = gateSelect.value;
  renderMap(); if (selectedStall) showDirections();
});

// Click empty map space to pick a spot for your business. The dashboard's
// "Use spot picked on the map" button reads this.
svg.addEventListener('click', e => {
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse()); // correct even when the SVG is letterboxed
  const x = Math.round(p.x), y = Math.round(p.y);
  if (x < 0 || y < 0 || x > mapData.width || y > mapData.height) return;
  let nearest = null, best = Infinity;
  Object.entries(mapData.nodes).forEach(([id, [nx, ny]]) => {
    const d = Math.hypot(x - nx, y - ny);
    if (d < best) { best = d; nearest = id; }
  });
  toast(`X: ${x}, Y: ${y} · Nearest: ${mapData.nodes[nearest][2]} — saved for your dashboard`);
  try { localStorage.setItem('campusmart_map_location', JSON.stringify({ x, y, near_node: nearest })); } catch { }
});

function refresh() {
  mapData = DB.getMapData();
  businesses = DB.getBusinesses().filter(b => b.status === 'approved');
  if (selectedStall && !businesses.some(b => b.id === selectedStall)) selectedStall = null;
  renderMap(); renderList(); showDirections();
}
(async () => {
  if (!(await DB.load())) toast("Couldn't load businesses — showing the base map only");
  refresh();
  DB.watch(refresh);
})();
