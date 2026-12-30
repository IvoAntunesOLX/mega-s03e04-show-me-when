import { fetchIncidents, ack } from './api.js';

const REFRESH_MS = 2000;

const $ = (testid) => document.querySelector(`[data-testid="${testid}"]`);
const list = $('incident-list');
const loader = $('loader');
const empty = $('empty');
const problem = document.querySelector('.problem');

/** Rows are kept by incident id, so a refresh never rebuilds a row or drops its acked mark. */
const rows = new Map();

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
  };
  const button = element('button', { type: 'button', textContent: 'Ack' });
  button.dataset.testid = 'ack';
  const actions = element('span', { className: 'actions' }, button);

  const row = element(
    'li',
    {},
    element('span', { className: 'id', textContent: id }),
    fields.sev,
    fields.what,
    fields.time,
    actions,
  );
  row.dataset.testid = 'incident-row';
  row.dataset.id = id;

  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await ack(id);
      const mark = element('span', { className: 'mark', textContent: 'acked' });
      mark.dataset.testid = 'acked';
      actions.prepend(mark);
      row.classList.add('is-acked');
    } catch (error) {
      console.error(error);
      button.disabled = false;
      button.textContent = 'Retry ack';
    }
  });

  return { row, fields };
}

function updateRow({ row, fields }, incident) {
  row.classList.add('row', incident.severity);
  fields.sev.textContent = incident.severity;
  fields.what.textContent = `${incident.service} · ${incident.region} · ${incident.summary}`;
  fields.time.setAttribute('datetime', incident.openedAt);
  fields.time.textContent = timeFormat.format(new Date(incident.openedAt));
}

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
