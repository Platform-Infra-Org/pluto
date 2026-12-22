const icons = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
  moon: '<path d="M20.6 15A9 9 0 0 1 9 3.4 9 9 0 1 0 20.6 15Z"/>',
  compare: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  home: '<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>',
  requests: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/>',
  resources: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5m-8 4.5L4 7.5m8 4.5v9"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  database: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  flag: '<path d="M5 21V4m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0"/>',
  crosshair: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
};

const concepts = {
  survey: {
    name: 'Survey',
    summary: 'Take colors from Pluto’s surface. An atlas-style layout uses quiet rules, warm mineral tones and a large geological plate.',
    type: 'Mona Sans VF / Heebo',
    typeNote: 'Light display weights with a clear hierarchy for controls and request data.',
    layout: 'Horizontal navigation and a split feature, followed by a ledger and an approval queue.',
    game: 'Borrow the map and field journal from exploration games. Keep the illustration at the edges of the workflow.',
  },
  outpost: {
    name: 'Outpost',
    summary: 'Move the current pixel aesthetic into a modern game interface. Keep the sprite, hard edges and visible checkpoints, with clean type and steady spacing.',
    type: 'Mona Sans VF / Heebo',
    typeNote: 'Strong sans-serif headings and monospace request identifiers and step numbers.',
    layout: 'Compact top navigation and a grid that gives the active workflow its own panel.',
    game: 'Borrow the arcade status panel and checkpoint map. Use progression only for real workflow states.',
  },
};

const requests = [
  { id: 'REQ-0241', name: 'PostgreSQL database', project: 'Payments', status: 'Awaiting approval', tone: 'waiting', icon: 'database', stage: 1 },
  { id: 'REQ-0238', name: 'Kubernetes namespace', project: 'Search', status: 'Provisioning', tone: 'running', icon: 'resources', stage: 2 },
  { id: 'REQ-0236', name: 'Object storage bucket', project: 'Payments', status: 'Ready', tone: 'ready', icon: 'resources', stage: 3 },
];

const stages = ['Requested', 'Approval', 'Provisioning', 'Ready'];
const palette = [
  ['Page', '--page'], ['Surface', '--surface'], ['Ink', '--ink'], ['Accent', '--accent'],
];

const previews = document.querySelector('#previews');
const dialog = document.querySelector('#demo-dialog');
const dialogContent = document.querySelector('#dialog-content');
const appearanceButtons = [...document.querySelectorAll('[data-mode]')];
const conceptButtons = [...document.querySelectorAll('[data-concept]')];
let selectedConcept = 'survey';
let selectedMode = 'light';
let dialogTrigger;

