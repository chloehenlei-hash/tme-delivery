export const zone = 'Asia/Kuala_Lumpur';
export const statuses = {
  draft: 'To Confirm', review: 'Needs Review', scheduled: 'Scheduled', assigned: 'Assigned', delivered: 'Delivered', issue: 'Delivery Issue',
};
export const deliveryIssueReasons = {
  unreachable: 'Customer unavailable',
  premises_closed: 'Closed / no one to receive',
  wrong_address: 'Wrong address / not found',
  refused: 'Customer refused delivery',
  goods_or_documents: 'Goods or paperwork issue',
  vehicle_or_traffic: 'Vehicle or traffic issue',
  other: 'Other',
};
export const dayAt = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(date);
export const localTime = (date) => new Intl.DateTimeFormat('en-GB', {
  timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(date);
export const addDays = (day, count) => {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};
const weekday = (day) => new Date(day + 'T12:00:00Z').getUTCDay();
export const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

const tmeNumber = /\bTME-\d{2}-\d+\b/i;
const doNumber = /\bDO-\d+\b/i;
function tmeHeader(lines) {
  const header = lines.find(line => line.page === 0 && line.x > 0.3 && /^(INVOICE|DELIVERY ORDER)\s*:/i.test(line.value));
  if (!header) return null;
  const kind = /^DELIVERY/i.test(header.value) ? 'delivery-order' : 'invoice';
  const pattern = kind === 'invoice' ? tmeNumber : doNumber;
  const idLine = lines.find(line => line.page === 0 && line.x >= header.x && Math.abs(line.y - header.y) < 8 && pattern.test(line.value));
  const number = idLine?.value.match(pattern)?.[0].toUpperCase();
  if (!number) return null;
  const reference = kind === 'invoice' ? lines.find(line => line.page === 0 && /^Our\s+D\/O\s+No\.?/i.test(line.value)) : null;
  return { header, kind, number, deliveryOrderNumber:kind === 'delivery-order' ? number :
    reference?.value.match(doNumber)?.[0].toUpperCase() ?? '' };
}
function printedAddress(lines, header) {
  const block = lines.filter(line => line.page === header.page && line.x > 0.04 && line.x < 0.23 &&
    header.y - line.y >= 11 && header.y - line.y <= 138).sort((a,b) => b.y - a.y);
  const end = block.findIndex(line => /^(?:tel|fax|description|item\b|terms)/i.test(line.value));
  const [party, ...addressLines] = (end < 0 ? [] : block.slice(0,end));
  return { customer:party?.value ?? '', addressLines:addressLines.map(line => line.value) };
}
const normalizePlace = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const localityAliases = {
  'Desa ParkCity / Kepong':['Desa Park City','Bandar Menjalara','Jinjang'],
  'Mont Kiara / Hartamas':['Sri Hartamas','Solaris Mont Kiara'],
  'Petaling Jaya / Damansara':['Bandar Sri Damansara','Kota Damansara'],
  'Jalan Klang Lama':['Old Klang Road','Kuchai Lama','Kuchai Maju'],
  'Salak South / Seri Kembangan':['Salak Selatan','Serdang'],
  'KL City Centre / TRX':['KLCC','Kuala Lumpur City Centre','Tun Razak Exchange','Bukit Bintang'],
  'Johor Bahru / Iskandar':['Iskandar Puteri','Nusajaya'],
};
function postcodeAreas(areas, postcode) {
  return postcode ? areas.filter(area => area.postcodes.includes(postcode)) : [];
}
function areasNamedInAddress(areas, address) {
  const locality = String(address ?? '').split(',').map(part => {
    if (!/\b(?:jalan|jln|lorong|persiaran|unit|level)\b/i.test(part)) return part;
    return /(?:jalan|jln)\s+klang\s+lama|old\s+klang\s+road|jalan\s+kuchai\s+lama/i.test(part) ? 'Jalan Klang Lama' : '';
  }).join(' ');
  const place = ' ' + normalizePlace(locality) + ' ';
  return areas.map(area => {
    const names = [...area.name.split('/').map(part => part.split(',')[0]), ...(localityAliases[area.name] ?? [])]
      .map(normalizePlace).filter(part => part.length >= 3 && place.includes(' ' + part + ' '));
    const name = names.sort((a,b) => b.length - a.length)[0];
    return { area, name };
  }).filter(match => match.name).sort((a,b) => b.name.length - a.name.length);
}
function resolvePostcode(areas, candidates, address) {
  if (candidates.length === 1) return candidates[0];
  if (!candidates.length) return undefined;
  const [match, ...others] = areasNamedInAddress(areas, address);
  if (match && candidates.includes(match.area) && others.every(other => other.name !== match.name &&
    (' ' + match.name + ' ').includes(' ' + other.name + ' '))) return match.area;
}
export function suggestArea(areas, address, postcode) {
  const candidates = postcodeAreas(areas, postcode);
  if (candidates.length) return resolvePostcode(areas, candidates, address)?.name ?? '';
  const matches = areasNamedInAddress(areas, address);
  return matches.length && matches[0].name.length !== matches[1]?.name.length ? matches[0].area.name : '';
}
export function extractInvoice(lines) {
  const text = lines.map(line => line.value).join(' ');
  const format = tmeHeader(lines);
  const number = format?.number ?? text.match(tmeNumber)?.[0] ??
    text.match(/\binvoice\s*(?:no\.?|number|#)\s*[:#]?\s*([a-z0-9][a-z0-9/-]*\d[a-z0-9/-]*)/i)?.[1] ?? '';
  const marker = /\b(?:ship(?:ped)?[\s-]*to|deliver(?:y|\s+to)(?:\s+address)?|shipping\s+address)\s*[:#-]?\s*/i;
  const label = lines.find(line => /^(?:ship(?:ped)?[\s-]*to|deliver\s+to|delivery\s+address|shipping\s+address)\b/i.test(line.value));
  let { customer, addressLines } = format ? printedAddress(lines, format.header) : { customer:'', addressLines:[] };
  if (label) {
    addressLines = [];
    const tail = label.value.replace(marker, '').replace(/\b(?:bill\s*to|billing\s+address)\b.*$/i, '').trim();
    if (tail) addressLines.push(tail);
    const below = lines.filter(line => line.page === label.page && line.y < label.y &&
      label.y - line.y <= 114 && Math.abs(line.x - label.x) < 0.085).sort((a, b) => b.y - a.y);
    for (const line of /\b\d{5}\b/.test(tail) ? [] : below) {
      if (/^(?:bill\s*to|billing|invoice|tel\b|fax\b|date\b|description|item\b|your ref|page\b|terms\b)/i.test(line.value)) break;
      addressLines.push(line.value);
      if (/\b\d{5}\b/.test(line.value)) break;
    }
  }
  const postalCodes = [...new Set(addressLines.join(' ').match(/\b\d{5}\b/g) ?? [])];
  const address = addressLines.join(', ').replace(/,\s*,/g, ',').trim();
  return {
    number, customer, address, postcode: postalCodes.length === 1 ? postalCodes[0] : '',
    kind: format?.kind ?? 'invoice', deliveryOrderNumber:format?.deliveryOrderNumber ?? '',
    addressSource: address ? (label ? 'Ship-to block' : 'Printed customer address') : '',
    reason: !address ? 'No delivery address could be read. Enter the confirmed address.' :
      postalCodes.length !== 1 ? 'The delivery postcode could not be determined from the PDF.' : '',
  };
}

export function schedule(order, settings, now = new Date()) {
  const candidates = postcodeAreas(settings.areas, order.postcode);
  const area = order.confirmedArea ? settings.areas.find(entry => entry.name === order.confirmedArea) :
    resolvePostcode(settings.areas, candidates, order.address);
  const plan = booking(order, settings, now);
  const outstation = (settings.outstationRuns ?? []).filter(run => run.areas.includes(area?.name));
  const permittedDates = [...new Set(outstation.flatMap(run => run.dates))].sort();
  const today = dayAt(now);
  order.area = area?.name ?? '';
  order.date = '';
  order.driver = '';
  order.pin = order.manualPin ?? (area && area.lat !== null ? { lat: area.lat, lng: area.lng, approximate: true } : null);
  order.status = 'review';
  if (order.addressConfirmed === false) {
    order.status = 'draft';
    order.suggestedArea = suggestArea(settings.areas, order.address, order.postcode);
    order.pin = null;
    order.reason = order.address ? 'Confirm the suggested delivery address or enter a different address.' : 'Enter and confirm the delivery address.';
  }
  else if (!order.address.trim()) order.reason = 'Confirm the ship-to address from the original document.';
  else if (!order.postcode) order.reason = 'Enter the ship-to postcode.';
  else if (!order.number) order.reason = 'Confirm the document number.';
  else if (plan?.error) order.reason = plan.error;
  else if (plan) {
    if (order.manualDate && order.manualDate !== plan.date) order.reason = 'Delivery is restricted to ' + plan.date + '.';
    else {
      order.area = plan.name;
      order.date = plan.date;
      order.manualDate = '';
      order.status = 'scheduled';
      order.reason = '';
    }
  }
  else if (order.manualDate && order.manualDate >= today) {
    order.date = order.manualDate;
    order.status = 'scheduled';
    order.reason = '';
  }
  else if (!area) order.reason = candidates.length > 1 ? 'This postcode covers several delivery areas. Confirm the delivery area in Edit ship-to.' :
    'This postcode has no matching delivery area.';
  else if (!outstation.length && !area.days.length) order.reason = 'The delivery weekdays for this area are unconfirmed.';
  else {
    const candidates = outstation.length ? permittedDates :
      Array.from({ length:8 }, (_, offset) => addDays(today, offset)).filter(date => area.days.includes(weekday(date)));
    const date = candidates.find(candidate => candidate > today || (candidate === today && area.cutoff && localTime(now) < area.cutoff));
    if (date) {
      order.date = date;
      order.status = 'scheduled';
      order.reason = '';
    } else order.reason = 'No upcoming outstation run is configured for this area.';
  }
}

function distance(a, b) {
  const radians = Math.PI / 180;
  const term = Math.sin((b.lat - a.lat) * radians / 2) ** 2 +
    Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin((b.lng - a.lng) * radians / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(term, 1)));
}
function travel(a, b, settings) {
  return distance(a, b) * settings.roadFactor * 60 / settings.speedKph;
}
export function urgentFit(order, state, tomorrow) {
  const settings = state.settings;
  if (!order.pin || order.pin.approximate || !Number.isFinite(order.load) || order.load <= 0) return null;
  const routes = settings.drivers.filter(driver => driver.available && driver.vehicleAvailable &&
    !driver.unavailableDates.includes(tomorrow)).map(driver => {
    const stops = state.orders.filter(stop => stop.id !== order.id && stop.date === tomorrow && stop.driver === driver.id).sort((a, b) => a.position - b.position);
    if (!stops.length || stops.some(stop => stop.status !== 'assigned' || !stop.pin || stop.pin.approximate || !(stop.load > 0))) return null;
    const load = stops.reduce((sum, stop) => sum + stop.load, order.load);
    if (load > driver.capacity) return null;
    const points = [settings.warehouse, ...stops.map(stop => stop.pin), settings.warehouse];
    let base = stops.length * settings.unloadMinutes;
    let extra = Infinity;
    let slot = 0;
    for (let index = 0; index < points.length - 1; index++) {
      const [before, after] = points.slice(index, index + 2);
      const original = travel(before, after, settings);
      base += original;
      const delta = travel(before, order.pin, settings) + travel(order.pin, after, settings) - original;
      if (delta < extra) { extra = delta; slot = index; }
    }
    const finish = Math.ceil(minutes(settings.start) + base + extra + settings.unloadMinutes + settings.returnBuffer);
    if (finish > Math.min(minutes(settings.end), 17 * 60)) return null;
    return { driver, extra: Math.max(0, Math.round(extra)), finish, slot, stops, utilization: load / driver.capacity };
  }).filter(Boolean);
  routes.sort((a, b) => a.extra - b.extra || a.finish - b.finish || a.utilization - b.utilization);
  return routes[0] ?? null;
}

// Rules are frozen at intake, including for drafts confirmed after the deadline.
export const mondayAreas = ['Puncak Alam','Shah Alam / Klang','Telok Panglima Garang / Eco Sanctuary','Jenjarom'];
export function proposedRule(name) {
  const monday = mondayAreas.includes(name);
  return { active:false, effective:'', frequency:'weekly', first:monday ? 1 : null,
    second:null, cutoffDay:monday ? 6 : null, time:monday ? '22:00' : '' };
}
export function activeRules(areas, instant) {
  const day = dayAt(instant);
  return Object.fromEntries(areas.filter(({rule:r}) => r?.active && r.effective && r.effective <= day)
    .map(area => [area.name, area.rule]));
}
export function availability(rule, submitted, now = submitted) {
  const start = dayAt(submitted);
  const today = dayAt(now);
  const days = rule.frequency === 'twice' ? [rule.first, rule.second] : [rule.first];
  const anchor = addDays(rule.effective,(rule.first - weekday(rule.effective) + 7) % 7);
  let passed = false;
  for (let i = 1; i <= 28; i++) {
    const date = addDays(today,i);
    const day = weekday(date);
    if (!days.includes(day)) continue;
    if (rule.frequency === 'fortnightly' && (Date.parse(date)-Date.parse(anchor)) % (14*86400000)) continue;
    const deadline = addDays(date,-((day - rule.cutoffDay + 7) % 7 || 7));
    const cutoff = Date.parse(deadline + 'T' + rule.time + ':00+08:00');
    if (submitted.getTime() > cutoff || date <= start) {
      passed = true;
      continue;
    }
    return {date,cutoff,passed};
  }
  throw new Error('No eligible delivery day.');
}

export function booking(order, settings, now = new Date()) {
  if (!order.rules || !order.createdAt) return null;
  const matched = suggestArea(settings.areas,order.address,order.postcode);
  const name = order.confirmedArea || matched;
  const get = key => Object.hasOwn(order.rules,key) ? order.rules[key] : null;
  const rule = get(name);
  if (matched && name !== matched && (get(matched) || rule))
    return {error:'Check the postcode and delivery area. They do not match.'};
  const matches = postcodeAreas(settings.areas,order.postcode);
  if (!matched && matches.some(a => get(a.name)) && !matches.some(a=>a.name===name))
    return {error:'Confirm the delivery area for this shared postcode.'};
  if (!rule) return null;
  return {rule,name,...availability(rule,new Date(order.createdAt),now)};
}
