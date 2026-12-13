import { computeCityLayout } from './layout.js';
import { BlueprintRenderer } from './renderer.js';
import { exportA1Sheet } from './exportA1.js';

const PLAY_ICON = `<svg viewBox="0 0 20 20" width="15" height="15"><polygon points="5,3.5 16,10 5,16.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
const PAUSE_ICON = `<svg viewBox="0 0 20 20" width="15" height="15"><line x1="6.5" y1="4" x2="6.5" y2="16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><line x1="13.5" y1="4" x2="13.5" y2="16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

async function loadInitialArchData() {
  if (window.__T3CODE_ARCH_DATA__) {
    return window.__T3CODE_ARCH_DATA__;
  }
  try {
    const apiRes = await fetch('/api/arch');
    if (apiRes.ok) {
      return await apiRes.json();
    }
  } catch (_) {}
  const response = await fetch('./data/t3code-arch.json');
  return await response.json();
}

async function initApp() {
  let archData = await loadInitialArchData();
  let layout = computeCityLayout(archData);

  const canvas = document.getElementById('blueprint-canvas');
  const container = document.getElementById('canvas-container');
  const renderer = new BlueprintRenderer(canvas, layout);

  // Precomputed link degree and neighbor maps per building / district
  const linkCounts = new Map();
  const depNeighbors = new Map();
  let buildingMap = new Map();

  // Application State
  let commits = archData.commits || [];
  let currentCommitIdx = Math.max(0, commits.length - 1);
  let isPlaying = false;
  let livePlaying = true;
  let autoOrbit = false;
  let washMode = true;
  let showLinks = true;
  let activeCategory = null;
  let hoveredBuilding = null;
  let selectedBuilding = null;
  let pulsePhase = 0;
  let needsRender = true;
  let lastFrameTime = performance.now();
  let playAccumulator = 0;

  // DOM References
  const compassReset = document.getElementById('compass-reset');
  const compassArrow = document.getElementById('compass-arrow');
  const btnPlayTop = document.getElementById('btn-play-top');
  const btnPlayTimeline = document.getElementById('btn-play-timeline');
  const btnExportA1 = document.getElementById('btn-export-a1');
  const exportMenu = document.getElementById('export-menu');
  const btnExportSvg = document.getElementById('btn-export-svg');
  const btnExportPng = document.getElementById('btn-export-png');
  const btnPalette = document.getElementById('btn-palette');
  const btnLinks = document.getElementById('btn-links');
  const btnFit = document.getElementById('btn-fit');
  const btnResetView = document.getElementById('btn-reset-view');
  const timelineSlider = document.getElementById('timeline-slider');
  const btnLive = document.getElementById('btn-live');
  const commitCountEl = document.getElementById('commit-count');
  const commitDateEl = document.getElementById('commit-date');
  const commitShaEl = document.getElementById('commit-sha');
  const commitMsgEl = document.getElementById('commit-msg');
  const inspector = document.getElementById('inspector');
  const inspCat = document.getElementById('insp-cat');
  const inspDistrict = document.getElementById('insp-district');
  const inspName = document.getElementById('insp-name');
  const inspSloc = document.getElementById('insp-sloc');
  const inspFloors = document.getElementById('insp-floors');
  const inspViaducts = document.getElementById('insp-viaducts');
  const inspLang = document.getElementById('insp-lang');
  const inspDeps = document.getElementById('insp-deps');
  const legendButtons = Array.from(document.querySelectorAll('#category-legend .legend-item'));

  // Search & Scan DOM References
  const moduleSearch = document.getElementById('module-search');
  const searchResults = document.getElementById('search-results');
  const btnScan = document.getElementById('btn-scan');
  const scanPopover = document.getElementById('scan-popover');
  const scanPathInput = document.getElementById('scan-path-input');
  const btnScanRun = document.getElementById('btn-scan-run');
  const fileLoadJson = document.getElementById('file-load-json');
  const scanStatus = document.getElementById('scan-status');

  function rebuildGraphLookups() {
    linkCounts.clear();
    depNeighbors.clear();
    buildingMap.clear();

    for (const b of layout.buildings || []) {
      buildingMap.set(b.id, b);
    }

    const addNeighbor = (a, b) => {
      if (!a || !b || a === b) return;
      if (!depNeighbors.has(a)) depNeighbors.set(a, new Set());
      if (!depNeighbors.has(b)) depNeighbors.set(b, new Set());
      depNeighbors.get(a).add(b);
      depNeighbors.get(b).add(a);
    };

    for (const link of layout.links || []) {
      const from = link.from || link.fromId;
      const to = link.to || link.toId;
      if (from) linkCounts.set(from, (linkCounts.get(from) || 0) + 1);
      if (to) linkCounts.set(to, (linkCounts.get(to) || 0) + 1);
      addNeighbor(from, to);
    }
    for (const rawLink of archData.links || []) {
      const from = rawLink.from || rawLink.fromId;
      const to = rawLink.to || rawLink.toId;
      if (from) linkCounts.set(from, (linkCounts.get(from) || 0) + 1);
      if (to) linkCounts.set(to, (linkCounts.get(to) || 0) + 1);
      addNeighbor(from, to);
    }
  }

  function syncCompass() {
    if (!compassArrow) return;
    const cam = renderer.getCamera();
    const deg = (cam.yaw * 180) / Math.PI - 90;
    compassArrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
  }

  function syncTimelineUI() {
    if (!commits.length) {
      if (timelineSlider) {
        timelineSlider.min = '0';
        timelineSlider.max = '0';
        timelineSlider.value = '0';
      }
      if (commitCountEl) commitCountEl.textContent = 'STATIC SNAPSHOT';
      if (commitDateEl) commitDateEl.textContent = archData.meta?.date || '';
      if (commitShaEl) commitShaEl.textContent = 'HEAD';
      if (commitMsgEl) commitMsgEl.textContent = archData.meta?.title || 'Static architectural snapshot';
      if (btnLive) btnLive.classList.toggle('active', livePlaying);
      renderer.setState({
        timelineRatio: 1.0,
        activeDistrict: null,
        livePlaying: livePlaying,
      });
      needsRender = true;
      return;
    }

    const c = commits[currentCommitIdx] || commits[commits.length - 1];
    const isAtHead = currentCommitIdx === commits.length - 1;
    const ratio = (currentCommitIdx + 1) / commits.length;

    if (timelineSlider) {
      timelineSlider.value = String(currentCommitIdx);
    }

    const totalHistorical = archData.meta?.totalCommitsApprox || commits.length;
    if (commitCountEl) {
      if (isAtHead) {
        commitCountEl.textContent = `${totalHistorical.toLocaleString()} commits`;
      } else {
        const scaledCount = Math.max(1, Math.round(ratio * totalHistorical));
        commitCountEl.textContent = `${scaledCount.toLocaleString()} / ${totalHistorical.toLocaleString()}`;
      }
    }
    if (commitDateEl) commitDateEl.textContent = c.date || '';
    if (commitShaEl) commitShaEl.textContent = c.sha || '';
    if (commitMsgEl) commitMsgEl.textContent = c.message || '';

    if (btnLive) {
      btnLive.classList.toggle('active', isAtHead && livePlaying);
    }

    renderer.setState({
      timelineRatio: ratio,
      activeDistrict: isPlaying || !isAtHead ? c.district : null,
      livePlaying: livePlaying || isPlaying,
    });
    needsRender = true;
  }

  function setPlayState(playing) {
    isPlaying = playing;
    if (isPlaying && currentCommitIdx >= commits.length - 1) {
      currentCommitIdx = 0;
    }
    const icon = isPlaying ? PAUSE_ICON : PLAY_ICON;
    if (btnPlayTop) {
      btnPlayTop.innerHTML = icon;
      btnPlayTop.classList.toggle('active', isPlaying);
    }
    if (btnPlayTimeline) {
      btnPlayTimeline.innerHTML = icon;
      btnPlayTimeline.classList.toggle('active', isPlaying);
    }
    syncTimelineUI();
  }

  function applyArchData(newData) {
    if (!newData || typeof newData !== 'object') return;
    archData = newData;
    layout = computeCityLayout(archData);
    rebuildGraphLookups();

    const meta = archData.meta || {};
    const projectName = (meta.project || meta.name || 'T3 CODE').toUpperCase();
    const dwgId = (meta.drawingCode || meta.dwgCode || 'DWG A1-01').toUpperCase();

    document.title = `${projectName} · Architectural Plan`;
    const planTitleEl = document.getElementById('plan-title');
    if (planTitleEl) {
      planTitleEl.textContent = `${projectName} · ARCHITECTURAL PLAN`;
    }
    const dwgCodeEl = document.getElementById('dwg-code');
    if (dwgCodeEl) {
      dwgCodeEl.textContent = `${dwgId} · AXONOMETRIC`;
    }

    populateStats(archData, layout);

    commits = archData.commits || [];
    currentCommitIdx = Math.max(0, commits.length - 1);
    if (isPlaying) {
      setPlayState(false);
    }
    if (timelineSlider) {
      timelineSlider.min = '0';
      timelineSlider.max = String(Math.max(0, commits.length - 1));
      timelineSlider.value = String(currentCommitIdx);
    }

    hoveredBuilding = null;
    selectedBuilding = null;
    if (inspector) inspector.classList.add('hidden');

    if (typeof renderer.setLayout === 'function') {
      renderer.setLayout(layout);
    } else {
      renderer.layout = layout;
    }
    renderer.setState({ hoveredId: null, selectedId: null });
    renderer.resize();
    renderer.fitToView();
    syncCompass();
    syncTimelineUI();
    needsRender = true;
  }

  function resolveBuildingLang(b) {
    if (typeof b.tsxFiles === 'number' && typeof b.tsFiles === 'number') {
      if (b.tsxFiles > b.tsFiles) return 'TSX';
      if (b.tsFiles > 0) return 'TS';
    }
    const label = (b.name || b.label || b.id || '').toLowerCase();
    if (label.endsWith('.tsx')) return 'TSX';
    if (label.endsWith('.sql')) return 'SQL';
    if (label.endsWith('.json')) return 'JSON';
    if (label.endsWith('.css')) return 'CSS';
    if (b.category === 'DAT') return 'SQL';
    if (b.category === 'CFG') return 'JSON';
    if (b.category === 'UI') return 'TSX';
    return 'TS';
  }

  function selectBuildingAndInspect(b) {
    if (!b) return;
    selectedBuilding = b;
    renderer.setState({ selectedId: b.id, hoveredId: b.id });
    if (container) {
      const rect = container.getBoundingClientRect();
      updateInspector(b, rect.right - 260, rect.top + 80);
    } else {
      updateInspector(b);
    }
    needsRender = true;
  }

  function updateInspector(targetBuilding, clientX, clientY) {
    const active = targetBuilding || selectedBuilding;
    if (!active || !inspector) {
      if (inspector) inspector.classList.add('hidden');
      return;
    }

    const activeDistId = active.district || active.districtId;

    inspector.classList.remove('hidden');
    if (inspCat) {
      inspCat.textContent = active.category || 'SYS';
      inspCat.className = `insp-badge cat-${(active.category || 'sys').toLowerCase()}`;
    }
    if (inspDistrict) {
      inspDistrict.textContent = (active.districtLabel || active.district || active.districtId || '').toUpperCase();
    }
    if (inspName) {
      inspName.textContent = active.name || active.label || active.id;
    }
    if (inspSloc) {
      inspSloc.textContent = (active.sloc || 0).toLocaleString();
    }
    if (inspFloors) {
      inspFloors.textContent = `F${active.floors || 1}`;
    }
    if (inspViaducts) {
      const deg =
        linkCounts.get(active.id) ||
        linkCounts.get(activeDistId) ||
        Math.max(1, Math.round((active.files || 1) / 2));
      inspViaducts.textContent = String(deg);
    }
    if (inspLang) {
      inspLang.textContent = resolveBuildingLang(active);
    }

    if (inspDeps) {
      inspDeps.innerHTML = '';
      const neighborIds = new Set([
        ...(depNeighbors.get(active.id) || []),
        ...(depNeighbors.get(activeDistId) || []),
      ]);
      neighborIds.delete(active.id);

      const resolvedNeighbors = [];
      for (const nId of neighborIds) {
        let nb = buildingMap.get(nId);
        if (!nb) {
          nb = (layout.buildings || []).find(
            (cand) => (cand.district === nId || cand.districtId === nId) && cand.id !== active.id
          );
        }
        if (nb && !resolvedNeighbors.some((r) => r.id === nb.id)) {
          resolvedNeighbors.push(nb);
        }
        if (resolvedNeighbors.length >= 6) break;
      }

      if (resolvedNeighbors.length > 0) {
        inspDeps.classList.remove('hidden');
        for (const nb of resolvedNeighbors) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'dep-chip';
          chip.textContent = nb.name || nb.label || nb.id;
          chip.addEventListener('click', (e) => {
            e.stopPropagation();
            selectBuildingAndInspect(nb);
          });
          inspDeps.appendChild(chip);
        }
      } else {
        inspDeps.classList.add('hidden');
      }
    }

    if (typeof clientX === 'number' && typeof clientY === 'number' && container) {
      const rect = container.getBoundingClientRect();
      const cardW = inspector.offsetWidth || 230;
      const cardH = inspector.offsetHeight || 128;
      let left = clientX - rect.left + 18;
      let top = clientY - rect.top + 18;

      if (left + cardW > rect.width - 16) {
        left = clientX - rect.left - cardW - 16;
      }
      if (top + cardH > rect.height - 76) {
        top = clientY - rect.top - cardH - 16;
      }
      left = Math.max(14, left);
      top = Math.max(14, top);

      inspector.style.left = `${left}px`;
      inspector.style.top = `${top}px`;
      inspector.style.right = 'auto';
      inspector.style.bottom = 'auto';
    }
  }

  // Apply initial architectural dataset
  applyArchData(archData);

  // Prefill scan target directory from server status if available
  fetch('/api/status')
    .then((res) => (res.ok ? res.json() : null))
    .then((status) => {
      if (status && status.targetDir && scanPathInput && !scanPathInput.value) {
        scanPathInput.value = status.targetDir;
      }
    })
    .catch(() => {});

  // Module Search Logic
  function renderSearchResults(query) {
    if (!searchResults) return;
    const q = (query || '').trim().toLowerCase();
    if (!q) {
      searchResults.innerHTML = '';
      searchResults.classList.add('hidden');
      return;
    }

    const matches = (layout.buildings || [])
      .filter((b) => {
        const id = (b.id || '').toLowerCase();
        const name = (b.name || '').toLowerCase();
        const label = (b.label || '').toLowerCase();
        const dist = (b.district || b.districtId || '').toLowerCase();
        const distLabel = (b.districtLabel || '').toLowerCase();
        return id.includes(q) || name.includes(q) || label.includes(q) || dist.includes(q) || distLabel.includes(q);
      })
      .slice(0, 8);

    if (!matches.length) {
      searchResults.innerHTML = `<div class="search-empty">No matching modules</div>`;
      searchResults.classList.remove('hidden');
      return;
    }

    searchResults.innerHTML = '';
    for (const b of matches) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'search-result-item';
      const distName = (b.districtLabel || b.district || b.districtId || 'SYS').toUpperCase();
      const displayName = b.name || b.label || b.id;
      item.innerHTML = `<span class="sr-name">${displayName}</span><span class="sr-meta">${distName} · ${(b.sloc || 0).toLocaleString()} SLOC</span>`;
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        searchResults.classList.add('hidden');
        if (moduleSearch) moduleSearch.value = displayName;
        selectBuildingAndInspect(b);
      });
      searchResults.appendChild(item);
    }
    searchResults.classList.remove('hidden');
  }

  if (moduleSearch) {
    moduleSearch.addEventListener('input', (e) => {
      renderSearchResults(e.target.value);
    });
    moduleSearch.addEventListener('focus', (e) => {
      if (e.target.value.trim()) {
        renderSearchResults(e.target.value);
      }
    });
    moduleSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (searchResults) searchResults.classList.add('hidden');
        moduleSearch.blur();
      } else if (e.key === 'Enter') {
        const firstBtn = searchResults?.querySelector('.search-result-item');
        if (firstBtn) firstBtn.click();
      }
    });
  }

  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    const isInput = tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable;
    if (isInput) return;

    if (e.key === '/' && moduleSearch) {
      e.preventDefault();
      moduleSearch.focus();
      moduleSearch.select();
    } else if (e.key === 'q' || e.key === 'Q') {
      const cam = renderer.getCamera();
      renderer.setCamera({ yaw: cam.yaw + 0.12 });
      syncCompass();
      needsRender = true;
    } else if (e.key === 'e' || e.key === 'E') {
      const cam = renderer.getCamera();
      renderer.setCamera({ yaw: cam.yaw - 0.12 });
      syncCompass();
      needsRender = true;
    } else if (e.key === 'w' || e.key === 'W') {
      if (btnPalette) btnPalette.click();
    } else if (e.key === 'v' || e.key === 'V') {
      if (btnLinks) btnLinks.click();
    } else if (e.key === 'r' || e.key === 'R') {
      resetAndFitView();
    } else if (e.key === ' ') {
      e.preventDefault();
      setPlayState(!isPlaying);
    }
  });

  // Scan / Open Popover & File Loading Logic
  function setScanMessage(msg, isError = false) {
    if (scanStatus) {
      scanStatus.textContent = msg;
      scanStatus.classList.toggle('error', isError);
    } else if (btnScanRun) {
      btnScanRun.textContent = msg;
    }
  }

  if (btnScan && scanPopover) {
    btnScan.addEventListener('click', (e) => {
      e.stopPropagation();
      scanPopover.classList.toggle('hidden');
      if (!scanPopover.classList.contains('hidden') && scanPathInput) {
        scanPathInput.focus();
      }
    });
  }

  async function runRepoScan() {
    if (!scanPathInput) return;
    const targetPath = scanPathInput.value.trim();
    const origBtnText = btnScanRun ? btnScanRun.textContent : 'SCAN';
    if (btnScanRun) btnScanRun.disabled = true;
    setScanMessage('Scanning repository...');

    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetPath }),
      });

      if (res.status === 404 || res.status === 405) {
        setScanMessage('Static mode: use Load JSON or run archplan serve', true);
        return;
      }

      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        setScanMessage(payload?.error || `Scan failed (${res.status})`, true);
        return;
      }

      const newArch = payload?.archData || payload?.data || payload;
      applyArchData(newArch);
      setScanMessage('Scan complete');
      if (scanPopover) scanPopover.classList.add('hidden');
    } catch (_) {
      setScanMessage('Static mode: use Load JSON or run archplan serve', true);
    } finally {
      if (btnScanRun) {
        btnScanRun.disabled = false;
        if (scanStatus) btnScanRun.textContent = origBtnText;
      }
    }
  }

  if (btnScanRun) {
    btnScanRun.addEventListener('click', () => runRepoScan());
  }
  if (scanPathInput) {
    scanPathInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runRepoScan();
      }
    });
  }

  async function handleJsonFile(file) {
    if (!file) return;
    try {
      const text =
        typeof file.text === 'function'
          ? await file.text()
          : await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = () => reject(reader.error);
              reader.readAsText(file);
            });
      const parsed = JSON.parse(text);
      applyArchData(parsed);
      if (scanPopover) scanPopover.classList.add('hidden');
      setScanMessage(`Loaded ${file.name}`);
    } catch (err) {
      setScanMessage(`Invalid JSON file: ${err.message || 'parse error'}`, true);
    }
  }

  if (fileLoadJson) {
    fileLoadJson.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) handleJsonFile(file);
      e.target.value = '';
    });
  }

  if (container) {
    container.addEventListener('dragover', (e) => {
      e.preventDefault();
      container.classList.add('drag-over');
    });
    container.addEventListener('dragleave', () => {
      container.classList.remove('drag-over');
    });
    container.addEventListener('drop', (e) => {
      e.preventDefault();
      container.classList.remove('drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (file && file.name.toLowerCase().endsWith('.json')) {
        handleJsonFile(file);
      }
    });
  }

  // Pointer & Camera Controls on Canvas
  let isDragging = false;
  let dragMode = 'orbit'; // 'orbit' | 'pan'
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let pointerMovedDist = 0;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    isDragging = true;
    pointerMovedDist = 0;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;

    if (e.button === 2 || e.button === 1 || e.shiftKey) {
      dragMode = 'pan';
    } else {
      dragMode = 'orbit';
    }

    // Close popovers if open
    if (exportMenu && !exportMenu.classList.contains('hidden')) {
      exportMenu.classList.add('hidden');
    }
    if (scanPopover && !scanPopover.classList.contains('hidden')) {
      scanPopover.classList.add('hidden');
    }
    if (searchResults && !searchResults.classList.contains('hidden')) {
      searchResults.classList.add('hidden');
    }

    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (isDragging) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      pointerMovedDist = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);

      const cam = renderer.getCamera();
      if (dragMode === 'pan') {
        renderer.setCamera({
          panX: cam.panX + dx,
          panY: cam.panY + dy,
        });
      } else {
        // Manual orbit pauses autoOrbit if user drags noticeably
        if (pointerMovedDist > 5 && autoOrbit) {
          autoOrbit = false;
          if (btnResetView) btnResetView.classList.remove('active');
        }
        renderer.setCamera({
          yaw: cam.yaw - dx * 0.0065,
          pitch: Math.max(0.25, Math.min(1.22, cam.pitch - dy * 0.0055)),
        });
        syncCompass();
      }
      needsRender = true;
      return;
    }

    // Hover Hit-Test
    const hit = renderer.hitTest(e.clientX, e.clientY);
    const prevId = hoveredBuilding ? hoveredBuilding.id : null;
    const nextId = hit ? hit.id : null;

    if (prevId !== nextId) {
      hoveredBuilding = hit;
      renderer.setState({ hoveredId: nextId });
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      needsRender = true;
    }

    if (hit) {
      updateInspector(hit, e.clientX, e.clientY);
    } else if (selectedBuilding) {
      updateInspector(selectedBuilding);
    } else if (inspector) {
      inspector.classList.add('hidden');
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!isDragging) return;
    isDragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (_) {}

    if (pointerMovedDist < 4 && e.button === 0) {
      const hit = renderer.hitTest(e.clientX, e.clientY);
      if (hit && (!selectedBuilding || selectedBuilding.id !== hit.id)) {
        selectedBuilding = hit;
        renderer.setState({ selectedId: hit.id });
        updateInspector(hit, e.clientX, e.clientY);
      } else {
        selectedBuilding = null;
        renderer.setState({ selectedId: null });
        if (!hoveredBuilding && inspector) {
          inspector.classList.add('hidden');
        }
      }
      needsRender = true;
    }
  });

  canvas.addEventListener('pointerleave', () => {
    if (!isDragging && hoveredBuilding) {
      hoveredBuilding = null;
      renderer.setState({ hoveredId: null });
      if (!selectedBuilding && inspector) {
        inspector.classList.add('hidden');
      }
      needsRender = true;
    }
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const cam = renderer.getCamera();
      const rect = canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width * 0.5;
      const cy = e.clientY - rect.top - rect.height * 0.52;

      const zoomFactor = Math.exp(-e.deltaY * 0.0012);
      const nextZoom = Math.max(0.38, Math.min(3.4, cam.zoom * zoomFactor));
      const actualRatio = nextZoom / cam.zoom;

      renderer.setCamera({
        zoom: nextZoom,
        panX: cx - (cx - cam.panX) * actualRatio,
        panY: cy - (cy - cam.panY) * actualRatio,
      });
      needsRender = true;
    },
    { passive: false }
  );

  // Category Filter Legend
  legendButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = btn.getAttribute('data-cat');
      if (activeCategory === cat) {
        activeCategory = null;
      } else {
        activeCategory = cat;
      }

      legendButtons.forEach((b) => {
        const bCat = b.getAttribute('data-cat');
        b.classList.toggle('active', activeCategory === bCat);
        b.classList.toggle('dimmed', activeCategory !== null && activeCategory !== bCat);
      });

      renderer.setState({ activeCategory });
      needsRender = true;
    });
  });

  // Compass & Fit Controls
  function resetAndFitView() {
    autoOrbit = false;
    if (btnResetView) btnResetView.classList.remove('active');
    renderer.fitToView();
    syncCompass();
    needsRender = true;
  }

  if (compassReset) compassReset.addEventListener('click', resetAndFitView);
  if (btnFit) btnFit.addEventListener('click', resetAndFitView);

  // Toolbar & Timeline Controls
  if (btnPlayTop) {
    btnPlayTop.addEventListener('click', () => setPlayState(!isPlaying));
  }
  if (btnPlayTimeline) {
    btnPlayTimeline.addEventListener('click', () => setPlayState(!isPlaying));
  }

  if (timelineSlider) {
    timelineSlider.addEventListener('input', () => {
      if (isPlaying) {
        setPlayState(false);
      }
      currentCommitIdx = Number(timelineSlider.value);
      livePlaying = currentCommitIdx >= commits.length - 1;
      syncTimelineUI();
    });
  }

  if (btnLive) {
    btnLive.addEventListener('click', () => {
      currentCommitIdx = Math.max(0, commits.length - 1);
      livePlaying = true;
      setPlayState(false);
      syncTimelineUI();
    });
  }

  if (btnPalette) {
    btnPalette.classList.toggle('active', !washMode);
    btnPalette.addEventListener('click', () => {
      washMode = !washMode;
      btnPalette.classList.toggle('active', !washMode);
      renderer.setState({ washMode });
      needsRender = true;
    });
  }

  if (btnLinks) {
    btnLinks.addEventListener('click', () => {
      showLinks = !showLinks;
      btnLinks.classList.toggle('active', showLinks);
      renderer.setState({ showLinks });
      needsRender = true;
    });
  }

  if (btnResetView) {
    btnResetView.addEventListener('click', () => {
      autoOrbit = !autoOrbit;
      btnResetView.classList.toggle('active', autoOrbit);
      needsRender = true;
    });
  }

  // Export A1 Popover & Handlers
  if (btnExportA1 && exportMenu) {
    btnExportA1.addEventListener('click', (e) => {
      e.stopPropagation();
      exportMenu.classList.toggle('hidden');
    });
  }

  document.addEventListener('click', (e) => {
    if (exportMenu && !exportMenu.classList.contains('hidden')) {
      if (!exportMenu.contains(e.target) && e.target !== btnExportA1) {
        exportMenu.classList.add('hidden');
      }
    }
    if (scanPopover && !scanPopover.classList.contains('hidden')) {
      if (!scanPopover.contains(e.target) && e.target !== btnScan) {
        scanPopover.classList.add('hidden');
      }
    }
    if (searchResults && !searchResults.classList.contains('hidden')) {
      if (!searchResults.contains(e.target) && e.target !== moduleSearch) {
        searchResults.classList.add('hidden');
      }
    }
  });

  if (btnExportSvg) {
    btnExportSvg.addEventListener('click', () => {
      if (exportMenu) exportMenu.classList.add('hidden');
      exportA1Sheet({
        format: 'svg',
        renderer,
        archData,
        commitInfo: commits[currentCommitIdx] || commits[commits.length - 1] || null,
      });
    });
  }

  if (btnExportPng) {
    btnExportPng.addEventListener('click', () => {
      if (exportMenu) exportMenu.classList.add('hidden');
      exportA1Sheet({
        format: 'png',
        renderer,
        archData,
        commitInfo: commits[currentCommitIdx] || commits[commits.length - 1] || null,
      });
    });
  }

  // Window Resize
  window.addEventListener('resize', () => {
    renderer.resize();
    renderer.fitToView();
    syncCompass();
    needsRender = true;
  });

  // Animation Loop
  let lastPulseRender = 0;
  function animate(now) {
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    pulsePhase += dt * 2.6;

    if (autoOrbit && !hoveredBuilding && !selectedBuilding) {
      const cam = renderer.getCamera();
      renderer.setCamera({ yaw: cam.yaw + dt * 0.14 });
      syncCompass();
      needsRender = true;
    }

    if (isPlaying && commits.length > 0) {
      playAccumulator += dt;
      if (playAccumulator >= 0.35) {
        playAccumulator = 0;
        if (currentCommitIdx >= commits.length - 1) {
          setPlayState(false);
        } else {
          currentCommitIdx++;
          syncTimelineUI();
        }
      }
    }

    renderer.setState({ pulsePhase });
    const pulseTick = (livePlaying || isPlaying || hoveredBuilding || selectedBuilding) && (now - lastPulseRender >= 90);
    if (needsRender || autoOrbit || pulseTick) {
      renderer.render();
      needsRender = false;
      lastPulseRender = now;
    }

    requestAnimationFrame(animate);
  }

  requestAnimationFrame(animate);
}

