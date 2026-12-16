const $ = selector => document.querySelector(selector);
const content = $('#content');
const dialog = $('#dialog');
const proofCamera = $('#proof-camera');
const rulesModule = new URL('./domain.mjs', import.meta.url);
rulesModule.search = new URL(import.meta.url).search;
const { proposedRule, booking, availability, schedule, suggestArea } = await import(rulesModule.href);
const dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
let clockOffset = 0;
const malaysiaNow = () => new Date(Date.now()+clockOffset);
function ruleFields(area) {
  const r = area.rule || proposedRule(area.name);
  const select = (label,name,values,selected) => '<label class="field">'+label+'<select name="'+name+'">'+
    values.map(([value,text]) => '<option value="'+value+'"'+(value===selected?' selected':'')+'>'+text+'</option>').join('')+'</select></label>';
  const days = [['','Choose day'],...dayNames.map((day,i)=>[i,day])];
  return '<div class="rule-editor"><strong>Delivery schedule · MYT</strong><div class="form-grid">'+
    select('Status','ruleActive',[['off','Inactive'],['on','Active']],r.active?'on':'off')+
    field('Effective date','effective',r.effective,'type="date"')+
    select('Delivery frequency','frequency',[['weekly','Weekly'],['twice','Twice weekly'],['fortnightly','Fortnightly']],r.frequency)+
    select('Delivery day 1','first',days,r.first)+
    select('Delivery day 2 (optional)','second',days,r.second)+
    select('Cut-off day','cutoffDay',days,r.cutoffDay)+
    field('Cut-off time','ruleTime',r.time,'type="time"')+
    '</div><small>Applies to new orders from the effective date. Fortnightly runs start with the first delivery day on or after that date.</small></div>';
}
function syncRule(row) {
  const controls = name => row.querySelector('[name="'+name+'"]');
  const enabled = controls('ruleActive').value==='on';
  const twice = controls('frequency').value==='twice';
  controls('second').disabled = !twice;
  controls('second').closest('label').hidden = !twice;
  for (const key of ['first','second','cutoffDay','effective','ruleTime'])
    controls(key).required = enabled && !controls(key).disabled;
  controls('second').setCustomValidity(enabled && twice && controls('first').value===controls('second').value ? 'Choose two different days.' : '');
  const a = readArea(row);
  const r = a.rule;
  row.querySelector('[data-area-schedule]').textContent = enabled ?
    [r.first,r.second].filter(d=>d!==null).map(d=>weekdays[d]).join(' / ') + (r.effective?' · '+plain(r.effective):' · Set date') :
    r.first!==null ? 'Inactive · '+weekdays[r.first] : areaSchedule(a.days,a.cutoff,a.postcodes);
}
function scheduleCard(node,plan,now) {
  const {rule:r,cutoff,date,passed} = plan;
  const [h,m] = r.time.split(':').map(Number);
  const pad = n => String(n).padStart(2,'0');
  const days = (r.frequency==='fortnightly'?'Every other ':'Every ')+dayNames[r.first]+(r.frequency==='twice'?' and '+dayNames[r.second]:'');
  const time = dayNames[r.cutoffDay]+', '+(h%12||12)+':'+pad(m)+(h>=12?' PM':' AM');
  const delivery = new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00Z'));
  const seconds = Math.max(0,Math.ceil((cutoff-now.getTime())/1000));
  const remaining = now.getTime()>cutoff ? 'Closed · Order received on time' :
    Math.floor(seconds/86400)+'d '+pad(Math.floor(seconds/3600)%24)+':'+pad(Math.floor(seconds/60)%60)+':'+pad(seconds%60);
  const html = '<div class="run-info"><span>Delivery day</span><strong>'+days+'</strong><span>Order cut-off · MYT</span><strong>'+time+
    '</strong><div>Next available delivery date<b>'+delivery+'</b></div><span>Time remaining before cut-off</span><strong data-timer></strong></div>'+
    (passed?'<p class="notice">Order cut-off has passed. Your next available delivery date is '+delivery+'.</p>':'');
  if (node.dataset.card !== html) {
    node.innerHTML = html;
    node.dataset.card = html;
  }
  node.querySelector('[data-timer]').textContent = remaining;
}
async function customerSchedule() {
  $('#nav').hidden = $('#alert-button').hidden = $('#sign-out').hidden = true;
  content.innerHTML = '<section class="panel login"><h1>Delivery schedule</h1><label class="field">Delivery area<select id="lookup"></select></label><div id="availability"></div><a href="#dispatch">Staff sign in</a></section>';
  const select = $('#lookup'), box = $('#availability');
  let rules = {};
  function draw() {
    const now = malaysiaNow();
    const rule = Object.hasOwn(rules,select.value) && rules[select.value];
    $('#today').textContent = plain(localDay.format(now));
    if (rule) scheduleCard(box,{rule,...availability(rule,now)},now);
  }
  async function load() {
    try {
      const response = await fetch((externalApi||'')+'/api/availability',{cache:'no-store',credentials:'omit'});
      if (!response.ok) throw Error();
      const result = await response.json();
      clockOffset = result.serverTime-Date.now();
      rules = result.rules;
      const previous = select.value;
      const names = Object.keys(rules);
      if (JSON.stringify([...select.options].map(o=>o.value))!==JSON.stringify(names)) select.innerHTML = names.map(name=>'<option>'+esc(name)+'</option>').join('');
      if (names.includes(previous)) select.value=previous;
      select.disabled = !names.length;
      if (!names.length) { box.textContent='Please contact our team for delivery dates.'; delete box.dataset.card; }
      draw();
    } catch {
      rules={};
      box.textContent='Unable to check dates. Please try again.';
      delete box.dataset.card;
    }
  }
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) void load(); });
  select.onchange=draw;
  await load();
  setInterval(draw,1000);
  setInterval(()=>{if (!document.hidden) load()},60000);
}

