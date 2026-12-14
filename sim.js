/* Vallam Kali live race simulation (from your HTML file). Exposes window.VK for the 3D game. */
(function() {
  var status = 'idle';
  var musicOn = true;
  var elapsedMs = 0;
  var finishCount = 0;
  var rafId = null;
  var lastTs = null;

  var boatsData = [
    { id: 1, name: 'Karichal Chundan', team: 'Pallathuruthy Boat Club', lane: 1, color: '#047857', baseSpeed: 5.45, spm: 62, coord: 95, variation: 4 },
    { id: 2, name: 'Nadubhagom Chundan', team: 'Kumarakom Town Club', lane: 2, color: '#1d4ed8', baseSpeed: 5.38, spm: 60, coord: 92, variation: 5 },
    { id: 3, name: 'Payippad Chundan', team: 'United Club Kainakary', lane: 3, color: '#b48a1e', baseSpeed: 5.30, spm: 59, coord: 89, variation: 6 },
    { id: 4, name: 'Champakulam Chundan', team: 'Niranam Boat Club', lane: 4, color: '#0f766e', baseSpeed: 5.22, spm: 58, coord: 86, variation: 7 }
  ];

  var states = [];
  var laneEls = [];

  function el(id) { return document.getElementById(id); }

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var bgmEl = el('vk-bgm');
  if (bgmEl) {
    bgmEl.volume = 1.0;
    bgmEl.addEventListener('error', function() {
      el('vk-audio-alert').classList.add('show');
    });
  }

  var picker = el('vk-audio-picker');
  if (picker && bgmEl) {
    picker.addEventListener('change', function(e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      bgmEl.src = URL.createObjectURL(file);
      bgmEl.load();
      el('vk-audio-alert').classList.remove('show');
      if (status === 'running' && musicOn) {
        bgmEl.play().catch(function() {});
      }
    });
  }

  function syncAudio(resetToStart) {
    if (!bgmEl) return;
    if (resetToStart) {
      bgmEl.currentTime = 0;
    }
    if (status === 'running' && musicOn) {
      bgmEl.volume = 1.0;
      bgmEl.play().catch(function() {
        el('vk-audio-alert').classList.add('show');
      });
    } else {
      bgmEl.pause();
      if (status === 'idle') bgmEl.currentTime = 0;
    }
  }

  function formatTime(ms) {
    if (!ms || ms <= 0) return '00:00.00';
    var totalSec = ms / 1000;
    var m = Math.floor(totalSec / 60);
    var s = Math.floor(totalSec % 60);
    var cs = Math.floor((ms % 1000) / 10);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
  }

  function initStates() {
    states = boatsData.map(function(b) {
      return {
        id: b.id, name: b.name, team: b.team, lane: b.lane, color: b.color,
        dist: 0, pct: 0, curSpeed: 0, curSpm: b.spm, finishMs: null, pos: null
      };
    });
  }

  function buildLanes() {
    var container = el('vk-lanes-container');
    container.innerHTML = '';
    laneEls = [];
    states.forEach(function(st) {
      var laneDiv = document.createElement('div');
      laneDiv.className = 'vk-lane';

      var oarsSvg = [28, 44, 60, 76, 92, 108].map(function(ox) {
        return '<circle cx="' + ox + '" cy="19" r="2" fill="#ffffff"/>' +
          '<line class="vk-oar" x1="' + ox + '" y1="20" x2="' + (ox - 4) + '" y2="34" stroke="#f8fafc" stroke-width="1.6" stroke-linecap="round"/>';
      }).join('');

      laneDiv.innerHTML =
        '<div class="vk-lane-info">' +
          '<div><span class="vk-lane-tag">L' + st.lane + '</span> <span class="vk-lane-tag" style="color:#6ee7b7;" data-pos></span></div>' +
          '<p class="vk-boat-name">' + esc(st.name) + '</p>' +
          '<p class="vk-team-name">' + esc(st.team) + '</p>' +
        '</div>' +
        '<div class="vk-water">' +
          '<div class="vk-guide"><span></span><span></span><span></span><span></span><span class="vk-finish-line"></span></div>' +
          '<div class="vk-boat-wrap" data-boat>' +
            '<svg viewBox="0 0 150 38" style="width:100%;height:36px;overflow:visible;">' +
              '<path d="M 10 26 Q 4 12 4 4 L 9 6 Q 10 18 18 24 Z" fill="#d4af37" stroke="#0f172a" stroke-width="1"/>' +
              '<path d="M 12 25 Q 75 31 140 24 L 146 21 Q 75 24 14 21 Z" fill="' + st.color + '" stroke="#ffffff" stroke-width="0.9"/>' +
              '<circle cx="141" cy="19" r="2" fill="#eab308"/>' +
              oarsSvg +
            '</svg>' +
          '</div>' +
        '</div>' +
        '<div class="vk-telemetry">' +
          '<p class="vk-pct" data-pct>0.0%</p>' +
          '<p class="vk-spd" data-spd>0.00 m/s</p>' +
          '<p class="vk-spm" data-spm>' + st.curSpm + ' SPM</p>' +
        '</div>';

      container.appendChild(laneDiv);
      laneEls.push({
        boatWrap: laneDiv.querySelector('[data-boat]'),
        posEl: laneDiv.querySelector('[data-pos]'),
        pctEl: laneDiv.querySelector('[data-pct]'),
        spdEl: laneDiv.querySelector('[data-spd]'),
        spmEl: laneDiv.querySelector('[data-spm]')
      });
    });
  }

  function renderConfigs() {
    var grid = el('vk-config-grid');
    grid.innerHTML = '';
    boatsData.forEach(function(b) {
      var card = document.createElement('div');
      card.className = 'vk-card';
      card.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;">' +
          '<strong style="font-size:13px;color:#0a192f;">L' + b.lane + ' · ' + esc(b.name) + '</strong>' +
          '<span style="font-size:11px;color:#64748b;">' + esc(b.team) + '</span>' +
        '</div>' +
        '<div class="vk-sliders">' +
          '<label>Base Speed: <span data-v="baseSpeed">' + b.baseSpeed.toFixed(2) + '</span> m/s' +
            '<input type="range" min="4.2" max="6.4" step="0.05" value="' + b.baseSpeed + '" data-k="baseSpeed">' +
          '</label>' +
          '<label>Stroke Rate: <span data-v="spm">' + b.spm + '</span> SPM' +
            '<input type="range" min="46" max="74" step="1" value="' + b.spm + '" data-k="spm">' +
          '</label>' +
          '<label>Coordination: <span data-v="coord">' + b.coord + '</span>%' +
            '<input type="range" min="70" max="100" step="1" value="' + b.coord + '" data-k="coord">' +
          '</label>' +
          '<label>Variation: &plusmn;<span data-v="variation">' + b.variation + '</span>%' +
            '<input type="range" min="1" max="15" step="1" value="' + b.variation + '" data-k="variation">' +
          '</label>' +
        '</div>';

      card.querySelectorAll('input[type="range"]').forEach(function(inp) {
        inp.addEventListener('input', function() {
          var key = inp.getAttribute('data-k');
          var val = Number(inp.value);
          b[key] = val;
          var span = card.querySelector('[data-v="' + key + '"]');
          if (span) span.textContent = key === 'baseSpeed' ? val.toFixed(2) : String(val);
        });
      });
      grid.appendChild(card);
    });
  }

  function updateUI() {
    el('vk-clock').textContent = formatTime(elapsedMs);
    el('vk-distance').disabled = (status === 'running' || status === 'paused');

    var sorted = states.slice().sort(function(a, b) {
      if (a.pos !== null && b.pos !== null) return a.pos - b.pos;
      if (a.pos !== null) return -1;
      if (b.pos !== null) return 1;
      return b.dist - a.dist;
    });

    el('vk-leader').textContent = status === 'idle' ? 'Ready at Start' : sorted[0].name;

    states.forEach(function(st, i) {
      var ref = laneEls[i];
      if (!ref) return;
      var ratio = Math.max(0, Math.min(1, st.pct / 100));
      ref.boatWrap.style.left = 'calc((100% - var(--boat-w)) * ' + ratio.toFixed(4) + ')';
      ref.boatWrap.style.setProperty('--vk-oar-dur', Math.max(0.45, 60 / Math.max(35, st.curSpm)).toFixed(2) + 's');
      if (status === 'running' && st.finishMs === null) {
        ref.boatWrap.classList.add('vk-moving');
      } else {
        ref.boatWrap.classList.remove('vk-moving');
      }
      ref.posEl.textContent = st.pos ? '#' + st.pos : '';
      ref.pctEl.textContent = st.pct.toFixed(1) + '%';
      ref.spdEl.textContent = st.finishMs ? formatTime(st.finishMs) : st.curSpeed.toFixed(2) + ' m/s';
      ref.spmEl.textContent = st.curSpm + ' SPM';
    });

    var primaryBtn = el('vk-btn-primary');
    if (status === 'idle') {
      primaryBtn.textContent = 'Start Simulation';
      primaryBtn.className = 'vk-btn vk-btn-start';
    } else if (status === 'running') {
      primaryBtn.textContent = 'Pause';
      primaryBtn.className = 'vk-btn vk-btn-pause';
    } else if (status === 'paused') {
      primaryBtn.textContent = 'Resume';
      primaryBtn.className = 'vk-btn vk-btn-start';
    } else {
      primaryBtn.textContent = 'Restart';
      primaryBtn.className = 'vk-btn vk-btn-start';
    }

    var musicBtn = el('vk-btn-music');
    musicBtn.textContent = musicOn ? 'Music: On' : 'Music: Off';
    musicBtn.className = musicOn ? 'vk-btn vk-btn-music-on' : 'vk-btn vk-btn-ghost';

    var banner = el('vk-winner-banner');
    if (status === 'finished') {
      banner.classList.add('show');
      el('vk-win-name').textContent = 'Winner: ' + sorted[0].name + ' (' + sorted[0].team + ')';
      el('vk-win-time').textContent = formatTime(sorted[0].finishMs);
    } else {
      banner.classList.remove('show');
    }
  }

  function step(now) {
    if (status !== 'running') return;
    if (lastTs === null) lastTs = now;
    var rawDt = Math.min(0.1, (now - lastTs) / 1000);
    lastTs = now;

    var scale = Number(el('vk-speed-scale').value) || 3;
    var raceDist = Number(el('vk-distance').value) || 400;
    var dtSim = rawDt * scale;
    elapsedMs += dtSim * 1000;
    var tSec = elapsedMs / 1000;

    var allDone = true;
    states.forEach(function(st, idx) {
      if (st.finishMs !== null) return;
      allDone = false;
      var cfg = boatsData[idx];
      var strokeFactor = 0.85 + (cfg.spm / 60) * 0.15;
      var coordFactor = 0.78 + (cfg.coord / 100) * 0.24;
      var wave = Math.sin(tSec * (1.2 + idx * 0.37) + idx * 2.1);
      var surge = Math.cos(tSec * (2.6 + idx * 0.23)) * 0.5;
      var amp = (cfg.variation / 100) * cfg.baseSpeed;
      var speed = Math.max(2.8, cfg.baseSpeed * strokeFactor * coordFactor + (wave + surge) * amp * 0.65);

      st.dist = Math.min(raceDist, st.dist + speed * dtSim);
      st.pct = Math.min(100, (st.dist / raceDist) * 100);
      st.curSpeed = speed;
      st.curSpm = Math.round(cfg.spm + wave * 2);

      if (st.dist >= raceDist) {
        finishCount += 1;
        st.pos = finishCount;
        st.finishMs = Math.round(elapsedMs);
      }
    });

    if (allDone || states.every(function(s) { return s.finishMs !== null; })) {
      status = 'finished';
      syncAudio(false);
      updateUI();
      return;
    }

    updateUI();
    rafId = requestAnimationFrame(step);
  }

  el('vk-btn-primary').addEventListener('click', function() {
    if (status === 'idle' || status === 'finished') {
      if (status === 'finished') {
        elapsedMs = 0; finishCount = 0; initStates(); buildLanes();
      }
      status = 'running';
      lastTs = null;
      syncAudio(true);
      rafId = requestAnimationFrame(step);
    } else if (status === 'running') {
      status = 'paused';
      if (rafId) cancelAnimationFrame(rafId);
      lastTs = null;
      syncAudio(false);
    } else if (status === 'paused') {
      status = 'running';
      lastTs = null;
      syncAudio(false);
      rafId = requestAnimationFrame(step);
    }
    updateUI();
  });

  el('vk-btn-restart').addEventListener('click', function() {
    if (rafId) cancelAnimationFrame(rafId);
    status = 'idle';
    elapsedMs = 0;
    finishCount = 0;
    lastTs = null;
    initStates();
    buildLanes();
    syncAudio(true);
    updateUI();
  });

  el('vk-btn-music').addEventListener('click', function() {
    musicOn = !musicOn;
    syncAudio(false);
    updateUI();
  });

  el('vk-btn-toggle-cfg').addEventListener('click', function() {
    var panel = el('vk-config-panel');
    var isHidden = panel.style.display === 'none';
    panel.style.display = isHidden ? 'block' : 'none';
    el('vk-btn-toggle-cfg').textContent = isHidden ? 'Hide Physics' : 'Configure Physics';
  });

  initStates();
  buildLanes();
  renderConfigs();
  updateUI();

  boatsData.forEach(function(b) {
    el('vk-my-boat').add(new Option(b.name, b.id));
  });

  // Shared with the 3D game. Slider changes are live because these are the same objects.
  window.VK = {
    boats: boatsData,
    distance: function() { return Number(el('vk-distance').value) || 400; },
    choice: function() { return Number(el('vk-my-boat').value) || 1; },
    stop: function() { el('vk-btn-restart').click(); }
  };
})();
