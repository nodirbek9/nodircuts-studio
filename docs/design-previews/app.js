/* Nodircuts Studio — Stage 3A Offline Design Preview Interactions
 * Zero dependencies, zero network calls, zero emojis.
 * Canonical Uzbek typographic apostrophes: U+02BB (ʻ) and U+02BC (ʼ).
 */
(() => {
  'use strict';

  const SHORTCUTS = [
    { key: 'Space', label: 'Ijro / Pauza (yoki Tap Sync belgisi)' },
    { key: 'J / K / L', label: 'Orqaga / Toʻxtatish / Oldinga' },
    { key: '← / →', label: '1 kadr orqaga / oldinga' },
    { key: 'Shift + ← / →', label: '10 kadr orqaga / oldinga' },
    { key: 'S', label: 'Tanlangan qatlam yoki subtitrni boʻlish' },
    { key: '⌘Z / Ctrl+Z', label: 'Oxirgi amalni bekor qilish' },
    { key: '⇧⌘Z', label: 'Bekor qilingan amalni qaytarish' },
    { key: '⌘K / Ctrl+K', label: 'Buyruqlar paneli' },
    { key: '⌘E / Ctrl+E', label: 'Eksport oynasini ochish' },
    { key: '⌘Enter', label: 'Agent qoralamasini qabul qilish' },
    { key: '?', label: 'Klaviatura qisqartmalari roʻyxati' }
  ];

  const COMMANDS = [
    { label: 'Umumiy koʻrinish (M3A)', hint: 'index.html', action: () => { window.location.href = './index.html'; } },
    { label: 'Bosh sahifa', hint: 'home.html', action: () => { window.location.href = './home.html'; } },
    { label: 'Muharrir (Agent qoralamasi)', hint: 'editor.html', action: () => { window.location.href = './editor.html'; } },
    { label: 'Subtitrlar (Tap Sync)', hint: 'captions.html', action: () => { window.location.href = './captions.html'; } },
    { label: 'Klaviatura qisqartmalari', hint: '?', action: () => openDialog('dialog-shortcuts') }
  ];

  const PROJECTS = [
    {
      id: 'api-reel',
      title: 'API tezkor darsi',
      format: 'Reel · 1080×1920',
      duration: '00:24',
      thumb: './assets/thumbs/reel-talking-head.svg',
      status: 'agent',
      statusLabel: 'Agent ishlamoqda'
    },
    {
      id: 'cache-code',
      title: 'Kesh va Redis asosi',
      format: 'Reel · 1080×1920',
      duration: '00:38',
      thumb: './assets/thumbs/reel-code-tech.svg',
      status: 'ready',
      statusLabel: 'Tayyor'
    },
    {
      id: 'cover-grid',
      title: 'Spring Boot muqovasi',
      format: 'Muqova · 1080×1920',
      duration: '1 kadr',
      thumb: './assets/thumbs/cover-reel.svg',
      status: 'warn',
      statusLabel: 'Manba yoʻq'
    },
    {
      id: 'carousel-sql',
      title: 'SQL indekslari (5 slayd)',
      format: 'Karusel · 1080×1350',
      duration: '5 slayd',
      thumb: './assets/thumbs/carousel-tech.svg',
      status: 'missing',
      statusLabel: 'Fayl topilmadi'
    }
  ];

  const TEMPLATES = [
    { id: 'talking-head', title: 'Soʻzlovchi Reel', dims: '1080×1920', desc: 'Gapiruvchi kadr va subtitr', thumb: './assets/thumbs/reel-talking-head.svg' },
    { id: 'code-tech', title: 'Kod va texnologiya', dims: '1080×1920', desc: 'Terminal va tushuntirish', thumb: './assets/thumbs/reel-code-tech.svg' },
    { id: 'split-broll', title: 'Boʻlingan B-Roll', dims: '1080×1920', desc: 'Ikki qismli vertikal kadr', thumb: './assets/thumbs/reel-split-broll.svg' },
    { id: 'cover-reel', title: 'Reel muqovasi', dims: '1080×1920', desc: '3:4 profil qirqim chizigʻi', thumb: './assets/thumbs/cover-reel.svg' },
    { id: 'carousel-tech', title: 'Texnik karusel', dims: '1080×1350', desc: 'Muqova + 3–7 slayd', thumb: './assets/thumbs/carousel-tech.svg' },
    { id: 'single-quote', title: 'Iqtibos / post', dims: '1080×1080', desc: 'Bitta rasm va sarlavha', thumb: './assets/thumbs/single-quote.svg' }
  ];

  const ORPHAN_SUFFIXES = new Set([
    'da', 'de', 'ga', 'ka', 'qa', 'dan', 'den', 'ning', 'ni', 'lar', 'ler',
    'va', 'ham', 'bilan', 'uchun', 'ki', 'mi'
  ]);

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtTime(sec) {
    const clamped = Math.max(0, sec);
    const m = Math.floor(clamped / 60);
    const s = Math.floor(clamped % 60);
    const cs = Math.floor((clamped - Math.floor(clamped)) * 100);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = el.tagName ? el.tagName.toLowerCase() : '';
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
  }

  function openDialog(id) {
    const dlg = document.getElementById(id);
    if (!dlg || typeof dlg.showModal !== 'function') return;
    if (!dlg.open) dlg.showModal();
    if (id === 'dialog-palette') {
      const search = document.getElementById('palette-search');
      renderPalette('');
      if (search) {
        search.value = '';
        search.focus();
      }
    }
  }

  function closeDialog(dlg) {
    if (dlg && dlg.open) dlg.close();
  }

  function renderShortcuts() {
    const grid = document.getElementById('shortcuts-grid');
    if (!grid) return;
    grid.innerHTML = SHORTCUTS.map(
      (s) => `<div class="shortcut-row"><span>${esc(s.label)}</span><kbd class="kbd tabular">${esc(s.key)}</kbd></div>`
    ).join('');
  }

  function renderPalette(query) {
    const list = document.getElementById('palette-list');
    if (!list) return;
    const q = (query || '').trim().toLowerCase();
    const items = COMMANDS.filter(
      (c) => !q || c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)
    );
    if (!items.length) {
      list.innerHTML = `<li class="field-hint">Hech narsa topilmadi.</li>`;
      return;
    }
    list.innerHTML = items.map(
      (c, i) => `<li class="layer-row" role="option" data-cmd-idx="${i}">
        <button type="button" class="layer-select-btn" data-cmd-run="${i}">
          <span class="layer-text">
            <span class="layer-name">${esc(c.label)}</span>
            <span class="layer-sub">${esc(c.hint)}</span>
          </span>
        </button>
      </li>`
    ).join('');
    list.querySelectorAll('[data-cmd-run]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-cmd-run'));
        const item = items[idx];
        closeDialog(document.getElementById('dialog-palette'));
        if (item) item.action();
      });
    });
  }

  function setupSharedDialogs() {
    renderShortcuts();
    renderPalette('');

    document.querySelectorAll('[data-open-dialog]').forEach((btn) => {
      btn.addEventListener('click', () => openDialog(btn.getAttribute('data-open-dialog')));
    });

    document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
      btn.addEventListener('click', () => closeDialog(btn.closest('dialog')));
    });

    document.querySelectorAll('dialog').forEach((dlg) => {
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) closeDialog(dlg);
      });
    });

    const paletteSearch = document.getElementById('palette-search');
    if (paletteSearch) {
      paletteSearch.addEventListener('input', () => renderPalette(paletteSearch.value));
    }

    document.addEventListener('keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openDialog('dialog-palette');
        return;
      }
      if (!mod && e.key === '?' && !isEditableTarget(document.activeElement)) {
        e.preventDefault();
        openDialog('dialog-shortcuts');
      }
    });
  }

  /* ========================================================================
     Home Page (home.html)
     ======================================================================== */
  function initHome() {
    const params = new URLSearchParams(window.location.search);
    let currentState = params.get('state') || 'default';
    let selectedTemplate = 'talking-head';

    const banner = document.getElementById('home-state-banner');
    const region = document.getElementById('home-projects-region');
    const meta = document.getElementById('home-projects-meta');
    const agentChip = document.getElementById('home-agent-chip');
    const templatesGrid = document.getElementById('home-templates-grid');

    function renderTemplates() {
      templatesGrid.innerHTML = TEMPLATES.map((t) => {
        const pressed = t.id === selectedTemplate ? 'true' : 'false';
        return `<button type="button" class="template-card" role="listitem" data-template-id="${esc(t.id)}" aria-pressed="${pressed}">
          <span class="template-thumb"><img src="${esc(t.thumb)}" alt="${esc(t.title)} shabloni"></span>
          <span class="template-body">
            <span class="template-title">${esc(t.title)}</span>
            <span class="template-dims tabular">${esc(t.dims)}</span>
            <span class="template-desc">${esc(t.desc)}</span>
          </span>
        </button>`;
      }).join('');
      templatesGrid.querySelectorAll('[data-template-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedTemplate = btn.getAttribute('data-template-id');
          renderTemplates();
          const select = document.getElementById('np-template');
          if (select) select.value = selectedTemplate;
        });
      });
    }

    function renderState(state) {
      currentState = state;
      document.querySelectorAll('[data-home-state]').forEach((pill) => {
        pill.setAttribute('aria-pressed', pill.getAttribute('data-home-state') === state ? 'true' : 'false');
      });

      banner.className = 'state-banner';
      banner.hidden = true;
      banner.innerHTML = '';

      if (state === 'disconnected') {
        agentChip.className = 'badge badge-quiet';
        agentChip.innerHTML = '<span class="status-dot" aria-hidden="true"></span><span>Agent uzilgan</span>';
      } else {
        agentChip.className = 'badge badge-agent-outline';
        agentChip.innerHTML = '<span class="status-dot is-accent" aria-hidden="true"></span><span>Claude Code · ulangan</span>';
      }

      if (state === 'success') {
        banner.hidden = false;
        banner.innerHTML = '<div class="state-banner-text"><span>Loyiha tayyor — barcha eskizlar yangilandi.</span></div><a class="btn btn-xs" href="./editor.html">Ochish</a>';
      } else if (state === 'warning') {
        banner.hidden = false;
        banner.classList.add('is-warn');
        banner.innerHTML = '<div class="state-banner-text"><span>1 ta namunaviy loyihada manba ruxsati koʻrsatilmagan.</span></div><span class="badge badge-warn">Tekshiring</span>';
      } else if (state === 'error') {
        banner.hidden = false;
        banner.classList.add('is-error');
        banner.innerHTML = '<div class="state-banner-text"><span class="state-banner-icon">Fayl ochilmadi — formatni tekshiring va qayta tanlang.</span></div><button type="button" class="btn btn-xs" id="btn-retry-open">Qayta tanlash</button>';
      } else if (state === 'low-disk') {
        banner.hidden = false;
        banner.classList.add('is-low-disk');
        banner.innerHTML = '<div class="state-banner-text"><span class="state-banner-icon">Diskda joy kam — eksportdan oldin keshni tozalang.</span><div class="disk-bar-track" aria-hidden="true"><div class="disk-bar-fill" style="width:92%"></div></div><span class="tabular field-hint">92%</span></div><span class="badge badge-error">Tozalash</span>';
      } else if (state === 'disconnected') {
        banner.hidden = false;
        banner.innerHTML = '<div class="state-banner-text"><span>Agent ulanmagan — qoʻlda tahrirlash va Tap Sync toʻliq ishlaydi.</span></div><span class="badge badge-quiet">Tekshirish</span>';
      }

      if (state === 'empty') {
        meta.textContent = '0 ta loyiha';
        region.innerHTML = `<div class="empty-projects-box">
          <h3>Hali loyiha yoʻq — birinchi Reelʼni boshlang</h3>
          <p>Chapdagi &ldquo;Yangi loyiha&rdquo; tugmasini bosing yoki oʻngdagi zonaga video va ssenariy tashlang.</p>
          <button type="button" class="btn btn-sm btn-primary" data-empty-new>Yangi loyiha</button>
        </div>`;
        const b = region.querySelector('[data-empty-new]');
        if (b) b.addEventListener('click', () => openDialog('dialog-new-project'));
        return;
      }

      if (state === 'loading') {
        meta.textContent = 'Yuklanmoqda…';
        region.innerHTML = `<div class="projects-grid" aria-busy="true">
          ${[1, 2, 3, 4].map(() => `<div class="skeleton-card"><div class="skeleton-thumb"></div><div class="skeleton-body"><div class="skeleton-bar"></div><div class="skeleton-bar is-short"></div></div></div>`).join('')}
        </div>`;
        return;
      }

      meta.textContent = '4 ta loyiha · Namuna';
      region.innerHTML = `<div class="projects-grid">
        ${PROJECTS.map((p) => {
          const isMissing = state === 'missing' && p.id === 'carousel-sql';
          const isAgent = state === 'default' && p.status === 'agent';
          const cardCls = ['project-card', isAgent ? 'is-agent-active' : '', isMissing ? 'is-missing' : ''].filter(Boolean).join(' ');
          let footBadge = `<span class="badge badge-namuna">Namuna</span>`;
          if (isAgent) footBadge = `<span class="badge badge-agent-outline">Agent</span>`;
          else if (state === 'warning' && p.status === 'warn') footBadge = `<span class="badge badge-warn">Manba yoʻq</span>`;
          else if (isMissing) footBadge = `<span class="badge badge-error">Qayta bogʻlash</span>`;
          else if (state === 'success') footBadge = `<span class="badge badge-well">Tayyor</span>`;

          return `<a class="${cardCls}" href="./editor.html">
            <div class="project-thumb">
              <img src="${esc(p.thumb)}" alt="${esc(p.title)} eskizi">
              <div class="thumb-overlay-top">
                <span class="thumb-chip tabular">${esc(p.duration)}</span>
                <span class="thumb-chip">Namuna</span>
              </div>
              ${isMissing ? '<div class="thumb-overlay-missing"><span class="badge badge-error">Fayl topilmadi</span><span class="btn btn-xs">Qayta bogʻlash</span></div>' : ''}
            </div>
            <div class="project-info">
              <div class="project-title">${esc(p.title)}</div>
              <div class="project-meta tabular">${esc(p.format)}</div>
              <div class="project-foot">
                ${footBadge}
                <span class="field-hint">${esc(isMissing ? 'Uzilgan' : p.statusLabel)}</span>
              </div>
            </div>
          </a>`;
        }).join('')}
      </div>`;
    }

    document.querySelectorAll('[data-home-state]').forEach((pill) => {
      pill.addEventListener('click', () => renderState(pill.getAttribute('data-home-state')));
    });

    const dropzone = document.getElementById('home-dropzone');
    const fileInput = document.getElementById('home-file-input');
    const pickBtn = document.getElementById('btn-pick-file');
    const dropResult = document.getElementById('dropzone-result');

    function showDropped(name) {
      dropResult.hidden = false;
      dropResult.textContent = `Tanlandi: ${name} (mahalliy, yuklanmadi)`;
    }

    pickBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) showDropped(fileInput.files[0].name);
    });
    ['dragenter', 'dragover'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove('is-dragover');
      });
    });
    dropzone.addEventListener('drop', (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) showDropped(f.name);
    });

    const npForm = document.getElementById('form-new-project');
    if (npForm) {
      npForm.addEventListener('submit', (e) => {
        e.preventDefault();
        window.location.href = './editor.html';
      });
    }

    renderTemplates();
    renderState(currentState);
  }

  /* ========================================================================
     Editor Page (editor.html)
     ======================================================================== */
  function initEditor() {
    const params = new URLSearchParams(window.location.search);
    const TOTAL_DURATION = 24.0;
    const FPS = 30;

    let selectedLayerId = 'caption';
    let currentTime = 4.12;
    let isPlaying = false;
    let playTimer = null;
    let agentHidden = params.get('agent') === 'hidden';
    let agentDisconnected = params.get('state') === 'disconnected';
    let agentStopped = false;
    let rev = 12;

    const layers = [
      { id: 'caption', name: 'Subtitr', type: 'captions', text: 'Oʻzgarish keshdan boshlanadi', size: 13, y: 36.5, visible: true, locked: false, author: 'Claude Code', touched: true },
      { id: 'headline', name: 'Sarlavha', type: 'text', text: 'APIʼni 3 barobar tezlashtiring', size: 15, y: 24.5, visible: true, locked: false, author: 'Claude Code', touched: true },
      { id: 'logo', name: 'Logo', type: 'logo', text: 'nodircuts', size: 9, y: 15.5, visible: true, locked: true, author: 'Egasi', touched: false },
      { id: 'video', name: 'Asosiy video', type: 'video', text: 'talking-head.mp4', size: 0, y: 0, visible: true, locked: false, author: 'Egasi', touched: false }
    ];

    const drafts = [
      { id: 'd1', layerId: 'caption', title: 'Subtitr joylashuvi', detail: 'Pastki UI zonasidan (672 px) yuqoriga koʻtarildi.', status: 'pending' },
      { id: 'd2', layerId: 'headline', title: 'Sarlavha matni', detail: 'Apostrof U+02BC ga moslandi va 2 qatorga qisqartirildi.', status: 'pending' },
      { id: 'd3', layerId: 'video', title: 'Ovoz balandligi', detail: 'Normallashtirish maqsadi -14.0 LUFS qilib belgilandi.', status: 'pending' }
    ];

    const workspace = document.getElementById('editor-workspace');
    const agentPanel = document.getElementById('agent-panel');
    const layerList = document.getElementById('editor-layer-list');
    const inspector = document.getElementById('editor-inspector');
    const draftList = document.getElementById('agent-draft-list');
    const saveStatus = document.getElementById('editor-save-status');

    function setSaved(msg) {
      saveStatus.textContent = msg;
    }

    function pendingCount() {
      return drafts.filter((d) => d.status === 'pending').length;
    }

    function renderWaveform() {
      const wf = document.getElementById('timeline-waveform');
      if (!wf) return;
      const heights = [18, 34, 52, 28, 70, 82, 46, 22, 60, 76, 40, 26, 68, 86, 54, 30, 44, 72, 62, 24, 36, 78, 50, 20, 64, 80, 48, 32, 58, 74, 38, 22, 56, 66, 42, 28, 62, 72, 34, 18, 48, 60, 30, 20];
      wf.innerHTML = heights.map((h) => `<span class="wave-bar" style="height:${h}%"></span>`).join('');
    }

    function renderCanvas() {
      const headline = layers.find((l) => l.id === 'headline');
      const caption = layers.find((l) => l.id === 'caption');
      const logo = layers.find((l) => l.id === 'logo');

      const elH = document.getElementById('canvas-layer-headline');
      const elC = document.getElementById('canvas-layer-caption');
      const elL = document.getElementById('canvas-layer-logo');

      elH.hidden = !headline.visible;
      document.getElementById('canvas-headline-text').textContent = headline.text;
      elH.style.fontSize = `${headline.size}px`;
      elH.style.top = `${headline.y}%`;
      elH.classList.toggle('is-agent-touched', headline.touched);
      document.getElementById('tag-headline').hidden = !headline.touched;

      elC.hidden = !caption.visible;
      document.getElementById('canvas-caption-text').textContent = caption.text;
      elC.style.fontSize = `${caption.size}px`;
      elC.style.bottom = `${caption.y}%`;
      elC.classList.toggle('is-agent-touched', caption.touched);
      document.getElementById('tag-caption').hidden = !caption.touched;

      elL.hidden = !logo.visible;
    }

    function renderLayers() {
      layerList.innerHTML = layers.map((l) => {
        const cls = ['layer-row', l.id === selectedLayerId ? 'is-selected' : '', l.touched ? 'is-agent-touched' : ''].filter(Boolean).join(' ');
        return `<li class="${cls}">
          <button type="button" class="layer-select-btn" data-select-layer="${esc(l.id)}">
            <span class="layer-text">
              <span class="layer-name">${esc(l.name)}</span>
              <span class="layer-sub">${esc(l.author)}${l.touched ? ' · qoralama' : ''}</span>
            </span>
          </button>
          <span class="layer-actions">
            <button type="button" class="layer-toggle" data-toggle-vis="${esc(l.id)}" aria-pressed="${!l.visible}" aria-label="${esc(l.name)} koʻrinishini almashtirish">${l.visible ? 'K' : 'Y'}</button>
            <button type="button" class="layer-toggle" data-toggle-lock="${esc(l.id)}" aria-pressed="${l.locked}" aria-label="${esc(l.name)} qulfini almashtirish">${l.locked ? 'Q' : 'O'}</button>
          </span>
        </li>`;
      }).join('');

      layerList.querySelectorAll('[data-select-layer]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedLayerId = btn.getAttribute('data-select-layer');
          renderAll();
        });
      });
      layerList.querySelectorAll('[data-toggle-vis]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const l = layers.find((x) => x.id === btn.getAttribute('data-toggle-vis'));
          if (l) { l.visible = !l.visible; setSaved('Saqlandi · hozir'); renderAll(); }
        });
      });
      layerList.querySelectorAll('[data-toggle-lock]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const l = layers.find((x) => x.id === btn.getAttribute('data-toggle-lock'));
          if (l) { l.locked = !l.locked; setSaved('Saqlandi · hozir'); renderAll(); }
        });
      });
    }

    function overrideAgentForLayer(layer) {
      let overridden = false;
      drafts.forEach((d) => {
        if (d.layerId === layer.id && d.status === 'pending') {
          d.status = 'overridden';
          overridden = true;
        }
      });
      layer.touched = false;
      layer.author = 'Egasi';
      if (overridden) {
        setSaved('Egasi tahriri ustun · Saqlandi');
      } else {
        setSaved('Saqlandi · hozir');
      }
    }

    function renderInspector() {
      const l = layers.find((x) => x.id === selectedLayerId) || layers[0];
      document.getElementById('inspector-author-badge').textContent = l.author;

      if (l.type === 'video') {
        inspector.innerHTML = `<div class="prop-card">
          <span class="field-label">Fayl</span>
          <strong>${esc(l.text)}</strong>
          <span class="field-hint tabular">1080×1920 · 30 fps · 00:24.00</span>
        </div>
        <div class="prop-card">
          <span class="field-label">Ovoz balandligi</span>
          <span class="tabular">-14.0 LUFS (maqsad)</span>
        </div>
        <p class="field-hint">Manba video fayli hech qachon oʻzgartirilmaydi.</p>`;
        return;
      }

      inspector.innerHTML = `<div class="field">
        <label class="field-label" for="insp-text">Matn (${esc(l.name)})</label>
        <textarea id="insp-text" class="textarea" rows="3" ${l.locked ? 'disabled' : ''}>${esc(l.text)}</textarea>
      </div>
      <div class="prop-grid-2">
        <div class="field">
          <label class="field-label" for="insp-size">Shrift (px)</label>
          <input id="insp-size" class="input tabular" type="number" min="8" max="40" value="${l.size}" ${l.locked ? 'disabled' : ''}>
        </div>
        <div class="field">
          <label class="field-label" for="insp-pos">${l.id === 'caption' ? 'Pastdan (%)' : 'Yuqoridan (%)'}</label>
          <input id="insp-pos" class="input tabular" type="number" min="5" max="80" step="0.5" value="${l.y}" ${l.locked ? 'disabled' : ''}>
        </div>
      </div>
      <div class="prop-card">
        <span class="field-label">Holat</span>
        <span>${l.touched ? 'Agent qoralamasi (tahrirlash mumkin)' : 'Egasining tasdiqlangan versiyasi'}</span>
      </div>`;

      const txt = document.getElementById('insp-text');
      const size = document.getElementById('insp-size');
      const pos = document.getElementById('insp-pos');

      if (txt) {
        txt.addEventListener('input', () => {
          l.text = txt.value;
          overrideAgentForLayer(l);
          renderCanvas();
          renderLayers();
          renderAgent();
        });
      }
      if (size) {
        size.addEventListener('input', () => {
          const v = Number(size.value);
          if (v >= 8 && v <= 40) {
            l.size = v;
            overrideAgentForLayer(l);
            renderCanvas();
            renderAgent();
          }
        });
      }
      if (pos) {
        pos.addEventListener('input', () => {
          const v = Number(pos.value);
          if (v >= 5 && v <= 80) {
            l.y = v;
            overrideAgentForLayer(l);
            renderCanvas();
            renderAgent();
          }
        });
      }
    }

    function renderAgent() {
      workspace.classList.toggle('agent-hidden', agentHidden);
      agentPanel.hidden = agentHidden;
      const toggleBtn = document.getElementById('btn-toggle-agent');
      toggleBtn.setAttribute('aria-pressed', String(!agentHidden));
      toggleBtn.classList.toggle('is-active-lime', !agentHidden);

      const pending = pendingCount();
      const nameEl = document.getElementById('agent-name');
      const sentenceEl = document.getElementById('agent-sentence');
      const dotEl = document.getElementById('agent-status-dot');
      const toggleDot = document.getElementById('agent-toggle-dot');
      const revBadge = document.getElementById('agent-rev-badge');
      const countEl = document.getElementById('draft-count-label');

      if (agentDisconnected) {
        nameEl.textContent = 'Agent ulanmagan';
        dotEl.className = 'status-dot';
        toggleDot.className = 'status-dot';
        sentenceEl.textContent = 'Studio socket uzilgan — qoʻlda tahrirlash uzluksiz ishlaydi.';
      } else if (agentStopped) {
        nameEl.textContent = 'Claude Code · toʻxtatildi';
        dotEl.className = 'status-dot';
        toggleDot.className = 'status-dot';
        sentenceEl.textContent = 'Ish toʻxtatildi. Mavjud oʻzgarishlarni qabul qilishingiz yoki rad etishingiz mumkin.';
      } else if (pending === 0) {
        nameEl.textContent = 'Claude Code';
        dotEl.className = 'status-dot is-accent';
        toggleDot.className = 'status-dot is-accent';
        sentenceEl.textContent = 'Barcha oʻzgarishlar koʻrib chiqildi. Eksport uchun tayyor.';
      } else {
        nameEl.textContent = 'Claude Code';
        dotEl.className = 'status-dot is-accent';
        toggleDot.className = 'status-dot is-accent';
        sentenceEl.textContent = 'Subtitr va sarlavhani xavfsiz zonaga mosladim, tekshirishingiz uchun tayyor.';
      }

      revBadge.textContent = pending > 0 ? `rev ${rev} · qoralama` : `rev ${rev} · tasdiqlangan`;
      countEl.textContent = pending > 0 ? `${pending} ta kutilmoqda` : 'Kutilayotgan yoʻq';

      draftList.innerHTML = drafts.map((d) => {
        const cls = d.status === 'pending' ? 'draft-card is-pending' : 'draft-card';
        let badge = '';
        if (d.status === 'accepted') badge = '<span class="badge badge-well">Qabul qilingan</span>';
        else if (d.status === 'rejected') badge = '<span class="badge badge-quiet">Rad etilgan</span>';
        else if (d.status === 'overridden') badge = '<span class="badge badge-warn">Egasi bekor qildi</span>';

        return `<li class="${cls}">
          <div class="draft-card-head">
            <span class="draft-card-title">${esc(d.title)}</span>
            ${badge}
          </div>
          <p class="draft-card-detail">${esc(d.detail)}</p>
          ${d.status === 'pending' ? `<div class="draft-actions">
            <button type="button" class="btn btn-xs btn-primary" data-accept-draft="${esc(d.id)}">Qabul qilish</button>
            <button type="button" class="btn btn-xs" data-reject-draft="${esc(d.id)}">Rad etish</button>
          </div>` : ''}
        </li>`;
      }).join('');

      draftList.querySelectorAll('[data-accept-draft]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const d = drafts.find((x) => x.id === btn.getAttribute('data-accept-draft'));
          if (!d) return;
          d.status = 'accepted';
          const l = layers.find((x) => x.id === d.layerId);
          if (l) { l.touched = false; l.author = 'Tasdiqlangan'; }
          rev += 1;
          setSaved(`Saqlandi · rev ${rev}`);
          renderAll();
        });
      });

      draftList.querySelectorAll('[data-reject-draft]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const d = drafts.find((x) => x.id === btn.getAttribute('data-reject-draft'));
          if (!d) return;
          d.status = 'rejected';
          const l = layers.find((x) => x.id === d.layerId);
          if (l) { l.touched = false; l.author = 'Egasi'; }
          setSaved('Oʻzgarish rad etildi · Saqlandi');
          renderAll();
        });
      });

      const checkBadge = document.getElementById('check-draft-badge');
      const checkBtn = document.getElementById('btn-check-accept-draft');
      if (checkBadge) {
        checkBadge.textContent = pending === 0 ? 'Tasdiqlangan' : `${pending} ta kutilmoqda`;
        checkBadge.className = pending === 0 ? 'badge badge-well' : 'badge badge-error';
      }
      if (checkBtn) checkBtn.hidden = pending === 0;

      renderExportModal();
    }

    function renderExportModal() {
      const body = document.getElementById('export-dialog-body');
      const confirmBtn = document.getElementById('btn-export-confirm');
      if (!body || !confirmBtn) return;
      const pending = pendingCount();
      if (pending > 0) {
        body.innerHTML = `<div class="state-banner is-error">
          <div class="state-banner-text"><span class="state-banner-icon">Eksport bloklandi: avval qoralamani qabul qiling (${pending} ta oʻzgarish).</span></div>
        </div>
        <p class="field-hint">Faqat tasdiqlangan versiya eksport qilinadi. Xavfsiz zona chiziqlari eksportda doim yashiriladi.</p>`;
        confirmBtn.textContent = 'Qabul qilib eksport qilish';
      } else {
        body.innerHTML = `<div class="checklist-row"><span>Chiqa fayl</span><span class="badge badge-well tabular">api-darsi.mp4</span></div>
        <div class="checklist-row"><span>Format va sifat</span><span class="badge badge-quiet tabular">1080×1920 · 30 fps · -14 LUFS</span></div>
        <p class="field-hint">Mavjud fayl ustiga yozilmaydi (kerak boʻlsa api-darsi-2.mp4).</p>`;
        confirmBtn.textContent = 'Eksport qilish';
      }
    }

    function acceptAll() {
      drafts.forEach((d) => { if (d.status === 'pending') d.status = 'accepted'; });
      layers.forEach((l) => { l.touched = false; if (l.author === 'Claude Code') l.author = 'Tasdiqlangan'; });
      rev += 1;
      setSaved(`Barcha oʻzgarishlar qabul qilindi · rev ${rev}`);
      renderAll();
    }

    function rejectAll() {
      drafts.forEach((d) => { if (d.status === 'pending') d.status = 'rejected'; });
      layers.forEach((l) => { l.touched = false; if (l.author === 'Claude Code') l.author = 'Egasi'; });
      setSaved('Qoralama rad etildi · Saqlandi');
      renderAll();
    }

    function updateTimeReadout() {
      const formatted = fmtTime(currentTime);
      document.getElementById('timeline-timecode').textContent = formatted;
      document.getElementById('readout-time').textContent = `${formatted} / ${fmtTime(TOTAL_DURATION)}`;
      let playhead = document.getElementById('timeline-playhead');
      const grid = document.getElementById('timeline-grid');
      if (!playhead && grid) {
        playhead = document.createElement('div');
        playhead.id = 'timeline-playhead';
        playhead.className = 'playhead-line';
        playhead.innerHTML = '<span class="playhead-cap"></span>';
        grid.appendChild(playhead);
      }
      if (playhead && grid) {
        const ruler = document.getElementById('timeline-ruler');
        const laneRect = ruler.getBoundingClientRect();
        const gridRect = grid.getBoundingClientRect();
        if (laneRect.width > 0) {
          const x = (laneRect.left - gridRect.left) + (currentTime / TOTAL_DURATION) * laneRect.width;
          playhead.style.left = `${x}px`;
        }
      }
    }

    function togglePlay() {
      isPlaying = !isPlaying;
      const btn = document.getElementById('btn-play-toggle');
      btn.setAttribute('aria-pressed', String(isPlaying));
      btn.textContent = isPlaying ? 'Pauza' : 'Play';
      if (isPlaying) {
        playTimer = window.setInterval(() => {
          currentTime += 0.1;
          if (currentTime > TOTAL_DURATION) currentTime = 0;
          updateTimeReadout();
        }, 100);
      } else if (playTimer) {
        window.clearInterval(playTimer);
        playTimer = null;
      }
    }

    function applyGuides() {
      const showReels = document.getElementById('toggle-guide-reels').checked;
      const meta65 = document.getElementById('toggle-guide-meta65').checked;
      const show3x4 = document.getElementById('toggle-guide-3x4').checked;
      const show4x5 = document.getElementById('toggle-guide-4x5').checked;
      const show1x1 = document.getElementById('toggle-guide-1x1').checked;

      document.getElementById('guide-reels').hidden = !showReels;
      document.getElementById('guide-3x4').hidden = !show3x4;
      document.getElementById('guide-4x5').hidden = !show4x5;
      document.getElementById('guide-1x1').hidden = !show1x1;
      document.getElementById('guide-layer').classList.toggle('is-meta-65', meta65);
      document.getElementById('guide-right-label').textContent = meta65 ? '65 px' : '120 px';

      const active = [];
      if (showReels) active.push('Reels');
      if (show3x4) active.push('3:4');
      if (show4x5) active.push('4:5');
      if (show1x1) active.push('1:1');
      document.getElementById('readout-guides').textContent = active.length
        ? `${active.join(' + ')} (eksportda yashirin)`
        : 'Chiziqlar yashirin';
    }

    function renderAll() {
      renderCanvas();
      renderLayers();
      renderInspector();
      renderAgent();
      updateTimeReadout();
    }

    // Tabs
    const tabLayers = document.getElementById('tab-layers');
    const tabMedia = document.getElementById('tab-media');
    tabLayers.addEventListener('click', () => {
      tabLayers.setAttribute('aria-selected', 'true');
      tabMedia.setAttribute('aria-selected', 'false');
      document.getElementById('panel-layers').hidden = false;
      document.getElementById('panel-media').hidden = true;
    });
    tabMedia.addEventListener('click', () => {
      tabLayers.setAttribute('aria-selected', 'false');
      tabMedia.setAttribute('aria-selected', 'true');
      document.getElementById('panel-layers').hidden = true;
      document.getElementById('panel-media').hidden = false;
    });

    // Canvas layer selection
    document.getElementById('canvas-layer-headline').addEventListener('click', () => {
      selectedLayerId = 'headline';
      renderAll();
    });
    document.getElementById('canvas-layer-caption').addEventListener('click', () => {
      selectedLayerId = 'caption';
      renderAll();
    });

    // Guides popover
    const gBtn = document.getElementById('btn-guides-popover');
    const gPop = document.getElementById('guides-popover');
    gBtn.addEventListener('click', () => {
      const opening = gPop.hidden;
      gPop.hidden = !opening;
      gBtn.setAttribute('aria-expanded', String(opening));
      if (opening) {
        const r = gBtn.getBoundingClientRect();
        gPop.style.top = `${r.bottom + 6}px`;
        gPop.style.left = `${Math.max(8, Math.min(window.innerWidth - 276, r.right - 268))}px`;
      }
    });
    document.addEventListener('click', (e) => {
      if (!gPop.hidden && !gPop.contains(e.target) && !gBtn.contains(e.target)) {
        gPop.hidden = true;
        gBtn.setAttribute('aria-expanded', 'false');
      }
    });
    ['toggle-guide-reels', 'toggle-guide-meta65', 'toggle-guide-3x4', 'toggle-guide-4x5', 'toggle-guide-1x1'].forEach((id) => {
      document.getElementById(id).addEventListener('change', applyGuides);
    });

    if (params.get('guides') === 'cover') {
      document.getElementById('toggle-guide-reels').checked = false;
      document.getElementById('toggle-guide-3x4').checked = true;
    }

    // Format selector
    document.getElementById('editor-format-select').addEventListener('change', (e) => {
      const val = e.target.value;
      const readout = document.getElementById('readout-format');
      if (val === 'carousel') readout.textContent = '1080×1350';
      else readout.textContent = '1080×1920';
    });

    // Agent controls
    document.getElementById('btn-toggle-agent').addEventListener('click', () => {
      agentHidden = !agentHidden;
      renderAgent();
      window.requestAnimationFrame(updateTimeReadout);
    });
    document.getElementById('btn-hide-agent').addEventListener('click', () => {
      agentHidden = true;
      renderAgent();
      window.requestAnimationFrame(updateTimeReadout);
    });
    document.getElementById('btn-agent-stop').addEventListener('click', () => {
      agentStopped = true;
      renderAgent();
    });
    document.getElementById('btn-agent-toggle-disconnect').addEventListener('click', () => {
      agentDisconnected = !agentDisconnected;
      renderAgent();
    });
    document.getElementById('btn-accept-all').addEventListener('click', acceptAll);
    document.getElementById('btn-reject-all').addEventListener('click', rejectAll);
    document.getElementById('btn-check-accept-draft').addEventListener('click', () => {
      acceptAll();
      closeDialog(document.getElementById('dialog-check'));
    });
    document.getElementById('btn-export-confirm').addEventListener('click', () => {
      if (pendingCount() > 0) acceptAll();
      setSaved('Eksport tayyor · api-darsi.mp4');
      closeDialog(document.getElementById('dialog-export'));
    });

    // Transport & timeline
    document.getElementById('btn-play-toggle').addEventListener('click', togglePlay);
    document.getElementById('btn-step-back').addEventListener('click', () => {
      currentTime = Math.max(0, currentTime - 1 / FPS);
      updateTimeReadout();
    });
    document.getElementById('btn-step-fwd').addEventListener('click', () => {
      currentTime = Math.min(TOTAL_DURATION, currentTime + 1 / FPS);
      updateTimeReadout();
    });
    document.getElementById('btn-split-clip').addEventListener('click', () => {
      setSaved(`Boʻlindi · ${fmtTime(currentTime)}`);
    });
    document.getElementById('timeline-ruler').addEventListener('click', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      currentTime = ratio * TOTAL_DURATION;
      updateTimeReadout();
    });
    document.querySelectorAll('[data-layer-ref]').forEach((clip) => {
      clip.addEventListener('click', () => {
        selectedLayerId = clip.getAttribute('data-layer-ref');
        renderAll();
      });
    });

    document.addEventListener('keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        acceptAll();
        return;
      }
      if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        openDialog('dialog-export');
        return;
      }
      if (isEditableTarget(document.activeElement)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        currentTime = Math.max(0, currentTime - (e.shiftKey ? 10 : 1) / FPS);
        updateTimeReadout();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        currentTime = Math.min(TOTAL_DURATION, currentTime + (e.shiftKey ? 10 : 1) / FPS);
        updateTimeReadout();
      }
    });

    window.addEventListener('resize', updateTimeReadout);

    renderWaveform();
    applyGuides();
    renderAll();
  }

  /* ========================================================================
     Captions Page (captions.html)
     ======================================================================== */
  function initCaptions() {
    const params = new URLSearchParams(window.location.search);
    let apostropheStyle = params.get('style') === 'ascii' ? 'ascii' : 'typographic';
    let tapSyncActive = params.get('tapsync') === '1';
    let tapSyncIndex = 0;
    let tapSyncBase = null;
    let selectedCueId = 'c2';
    let currentTime = 2.4;
    let isPlaying = false;
    let playTimer = null;

    const cues = [
      { id: 'c1', text: 'API sekin ishlayaptimi?', start: 0.2, end: 2.35 },
      { id: 'c2', text: 'Oʻzgarish keshdan boshlanadi', start: 2.4, end: 5.1 },
      { id: 'c3', text: 'Maʼlumot bazadan bir marta', start: 5.15, end: 7.9 },
      { id: 'c4', text: 'Keyin xotiradan tez keladi', start: 7.95, end: 10.6 },
      { id: 'c5', text: 'Natijani oʻlchash uchun va', start: 10.65, end: 13.8 },
      { id: 'c6', text: 'Koʻproq misol koʻring', start: 13.85, end: 17.5 }
    ];

    const listEl = document.getElementById('cue-list');
    const previewText = document.getElementById('captions-preview-text');
    const tapBar = document.getElementById('tapsync-bar');
    const tapStatus = document.getElementById('tapsync-status-text');
    const timecodeEl = document.getElementById('cap-timecode');
    const countBadge = document.getElementById('captions-count-badge');
    const diagBadge = document.getElementById('captions-diag-badge');
    const saveStatus = document.getElementById('captions-save-status');

    function applyApostrophe(text) {
      if (apostropheStyle === 'ascii') {
        return text.replace(/[\u02BB\u02BC\u2018\u2019`]/g, "'");
      }
      return text
        .replace(/([OoGg])['\u2018\u2019`]/g, '$1\u02BB')
        .replace(/([A-Za-z])['\u2018\u2019`]/g, '$1\u02BC');
    }

    function diagnose(cue) {
      const notes = [];
      const words = cue.text.trim().split(/\s+/).filter(Boolean);
      const last = words.length ? words[words.length - 1].toLowerCase().replace(/[^a-z\u02bb\u02bc']/g, '') : '';
      if (cue.end <= cue.start) notes.push({ type: 'error', msg: 'Tugash boshlanishdan katta boʻlsin' });
      if (words.length > 4) notes.push({ type: 'warn', msg: `${words.length} ta soʻz (tavsiya: 2–4)` });
      if (cue.text.split('\n').length > 2) notes.push({ type: 'warn', msg: '2 qatordan koʻp' });
      if (ORPHAN_SUFFIXES.has(last)) notes.push({ type: 'warn', msg: `Yolgʻiz qoʻshimcha/bogʻlovchi: "${last}"` });
      return notes;
    }

    function updatePreview() {
      const active = cues.find((c) => currentTime >= c.start && currentTime <= c.end)
        || cues.find((c) => c.id === selectedCueId)
        || cues[0];
      if (active) previewText.textContent = applyApostrophe(active.text);
      timecodeEl.textContent = `${fmtTime(currentTime)} / ${fmtTime(cues[cues.length - 1]?.end || 18)}`;
    }

    function updateTapSyncUI() {
      tapBar.hidden = !tapSyncActive;
      document.getElementById('btn-toggle-tapsync').setAttribute('aria-pressed', String(tapSyncActive));
      if (tapSyncIndex >= cues.length) {
        tapStatus.textContent = `Barcha ${cues.length} ta qator belgilandi · xato <= 150 ms (Namuna)`;
      } else {
        tapStatus.textContent = `Navbatdagi qator: #${tapSyncIndex + 1} · ${tapSyncIndex} / ${cues.length} belgilandi`;
      }
    }

    function stampTapSync() {
      if (!tapSyncActive || tapSyncIndex >= cues.length) return;
      if (tapSyncBase === null) tapSyncBase = performance.now();
      const t = Number(((performance.now() - tapSyncBase) / 1000).toFixed(2));
      const cue = cues[tapSyncIndex];
      const dur = Math.max(0.8, cue.end - cue.start);
      cue.start = Math.max(0, t);
      cue.end = Number((cue.start + dur).toFixed(2));
      if (tapSyncIndex > 0 && cues[tapSyncIndex - 1].end > cue.start) {
        cues[tapSyncIndex - 1].end = Number(Math.max(cues[tapSyncIndex - 1].start + 0.1, cue.start - 0.05).toFixed(2));
      }
      currentTime = cue.start;
      selectedCueId = cue.id;
      tapSyncIndex += 1;
      saveStatus.textContent = 'Tap Sync saqlandi';
      render();
    }

    function render() {
      let totalWarns = 0;
      listEl.innerHTML = cues.map((cue, idx) => {
        const diags = diagnose(cue);
        totalWarns += diags.length;
        const hasErr = diags.some((d) => d.type === 'error');
        const cls = [
          'cue-row',
          cue.id === selectedCueId ? 'is-selected' : '',
          tapSyncActive && idx === tapSyncIndex ? 'is-tapsync-active' : '',
          hasErr ? 'is-error' : ''
        ].filter(Boolean).join(' ');

        return `<article class="${cls}" role="listitem" data-cue-id="${esc(cue.id)}">
          <div class="cue-row-top">
            <div class="cue-meta-left">
              <button type="button" class="cue-index tabular" data-cue-jump="${esc(cue.id)}" aria-label="${idx + 1}-qatorga oʻtish">${idx + 1}</button>
              <span class="cue-timecode tabular">${fmtTime(cue.start)} → ${fmtTime(cue.end)}</span>
            </div>
            <div class="cue-controls">
              <button type="button" class="btn btn-xs tabular" data-nudge="${esc(cue.id)}" data-delta="-0.05" aria-label="50 ms orqaga">−50 ms</button>
              <button type="button" class="btn btn-xs tabular" data-nudge="${esc(cue.id)}" data-delta="0.05" aria-label="50 ms oldinga">+50 ms</button>
              <button type="button" class="btn btn-xs" data-split="${esc(cue.id)}">Boʻlish</button>
              <button type="button" class="btn btn-xs" data-merge="${esc(cue.id)}" ${idx >= cues.length - 1 ? 'disabled' : ''}>Birlashtirish</button>
            </div>
          </div>
          <label class="sr-only" for="cue-text-${esc(cue.id)}">${idx + 1}-subtitr matni</label>
          <textarea id="cue-text-${esc(cue.id)}" class="cue-textarea" rows="1" data-cue-input="${esc(cue.id)}">${esc(applyApostrophe(cue.text))}</textarea>
          <div class="cue-row-foot">
            <div class="cue-diag-list">
              ${diags.length
                ? diags.map((d) => `<span class="${d.type === 'error' ? 'cue-note-error' : 'cue-note-warn'}">${esc(d.msg)}</span>`).join('')
                : '<span class="cue-hint">2–4 soʻz · xavfsiz zonaga mos</span>'}
            </div>
            <span class="cue-hint tabular">${(cue.end - cue.start).toFixed(2)} s</span>
          </div>
        </article>`;
      }).join('');

      countBadge.textContent = `${cues.length} ta qator`;
      diagBadge.textContent = totalWarns > 0 ? `${totalWarns} ta ogohlantirish` : 'Xatosiz';
      diagBadge.className = totalWarns > 0 ? 'badge badge-warn' : 'badge badge-well';

      listEl.querySelectorAll('[data-cue-jump]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const c = cues.find((x) => x.id === btn.getAttribute('data-cue-jump'));
          if (c) { selectedCueId = c.id; currentTime = c.start; render(); }
        });
      });

      listEl.querySelectorAll('[data-nudge]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const c = cues.find((x) => x.id === btn.getAttribute('data-nudge'));
          const delta = Number(btn.getAttribute('data-delta'));
          if (!c) return;
          c.start = Number(Math.max(0, c.start + delta).toFixed(2));
          c.end = Number(Math.max(c.start + 0.2, c.end + delta).toFixed(2));
          selectedCueId = c.id;
          currentTime = c.start;
          saveStatus.textContent = 'Saqlandi · hozir';
          render();
        });
      });

      listEl.querySelectorAll('[data-split]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = cues.findIndex((x) => x.id === btn.getAttribute('data-split'));
          if (idx === -1) return;
          const c = cues[idx];
          const words = c.text.trim().split(/\s+/);
          if (words.length < 2) return;
          const mid = Math.ceil(words.length / 2);
          const midTime = Number(((c.start + c.end) / 2).toFixed(2));
          const second = {
            id: `c-${Date.now()}`,
            text: words.slice(mid).join(' '),
            start: midTime,
            end: c.end
          };
          c.text = words.slice(0, mid).join(' ');
          c.end = Number((midTime - 0.05).toFixed(2));
          cues.splice(idx + 1, 0, second);
          saveStatus.textContent = 'Boʻlindi · Saqlandi';
          render();
        });
      });

      listEl.querySelectorAll('[data-merge]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = cues.findIndex((x) => x.id === btn.getAttribute('data-merge'));
          if (idx === -1 || idx >= cues.length - 1) return;
          const c = cues[idx];
          const next = cues[idx + 1];
          c.text = `${c.text.trim()} ${next.text.trim()}`;
          c.end = next.end;
          cues.splice(idx + 1, 1);
          saveStatus.textContent = 'Birlashtirildi · Saqlandi';
          render();
        });
      });

      listEl.querySelectorAll('[data-cue-input]').forEach((ta) => {
        ta.addEventListener('input', () => {
          const c = cues.find((x) => x.id === ta.getAttribute('data-cue-input'));
          if (!c) return;
          c.text = ta.value;
          selectedCueId = c.id;
          saveStatus.textContent = 'Saqlandi · hozir';
          updatePreview();
        });
        ta.addEventListener('blur', () => render());
      });

      updatePreview();
      updateTapSyncUI();
    }

    document.getElementById('btn-style-typographic').addEventListener('click', () => {
      apostropheStyle = 'typographic';
      document.getElementById('btn-style-typographic').setAttribute('aria-pressed', 'true');
      document.getElementById('btn-style-ascii').setAttribute('aria-pressed', 'false');
      render();
    });
    document.getElementById('btn-style-ascii').addEventListener('click', () => {
      apostropheStyle = 'ascii';
      document.getElementById('btn-style-typographic').setAttribute('aria-pressed', 'false');
      document.getElementById('btn-style-ascii').setAttribute('aria-pressed', 'true');
      render();
    });

    document.getElementById('btn-toggle-tapsync').addEventListener('click', () => {
      tapSyncActive = !tapSyncActive;
      if (tapSyncActive) {
        tapSyncIndex = 0;
        tapSyncBase = null;
        tapBar.focus();
      }
      render();
    });
    document.getElementById('btn-tapsync-stamp').addEventListener('click', stampTapSync);
    document.getElementById('btn-tapsync-reset').addEventListener('click', () => {
      tapSyncIndex = 0;
      tapSyncBase = null;
      render();
    });
    document.getElementById('btn-tapsync-exit').addEventListener('click', () => {
      tapSyncActive = false;
      render();
    });

    document.getElementById('cap-prev-cue').addEventListener('click', () => {
      const idx = Math.max(0, cues.findIndex((c) => c.id === selectedCueId) - 1);
      selectedCueId = cues[idx].id;
      currentTime = cues[idx].start;
      render();
    });
    document.getElementById('cap-next-cue').addEventListener('click', () => {
      const idx = Math.min(cues.length - 1, cues.findIndex((c) => c.id === selectedCueId) + 1);
      selectedCueId = cues[idx].id;
      currentTime = cues[idx].start;
      render();
    });
    document.getElementById('cap-play-toggle').addEventListener('click', (e) => {
      isPlaying = !isPlaying;
      e.currentTarget.setAttribute('aria-pressed', String(isPlaying));
      e.currentTarget.textContent = isPlaying ? 'Pauza' : 'Play';
      if (isPlaying) {
        playTimer = window.setInterval(() => {
          currentTime += 0.1;
          const maxEnd = cues[cues.length - 1]?.end || 18;
          if (currentTime > maxEnd) currentTime = 0;
          updatePreview();
        }, 100);
      } else if (playTimer) {
        window.clearInterval(playTimer);
        playTimer = null;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (isEditableTarget(document.activeElement)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (tapSyncActive) stampTapSync();
        else document.getElementById('cap-play-toggle').click();
      }
    });

    render();
  }

  document.addEventListener('DOMContentLoaded', () => {
    setupSharedDialogs();
    const page = document.body.getAttribute('data-page');
    if (page === 'home') initHome();
    else if (page === 'editor') initEditor();
    else if (page === 'captions') initCaptions();
  });
})();