/**
 * Populate top/bottom architectural telemetry and summary counters
 */
function populateStats(archData, layout) {
  const districts = (layout.districts || []).length;
  const buildings = (layout.buildings || []).length;
  const links = layout.links || [];
  const viaducts = links.filter((l) => l.kind === 'viaduct').length;
  const conduits = links.filter((l) => l.kind === 'conduit').length;
  const totalSloc =
    archData.meta?.totalSloc ??
    (layout.buildings || []).reduce((acc, b) => acc + (b.sloc || b.loc || 0), 0);

  const statSummary = document.getElementById('stat-summary');
  if (statSummary) {
    statSummary.textContent = `${districts} DISTRICTS · ${buildings} BUILDINGS · ${viaducts} VIADUCTS · ${conduits} CONDUITS`;
  }

  const projectCode = document.getElementById('project-code');
  if (projectCode) {
    projectCode.textContent = archData.meta?.projectNumber || archData.meta?.code || 'PROJECT #7401';
  }

  const setElText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };

  setElText('sum-dist', districts);
  setElText('sum-bldg', buildings);
  setElText('sum-viad', viaducts);
  setElText('sum-cond', conduits);
  setElText('sum-sloc', totalSloc >= 1000 ? (totalSloc / 1000).toFixed(1) + 'K' : String(totalSloc));

  const footerMetrics = document.getElementById('footer-metrics');
  if (footerMetrics) {
    const classes = ['m-sys', 'm-ui', 'm-cfg', 'm-dat'];
    const items = [
      { label: 'DISTRICTS', val: districts.toLocaleString(), cls: 'm-sys' },
      { label: 'BUILDINGS', val: buildings.toLocaleString(), cls: 'm-ui' },
      { label: 'VIADUCTS', val: viaducts.toLocaleString(), cls: 'm-cfg' },
      { label: 'CONDUITS', val: conduits.toLocaleString(), cls: 'm-dat' },
    ];

    const rawLangs = archData.meta?.languages;
    const topLangs = Array.isArray(rawLangs)
      ? rawLangs
          .map((item) => [item?.name || item?.lang || 'LANG', Number(item?.count ?? item?.sloc ?? 0)])
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
      : Object.entries(rawLangs || {})
          .map(([k, v]) => [k, Number(v || 0)])
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4);

    for (let i = 0; i < 4; i++) {
      if (topLangs[i]) {
        const [lang, count] = topLangs[i];
        items.push({
          label: lang.toUpperCase(),
          val: Number(count || 0).toLocaleString(),
          cls: classes[i % classes.length],
        });
      } else {
        items.push({
          label: 'SLOC',
          val: totalSloc.toLocaleString(),
          cls: classes[i % classes.length],
        });
      }
    }

    footerMetrics.innerHTML = items
      .map(
        (m) =>
          `<div class="metric-item"><span class="m-box ${m.cls}"></span><span>${m.label} ${m.val}</span></div>`
      )
      .join('');
  }
}

initApp();