function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${icons[name]}</svg>`;
}

function badge(request) {
  return `<span class="badge ${request.tone}"><i aria-hidden="true"></i>${request.status}</span>`;
}

function brand() {
  return '<div class="preview-brand" translate="no"><span class="orbit-logo" aria-hidden="true"></span>Pluto</div>';
}

function nav() {
  return `<div class="preview-nav" role="group" aria-label="Sample portal navigation">
    <span class="nav-current" aria-current="page">${icon('home', 15)}<span>Home</span></span>
    <button type="button" data-demo="requests">${icon('requests', 15)}<span>Requests</span></button>
    <button type="button" data-demo="resources">${icon('resources', 15)}<span>Resources</span></button>
  </div>`;
}

function cta() {
  return `<button type="button" class="primary" data-demo="new">${icon('add', 16)} New request</button>`;
}

function rows(items) {
  return `<ul class="request-list">${items.map(request => `
    <li><button type="button" class="request-row" data-demo="${request.id}">
      <span class="request-icon">${icon(request.icon, 17)}</span>
      <span class="request-name"><strong>${request.name}</strong><small>${request.project} <span aria-hidden="true">/</span> <span class="identifier" translate="no">${request.id}</span></small></span>
      ${badge(request)}
      <span class="row-arrow">${icon('arrow', 15)}</span>
    </button></li>`).join('')}</ul>`;
}

function templateRows() {
  return `<ul class="request-list">${requests.map(request => `
    <li><button type="button" class="template-row" data-demo="template-${request.id}">
      <span class="request-icon">${icon(request.icon, 17)}</span>
      <strong>${request.name}</strong>
      ${icon('arrow', 15)}
    </button></li>`).join('')}</ul>`;
}

function progress(current) {
  return `<ol class="progress">${stages.map((stage, index) => {
    const finished = index < current || current === stages.length - 1;
    const active = index === current;
    return `<li class="${finished ? 'complete' : active ? 'current' : ''}" ${active ? 'aria-current="step"' : ''}>
      <span class="progress-node" aria-hidden="true">${finished ? icon('check', 13) : index + 1}</span><span>${stage}</span>
    </li>`;
  }).join('')}</ol>`;
}

function topbar() {
  return `<div class="portal-topbar">${brand()}${nav()}<span class="preview-avatar" aria-label="Alex Morgan" role="img">AM</span></div>`;
}

function surveyLayout() {
  return `${topbar()}
    <div class="survey-shell">
      <div class="portal-hero survey-hero">
        <div class="hero-copy"><h3>Infrastructure,<br>within reach.</h3>
          <p>Find what your team needs, request access, and see what’s ready.</p>${cta()}
        </div>
        <figure class="survey-plate">
          <div class="plate-image"><i aria-hidden="true"></i><img src="pluto.jpg" width="680" height="680" alt="New Horizons photograph of Pluto" fetchpriority="high"></div>
          <figcaption><span>Pluto</span><span>New Horizons, 2015</span></figcaption>
        </figure>
      </div>
      <div class="survey-bottom">
        <div class="request-area"><div class="panel-head"><h4>Recent requests</h4><button class="text-action" type="button" data-demo="requests">View all ${icon('arrow', 14)}</button></div>${rows(requests.slice(0, 2))}</div>
        <aside class="survey-queue">
          <h4>Needs review</h4>
          <strong>${requests[0].name}</strong>
          <button class="text-action" type="button" data-demo="REQ-0241">View request ${icon('arrow', 14)}</button>
        </aside>
      </div>
    </div>`;
}

function outpostLayout() {
  return `${topbar()}
    <div class="outpost-shell">
      <div class="portal-hero outpost-hero">
        <div class="hero-copy"><h3>Build your<br>next environment.</h3>
          <p>Start a request and follow it through each checkpoint.</p>${cta()}
        </div>
        <div class="outpost-art" aria-hidden="true">
          <img src="pluto-pixel.png" width="72" height="72" alt="" fetchpriority="high">
          <i class="sprite-star"></i><i class="sprite-star sprite-small"></i>
        </div>
      </div>
      <div class="outpost-bottom">
        <div class="request-area"><div class="panel-head"><h4>Recent requests</h4><button class="text-action" type="button" data-demo="requests">View all ${icon('arrow', 14)}</button></div>${rows(requests.slice(0, 2))}</div>
        <aside class="workflow-card">
          <div class="panel-head"><h4>${icon('flag', 16)} Active workflow</h4></div>
          <button class="text-action" type="button" data-demo="REQ-0238">${requests[1].name} ${icon('arrow', 14)}</button>
          ${progress(2)}
        </aside>
      </div>
    </div>`;
}

const layouts = { survey: surveyLayout, outpost: outpostLayout };

function render(announce = false) {
  const concept = concepts[selectedConcept];
  const modes = selectedMode === 'compare' ? ['light', 'dark'] : [selectedMode];

  document.querySelector('#preview-title').innerHTML = `${concept.name} <span>Portal preview</span>`;
  document.querySelector('#design-summary').textContent = concept.summary;
  conceptButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.concept === selectedConcept)));
  appearanceButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === selectedMode)));

  previews.classList.toggle('comparison', selectedMode === 'compare');
  previews.innerHTML = modes.map(mode => `
    <div class="preview-wrap">
      ${selectedMode === 'compare' ? `<p class="mode-label">${mode === 'light' ? 'Light mode' : 'Dark mode'}</p>` : ''}
      <section class="portal ${selectedConcept}" data-theme="${mode}" aria-label="${concept.name} ${mode} mode portal">
        ${layouts[selectedConcept]()}
      </section>
    </div>`).join('');

  const portal = previews.querySelector('.portal');
  const swatches = modes.map(mode => {
    const matchingPortal = previews.querySelector(`[data-theme="${mode}"]`);
    const colors = getComputedStyle(matchingPortal);
    return `<div class="swatch-group">${selectedMode === 'compare' ? `<p>${mode === 'light' ? 'Light' : 'Dark'}</p>` : ''}
      <ul class="swatches">${palette.map(([label, token]) => {
        const color = colors.getPropertyValue(token).trim();
        return `<li><span class="swatch" style="background:${color}" aria-hidden="true"></span><strong>${label}</strong><code>${color}</code></li>`;
      }).join('')}</ul></div>`;
  }).join('');

  document.querySelector('#samples').innerHTML = `
    <article class="sample palette-sample"><h3>Color palette</h3>${swatches}</article>
    <article class="sample typography-sample"><h3>Typography</h3>
      <div class="type-demo" aria-hidden="true"></div><strong>${concept.type}</strong><p>${concept.typeNote}</p>
    </article>
    <article class="sample"><h3>Layout &amp; game cues</h3><p>${concept.layout}</p><p>${concept.game}</p></article>`;
  const specimen = document.querySelector('.type-demo');
  specimen.textContent = 'Aa';
  specimen.style.fontFamily = getComputedStyle(portal).getPropertyValue('--display');

  if (announce) {
    document.querySelector('#announcement').textContent = `${concept.name}, ${selectedMode === 'compare' ? 'comparing light and dark modes' : `${selectedMode} mode`}.`;
  }
}

function select(concept, mode) {
  if (selectedConcept === concept && selectedMode === mode) return;
  selectedConcept = concept;
  selectedMode = mode;
  history.replaceState(null, '', `#${concept}/${mode}`);
  render(true);
}

