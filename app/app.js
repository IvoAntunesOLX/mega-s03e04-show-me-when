import { fetchIncidents, ack } from './api.js';

const REFRESH_MS = 2000;

const $ = (testid) => document.querySelector(`[data-testid="${testid}"]`);
const list = $('incident-list');
const loader = $('loader');
const empty = $('empty');
const problem = document.querySelector('.problem');
const panel = $('incident-panel');
const panelAck = $('panel-ack');
const panelField = (name) => panel.querySelector(`.panel-${name}`);

/** Rows are kept by incident id, so a refresh never rebuilds a row or drops its acked mark. */
const rows = new Map();

/** Ack state by incident id: 'pending', 'acked' or 'failed'. */
const ackState = new Map();

/** The incident the panel shows. Only a click changes it, never a refresh. */
let selected = null;

// The viewer's own locale and time zone, so the order of day and month follows the viewer.
const timeFormat = new Intl.DateTimeFormat(navigator.languages, {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function createRow({ id }) {
  const fields = {
    sev: element('span', { className: 'sev' }),
    what: element('span', { className: 'what' }),
    time: element('time'),
    state: element('span', { className: 'state' }),
  };
  const opener = element(
    'button',
    { type: 'button', className: 'open' },
    element('span', { className: 'id', textContent: id }),
    fields.sev,
    fields.what,
    fields.time,
    fields.state,
  );
  const row = element('li', {}, opener);
  row.dataset.testid = 'incident-row';
  row.dataset.id = id;
  opener.addEventListener('click', () => openPanel(id));

  return { row, fields, incident: null };
}

function updateRow(entry, incident) {
  const { row, fields } = entry;
  entry.incident = incident;
  row.classList.add('row', incident.severity);
  fields.sev.textContent = incident.severity;
  fields.what.textContent = `${incident.service} · ${incident.region} · ${incident.summary}`;
  fields.time.setAttribute('datetime', incident.openedAt);
  fields.time.textContent = timeFormat.format(new Date(incident.openedAt));
}

/** Draws the panel for the selected incident, or hides it. */
function renderPanel() {
  for (const [id, { row }] of rows) row.classList.toggle('is-open', id === selected);
  const incident = rows.get(selected)?.incident;
  panel.hidden = !incident;
  if (!incident) return;

  const state = ackState.get(incident.id);
  panel.dataset.id = incident.id;
  panelField('id').textContent = incident.id;
  panelField('sev').textContent = incident.severity;
  panelField('sev').className = `panel-sev ${incident.severity}`;
  panelField('what').textContent = `${incident.service} · ${incident.region}`;
  panelField('summary').textContent = incident.summary;
  panelField('time').setAttribute('datetime', incident.openedAt);
  panelField('time').textContent = timeFormat.format(new Date(incident.openedAt));
  panelField('state').textContent =
    state === 'acked' ? 'You acked this incident.' : state === 'failed' ? 'The ack failed. Try again.' : '';
  panelAck.disabled = state === 'pending' || state === 'acked';
}

function openPanel(id) {
  selected = id;
  renderPanel();
  panel.focus({ preventScroll: true });
}

function closePanel() {
  const opener = rows.get(selected)?.row.querySelector('.open');
  selected = null;
  renderPanel();
  opener?.focus({ preventScroll: true });
}

function markAcked(id) {
  const entry = rows.get(id);
  if (!entry) return;
  const mark = element('span', { className: 'mark', textContent: 'acked' });
  mark.dataset.testid = 'acked';
  entry.fields.state.replaceChildren(mark);
  entry.row.classList.add('is-acked');
}

panelAck.addEventListener('click', async () => {
  // Held here: the person may open another incident while this ack is on its way.
  const id = selected;
  ackState.set(id, 'pending');
  renderPanel();
  try {
    await ack(id);
    ackState.set(id, 'acked');
    markAcked(id);
  } catch (error) {
    console.error(error);
    ackState.set(id, 'failed');
  }
  renderPanel();
});

panel.querySelector('.panel-close').addEventListener('click', closePanel);
addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && selected) closePanel();
});

/** Draws the incidents in the order the API gives them: newest first. */
function render(incidents) {
  incidents.forEach((incident, index) => {
    let entry = rows.get(incident.id);
    if (!entry) {
      entry = createRow(incident);
      rows.set(incident.id, entry);
    }
    updateRow(entry, incident);
    if (list.children[index] !== entry.row) list.insertBefore(entry.row, list.children[index] ?? null);
  });

  const current = new Set(incidents.map((i) => i.id));
  for (const [id, { row }] of rows) {
    if (current.has(id)) continue;
    row.remove();
    rows.delete(id);
  }

  empty.hidden = incidents.length > 0;
  renderPanel();
}

/** One fetch, then the next one 2 seconds after this one started. Never two at once. */
async function refresh() {
  const started = Date.now();
  try {
    const page = await fetchIncidents();
    render(page.incidents);
    loader.remove();
    problem.hidden = true;
  } catch (error) {
    console.error(error);
    problem.hidden = false;
  }
  setTimeout(refresh, Math.max(0, REFRESH_MS - (Date.now() - started)));
}

refresh();