const externalApi = $('meta[name="tme-api"]')?.content;
let loginKey = externalApi ? sessionStorage.getItem('tme-access') || '' : '';
const statusLabels = { draft:'To Confirm', review:'Needs Review', scheduled:'Scheduled', assigned:'Assigned', delivered:'Delivered', issue:'Delivery Issue', deleted:'Deleted' };
const nav = [
  ['dispatch', 'Dispatch'],
  ['driver', 'My Deliveries'],
  ['dashboard', 'Dashboard'],
  ['settings', 'Settings'],
];
const paths = {
  dispatch:'M3 7h18v13H3z M3 12h18 M8 7l2-3h4l2 3',
  driver:'M3 7h12v10H3z M15 10h3l3 4v3h-6 M7 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M18 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  dashboard:'M4 4h16v16H4z M8 16v-4m4 4V8m4 8v-6',
  settings:'M5 6h14 M5 12h14 M5 18h14 M9 4v4 M15 10v4 M10 16v4',
  upload:'M12 16V4m-5 5 5-5 5 5 M4 16v4h16v-4',
  bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',
  map:'M12 22S4 15 4 10a8 8 0 0 1 16 0c0 5-8 12-8 12z M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  check:'M4 12l5 5L20 6', cross:'M6 6l12 12M18 6 6 18', warning:'M12 3 2 21h20L12 3z M12 10v4m0 3h.01',
  camera:'M3 7h4l2-3h6l2 3h4v13H3z M12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[name] + '"/></svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const attr = esc;
const plain = (date, style = 'medium') => date ? new Intl.DateTimeFormat('en-MY', { dateStyle: style, timeZone:'UTC' }).format(new Date(date + 'T12:00:00Z')) : '—';
const stamp = date => date ? new Intl.DateTimeFormat('en-MY', { dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Kuala_Lumpur' }).format(new Date(date)) : '—';
const localDay = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Kuala_Lumpur' });
let data, page, dispatchDate, driverDate, dashboardDate, driverId, filter = 'all', activeOrder, toastTimer, resizeObserver, savedOrder;
let dispatchDriver = '', uploadPending = false, uploadError = '';
let captureTarget;
const photoUploads = new Set();
let seen = new Set(JSON.parse(localStorage.getItem('tme-seen') ?? '[]'));
const driver = id => data.settings.drivers.find(person => person.id === id);
const driverName = id => driver(id)?.name ?? 'Unassigned';
const label = order => order.customer || order.number || 'Invoice awaiting review';
const orderStatus = order => order.addressConfirmed === false ? 'draft' : order.status;
const badge = order => '<span class="badge ' + orderStatus(order) + '">' + statusLabels[orderStatus(order)] + '</span>';
const canConfirm = order => page === 'driver' && order.driver === driverId && order.date === data.today && ['assigned','issue'].includes(order.status);
function quickActions(order) {
  const busy = photoUploads.has(order.id);
  return '<div class="outcome-actions">' +
    '<button type="button" class="button icon-button outcome deliver" data-capture-stop="' + attr(order.id) + '" title="Take proof photo" aria-label="' +
    attr((busy ? 'Uploading proof photo: ' : 'Take proof photo: ') + label(order)) + '"' +
    (busy ? ' aria-busy="true" disabled' : '') + '>' + icon('camera') + '<span class="outcome-caption">Photo</span></button>' +
    '<button type="button" class="button icon-button outcome issue" data-issue-stop="' + attr(order.id) + '" title="Report delivery issue" aria-label="' +
    attr('Report delivery issue: ' + label(order)) + '"' + (busy ? ' disabled' : '') + '>' + icon('cross') + '<span class="outcome-caption">Issue</span></button></div>';
}
const list = (orders, empty) => orders.length ? '<ul class="list">' + orders.map((order, i) => {
  const actions = canConfirm(order);
  const issueLabel = order.status === 'issue' && order.issueReason ? data.deliveryIssueReasons[order.issueReason] : '';
  return '<li' + (actions ? ' class="driver-stop"' : '') + '><button class="row ' + order.status + (savedOrder?.id === order.id ? ' ' + savedOrder.effect : '') +
  '" data-order="' + attr(order.id) + '"><span class="index">' + (i + 1) + '</span><span class="row-main"><span class="title">' + esc(label(order)) +
  '</span><span class="sub">' + esc(order.address || order.reason || 'Ship-to address pending') + '</span>' +
  (issueLabel ? '<span class="sub issue-reason">' + esc(issueLabel) + '</span>' : '') + '</span><span class="end">' + badge(order) +
  '<small>' + esc(order.urgentReview ? 'Urgent review' : page === 'dispatch' ? driverName(order.driver) : order.photo ? 'Proof photo' : '') +
  '</small></span></button>' + (actions ? quickActions(order) : '') + '</li>';
}).join('') + '</ul>' : '<p class="empty">' + esc(empty) + '</p>';
function toast(message) {
  const region = $('#toast');
  const text = document.createElement('span');
  text.textContent = message;
  if (region.showPopover && !region.matches(':popover-open')) region.showPopover();
  region.replaceChildren(text);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    region.textContent = '';
    if (region.hidePopover && region.matches(':popover-open')) region.hidePopover();
  }, 5500);
}
async function deliveryRequest(url, options = {}) {
  if (!externalApi) return fetch(url, options);
  const headers = new Headers(options.headers);
  headers.set('X-TME-Authorization', loginKey);
  return fetch(externalApi + url, { ...options, headers, credentials:'omit', redirect:'error', cache:'no-store' });
}
async function api(url, options = {}) {
  const response = await deliveryRequest(url, options);
  if (response.status === 401 && externalApi) {
    window.sessionStorage.removeItem('tme-access');
    loginKey = '';
    throw new Error('Check your username and access code.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The request failed.');
  return result;
}
async function refresh(force = false) {
  const result = await api('/api/state');
  if (result.serverTime) { clockOffset=result.serverTime-Date.now(); delete result.serverTime; }
  if (!force && JSON.stringify(data) === JSON.stringify(result)) return;
  data = result;
  dispatchDate ??= data.today;
  driverDate ??= data.today;
  dashboardDate ??= data.today;
  driverId ??= data.settings.drivers[0].id;
  render(force);
}
const jsonOptions = (body, method = 'POST') => ({ method, headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) });
function dateInput(value, name) {
  return '<input type="date" aria-label="Delivery date" data-date="' + name + '" value="' + attr(value) + '" required>';
}
function heading(title, subtitle, action = '') {
  return '<div class="hero"><div><h1>' + title + '</h1>' + (subtitle ? '<p>' + subtitle + '</p>' : '') + '</div>' + action + '</div>';
}
function stats(items, clickable = false) {
  return '<div class="stats">' + items.map(([title, count, symbol, key], index) => {
    const tag = clickable ? 'button' : 'div';
    const tone = index === 0 ? ' primary-stat' : symbol === 'check' ? ' success-stat' : '';
    return '<' + tag + ' class="stat' + tone + '"' + (clickable ? ' type="button" data-filter="' + key + '" aria-pressed="' + (key === filter) + '"' : '') +
      '><span>' + icon(symbol) + esc(title) + '</span><strong>' + count + '</strong></' + tag + '>';
  }).join('') + '</div>';
}
function panel(title, subtitle, controls, body, id = '') {
  return '<section class="panel"' + (id ? ' id="' + id + '"' : '') + '><div class="panel-header"><div><h2>' + title + '</h2><p>' + subtitle +
    '</p></div><div class="tools">' + controls + '</div></div>' + body + '</section>';
}
function mapPanel(orders) {
  const points = orders.filter(order => order.pin);
  const approximate = points.filter(order => order.pin.approximate).length;
  return panel('Stop map', points.length + ' pinned ' + (points.length === 1 ? 'stop' : 'stops'), '',
    '<div id="map" class="map" aria-label="Delivery stop map"></div><div class="panel-footer legend">' +
    ['assigned','scheduled','issue','delivered'].map(status => '<label><span class="dot ' + status + '"></span>' + statusLabels[status] + '</label>').join('') +
    (approximate ? '<small>' + approximate + ' area-level ' + (approximate === 1 ? 'pin' : 'pins') + '</small>' : '') + '</div>', 'stop-map');
}
function drawMap(orders) {
  const map = $('#map');
  if (!map) return;
  const pins = orders.map((order, index) => ({ ...order, sequence:index + 1 })).filter(order => order.pin);
  let zoomBias = 0;
  const project = (pin, zoom) => {
    const size = 256 * 2 ** zoom;
    const sin = Math.sin(Math.max(-85, Math.min(85, pin.lat)) * Math.PI / 180);
    return { x: (pin.lng + 180) / 360 * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
  };
  function redraw() {
    const { clientWidth:width, clientHeight:height } = map;
    if (!width || !height) return;
    const locations = pins.length ? pins.map(order => order.pin) : [data.settings.warehouse];
    const bounds = zoom => {
      const pixels = locations.map(pin => project(pin, zoom));
      return { left:Math.min(...pixels.map(p=>p.x)), right:Math.max(...pixels.map(p=>p.x)),
        top:Math.min(...pixels.map(p=>p.y)), bottom:Math.max(...pixels.map(p=>p.y)) };
    };
    let zoom = locations.length > 1 ? 14 : 12;
    while (zoom > 2) {
      const box = bounds(zoom);
      if (box.right - box.left < width - 80 && box.bottom - box.top < height - 85) break;
      zoom--;
    }
    zoom = Math.min(17, Math.max(2, zoom + zoomBias));
    const box = bounds(zoom);
    const x = (box.left + box.right - width) / 2;
    const y = (box.top + box.bottom - height) / 2;
    const tiles = [];
    for (let column = Math.floor(x / 256); column <= Math.floor((x + width) / 256); column++) {
      for (let row = Math.floor(y / 256); row <= Math.floor((y + height) / 256); row++) {
        if (column < 0 || row < 0 || column >= 2 ** zoom || row >= 2 ** zoom) continue;
        tiles.push('<img class="tile" alt="" draggable="false" src="https://tile.openstreetmap.org/' + zoom + '/' + column + '/' + row +
          '.png" style="left:' + (column * 256 - x) + 'px;top:' + (row * 256 - y) + 'px">');
      }
    }
    const overlaps = new Map();
    map.innerHTML = tiles.join('') + pins.map(order => {
      const pin = project(order.pin, zoom);
      const key = Math.round(pin.x / 14) + ',' + Math.round(pin.y / 14);
      const count = overlaps.get(key) ?? 0;
      overlaps.set(key, count + 1);
      const offset = count ? 22 + 10 * Math.floor(count / 8) : 0;
      return '<button type="button" class="pin ' + order.status + '" data-order="' + attr(order.id) + '" title="' + attr(label(order)) +
        '" aria-label="' + attr(label(order) + ', ' + statusLabels[order.status]) + '" style="left:' + (pin.x - x + offset * Math.cos(count * .79)) +
        'px;top:' + (pin.y - y + offset * Math.sin(count * .79)) + 'px">' + order.sequence + '</button>';
    }).join('') + (pins.length ? '' : '<span class="map-fallback">No pinned stops for this view</span>') +
    '<span class="credit"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></span>' +
    '<div class="map-tools"><button class="button icon-button" data-zoom="1" aria-label="Zoom in">+</button><button class="button icon-button" data-zoom="-1" aria-label="Zoom out">−</button><button class="button quiet" data-zoom="0">Fit</button></div>';
    map.querySelectorAll('.tile').forEach(tile => tile.addEventListener('error', () => { tile.style.display = 'none'; }));
  }
  map.addEventListener('click', event => {
    const button = event.target.closest('[data-zoom]');
    if (!button) return;
    const step = +button.dataset.zoom;
    zoomBias = step ? Math.max(-12, Math.min(12, zoomBias + step)) : 0;
    redraw();
    map.querySelector('[data-zoom="' + step + '"]').focus();
  });
  redraw();
  resizeObserver?.disconnect();
  resizeObserver = new ResizeObserver(redraw);
  resizeObserver.observe(map);
}
function dispatch() {
  const matching = data.orders.filter(order => !dispatchDriver ||
    order.driver === (dispatchDriver === 'unassigned' ? '' : dispatchDriver));
  const dayOrders = matching.filter(order => order.date === dispatchDate);
  const received = matching.filter(order => order.createdAt && localDay.format(new Date(order.createdAt)) === dispatchDate);
  const delivered = dayOrders.filter(order => order.status === 'delivered');
  const scopes = [
    ['all','All orders',dayOrders], ['received','Received invoices',received],
    ['active','Assigned',dayOrders.filter(order => order.status === 'assigned')], ['delivered','Delivered',delivered],
    ['draft','To Confirm',matching.filter(order => orderStatus(order) === 'draft')],
    ['review','Needs Review',matching.filter(order => orderStatus(order) === 'review' || order.documentWarning)],
    ['urgent','Urgent review',matching.filter(order => order.urgentReview)],
    ['deleted','Deleted Orders',data.deletedOrders ?? []],
  ];
  const [ , scopeName, orders ] = scopes.find(([key]) => key === filter);
  const dateIndependent = ['draft','review','urgent','deleted'].includes(filter);
  const queueScope = '<label class="field">View<select id="queue-scope">' + scopes.map(([key, title]) =>
    '<option value="' + key + '"' + (key === filter ? ' selected' : '') + '>' + title + '</option>').join('') + '</select></label>';
  const driverScope = '<label class="field">Driver<select id="dispatch-driver">' +
    [['','All drivers'],['unassigned','Unassigned'],...data.settings.drivers.map(entry => [entry.id,entry.name])].map(([id, name]) =>
      '<option value="' + attr(id) + '"' + (id === dispatchDriver ? ' selected' : '') + '>' + esc(name) + '</option>').join('') + '</select></label>';
  const dateScope = dateIndependent ? '' :
    '<label class="field">' + (filter === 'received' ? 'Received date' : 'Delivery date') + dateInput(dispatchDate,'dispatch') + '</label>';
  content.innerHTML = heading('TME Delivery', '') + uploadZone() +
    stats([['Orders received',received.length,'dispatch','received'],['Delivered',delivered.length,'check','delivered']], true) +
    '<div class="workspace">' + panel(filter === 'all' ? 'Dispatch queue' : scopeName,
      dateIndependent ? 'Across delivery dates' : plain(dispatchDate, 'full'),
      queueScope + dateScope + (filter === 'deleted' ? '' : driverScope), list(orders,'No orders in this view.')) + mapPanel(orders) + '</div>';
  drawMap(orders);
}
function uploadZone() {
  return '<div class="invoice-intake"><label class="invoice-drop" for="invoice-file" aria-busy="' + uploadPending + '">' +
    '<input type="file" id="invoice-file" accept=".pdf,application/pdf" aria-describedby="invoice-help"' + (uploadPending ? ' disabled' : '') + '>' +
    '<span class="upload-icon">' + icon('upload') + '</span><span><strong>' + (uploadPending ? 'Reading PDF…' : 'Upload invoice or DO') +
    '</strong><small id="invoice-help">Drop a PDF here or choose a file. The system keeps the extracted details and discards the PDF.</small></span>' +
    '<span class="button primary" aria-hidden="true">Choose PDF</span></label>' +
    '<p id="invoice-feedback" role="alert"' + (uploadError ? ' class="notice"' : ' hidden') + '>' + esc(uploadError) + '</p></div>';
}
function myDeliveries() {
  const orders = data.orders.filter(order => order.date === driverDate && order.driver === driverId).sort((a,b)=>a.position-b.position);
  const driverSelect = data.access?.role === 'driver' ? '' : '<select id="driver-select" aria-label="Driver">' + data.settings.drivers.map(entry =>
    '<option value="' + attr(entry.id) + '"' + (entry.id === driverId ? ' selected' : '') + '>' + esc(entry.name) + '</option>').join('') + '</select>';
  content.innerHTML = heading('My Deliveries', '', '<button class="button quiet mobile-only" type="button" data-jump="stop-map">' + icon('map') + ' Map</button>') +
    stats([['Stops',orders.length,'map'],['Pending',orders.filter(o=>o.status==='assigned').length,'driver'],
      ['Delivered',orders.filter(o=>o.status==='delivered').length,'check'],['Delivery issues',orders.filter(o=>o.status==='issue').length,'warning']]) +
    '<div class="workspace">' + panel('Delivery List', esc(driver(driverId).vehicle) + ' · ' + plain(driverDate, 'full'),
      driverSelect + dateInput(driverDate,'driver'), list(orders,'No stops assigned on this date.')) + mapPanel(orders) + '</div>';
  drawMap(orders);
}
function dashboard() {
  const orders = data.orders.filter(order => order.date === dashboardDate);
  const count = status => orders.filter(order => order.status === status).length;
  content.innerHTML = heading('Delivery Dashboard', 'Track progress by driver and open proof of delivery.', dateInput(dashboardDate,'dashboard')) +
    stats([['Planned stops',orders.length,'map'],['Pending',count('assigned') + count('scheduled'),'driver'],
      ['Delivered',count('delivered'),'check'],['Delivery issues',count('issue'),'warning']]) +
    '<div class="route-grid">' + data.settings.drivers.map(entry => {
      const stops = orders.filter(order => order.driver === entry.id);
      const done = stops.filter(order => order.status === 'delivered').length;
      return panel(esc(entry.name),esc(entry.vehicle), '',
        '<div class="panel-body route-status"><small>' + done + ' of ' + stops.length + ' delivered</small><progress aria-label="Delivered stops" max="' +
        Math.max(stops.length,1) + '" value="' + done + '"></progress></div>' + list(stops,'No assigned stops.'));
    }).join('') + '</div>' + (count('scheduled') ? '<div class="dashboard-unassigned">' + panel('Unassigned', plain(dashboardDate),'',list(orders.filter(order => order.status === 'scheduled'),'')) + '</div>' : '');
}
function field(title, name, value = '', options = '') {
  return '<label class="field">' + esc(title) + '<input name="' + attr(name) + '" value="' + attr(value) + '" ' + options + '></label>';
}
const weekdays = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function areaSchedule(days, cutoff, postcodes) {
  if (!days.length) return 'No days selected';
  const schedule = days.length === 7 ? 'Every day' : days.map(day => weekdays[day]).join(', ');
  if (!cutoff) return schedule + ' · Cut-off needed';
  if (!postcodes.length) return schedule + ' · Postcodes needed';
  return schedule;
}
function areaFields(area, open = false) {
  return '<details class="delivery-area" data-area="' + attr(area.name) + '"' + (open ? ' open' : '') + '>' +
    '<summary><span data-area-name>' + esc(area.name || 'New area') + '</span><span data-area-schedule class="badge">' +
    esc(areaSchedule(area.days, area.cutoff, area.postcodes)) + '</span></summary><div class="area-controls">' +
    ruleFields(area)+'<details><summary>Standard days &amp; cut-off when inactive</summary><fieldset><legend class="field">Delivery weekdays</legend>' + weekdays.map((day,index) =>
      '<label><input type="checkbox" name="day" value="' + index + '"' + (area.days.includes(index) ? ' checked' : '') + '>' + day + '</label>').join('') +
    '</fieldset><div class="form-grid">' +
    field('Order cut-off (Malaysia time)','cutoff',area.cutoff,'type="time"') +
    '</div></details><div class="form-grid">' + field('Postcodes','postcodes',area.postcodes.join(', '),'placeholder="Five-digit codes, separated by commas"') +
    field('Area name','name',area.name,'required maxlength="60"') +
    field('Delivery zone','group',area.group,'required maxlength="60" list="delivery-zones"') +
    field('Area latitude (optional)','lat',area.lat,'type="number" step="any" min="-90" max="90"') +
    field('Area longitude (optional)','lng',area.lng,'type="number" step="any" min="-180" max="180"') +
    '</div><div class="form-actions"><button class="button quiet" type="button" data-action="remove-area">Remove area</button></div></div></details>';
}
function deliveryGroup(name, areas, open = false) {
  return '<details class="delivery-group" data-group="' + attr(name) + '"' + (open ? ' open' : '') + '>' +
    '<summary><span>' + esc(name) + '</span><small data-area-count>' + areas.length + (areas.length === 1 ? ' area' : ' areas') +
    '</small></summary><div class="group-body"><div data-group-areas>' + areas.map(area => areaFields(area)).join('') +
    '</div><button class="button quiet" type="button" data-action="add-area">Add area</button></div></details>';
}
function deliveryGroups(areas) {
  const groups = new Map();
  for (const area of areas) {
    const name = area.group || 'Other areas';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(area);
  }
  return '<datalist id="delivery-zones">' + [...groups.keys()].map(name => '<option value="' + attr(name) + '"></option>').join('') +
    '</datalist><div id="areas">' + [...groups].map(([name, entries], index) => deliveryGroup(name, entries, index === 0)).join('') +
    '</div><div class="form-actions"><button class="button" type="button" data-action="add-area">Add area in another zone</button></div>';
}
function coverageLabel(areas) {
  const count = new Set(areas.flatMap(area => area.postcodes)).size;
  return count ? count + (count === 1 ? ' postcode' : ' postcodes') : areas.length ? 'No postcodes set' : 'No areas selected';
}
function coveragePostcodes(areas) {
  if (!areas.length) return '<p class="muted">Select the delivery areas for this route.</p>';
  return '<ul class="postcode-lists">' + areas.map(area => '<li><strong>' + esc(area.name) + '</strong><span>' +
    esc(area.postcodes.join(', ') || 'No postcodes set') + '</span></li>').join('') + '</ul>';
}
function outstationRow(run, areas, open = false) {
  const dates = run.dates.map(date => plain(date)).join(' · ');
  const covered = areas.filter(area => run.areas.includes(area.name));
  return '<details class="delivery-group" data-outstation' + (open ? ' open' : '') + '><summary><span>' + esc(run.route || 'New route') +
    (dates ? '<small class="outstation-dates">' + esc(dates) + '</small>' : '') +
    '</span><small data-postcode-count>' + coverageLabel(covered) + '</small></summary><div class="group-body stack">' +
    '<details class="postcode-coverage"><summary>Covered postcodes</summary><div data-postcode-lists>' + coveragePostcodes(covered) + '</div></details>' +
    '<div class="form-grid">' + field('Route name','route',run.route,'required maxlength="60"') +
    field('Run dates (YYYY-MM-DD, separated by commas)','dates',run.dates.join(', ')) + '</div>' +
    '<fieldset class="coverage"><legend class="field">Areas served on these dates</legend>' + areas.map(area =>
      '<label><input type="checkbox" name="coverage" value="' + attr(area.name) + '"' + (run.areas.includes(area.name) ? ' checked' : '') + '>' +
      esc(area.name) + '</label>').join('') + '</fieldset>' +
    '<button class="button quiet" type="button" data-action="remove-run">Remove route</button></div></details>';
}
function settings() {
  const s = data.settings;
  content.innerHTML = heading('Settings', 'Configure delivery areas, drivers and working hours.') +
    '<div class="settings-jump mobile-only" aria-label="Settings sections">' +
    [['settings-outstation','Outstation'],['settings-areas','Delivery areas'],['settings-drivers','Drivers'],['settings-hours','Working hours']]
      .map(([id,label])=>'<button type="button" class="button quiet" data-jump="' + id + '">' + label + '</button>').join('') + '</div>' +
    '<form id="settings-form"><div class="stack">' + panel('Outstation calendar','Each route uses the postcodes and cut-off times of its selected areas.','',
      '<div class="panel-body"><div id="outstation-runs">' + s.outstationRuns.map(run => outstationRow(run, s.areas)).join('') +
      '</div><div class="form-actions"><button class="button" type="button" data-action="add-run">Add outstation route</button></div></div>', 'settings-outstation') +
    panel('Delivery areas','Set delivery days, cut-off times and postcodes. Shared postcodes use the ship-to locality to match an area.','',
      '<div class="panel-body">' + deliveryGroups(s.areas) + '</div>', 'settings-areas') +
    panel('Drivers & vehicles','Use the same load unit for stops and vehicle capacity.','',
      '<div class="panel-body">' + s.drivers.map(entry => '<div class="settings-row" data-person="' + attr(entry.id) + '">' +
        '<div class="form-grid">' + field('Driver','name',entry.name,'required') + field('Vehicle','vehicle',entry.vehicle,'required') +
        field('Vehicle capacity','capacity',entry.capacity,'type="number" step="any" min="1" required') +
        field('Unavailable dates','unavailableDates',entry.unavailableDates.join(', '),'placeholder="YYYY-MM-DD, …"') +
        '</div><fieldset><label><input type="checkbox" role="switch" name="available"' + (entry.available?' checked':'') + '>Driver available</label>' +
        '<label><input type="checkbox" role="switch" name="vehicleAvailable"' + (entry.vehicleAvailable?' checked':'') + '>Vehicle available</label></fieldset></div>').join('') + '</div>', 'settings-drivers') +
    panel('Working hours & route estimates','The urgent check includes unloading, return travel and a warehouse buffer.','',
      '<div class="panel-body form-grid">' + field('Start','start',s.start,'type="time" required') + field('Finish','end',s.end,'type="time" required') +
      field('Warehouse latitude','warehouseLat',s.warehouse.lat,'type="number" step="any" required') +
      field('Warehouse longitude','warehouseLng',s.warehouse.lng,'type="number" step="any" required') +
      field('Unload minutes per stop','unloadMinutes',s.unloadMinutes,'type="number" step="any" min="0" required') +
      field('Return buffer in minutes','returnBuffer',s.returnBuffer,'type="number" step="any" min="0" required') +
      field('Estimated speed (km/h)','speedKph',s.speedKph,'type="number" step="any" min="1" required') +
      field('Road distance multiplier','roadFactor',s.roadFactor,'type="number" step="any" min="1" required') + '</div>', 'settings-hours') +
    '</div><div class="form-actions settings-actions"><button class="button primary" type="submit">Save settings</button></div></form>';
}
function alerts() {
  const key = page === 'driver' ? driverId : page === 'dashboard' ? 'dashboard' : 'dispatch';
  return data.alerts.filter(item => item.audience.includes(key));
}
function renderAlertButton() {
  const unseen = alerts().some(item => !seen.has(item.id));
  const button = $('#alert-button');
  button.setAttribute('aria-label', unseen ? 'Alerts, unread items' : 'Alerts');
  button.innerHTML = icon('bell') + (unseen ? '<span class="unread" aria-hidden="true"></span>' : '');
}
function render(force = false) {
  if (!data) return;
  $('#alert-button').hidden = false;
  if (externalApi) $('#sign-out').hidden = false;
  const visibleNav = data.access?.role === 'driver' ? nav.filter(item => item[0] === 'driver') : nav;
  const current = visibleNav.find(item => item[0] === location.hash.slice(1)) ?? visibleNav[0];
  const same = current[0] === page;
  page = current[0];
  content.dataset.screen = page;
  if (!same || !$('#nav').children.length) {
    $('#nav').innerHTML = visibleNav.map(([id, short]) => '<a href="#' + id + '"' + (id === page ? ' aria-current="page"' : '') + '>' + icon(id) + '<span>' + short + '</span></a>').join('');
  }
  const date = $('#today');
  date.dateTime = data.today;
  date.textContent = plain(data.today);
  date.setAttribute('aria-label', 'Today, ' + plain(data.today, 'full'));
  renderAlertButton();
  if (!force && same && (dialog.open || page === 'settings')) return;
  resizeObserver?.disconnect();
  ({ dispatch, driver:myDeliveries, dashboard, settings })[page]();
  if (page==='settings') content.querySelectorAll('[data-area]').forEach(syncRule);
}
function show(title, body) {
  dialog.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">' + esc(title) +
    '</h2><button class="button quiet" type="button" data-action="close" aria-label="Close dialog">Close</button></div><div class="dialog-body">' + body + '</div>';
  dialog.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector('[data-action=close]').focus();
}
const link = (url, text) => '<a class="button quiet" href="' + url + '" target="_blank" rel="noopener">' + text + '</a>';
function documentReferences(order) {
  const numbers = [...new Set((order?.documents ?? []).map(document => document.number).filter(Boolean))];
  return numbers.length > 1 ? '<small>Document references · ' + esc(numbers.join(' · ')) + '</small>' : '';
}
function showOrder(id) {
  const order = data.orders.find(entry => entry.id === id) ?? data.deletedOrders?.find(entry => entry.id === id);
  if (!order) return;
  activeOrder = id;
  if (order.status === 'deleted') {
    show(label(order), '<p>' + esc(order.number || order.address) + '</p>' +
      '<form data-form="restore"><button class="button primary" type="submit">Restore order</button></form>');
    return;
  }
  const files = '/api/orders/' + id;
  const actions = [];
  if (order.pin && !order.pin.approximate) {
    actions.push(link('https://www.openstreetmap.org/?mlat=' + order.pin.lat + '&amp;mlon=' + order.pin.lng +
      '#map=17/' + order.pin.lat + '/' + order.pin.lng,'Open map location'));
  }
  if (page === 'dispatch') {
    if (['draft','review','scheduled'].includes(order.status)) actions.push('<button class="button quiet" data-action="edit">' +
      (order.addressConfirmed === false ? 'Confirm address' : 'Edit ship-to') + '</button>');
    if (!Object.hasOwn(order.rules ?? {},order.area) && order.date > data.today && ['scheduled','assigned'].includes(order.status)) {
      const next = new Date(data.today + 'T12:00:00Z');
      next.setUTCDate(next.getUTCDate() + 1);
      if (next.toISOString().slice(0,10) !== order.date) actions.push('<button class="button quiet" data-action="urgent">Assign for Tomorrow</button>');
    }
    if (!order.sample) actions.push('<button class="button danger" type="button" data-action="delete">Delete order</button>');
  }
  if (canConfirm(order)) {
    actions.push('<button class="button primary" data-capture-stop="' + attr(order.id) + '">' +
      icon('camera') + ' Take proof photo</button><button class="button" data-issue-stop="' + attr(order.id) + '">Delivery Issue</button>');
  }
  const assign = page === 'dispatch' && ['scheduled','assigned','issue'].includes(order.status) ? '<form class="form-actions composer" data-form="assign">' +
    '<label class="field grow">Assigned driver<select name="driver"><option value="">Unassigned</option>' +
    data.settings.drivers.map(entry => '<option value="' + attr(entry.id) + '"' + (entry.id === order.driver ? ' selected' : '') + '>' + esc(entry.name) +
      (entry.available && entry.vehicleAvailable && !entry.unavailableDates.includes(order.date) ? '' : ' (unavailable)') + '</option>').join('') +
    '</select></label><button class="button primary" type="submit">Save assignment</button></form>' : '';
  const notes = [order.reason, order.documentWarning, order.extractionNote, order.urgentReview, order.issue].filter(Boolean)
    .map(note => '<p class="notice">' + esc(note) + '</p>').join('');
  const photo = order.photo && externalApi ? '<button class="button quiet" data-proof-photo="' + attr(id) + '">View proof photo</button>' :
    order.photo ? '<div><small>Proof photo · available for 7 days after delivery</small><a href="' + files +
    '/photo" target="_blank" rel="noopener"><img class="photo" src="' + files + '/photo" alt="Delivery proof photo"></a></div>' :
    order.proofExpired ? '<small>Proof photo deleted after 7 days.</small>' : '';
  const history = order.history.length ? '<details><summary>Activity history</summary><ul class="history">' + order.history.slice().reverse().map(item =>
    '<li' + (new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Kuala_Lumpur' }).format(new Date(item.at)) === data.today ? ' class="today"' : '') +
    '><time datetime="' + attr(item.at) + '">' + stamp(item.at) + '</time> <span>' + esc(item.event) + (item.fromDate !== item.toDate ?
      ' · ' + [item.fromDate, item.toDate].filter(Boolean).map(date => plain(date)).join(' → ') : '') +
    (item.fromDriver !== item.toDriver ? ' · ' + esc(driverName(item.fromDriver)) + ' → ' + esc(driverName(item.toDriver)) : '') +
    (item.note ? ' · ' + esc(item.note) : '') + '</span></li>').join('') + '</ul></details>' : '';
  show(label(order), '<div>' + badge(order) + (order.sample ? ' <span class="badge">Sample record</span>' : '') + '</div>' +
    '<div class="dialog-grid"><div><small>Document</small>' + esc(order.number || '—') +
    (order.deliveryOrderNumber && order.deliveryOrderNumber !== order.number ? '<small>' + esc(order.deliveryOrderNumber) + '</small>' : '') +
    '</div><div><small>Scheduled date</small>' + plain(order.date) +
    '</div><div><small>Ship-to address</small>' + esc(order.address || '—') + '</div><div><small>Postcode & area</small>' +
    esc([order.postcode, order.addressConfirmed === false ? order.suggestedArea : order.area].filter(Boolean).join(' · ') || '—') + '</div><div><small>Driver</small>' + esc(driverName(order.driver)) +
    '</div><div><small>Load</small>' + esc(order.load ?? '—') + '</div></div>' +
    (order.completedAt ? '<small>Delivered by ' + esc(driverName(order.completedBy)) + ' · ' + stamp(order.completedAt) + '</small>' : '') +
    documentReferences(order) + (order.pin?.approximate ? '<small>Area-level pin. Add confirmed coordinates for an exact stop.</small>' : '') + notes +
    (actions.length ? '<div class="form-actions">' + actions.join('') + '</div>' : '') + assign + photo + history);
}
function showForm(action) {
  const order = data.orders.find(entry => entry.id === activeOrder);
  const options = {
    edit: ['Confirm delivery address', '<div class="address-suggestion"><strong>Suggested area</strong><span id="suggested-area">' +
      esc(order?.suggestedArea || order?.area || 'No confident match') + '</span></div>' +
      (order?.documentWarning ? '<p class="notice">' + esc(order.documentWarning) + '</p>' : '') +
      documentReferences(order) + '<div class="form-grid">' +
      field('Document number','number',order?.number,'required') + field('Stop name (optional)','customer',order?.customer) +
      '<label class="field full">Actual delivery address<textarea name="address" rows="3" required>' + esc(order?.address) + '</textarea></label>' +
      field('Postcode','postcode',order?.postcode,'required inputmode="numeric" pattern="[0-9]{5}" maxlength="5"') +
      '<label class="field">Delivery area<select name="confirmedArea"><option value="">Match confirmed postcode</option>' +
      data.settings.areas.map(area => '<option value="' + attr(area.name) + '"' + (area.name === order?.confirmedArea ? ' selected' : '') +
        '>' + esc(area.name) + '</option>').join('') + '</select></label>' +
      '<label class="field full next-delivery-date">Next delivery date<input name="manualDate" type="date" value="' +
      attr(order?.manualDate >= data.today ? order.manualDate : '') + '" min="' + attr(data.today) + '" aria-describedby="schedule-preview"></label>' +
      '<div class="full" id="booking-card" hidden></div><p id="schedule-preview" class="field full muted" aria-live="polite" hidden></p>' +
      '</div><details><summary>Load (optional)</summary>' + field('Load','load',order?.load,'type="number" min="0.01" step="any"') + '</details>',
      'Confirm & schedule'],
    delete: ['Delete this order?', '<p>' + esc(label(order)) + '</p><p>You can restore this order from Deleted Orders.</p>', 'Delete order'],
    urgent: ['Assign for Tomorrow', '<p>Check tomorrow’s planned routes for a driver and vehicle that can take this stop and return by 5:00 pm.</p>' +
      '<p class="muted">The scheduled date stays in place if no route fits.</p>', 'Check routes'],
    issue: ['Report delivery issue', '<label class="field">Reason<select name="reason" required><option value="">Choose a reason</option>' +
      Object.entries(data.deliveryIssueReasons).map(([key,reason]) => '<option value="' + attr(key) + '"' +
        (order?.issueReason === key ? ' selected' : '') + '>' + esc(reason) + '</option>').join('') +
      '</select></label><label class="field">Delivery note <span class="muted">(required for Other)</span><textarea name="note" rows="3" maxlength="1200"' +
      (order?.issueReason === 'other' ? ' required' : '') + '></textarea></label>', 'Save delivery issue'],
  };
  const [title, body, caption] = options[action];
  show(title, '<form class="stack" data-form="' + action + '">' + body +
    '<div class="form-actions sheet-actions"><button class="button ' + (action === 'delete' ? 'danger' : 'primary') + '" type="submit">' + caption + '</button>' +
    '<button class="button" type="button" data-action="back">Cancel</button></div></form>');
  if (action === 'edit') {
    const form = dialog.querySelector('[data-form=edit]');
    if (form.elements.manualDate.value) form.dataset.dateOverride = 'true';
    void updateSchedulePreview(form);
  }
}
async function updateSchedulePreview(form) {
  const date = form.elements.manualDate;
  const preview = form.querySelector('#schedule-preview');
  try {
    const order = data.orders.find(o=>o.id===activeOrder);
    if (!form.isConnected) return;
    const candidate = Object.fromEntries(new FormData(form));
    const canPreview = candidate.number.trim() && candidate.address.trim() && /^\d{5}$/.test(candidate.postcode.trim());
    candidate.postcode = candidate.postcode.trim();
    candidate.addressConfirmed = true;
    const now=malaysiaNow();
    candidate.rules=order.rules;
    candidate.createdAt=order.createdAt;
    const plan=booking(candidate,data.settings,now);
    const card=form.querySelector('#booking-card');
    card.hidden=!plan?.rule;
    date.closest('label').hidden=date.disabled=!!plan;
    form.querySelector('[type=submit]').disabled=!!plan?.error;
    if (plan) {
      form.dataset.dateOverride='false';
      if (plan.rule) scheduleCard(card,plan,now);
    }
    const manual = form.dataset.dateOverride === 'true';
    if (!manual) candidate.manualDate = '';
    form.querySelector('#suggested-area').textContent = suggestArea(data.settings.areas, candidate.address, candidate.postcode) || 'No confident match';
    if (canPreview) schedule(candidate, data.settings,now);
    if (!manual) {
      date.value = candidate.date || '';
      form.dataset.autoDate = date.value;
    }
    date.required = Boolean(canPreview && !candidate.date);
    preview.textContent = plan?.error || (!plan && canPreview && !candidate.date ? 'Choose a delivery date.' : '');
    preview.hidden = !preview.textContent;
  } catch {
    preview.textContent = 'The delivery date will be checked when you confirm.';
    preview.hidden = false;
  }
}
function showAlerts() {
  const items = alerts();
  items.forEach(item => seen.add(item.id));
  localStorage.setItem('tme-seen', JSON.stringify([...seen]));
  renderAlertButton();
  show('Alerts', items.length ? items.map(item => '<div class="alert-item"><h3>' + esc(item.title) + '</h3><p>' + esc(item.message) +
    '</p><small>' + stamp(item.at) + '</small></div>').join('') : '<p class="muted">No alerts for this view yet.</p>');
}
const comma = value => String(value).split(',').map(part => part.trim()).filter(Boolean);
function readArea(row) {
  const get = name => row.querySelector('[name="' + name + '"]').value.trim();
  const day = key => get(key)==='' ? null : +get(key);
  const rule = {active:get('ruleActive')==='on', effective:get('effective'),frequency:get('frequency'),
    first:day('first'), second:get('frequency')==='twice'?day('second'):null, cutoffDay:day('cutoffDay'), time:get('ruleTime')};
  return { rule, name:get('name'), group:get('group'), cutoff:get('cutoff'), postcodes:comma(get('postcodes')),
    days:[...row.querySelectorAll('[name=day]:checked')].map(input => +input.value),
    lat:get('lat') === '' ? null : +get('lat'), lng:get('lng') === '' ? null : +get('lng') };
}
function updateOutstationCoverage(run) {
  const selected = new Set([...run.querySelectorAll('[name=coverage]:checked')].map(input => input.value));
  const covered = [...content.querySelectorAll('[data-area]')].filter(row => selected.has(row.dataset.area)).map(readArea);
  run.querySelector('[data-postcode-count]').textContent = coverageLabel(covered);
  run.querySelector('[data-postcode-lists]').innerHTML = coveragePostcodes(covered);
}
function collectSettings(form) {
  const f = Object.fromEntries(new FormData(form));
  const areaRows = [...form.querySelectorAll('[data-area]')];
  const areas = areaRows.map(readArea);
  const namesByOriginal = new Map(areaRows.map((row,index) => [row.dataset.area,areas[index].name]));
  const outstationRuns = [...form.querySelectorAll('[data-outstation]')].map(row => ({
    route:row.querySelector('[name=route]').value,
    dates:comma(row.querySelector('[name=dates]').value),
    areas:[...row.querySelectorAll('[name=coverage]:checked')].map(input => namesByOriginal.get(input.value)).filter(Boolean),
  }));
  const drivers = [...form.querySelectorAll('[data-person]')].map(row => {
    const input = name => row.querySelector('[name="' + name + '"]');
    return { id:row.dataset.person, name:input('name').value, vehicle:input('vehicle').value, capacity:+input('capacity').value,
      unavailableDates:comma(input('unavailableDates').value), available:input('available').checked, vehicleAvailable:input('vehicleAvailable').checked };
  });
  return { areas, drivers, outstationRuns, start:f.start, end:f.end, warehouse:{lat:+f.warehouseLat, lng:+f.warehouseLng},
    unloadMinutes:+f.unloadMinutes, returnBuffer:+f.returnBuffer, roadFactor:+f.roadFactor, speedKph:+f.speedKph };
}
async function photoForUpload(file) {
  if (!file?.size) throw new Error('Take or choose a photo first.');
  if (['image/jpeg','image/png','image/webp'].includes(file.type) && file.size <= 16 * 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width,bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    bitmap.close();
    return await new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error()), 'image/jpeg', .86));
  } catch {
    throw new Error('This phone or browser could not open the photo. Choose a JPEG, PNG or WebP.');
  }
}
function openProofCamera(order) {
  captureTarget = { id:order.id, driver:order.driver };
  const container = dialog.open ? dialog : document.body;
  if (proofCamera.parentElement !== container) container.append(proofCamera);
  proofCamera.value = '';
  proofCamera.click();
}
async function uploadProof(file, target) {
  if (!file || !target || photoUploads.has(target.id)) return;
  photoUploads.add(target.id);
  if (page === 'driver') myDeliveries();
  try {
    const photo = await photoForUpload(file);
    const result = await api('/api/orders/' + target.id + '/deliver', {
      method:'POST', body:photo,
      headers:{'x-file-name':encodeURIComponent(photo.name ?? 'proof.jpg'), 'x-driver':target.driver},
    });
    savedOrder = { id:target.id, effect:'just-delivered' };
    await refresh();
    if (page === 'driver' && dialog.open && activeOrder === target.id) showOrder(target.id);
    toast(result.message);
  } catch (error) {
    toast(error.message);
  } finally {
    photoUploads.delete(target.id);
    if (page === 'driver') myDeliveries();
    savedOrder = null;
  }
}
async function uploadInvoice(files) {
  if (uploadPending || page !== 'dispatch' || !files.length) return;
  const file = files[0];
  if (files.length > 1 || (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name))) {
    uploadError = 'Choose one PDF at a time.';
    const feedback = $('#invoice-feedback');
    feedback.textContent = uploadError;
    feedback.hidden = false;
    feedback.className = 'notice';
    return;
  }
  uploadPending = true;
  uploadError = '';
  dispatch();
  try {
    const headers = { 'x-file-name':encodeURIComponent(file.name) };
    let body = file;
    if (data.browserInvoices) {
      if (file.size > 16 * 1024 * 1024) throw new Error('File is too large.');
      const [{ readInvoice }, { extractInvoice }] = await Promise.all([import('./invoice-reader.mjs'), import(rulesModule.href)]);
      const { hash, lines } = await readInvoice(file);
      body = JSON.stringify({ hash, fields:extractInvoice(lines) });
      headers['Content-Type'] = 'application/json';
    }
    const result = await api('/api/orders', { method:'POST', body, headers });
    if (page === 'dispatch') {
      dispatchDriver = '';
      if (result.order.date) { dispatchDate = result.order.date; filter = 'all'; }
      else filter = orderStatus(result.order) === 'draft' ? 'draft' : 'review';
    }
    uploadPending = false;
    if (!result.duplicate) savedOrder = { id:result.order.id, effect:'just-added' };
    await refresh(true);
    if (page === 'dispatch') {
      $('#invoice-file').focus({ preventScroll:true });
      if (result.order.addressConfirmed === false) {
        activeOrder = result.order.id;
        showForm('edit');
      } else showOrder(result.order.id);
    }
    toast(result.duplicate ? 'This PDF was already processed for this delivery.' :
      result.linked ? 'Document details linked to the existing delivery.' : 'PDF read. Confirm the delivery address.');
  } catch (error) {
    uploadPending = false;
    uploadError = error.message;
    if (page === 'dispatch') {
      dispatch();
      $('#invoice-file').focus({ preventScroll:true });
    }
  } finally {
    savedOrder = null;
  }
}
document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('[data-form],#settings-form')) return;
  event.preventDefault();
  const button = event.submitter || form.querySelector('[type=submit]');
  if (button.disabled) return;
  const action = form.dataset.form;
  button.disabled = true;
  button.setAttribute('aria-busy','true');
  form.querySelector('[role=alert]')?.remove();
  try {
    let result;
    if (form.id === 'settings-form') result = await api('/api/settings', jsonOptions(collectSettings(form),'PUT'));
    else {
      const base = '/api/orders/' + activeOrder + '/' + (action === 'edit' ? 'address' : action);
      const payload = Object.fromEntries(new FormData(form));
      if (action === 'edit' && form.dataset.dateOverride !== 'true') payload.manualDate = '';
      if (action === 'issue') payload.driver = driverId;
      result = await api(base, jsonOptions(payload));
      if ((action === 'edit' || action === 'restore') && result.order.date) {
        dispatchDate = result.order.date;
        dispatchDriver = '';
        filter = 'all';
      } else if (action === 'restore') {
        filter = orderStatus(result.order) === 'draft' ? 'draft' : 'review';
      } else if (action === 'delete') {
        dialog.close();
        activeOrder = null;
      }
    }
    if (result.order && !result.duplicate) {
      savedOrder = { id:result.order.id, effect:'just-saved' };
    }
    await refresh(true);
    if (result.order) showOrder(result.order.id);
    toast(result.message);
  } catch (error) {
    const message = document.createElement('p');
    message.className = 'notice';
    message.setAttribute('role','alert');
    message.textContent = error.message;
    form.append(message);
  } finally {
    savedOrder = null;
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
});
document.addEventListener('click', event => {
  const target = event.target.closest('button');
  if (!target) return;
  if (target.dataset.jump) {
    const section = document.getElementById(target.dataset.jump);
    if (section) {
      section.tabIndex = -1;
      section.focus({ preventScroll:true });
      section.scrollIntoView({ block:'start' });
    }
    return;
  }
  if (target.id === 'sign-out') {
    sessionStorage.removeItem('tme-access');
    location.reload();
    return;
  }
  if (target.dataset.proofPhoto) {
    void showProof(target);
    return;
  }
  if (target.id === 'alert-button') { showAlerts(); return; }
  const driverStop = target.dataset.captureStop || target.dataset.issueStop;
  if (driverStop) {
    const order = data.orders.find(entry => entry.id === driverStop);
    if (!order || !canConfirm(order) || photoUploads.has(order.id)) return;
    if (target.dataset.captureStop) openProofCamera(order);
    else {
      activeOrder = order.id;
      showForm('issue');
    }
    return;
  }
  if (target.dataset.order) { showOrder(target.dataset.order); return; }
  if (target.dataset.filter) {
    filter = target.dataset.filter;
    dispatch();
    content.querySelector('[data-filter="' + filter + '"]').focus({ preventScroll:true });
    return;
  }
  const action = target.dataset.action;
  if (!action) return;
  if (action === 'close') { dialog.close(); return; }
  if (action === 'back') { showOrder(activeOrder); return; }
  if (action === 'add-run') {
    const runs = $('#outstation-runs');
    runs.insertAdjacentHTML('beforeend',outstationRow({ route:'',dates:[],areas:[] },data.settings.areas,true));
    runs.lastElementChild.querySelector('[name=route]').focus();
    return;
  }
  if (action === 'remove-run') { target.closest('[data-outstation]').remove(); return; }
  if (action === 'add-area') {
    let group = target.closest('[data-group]') ?? [...document.querySelectorAll('[data-group]')].find(node => node.dataset.group === 'Other areas');
    if (!group) {
      $('#areas').insertAdjacentHTML('beforeend', deliveryGroup('Other areas', []));
      group = $('#areas').lastElementChild;
    }
    group.open = true;
    const rows = group.querySelector('[data-group-areas]');
    rows.insertAdjacentHTML('beforeend',areaFields({group:group.dataset.group,name:'',postcodes:[],days:[],cutoff:'',lat:null,lng:null}, true));
    updateAreaCount(group);
    syncRule(rows.lastElementChild);
    rows.lastElementChild.querySelector('[name=name]').focus();
    return;
  }
  if (action === 'remove-area') {
    const group = target.closest('[data-group]');
    target.closest('[data-area]').remove();
    updateAreaCount(group);
    content.querySelectorAll('[data-outstation]').forEach(updateOutstationCoverage);
    group.querySelector('[data-action=add-area]').focus();
    return;
  }
  showForm(action);
});
function updateAreaCount(group) {
  const count = group.querySelectorAll('[data-area]').length;
  group.querySelector('[data-area-count]').textContent = count + (count === 1 ? ' area' : ' areas');
}
content.addEventListener('input', event => {
  const row = event.target.closest('[data-area]');
  if (!row) return;
  const area = readArea(row);
  row.querySelector('[data-area-name]').textContent = area.name || 'New area';
  syncRule(row);
  if (['name','postcodes'].includes(event.target.name)) content.querySelectorAll('[data-outstation]').forEach(updateOutstationCoverage);
});
content.addEventListener('invalid', event => {
  let details = event.target.closest('details');
  while (details) {
    details.open = true;
    details = details.parentElement.closest('details');
  }
}, true);
function updateDeliveryDateInput(event) {
  const field = event.target;
  const form = field.form;
  if (form?.dataset.form !== 'edit') return;
  if (field.name === 'manualDate') form.dataset.dateOverride = String(!!field.value && field.value !== form.dataset.autoDate);
  if (['address','postcode'].includes(field.name)) {
    const area = form.elements.confirmedArea;
    if (area.selectedOptions[0]?.defaultSelected) area.value = '';
  }
  if (['number','address','postcode','confirmedArea','manualDate'].includes(field.name)) void updateSchedulePreview(form);
}
dialog.addEventListener('input', updateDeliveryDateInput);
dialog.addEventListener('change', event => {
  if (event.target.name === 'manualDate') updateDeliveryDateInput(event);
});
document.addEventListener('change', event => {
  const target = event.target;
  if (target.name === 'coverage') {
    updateOutstationCoverage(target.closest('[data-outstation]'));
    return;
  }
  if (target.id === 'proof-camera') {
    const stop = captureTarget;
    captureTarget = null;
    void uploadProof(target.files[0], stop);
    target.value = '';
    return;
  }
  if (target.form?.dataset.form === 'issue' && target.name === 'reason') {
    target.form.elements.note.required = target.value === 'other';
    return;
  }
  if (target.id === 'invoice-file') {
    void uploadInvoice(target.files);
    target.value = '';
    return;
  }
  if (target.id === 'queue-scope' || target.id === 'dispatch-driver') {
    if (target.id === 'queue-scope') filter = target.value;
    else dispatchDriver = target.value;
    dispatch();
    document.getElementById(target.id).focus({ preventScroll:true });
    return;
  }
  if (target.id === 'driver-select') { driverId = target.value; render(true); }
  if (!target.dataset.date || !target.value) return;
  if (target.dataset.date === 'dispatch') dispatchDate = target.value;
  if (target.dataset.date === 'driver') driverDate = target.value;
  if (target.dataset.date === 'dashboard') dashboardDate = target.value;
  render(true);
});
proofCamera.addEventListener('cancel', () => { captureTarget = null; });
content.addEventListener('dragover', event => {
  const dropZone = event.target.closest('.invoice-drop');
  if (!dropZone || !event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  if (!uploadPending) dropZone.classList.add('dragging');
  event.dataTransfer.dropEffect = uploadPending ? 'none' : 'copy';
});
content.addEventListener('dragleave', event => {
  const dropZone = event.target.closest('.invoice-drop');
  if (dropZone && !dropZone.contains(event.relatedTarget)) dropZone.classList.remove('dragging');
});
content.addEventListener('drop', event => {
  const dropZone = event.target.closest('.invoice-drop');
  if (!dropZone || !event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  dropZone.classList.remove('dragging');
  void uploadInvoice(event.dataTransfer.files);
});
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
});
async function showProof(button) {
  button.disabled = true;
  try {
    const response = await deliveryRequest('/api/orders/' + encodeURIComponent(button.dataset.proofPhoto) + '/photo');
    if (!response.ok) throw new Error('This proof photo is unavailable.');
    const src = URL.createObjectURL(await response.blob());
    if (!button.isConnected || !dialog.open) {
      URL.revokeObjectURL(src);
      return;
    }
    const photo = document.createElement('img');
    photo.className = 'photo';
    photo.alt = 'Delivery proof photo';
    photo.src = src;
    dialog.addEventListener('close', () => URL.revokeObjectURL(src), { once:true });
    button.replaceWith(photo);
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
}
function signIn(message = '') {
  data = undefined;
  $('#nav').replaceChildren();
  $('#today').textContent = '';
  $('#alert-button').hidden = true;
  $('#sign-out').hidden = true;
  if (dialog.open) dialog.close();
  content.innerHTML = '<section class="panel login"><h1>Sign in to TME Delivery</h1><form class="login" id="delivery-sign-in">' +
    '<label class="field">Username<input name="username" required autocomplete="username" maxlength="100"></label>' +
    '<label class="field">Access code<input name="code" type="password" required autocomplete="current-password" maxlength="128"></label>' +
    '<p role="alert" class="notice"' + (message ? '' : ' hidden') + '>' + esc(message) + '</p>' +
    '<button class="button primary" type="submit">Sign in</button></form><a href="#schedule">Check delivery dates</a></section>';
  $('#delivery-sign-in').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    const feedback = form.querySelector('[role=alert]');
    button.disabled = true;
    try {
      const credential = new TextEncoder().encode(form.elements.username.value.trim() + ':' + form.elements.code.value);
      loginKey = 'Basic ' + btoa(String.fromCharCode(...credential));
      await refresh(true);
      sessionStorage.setItem('tme-access', loginKey);
    } catch (error) {
      loginKey = '';
      feedback.textContent = error.message;
      feedback.hidden = false;
      button.disabled = false;
    }
  });
}
const lookupMode = location.hash==='#schedule';
setInterval(()=>{
  const form=dialog.open && dialog.querySelector('[data-form=edit]');
  if (form && !form.querySelector('[aria-busy=true]') && form.elements.manualDate.disabled) void updateSchedulePreview(form);
},1000);
window.addEventListener('hashchange', () => {
  if (lookupMode || location.hash==='#schedule') return location.reload();
  if (dialog.open) dialog.close();
  const previousPage = page;
  render(true);
  if (page !== previousPage) window.scrollTo(0,0);
});
if (lookupMode) void customerSchedule();
else if (externalApi && location.protocol !== 'https:') {
  $('#alert-button').hidden = true;
  content.innerHTML = '<p class="notice">Open TME Delivery over HTTPS to sign in.</p>';
} else if (externalApi && !loginKey) signIn();
else refresh(true).catch(error => {
  if (externalApi) signIn(error.message);
  else content.innerHTML = '<p class="notice">The pilot server is unavailable. Start the server and reload this page.</p>';
});
setInterval(() => {
  if (!lookupMode && !document.hidden && (!externalApi || loginKey && data)) {
    refresh().catch(error => { if (externalApi && !loginKey) signIn(error.message); });
  }
}, externalApi ? 20000 : 5000);
