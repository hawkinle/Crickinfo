(() => {
  'use strict';

  const {
    formatOvers,
    parseOversInput,
    computeNewBall,
    estimateMaxOvers,
    computeTestProbabilities,
  } = window.CricketModel;

  let userSetMaxOvers = false;

  function computePartnership(timeline, notOutBatters) {
    const cur = timeline[timeline.length - 1];
    let lastWktPt = null;
    for (let i = timeline.length - 1; i >= 0; i--) {
      if (timeline[i].isWicket) {
        lastWktPt = timeline[i];
        break;
      }
    }

    if (cur.wickets === 0) {
      const rr = cur.legalBalls > 0 ? ((cur.runs / cur.legalBalls) * 6).toFixed(2) : '0.00';
      return {
        value: `${cur.runs} (${cur.legalBalls})`,
        sub: `OPENING STAND • RR ${rr}`,
      };
    }

    if (lastWktPt) {
      const dRuns = cur.runs - lastWktPt.runs;
      const dBalls = cur.legalBalls - lastWktPt.legalBalls;
      const rr = dBalls > 0 ? ((dRuns / dBalls) * 6).toFixed(2) : '0.00';
      return {
        value: `${dRuns} (${dBalls})`,
        sub: `SINCE LAST WKT • RR ${rr}`,
      };
    }

    if (Array.isArray(notOutBatters) && notOutBatters.length > 0) {
      const sumR = notOutBatters.reduce((acc, b) => acc + (Number(b.r) || 0), 0);
      const summary = notOutBatters
        .map((b) => {
          const parts = String(b.name || '').trim().split(/\s+/);
          return `${parts[parts.length - 1] || b.name} ${Number(b.r) || 0}*`;
        })
        .join(' & ');
      return {
        value: `${sumR}*`,
        sub: `CREASE COMBINED (${summary})`,
      };
    }

    return {
      value: '—',
      sub: 'AWAITING WICKET OR DATA',
    };
  }

  function computeLast10Overs(timeline) {
    const cur = timeline[timeline.length - 1];
    const cutoff = Math.max(0, cur.legalBalls - 60);
    let ref = timeline[0];
    for (let i = 0; i < timeline.length; i++) {
      if (timeline[i].legalBalls >= cutoff) {
        ref = timeline[i];
        break;
      }
    }
    const dBalls = cur.legalBalls - ref.legalBalls;
    if (dBalls <= 0) {
      return {
        label: 'LAST 10 OV',
        value: '—',
        sub: 'NO OVERS LOGGED YET',
      };
    }
    const dRuns = cur.runs - ref.runs;
    const dWkts = cur.wickets - ref.wickets;
    const rr = ((dRuns / dBalls) * 6).toFixed(2);
    const label = dBalls >= 60 ? 'LAST 10 OV' : `LAST ${formatOvers(dBalls)} OV`;
    return {
      label,
      value: `${dRuns}/${dWkts}`,
      sub: `RR ${rr} (${dBalls} BALLS)`,
    };
  }

  // Application State
  const state = {
    ground: 'ADELAIDE',
    batTeam: 'AUSTRALIA',
    bowlTeam: 'ENGLAND',
    target: 285,
    maxOvers: 90,
    startRuns: 0,
    startWickets: 0,
    startBalls: 0,
    ballsLog: [], // each entry: { type, runs, legal, wicket, label }
    creaseBatters: [], // populated from live_state.json when available
  };

  function buildTimeline() {
    let runs = state.startRuns;
    let wickets = state.startWickets;
    let legalBalls = state.startBalls;

    const points = [];
    const initProb = computeTestProbabilities({
      runs,
      wickets,
      legalBalls,
      target: state.target,
      maxOvers: state.maxOvers,
      creaseBatters: state.creaseBatters,
    });

    points.push({
      index: 0,
      legalBalls,
      oversFloat: legalBalls / 6,
      oversLabel: formatOvers(legalBalls),
      runs,
      wickets,
      isWicket: false,
      label: 'Start',
      ...initProb,
    });

    for (let i = 0; i < state.ballsLog.length; i++) {
      const ev = state.ballsLog[i];
      runs += ev.runs;
      if (ev.wicket && wickets < 10) wickets += 1;
      if (ev.legal) legalBalls += 1;

      const prob = computeTestProbabilities({
        runs,
        wickets,
        legalBalls,
        target: state.target,
        maxOvers: state.maxOvers,
        creaseBatters: state.creaseBatters,
      });

      points.push({
        index: i + 1,
        legalBalls,
        oversFloat: legalBalls / 6,
        oversLabel: formatOvers(legalBalls),
        runs,
        wickets,
        isWicket: ev.wicket,
        label: ev.label,
        ...prob,
      });
    }

    return points;
  }

  // DOM References
  const el = {
    groundTitle: document.getElementById('groundTitle'),
    matchTitle: document.getElementById('matchTitle'),
    battingTeamLabel: document.getElementById('battingTeamLabel'),
    scoreDisplay: document.getElementById('scoreDisplay'),
    oversDisplay: document.getElementById('oversDisplay'),
    targetDisplay: document.getElementById('targetDisplay'),
    neededDisplay: document.getElementById('neededDisplay'),
    crrDisplay: document.getElementById('crrDisplay'),
    rrrDisplay: document.getElementById('rrrDisplay'),
    ballsLeftDisplay: document.getElementById('ballsLeftDisplay'),
    winTeamLbl: document.getElementById('winTeamLbl'),
    lossTeamLbl: document.getElementById('lossTeamLbl'),
    winPctDisplay: document.getElementById('winPctDisplay'),
    drawPctDisplay: document.getElementById('drawPctDisplay'),
    lossPctDisplay: document.getElementById('lossPctDisplay'),
    barWin: document.getElementById('barWin'),
    barDraw: document.getElementById('barDraw'),
    barLoss: document.getElementById('barLoss'),
    matchStatusBanner: document.getElementById('matchStatusBanner'),
    thisOverBalls: document.getElementById('thisOverBalls'),
    thisOverSum: document.getElementById('thisOverSum'),
    newBallDisplay: document.getElementById('newBallDisplay'),
    newBallSub: document.getElementById('newBallSub'),
    partnershipDisplay: document.getElementById('partnershipDisplay'),
    partnershipSub: document.getElementById('partnershipSub'),
    last10Label: document.getElementById('last10Label'),
    last10Display: document.getElementById('last10Display'),
    last10Sub: document.getElementById('last10Sub'),
    creaseStrip: document.getElementById('creaseStrip'),
    creaseBatters: document.getElementById('creaseBatters'),
    wormSvg: document.getElementById('wormSvg'),
    winChartSvg: document.getElementById('winChartSvg'),
    chartTooltip: document.getElementById('chartTooltip'),
    setupDialog: document.getElementById('setupDialog'),
    setupForm: document.getElementById('setupForm'),
  };

  function render() {
    const timeline = buildTimeline();
    const cur = timeline[timeline.length - 1];

    // Ground theme
    document.body.classList.toggle('ground-adelaide', state.ground === 'ADELAIDE');
    el.groundTitle.textContent =
      state.ground === 'ADELAIDE' ? 'ADELAIDE OVAL' : 'SYDNEY CRICKET GROUND';
    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ground === state.ground);
    });

    el.matchTitle.textContent = `${state.batTeam} vs ${state.bowlTeam} • 4TH INNINGS CHASE`;
    el.battingTeamLabel.textContent = state.batTeam;
    el.winTeamLbl.textContent = `${state.batTeam} WIN`;
    el.lossTeamLbl.textContent = `${state.bowlTeam} WIN`;

    el.scoreDisplay.textContent = `${cur.runs} - ${cur.wickets}`;
    el.oversDisplay.textContent = `${cur.oversLabel} / ${state.maxOvers}.0 OVERS`;
    el.targetDisplay.textContent = String(state.target);
    el.neededDisplay.textContent =
      cur.runsNeeded > 0
        ? `NEED ${cur.runsNeeded} FROM ${formatOvers(cur.ballsLeft)} OV`
        : 'TARGET ACHIEVED';

    el.crrDisplay.textContent = cur.crr.toFixed(2);
    el.rrrDisplay.textContent = Number.isFinite(cur.rrr) ? cur.rrr.toFixed(2) : '—';
    el.ballsLeftDisplay.textContent = String(cur.ballsLeft);

    // Top 4 Test match stats
    const nb = computeNewBall(cur.legalBalls);
    el.newBallDisplay.textContent = nb.value;
    el.newBallDisplay.classList.toggle('new-ball-alert', nb.alert);
    el.newBallSub.textContent = nb.sub;

    const ps = computePartnership(timeline, state.creaseBatters);
    el.partnershipDisplay.textContent = ps.value;
    el.partnershipSub.textContent = ps.sub;

    const l10 = computeLast10Overs(timeline);
    el.last10Label.textContent = l10.label;
    el.last10Display.textContent = l10.value;
    el.last10Sub.textContent = l10.sub;

    if (Array.isArray(state.creaseBatters) && state.creaseBatters.length > 0) {
      el.creaseStrip.hidden = false;
      el.creaseBatters.innerHTML = '';
      state.creaseBatters.forEach((b) => {
        const div = document.createElement('div');
        div.className = 'crease-batter';
        const srVal = Number.isFinite(Number(b.sr)) ? Number(b.sr).toFixed(1) : '0.0';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'cb-name';
        nameSpan.textContent = String(b.name || '');
        const scoreSpan = document.createElement('span');
        scoreSpan.className = 'cb-score';
        scoreSpan.textContent = `${Number(b.r) || 0}* (${Number(b.b) || 0})`;
        const metaSpan = document.createElement('span');
        metaSpan.className = 'cb-meta';
        metaSpan.textContent = `${Number(b.fours) || 0}×4 • ${Number(b.sixes) || 0}×6 • SR ${srVal}`;
        div.append(nameSpan, scoreSpan, metaSpan);
        el.creaseBatters.appendChild(div);
      });
    } else {
      el.creaseStrip.hidden = true;
      el.creaseBatters.innerHTML = '';
    }

    el.winPctDisplay.textContent = `${cur.win.toFixed(1)}%`;
    el.drawPctDisplay.textContent = `${cur.draw.toFixed(1)}%`;
    el.lossPctDisplay.textContent = `${cur.loss.toFixed(1)}%`;
    el.barWin.style.width = `${cur.win.toFixed(2)}%`;
    el.barDraw.style.width = `${cur.draw.toFixed(2)}%`;
    el.barLoss.style.width = `${cur.loss.toFixed(2)}%`;
    el.matchStatusBanner.textContent =
      cur.ci95 > 0 ? `${cur.status} • ±${cur.ci95.toFixed(1)}% 95% CI` : cur.status;

    renderThisOver(cur.legalBalls);
    renderWormChart(timeline);
    renderWinChart(timeline);
  }

  function renderThisOver(currentLegalBalls) {
    // Collect deliveries belonging to the current (or just-completed) over
    const currentOverIndex =
      currentLegalBalls > 0 && currentLegalBalls % 6 === 0 && state.ballsLog.length > 0
        ? Math.floor((currentLegalBalls - 1) / 6)
        : Math.floor(currentLegalBalls / 6);

    let runningLegal = state.startBalls;
    const overEvents = [];
    for (const ev of state.ballsLog) {
      const evOver = ev.legal
        ? Math.floor(runningLegal / 6)
        : Math.floor(runningLegal / 6);
      if (evOver === currentOverIndex) {
        overEvents.push(ev);
      }
      if (ev.legal) runningLegal += 1;
    }

    if (overEvents.length === 0) {
      el.thisOverBalls.innerHTML = '<span class="ball-empty">New over ready...</span>';
      el.thisOverSum.textContent = '0 RUNS';
      return;
    }

    let sumRuns = 0;
    el.thisOverBalls.innerHTML = '';
    for (const ev of overEvents) {
      sumRuns += ev.runs;
      const span = document.createElement('span');
      span.className = 'ball-token';
      if (ev.wicket) span.classList.add('tok-w');
      else if (ev.type === 'WD' || ev.type === 'NB') span.classList.add('tok-ex');
      else if (ev.runs === 4) span.classList.add('tok-4');
      else if (ev.runs === 6) span.classList.add('tok-6');
      span.textContent = ev.label;
      el.thisOverBalls.appendChild(span);
    }
    el.thisOverSum.textContent = `${sumRuns} RUN${sumRuns === 1 ? '' : 'S'}`;
  }

  function svgEl(tag, attrs = {}) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    return node;
  }

  function renderWormChart(timeline) {
    const svg = el.wormSvg;
    svg.innerHTML = '';
    const W = 820;
    const H = 310;
    const pad = { top: 20, right: 24, bottom: 36, left: 50 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const maxOvers = Math.max(state.maxOvers, timeline[timeline.length - 1].oversFloat, 1);
    const maxRuns = Math.max(state.target, timeline[timeline.length - 1].runs, 20);
    const yMax = Math.ceil(maxRuns / 25) * 25;

    const xScale = (ov) => pad.left + (ov / maxOvers) * plotW;
    const yScale = (r) => pad.top + plotH - (r / yMax) * plotH;

    // Grid lines
    const ySteps = 5;
    for (let i = 0; i <= ySteps; i++) {
      const val = Math.round((yMax / ySteps) * i);
      const y = yScale(val);
      svg.appendChild(
        svgEl('line', {
          x1: pad.left,
          y1: y,
          x2: W - pad.right,
          y2: y,
          stroke: 'rgba(244,238,216,0.12)',
          'stroke-width': 1,
        })
      );
      const txt = svgEl('text', {
        x: pad.left - 8,
        y: y + 4,
        fill: '#c2bba2',
        'font-size': 11,
        'font-family': 'Courier Prime, monospace',
        'text-anchor': 'end',
      });
      txt.textContent = val;
      svg.appendChild(txt);
    }

    const xTickStep = maxOvers <= 20 ? 2 : maxOvers <= 50 ? 5 : 10;
    for (let ov = 0; ov <= maxOvers; ov += xTickStep) {
      const x = xScale(ov);
      svg.appendChild(
        svgEl('line', {
          x1: x,
          y1: pad.top,
          x2: x,
          y2: pad.top + plotH,
          stroke: 'rgba(244,238,216,0.08)',
          'stroke-width': 1,
        })
      );
      const txt = svgEl('text', {
        x,
        y: H - 12,
        fill: '#c2bba2',
        'font-size': 11,
        'font-family': 'Courier Prime, monospace',
        'text-anchor': 'middle',
      });
      txt.textContent = `${ov}ov`;
      svg.appendChild(txt);
    }

    // Target horizontal line
    const targetY = yScale(state.target);
    svg.appendChild(
      svgEl('line', {
        x1: pad.left,
        y1: targetY,
        x2: W - pad.right,
        y2: targetY,
        stroke: 'rgba(114, 196, 140, 0.45)',
        'stroke-width': 1.2,
        'stroke-dasharray': '4 4',
      })
    );

    // Required Par Trajectory (from start state to target at maxOvers)
    const first = timeline[0];
    svg.appendChild(
      svgEl('line', {
        x1: xScale(first.oversFloat),
        y1: yScale(first.runs),
        x2: xScale(state.maxOvers),
        y2: yScale(state.target),
        stroke: '#c9a74b',
        'stroke-width': 1.8,
        'stroke-dasharray': '6 5',
        opacity: 0.85,
      })
    );

    // Chasing Worm Path
    const d = timeline
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xScale(pt.oversFloat).toFixed(1)} ${yScale(pt.runs).toFixed(1)}`)
      .join(' ');

    svg.appendChild(
      svgEl('path', {
        d,
        fill: 'none',
        stroke: '#f4eed8',
        'stroke-width': 2.8,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      })
    );

    // Wicket markers & interactive hover points
    for (const pt of timeline) {
      const cx = xScale(pt.oversFloat);
      const cy = yScale(pt.runs);

      if (pt.isWicket) {
        svg.appendChild(
          svgEl('circle', {
            cx,
            cy,
            r: 5,
            fill: '#d9483b',
            stroke: '#f4eed8',
            'stroke-width': 1.4,
          })
        );
      }

      const hit = svgEl('circle', {
        cx,
        cy,
        r: 7,
        fill: 'transparent',
        style: 'cursor:pointer',
      });
      hit.addEventListener('mouseenter', (e) => showTooltip(e, pt));
      hit.addEventListener('mouseleave', hideTooltip);
      svg.appendChild(hit);
    }

    // Current head dot
    const last = timeline[timeline.length - 1];
    svg.appendChild(
      svgEl('circle', {
        cx: xScale(last.oversFloat),
        cy: yScale(last.runs),
        r: 4.5,
        fill: '#e8c35a',
        stroke: '#0a170f',
        'stroke-width': 1.5,
      })
    );
  }

  function renderWinChart(timeline) {
    const svg = el.winChartSvg;
    svg.innerHTML = '';
    const W = 820;
    const H = 150;
    const pad = { top: 14, right: 24, bottom: 26, left: 50 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const maxOvers = Math.max(state.maxOvers, timeline[timeline.length - 1].oversFloat, 1);
    const xScale = (ov) => pad.left + (ov / maxOvers) * plotW;
    const yScale = (pct) => pad.top + plotH - (pct / 100) * plotH;

    [0, 50, 100].forEach((pct) => {
      const y = yScale(pct);
      svg.appendChild(
        svgEl('line', {
          x1: pad.left,
          y1: y,
          x2: W - pad.right,
          y2: y,
          stroke: pct === 50 ? 'rgba(201,167,75,0.3)' : 'rgba(244,238,216,0.12)',
          'stroke-dasharray': pct === 50 ? '4 4' : 'none',
          'stroke-width': 1,
        })
      );
      const txt = svgEl('text', {
        x: pad.left - 8,
        y: y + 4,
        fill: '#c2bba2',
        'font-size': 10,
        'font-family': 'Courier Prime, monospace',
        'text-anchor': 'end',
      });
      txt.textContent = `${pct}%`;
      svg.appendChild(txt);
    });

    const d = timeline
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xScale(pt.oversFloat).toFixed(1)} ${yScale(pt.win).toFixed(1)}`)
      .join(' ');

    svg.appendChild(
      svgEl('path', {
        d,
        fill: 'none',
        stroke: '#72c48c',
        'stroke-width': 2.4,
        'stroke-linejoin': 'round',
      })
    );

    const last = timeline[timeline.length - 1];
    const lbl = svgEl('text', {
      x: pad.left + 6,
      y: pad.top + 11,
      fill: '#72c48c',
      'font-size': 10.5,
      'font-family': 'Courier Prime, monospace',
    });
    lbl.textContent = `WIN PROBABILITY (${state.batTeam}): ${last.win.toFixed(1)}%`;
    svg.appendChild(lbl);
  }

  function showTooltip(event, pt) {
    const tip = el.chartTooltip;
    const frameRect = el.wormSvg.parentElement.getBoundingClientRect();
    const x = event.clientX - frameRect.left + 12;
    const y = event.clientY - frameRect.top - 10;
    tip.innerHTML = `
      <div><strong>${pt.oversLabel} ov</strong> (${pt.label})</div>
      <div>Score: ${pt.runs}-${pt.wickets} &bull; CRR ${pt.crr.toFixed(2)}</div>
      <div>Win: ${pt.win.toFixed(1)}% | Draw: ${pt.draw.toFixed(1)}% | Loss: ${pt.loss.toFixed(1)}%</div>
    `;
    tip.style.left = `${Math.min(x, frameRect.width - 210)}px`;
    tip.style.top = `${Math.max(6, y)}px`;
    tip.hidden = false;
  }

  function hideTooltip() {
    el.chartTooltip.hidden = true;
  }

  // Record a delivery
  function recordBall(code) {
    const timeline = buildTimeline();
    const cur = timeline[timeline.length - 1];
    if (cur.runsNeeded <= 0 || cur.wicketsLeft <= 0 || cur.ballsLeft <= 0) {
      return;
    }

    const map = {
      '0': { type: '0', runs: 0, legal: true, wicket: false, label: '•' },
      '1': { type: '1', runs: 1, legal: true, wicket: false, label: '1' },
      '2': { type: '2', runs: 2, legal: true, wicket: false, label: '2' },
      '3': { type: '3', runs: 3, legal: true, wicket: false, label: '3' },
      '4': { type: '4', runs: 4, legal: true, wicket: false, label: '4' },
      '6': { type: '6', runs: 6, legal: true, wicket: false, label: '6' },
      W: { type: 'W', runs: 0, legal: true, wicket: true, label: 'W' },
      WD: { type: 'WD', runs: 1, legal: false, wicket: false, label: 'wd' },
      NB: { type: 'NB', runs: 1, legal: false, wicket: false, label: 'nb' },
    };

    const ev = map[code];
    if (!ev) return;
    state.ballsLog.push(ev);
    render();
  }

  function loadPreset(name) {
    userSetMaxOvers = false;
    state.ballsLog = [];
    state.creaseBatters = [];
    if (name === 'fresh') {
      state.batTeam = 'AUSTRALIA';
      state.bowlTeam = 'ENGLAND';
      state.target = 285;
      state.maxOvers = 90;
      state.startRuns = 0;
      state.startWickets = 0;
      state.startBalls = 0;
    } else if (name === 'headingley') {
      state.batTeam = 'ENGLAND';
      state.bowlTeam = 'AUSTRALIA';
      state.target = 359;
      state.maxOvers = 135;
      state.startRuns = 286;
      state.startWickets = 9;
      state.startBalls = 110 * 6;
    } else if (name === 'gabba') {
      state.batTeam = 'INDIA';
      state.bowlTeam = 'AUSTRALIA';
      state.target = 328;
      state.maxOvers = 97;
      state.startRuns = 0;
      state.startWickets = 0;
      state.startBalls = 0;
    } else if (name === 'tight') {
      state.batTeam = 'AUSTRALIA';
      state.bowlTeam = 'INDIA';
      state.target = 260;
      state.maxOvers = 90;
      state.startRuns = 218;
      state.startWickets = 7;
      state.startBalls = 81 * 6;
    }
    render();
  }

  // Event Listeners
  document.querySelectorAll('.ball-btn').forEach((btn) => {
    btn.addEventListener('click', () => recordBall(btn.dataset.ball));
  });

  document.getElementById('undoBtn').addEventListener('click', () => {
    if (state.ballsLog.length > 0) {
      state.ballsLog.pop();
      render();
    }
  });

  document.getElementById('resetBtn').addEventListener('click', () => {
    state.ballsLog = [];
    render();
  });

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ground = btn.dataset.ground;
      render();
    });
  });

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => loadPreset(btn.dataset.preset));
  });

  // Setup Modal
  document.getElementById('openSetupBtn').addEventListener('click', () => {
    document.getElementById('inGround').value = state.ground;
    document.getElementById('inBatTeam').value = state.batTeam;
    document.getElementById('inBowlTeam').value = state.bowlTeam;
    document.getElementById('inTarget').value = state.target;
    document.getElementById('inMaxOvers').value = state.maxOvers;
    document.getElementById('inStartRuns').value = state.startRuns;
    document.getElementById('inStartWickets').value = state.startWickets;
    document.getElementById('inStartOvers').value = formatOvers(state.startBalls);
    el.setupDialog.showModal();
  });

  document.getElementById('closeSetupBtn').addEventListener('click', () => el.setupDialog.close());
  document.getElementById('cancelSetupBtn').addEventListener('click', () => el.setupDialog.close());

  el.setupForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const parsedBalls = parseOversInput(document.getElementById('inStartOvers').value);
    if (parsedBalls === null) return;

    state.ground = document.getElementById('inGround').value;
    state.batTeam = (document.getElementById('inBatTeam').value || 'BATTING').toUpperCase();
    state.bowlTeam = (document.getElementById('inBowlTeam').value || 'BOWLING').toUpperCase();
    state.target = Math.max(1, parseInt(document.getElementById('inTarget').value, 10) || 250);
    state.maxOvers = Math.max(1, parseInt(document.getElementById('inMaxOvers').value, 10) || 90);
    userSetMaxOvers = true;
    state.startRuns = Math.max(0, parseInt(document.getElementById('inStartRuns').value, 10) || 0);
    state.startWickets = Math.min(9, Math.max(0, parseInt(document.getElementById('inStartWickets').value, 10) || 0));
    state.startBalls = Math.min(state.maxOvers * 6, parsedBalls);
    state.ballsLog = [];
    state.creaseBatters = [];

    el.setupDialog.close();
    render();
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (el.setupDialog.open) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const key = e.key.toLowerCase();
    if (['0', '1', '2', '3', '4', '6'].includes(key)) recordBall(key);
    else if (key === 'w') recordBall('W');
    else if (key === 'z') {
      if (state.ballsLog.length > 0) {
        state.ballsLog.pop();
        render();
      }
    }
  });

  // Quietly poll keyless live_state.json (written by private poller.py) if present
  let lastLiveUpdated = null;
  async function syncFromLiveJson() {
    try {
      const resp = await fetch(`live_state.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      if (!data || !data.updatedAt || data.updatedAt === lastLiveUpdated) return;
      lastLiveUpdated = data.updatedAt;

      if (data.batTeam) state.batTeam = String(data.batTeam).toUpperCase();
      if (data.bowlTeam) state.bowlTeam = String(data.bowlTeam).toUpperCase();
      if (Number.isFinite(data.target) && data.target > 0) state.target = data.target;
      if (data.venue && String(data.venue).toLowerCase().includes('adelaide')) {
        state.ground = 'ADELAIDE';
      } else if (data.venue && String(data.venue).toLowerCase().includes('sydney')) {
        state.ground = 'SCG';
      }

      if (Array.isArray(data.scorecard) && data.scorecard.length > 0) {
        const latestCard = data.scorecard[data.scorecard.length - 1];
        const batting = Array.isArray(latestCard.batting) ? latestCard.batting : [];
        state.creaseBatters = batting.filter((b) => b && b.notOut);
      } else {
        state.creaseBatters = [];
      }

      const liveLegalBalls = parseOversInput(data.overs) ?? 0;
      if (!userSetMaxOvers) {
        state.maxOvers = estimateMaxOvers(data, liveLegalBalls);
      }

      if (Array.isArray(data.balls) && data.balls.length > 0) {
        state.startRuns = 0;
        state.startWickets = 0;
        state.startBalls = 0;
        state.ballsLog = data.balls.map((b) => ({
          type: b.wicket ? 'W' : b.label || '0',
          runs: Number(b.runs) || 0,
          legal: b.legal !== false,
          wicket: Boolean(b.wicket),
          label: b.label || (b.runs === 0 ? '•' : String(b.runs)),
        }));
      } else if (Array.isArray(data.snapshots) && data.snapshots.length > 1) {
        // Build incremental worm steps from live score snapshots
        const first = data.snapshots[0];
        state.startRuns = Math.max(0, Number(first.runs) || 0);
        state.startWickets = Math.min(10, Math.max(0, Number(first.wickets) || 0));
        state.startBalls = parseOversInput(first.overs) ?? 0;
        state.ballsLog = [];
        for (let i = 1; i < data.snapshots.length; i++) {
          const prev = data.snapshots[i - 1];
          const cur = data.snapshots[i];
          const dRuns = Math.max(0, (Number(cur.runs) || 0) - (Number(prev.runs) || 0));
          const dWkts = Math.max(0, (Number(cur.wickets) || 0) - (Number(prev.wickets) || 0));
          const prevB = parseOversInput(prev.overs) ?? 0;
          const curB = parseOversInput(cur.overs) ?? prevB;
          const dBalls = Math.max(0, curB - prevB);
          for (let b = 0; b < Math.max(1, dBalls); b++) {
            const isLast = b === Math.max(1, dBalls) - 1;
            const r = isLast ? dRuns : 0;
            const w = isLast && dWkts > 0;
            state.ballsLog.push({
              type: w ? 'W' : String(r),
              runs: r,
              legal: dBalls > 0,
              wicket: w,
              label: w ? 'W' : r === 0 ? '•' : String(r),
            });
          }
        }
      } else {
        const parsedBalls = parseOversInput(data.overs);
        state.startRuns = Math.max(0, Number(data.runs) || 0);
        state.startWickets = Math.min(10, Math.max(0, Number(data.wickets) || 0));
        state.startBalls = parsedBalls !== null ? parsedBalls : 0;
        state.ballsLog = [];
      }

      render();
      if (data.statusText) {
        el.matchStatusBanner.textContent = data.statusText.toUpperCase();
      }
    } catch {
      // No live_state.json present (manual / static mode)
    }
  }

  function startHeritageClock() {
    const hr = document.getElementById('clockHour');
    const mn = document.getElementById('clockMinute');
    const sc = document.getElementById('clockSecond');
    if (!hr || !mn || !sc) return;

    function tick() {
      const now = new Date();
      const s = now.getSeconds();
      const m = now.getMinutes() + s / 60;
      const h = (now.getHours() % 12) + m / 60;
      hr.setAttribute('transform', `rotate(${(h * 30).toFixed(2)} 500 117)`);
      mn.setAttribute('transform', `rotate(${(m * 6).toFixed(2)} 500 117)`);
      sc.setAttribute('transform', `rotate(${(s * 6).toFixed(2)} 500 117)`);
    }

    tick();
    setInterval(tick, 1000);
  }

  startHeritageClock();
  render();
  syncFromLiveJson();
  setInterval(syncFromLiveJson, 15000);
})();