function syncFromHash() {
  const [concept, mode] = location.hash.slice(1).split('/');
  if (!Object.hasOwn(concepts, concept) || !['light', 'dark', 'compare'].includes(mode)) return;
  selectedConcept = concept;
  selectedMode = mode;
  render();
}

function showDemo(action, trigger) {
  const request = requests.find(item => item.id === action);
  const template = requests.find(item => `template-${item.id}` === action);
  let title = 'New request';
  let body = `<p>Choose a sample resource template to see what a new request requires.</p>${templateRows()}`;

  if (request) {
    title = request.name;
    body = `<p>${request.project} / <span class="identifier" translate="no">${request.id}</span></p>${badge(request)}${progress(request.stage)}`;
  } else if (template) {
    title = template.name;
    body = `<p>Request template preview</p><dl class="template-fields">
      <div><dt>Required fields</dt><dd>Resource name, project, environment</dd></div>
      <div><dt>Next step</dt><dd>Approval by the owning team</dd></div>
    </dl><button class="text-action" type="button" data-demo="new">Back to templates</button>`;
  } else if (action === 'requests') {
    title = 'Sample requests';
    body = rows(requests);
  } else if (action === 'resources') {
    title = 'Sample resources';
    body = rows(requests.filter(item => item.tone === 'ready'));
  }

  if (!dialog.open) {
    dialogTrigger = trigger;
    dialog.className = `portal ${selectedConcept}`;
    dialog.dataset.theme = trigger.closest('.portal').dataset.theme;
  }

  dialogContent.innerHTML = `
    <div class="dialog-head"><h2 id="dialog-title" tabindex="-1">${title}</h2>
      <button class="icon-button" type="button" data-close aria-label="Close preview">${icon('close')}</button>
    </div>${body}`;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('#dialog-title').focus();
}

conceptButtons.forEach(button => button.addEventListener('click', () => select(button.dataset.concept, selectedMode)));
appearanceButtons.forEach(button => button.addEventListener('click', () => select(selectedConcept, button.dataset.mode)));
previews.addEventListener('click', event => {
  const trigger = event.target.closest('[data-demo]');
  if (trigger) showDemo(trigger.dataset.demo, trigger);
});
dialog.addEventListener('click', event => {
  if (event.target.closest('[data-close]')) dialog.close();
  const trigger = event.target.closest('[data-demo]');
  if (trigger) showDemo(trigger.dataset.demo, trigger);
});
dialog.addEventListener('close', () => dialogTrigger?.focus());
window.addEventListener('hashchange', syncFromHash);

document.querySelectorAll('[data-icon]').forEach(element => {
  element.innerHTML = icon(element.dataset.icon, 15);
});

syncFromHash();
if (!previews.hasChildNodes()) render();
