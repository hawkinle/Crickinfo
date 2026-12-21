(() => {
  'use strict';

  const {
    formatOvers,
    parseOversInput,
    computeNewBall,
    estimateMaxOvers,
    computeTestProbabilities,
  } = window.CricketModel;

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
    wormParBadge: document.getElementById('wormParBadge'),
    winChartSvg: document.getElementById('winChartSvg'),
    winModelBadge: document.getElementById('winModelBadge'),
    chartTooltip: document.getElementById('chartTooltip'),
    winChartTooltip: document.getElementById('winChartTooltip'),
    liveUpdatedAt: document.getElementById('liveUpdatedAt'),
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

  // Synchronized hover state shared across both broadcast charts
  const chartRefs = { worm: null, win: null };

  function updateCrosshairs(pt) {
    if (chartRefs.worm && chartRefs.worm.show) chartRefs.worm.show(pt);
    if (chartRefs.win && chartRefs.win.show) chartRefs.win.show(pt);
  }

  function clearCrosshairs() {
    if (chartRefs.worm && chartRefs.worm.hide) chartRefs.worm.hide();
    if (chartRefs.win && chartRefs.win.hide) chartRefs.win.hide();
    el.chartTooltip.hidden = true;
    el.winChartTooltip.hidden = true;
  }

  function formatTooltipHtml(pt) {
    const rrrStr = Number.isFinite(pt.rrr) ? pt.rrr.toFixed(2) : '—';
    return `
      <div class="tip-head">
        <span>${pt.oversLabel} OV (${pt.label})</span>
        <span>${pt.runs}/${pt.wickets}</span>
      </div>
      <div>Need ${pt.runsNeeded} &bull; CRR ${pt.crr.toFixed(2)} &bull; RRR ${rrrStr}</div>
      <div class="tip-pills">
        <span class="tip-pill w">WIN ${pt.win.toFixed(1)}%</span>
        <span class="tip-pill d">DRW ${pt.draw.toFixed(1)}%</span>
        <span class="tip-pill l">LOS ${pt.loss.toFixed(1)}%</span>
      </div>
    `;
  }

  function placeTooltip(tipEl, frameEl, svgX, svgY, viewW, viewH, preferRight) {
    const rect = frameEl.getBoundingClientRect();
    const px = (svgX / viewW) * rect.width;
    const py = (svgY / viewH) * rect.height;
    const tipW = 215;
    const tipH = 74;
    const left = preferRight
      ? Math.min(rect.width - tipW - 8, px + 14)
      : Math.max(8, px - tipW - 14);
    const top = Math.max(6, Math.min(rect.height - tipH - 6, py - tipH / 2));
    tipEl.style.left = `${left}px`;
    tipEl.style.top = `${top}px`;
    tipEl.hidden = false;
  }

  function bindPlotHover(svg, plotRect, timeline, maxOvers, W, H, xScale, activeTipEl, getAnchorY) {
    const overlay = svgEl('rect', {
      x: plotRect.left,
      y: plotRect.top,
      width: plotRect.width,
      height: plotRect.height,
      fill: 'transparent',
      style: 'cursor: crosshair;',
    });

    function handleMove(clientX) {
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const svgX = ((clientX - rect.left) / rect.width) * W;
      const clampedX = Math.max(plotRect.left, Math.min(plotRect.left + plotRect.width, svgX));
      const hoverOv = ((clampedX - plotRect.left) / plotRect.width) * maxOvers;

      let best = timeline[0];
      let bestDist = Infinity;
      for (let i = 0; i < timeline.length; i++) {
        const d = Math.abs(timeline[i].oversFloat - hoverOv);
        if (d <= bestDist) {
          bestDist = d;
          best = timeline[i];
        }
      }

      updateCrosshairs(best);
      const bx = xScale(best.oversFloat);
      const by = getAnchorY(best);
      const preferRight = bx < W * 0.62;
      activeTipEl.innerHTML = formatTooltipHtml(best);
      placeTooltip(activeTipEl, svg.parentElement, bx, by, W, H, preferRight);
    }

    overlay.addEventListener('mousemove', (e) => handleMove(e.clientX));
    overlay.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches && e.touches[0]) handleMove(e.touches[0].clientX);
      },
      { passive: true }
    );
    overlay.addEventListener('mouseleave', clearCrosshairs);
    overlay.addEventListener('touchend', clearCrosshairs);
    svg.appendChild(overlay);
  }

  function renderWormChart(timeline) {
    const svg = el.wormSvg;
    svg.innerHTML = '';
    const W = 860;
    const H = 340;
    const pad = { top: 28, right: 28, bottom: 42, left: 56 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const first = timeline[0];
    const last = timeline[timeline.length - 1];
    const maxOvers = Math.max(state.maxOvers, last.oversFloat, 1);
    const maxRuns = Math.max(state.target, last.runs, 20);
    const yMax = Math.ceil((maxRuns * 1.06) / 25) * 25;

    const xScale = (ov) => pad.left + (ov / maxOvers) * plotW;
    const yScale = (r) => pad.top + plotH - (r / yMax) * plotH;

    // Update Par Delta Badge
    const parAtNow = (last.oversFloat / Math.max(state.maxOvers, 1)) * state.target;
    const delta = Math.round(last.runs - parAtNow);
    el.wormParBadge.className = 'chart-badge';
    if (last.runs >= state.target) {
      el.wormParBadge.textContent = 'TARGET REACHED';
      el.wormParBadge.classList.add('ahead');
    } else if (last.oversFloat === 0) {
      el.wormParBadge.textContent = `PAR ${(state.target / Math.max(state.maxOvers, 1)).toFixed(2)} RPO`;
    } else if (delta > 0) {
      el.wormParBadge.textContent = `AHEAD OF PAR +${delta}`;
      el.wormParBadge.classList.add('ahead');
    } else if (delta < 0) {
      el.wormParBadge.textContent = `BEHIND PAR ${delta}`;
      el.wormParBadge.classList.add('behind');
    } else {
      el.wormParBadge.textContent = 'ON PAR';
    }

    // SVG <defs>: area gradient & subtle glow filter
    const defs = svgEl('defs');
    const areaGrad = svgEl('linearGradient', { id: 'wormAreaGrad', x1: 0, y1: 0, x2: 0, y2: 1 });
    areaGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#f4eed8', 'stop-opacity': 0.25 }));
    areaGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#f4eed8', 'stop-opacity': 0.01 }));
    defs.appendChild(areaGrad);

    const priorGrad = svgEl('linearGradient', { id: 'wormPriorGrad', x1: 0, y1: 0, x2: 0, y2: 1 });
    priorGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#f4eed8', 'stop-opacity': 0.1 }));
    priorGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#f4eed8', 'stop-opacity': 0.01 }));
    defs.appendChild(priorGrad);
    svg.appendChild(defs);

    // Horizontal grid lines & Y labels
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
          stroke: i === 0 ? 'rgba(240,231,207,0.34)' : 'rgba(244,238,216,0.1)',
          'stroke-width': i === 0 ? 1.2 : 1,
        })
      );
      const txt = svgEl('text', {
        x: pad.left - 10,
        y: y + 4,
        fill: '#c2bba2',
        'font-size': 11,
        'font-family': 'Courier Prime, monospace',
        'text-anchor': 'end',
      });
      txt.textContent = val;
      svg.appendChild(txt);
    }

    // Vertical grid lines & X labels
    const xTickStep = maxOvers <= 20 ? 2 : maxOvers <= 50 ? 5 : 10;
    for (let ov = 0; ov <= maxOvers; ov += xTickStep) {
      const x = xScale(ov);
      svg.appendChild(
        svgEl('line', {
          x1: x,
          y1: pad.top,
          x2: x,
          y2: pad.top + plotH,
          stroke: ov === 0 ? 'rgba(240,231,207,0.34)' : 'rgba(244,238,216,0.07)',
          'stroke-width': ov === 0 ? 1.2 : 1,
        })
      );
      const txt = svgEl('text', {
        x,
        y: H - 20,
        fill: '#c2bba2',
        'font-size': 11,
        'font-family': 'Courier Prime, monospace',
        'text-anchor': 'middle',
      });
      txt.textContent = `${ov}ov`;
      svg.appendChild(txt);
    }

    // Axis titles
    const yTitle = svgEl('text', {
      x: 16,
      y: pad.top + plotH / 2,
      fill: '#9f9880',
      'font-size': 10,
      'font-family': 'Barlow Condensed, sans-serif',
      'font-weight': 700,
      'letter-spacing': 2,
      'text-anchor': 'middle',
      transform: `rotate(-90 16 ${pad.top + plotH / 2})`,
    });
    yTitle.textContent = 'RUNS';
    svg.appendChild(yTitle);

    const xTitle = svgEl('text', {
      x: pad.left + plotW / 2,
      y: H - 4,
      fill: '#9f9880',
      'font-size': 10,
      'font-family': 'Barlow Condensed, sans-serif',
      'font-weight': 700,
      'letter-spacing': 2,
      'text-anchor': 'middle',
    });
    xTitle.textContent = 'OVERS';
    svg.appendChild(xTitle);

    // 80-over New Ball vertical marker
    if (maxOvers >= 80) {
      const nbX = xScale(80);
      svg.appendChild(
        svgEl('line', {
          x1: nbX,
          y1: pad.top,
          x2: nbX,
          y2: pad.top + plotH,
          stroke: 'rgba(232,195,90,0.45)',
          'stroke-width': 1.2,
          'stroke-dasharray': '4 4',
        })
      );
      const pillW = 86;
      const pillX = Math.max(pad.left + 2, Math.min(W - pad.right - pillW - 2, nbX - pillW / 2));
      svg.appendChild(
        svgEl('rect', {
          x: pillX,
          y: pad.top - 18,
          width: pillW,
          height: 15,
          rx: 3,
          fill: 'rgba(201,167,75,0.2)',
          stroke: 'rgba(232,195,90,0.55)',
          'stroke-width': 1,
        })
      );
      const nbTxt = svgEl('text', {
        x: pillX + pillW / 2,
        y: pad.top - 7,
        fill: '#e8c35a',
        'font-size': 9.2,
        'font-family': 'Courier Prime, monospace',
        'font-weight': 700,
        'text-anchor': 'middle',
      });
      nbTxt.textContent = 'NEW BALL 80 OV';
      svg.appendChild(nbTxt);
    }

    // Target horizontal line + right-aligned pill
    const targetY = yScale(state.target);
    svg.appendChild(
      svgEl('line', {
        x1: pad.left,
        y1: targetY,
        x2: W - pad.right,
        y2: targetY,
        stroke: 'rgba(114, 196, 140, 0.55)',
        'stroke-width': 1.4,
        'stroke-dasharray': '5 4',
      })
    );
    const tLabel = `TARGET ${state.target}`;
    const tPillW = tLabel.length * 6.8 + 14;
    svg.appendChild(
      svgEl('rect', {
        x: W - pad.right - tPillW - 4,
        y: Math.max(pad.top + 2, targetY - 17),
        width: tPillW,
        height: 15,
        rx: 3,
        fill: 'rgba(20, 58, 36, 0.92)',
        stroke: 'rgba(114, 196, 140, 0.6)',
        'stroke-width': 1,
      })
    );
    const tTxt = svgEl('text', {
      x: W - pad.right - tPillW / 2 - 4,
      y: Math.max(pad.top + 13, targetY - 6),
      fill: '#9be0b0',
      'font-size': 9.5,
      'font-family': 'Courier Prime, monospace',
      'font-weight': 700,
      'text-anchor': 'middle',
    });
    tTxt.textContent = tLabel;
    svg.appendChild(tTxt);

    // Match Required Par Trajectory: (0, 0) -> (state.maxOvers, state.target)
    svg.appendChild(
      svgEl('line', {
        x1: xScale(0),
        y1: yScale(0),
        x2: xScale(Math.min(state.maxOvers, maxOvers)),
        y2: yScale(state.target),
        stroke: '#e8c35a',
        'stroke-width': 1.8,
        'stroke-dasharray': '7 5',
        opacity: 0.82,
      })
    );

    // Mid-innings prior pace lead-in line from (0, 0) to first logged point
    if (first.oversFloat > 0) {
      const priorArea = `M ${xScale(0).toFixed(1)} ${yScale(0).toFixed(1)} L ${xScale(first.oversFloat).toFixed(1)} ${yScale(first.runs).toFixed(1)} L ${xScale(first.oversFloat).toFixed(1)} ${yScale(0).toFixed(1)} Z`;
      svg.appendChild(svgEl('path', { d: priorArea, fill: 'url(#wormPriorGrad)' }));
      svg.appendChild(
        svgEl('line', {
          x1: xScale(0),
          y1: yScale(0),
          x2: xScale(first.oversFloat),
          y2: yScale(first.runs),
          stroke: 'rgba(244, 238, 216, 0.45)',
          'stroke-width': 1.9,
          'stroke-dasharray': '3 4',
        })
      );
    }

    // Current-pace projection ray forward from latest point
    if (last.crr > 0 && last.runs < state.target && last.oversFloat < maxOvers) {
      const oversToTarget = (state.target - last.runs) / last.crr;
      const endOv = Math.min(maxOvers, last.oversFloat + oversToTarget);
      const endRuns = Math.min(state.target, last.runs + (endOv - last.oversFloat) * last.crr);
      svg.appendChild(
        svgEl('line', {
          x1: xScale(last.oversFloat),
          y1: yScale(last.runs),
          x2: xScale(endOv),
          y2: yScale(endRuns),
          stroke: '#72c48c',
          'stroke-width': 1.6,
          'stroke-dasharray': '3 4',
          opacity: 0.72,
        })
      );
      if (last.oversFloat + oversToTarget <= maxOvers) {
        svg.appendChild(
          svgEl('circle', {
            cx: xScale(endOv),
            cy: yScale(endRuns),
            r: 3.5,
            fill: '#72c48c',
            opacity: 0.85,
          })
        );
      }
    }

    // Chasing Worm filled area + crisp stroke
    if (timeline.length >= 2) {
      const linePath = timeline
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xScale(pt.oversFloat).toFixed(1)} ${yScale(pt.runs).toFixed(1)}`)
        .join(' ');
      const areaPath = `${linePath} L ${xScale(last.oversFloat).toFixed(1)} ${yScale(0).toFixed(1)} L ${xScale(first.oversFloat).toFixed(1)} ${yScale(0).toFixed(1)} Z`;
      svg.appendChild(svgEl('path', { d: areaPath, fill: 'url(#wormAreaGrad)' }));
      svg.appendChild(
        svgEl('path', {
          d: linePath,
          fill: 'none',
          stroke: '#f6f0dc',
          'stroke-width': 3,
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
        })
      );
    }

    // Wicket pins with micro 'W' markers
    for (const pt of timeline) {
      if (!pt.isWicket) continue;
      const cx = xScale(pt.oversFloat);
      const cy = yScale(pt.runs);
      svg.appendChild(
        svgEl('line', {
          x1: cx,
          y1: cy + 6,
          x2: cx,
          y2: pad.top + plotH,
          stroke: 'rgba(217, 72, 59, 0.35)',
          'stroke-width': 1,
          'stroke-dasharray': '2 3',
        })
      );
      svg.appendChild(
        svgEl('circle', {
          cx,
          cy,
          r: 6.5,
          fill: '#d9483b',
          stroke: '#f6f0dc',
          'stroke-width': 1.5,
        })
      );
      const wt = svgEl('text', {
        x: cx,
        y: cy + 3,
        fill: '#ffffff',
        'font-size': 7.5,
        'font-family': 'Barlow Condensed, sans-serif',
        'font-weight': 800,
        'text-anchor': 'middle',
      });
      wt.textContent = 'W';
      svg.appendChild(wt);
    }

    // Live head marker + pulsing halo + floating callout pill
    const headX = xScale(last.oversFloat);
    const headY = yScale(last.runs);
    svg.appendChild(
      svgEl('circle', {
        cx: headX,
        cy: headY,
        r: 6,
        fill: '#e8c35a',
        class: 'live-dot-halo',
      })
    );
    svg.appendChild(
      svgEl('circle', {
        cx: headX,
        cy: headY,
        r: 5,
        fill: '#e8c35a',
        stroke: '#08120c',
        'stroke-width': 1.8,
      })
    );

    const callLabel = `${last.runs}/${last.wickets} (${last.oversLabel} ov)`;
    const callW = callLabel.length * 6.5 + 14;
    const callH = 19;
    let callX = headX + 12;
    if (callX + callW > W - pad.right - 2) callX = headX - callW - 12;
    callX = Math.max(pad.left + 4, callX);
    const callY = Math.max(pad.top + 4, Math.min(pad.top + plotH - callH - 4, headY - 24));
    svg.appendChild(
      svgEl('rect', {
        x: callX,
        y: callY,
        width: callW,
        height: callH,
        rx: 4,
        fill: 'rgba(8, 20, 13, 0.94)',
        stroke: '#e8c35a',
        'stroke-width': 1.2,
      })
    );
    const callTxt = svgEl('text', {
      x: callX + callW / 2,
      y: callY + 13,
      fill: '#f6f0dc',
      'font-size': 10,
      'font-family': 'Courier Prime, monospace',
      'font-weight': 700,
      'text-anchor': 'middle',
    });
    callTxt.textContent = callLabel;
    svg.appendChild(callTxt);

    // Synchronized crosshair group
    const crossLine = svgEl('line', {
      x1: 0,
      y1: pad.top,
      x2: 0,
      y2: pad.top + plotH,
      stroke: 'rgba(232, 195, 90, 0.72)',
      'stroke-width': 1.2,
      'stroke-dasharray': '3 3',
      visibility: 'hidden',
    });
    const crossRing = svgEl('circle', {
      cx: 0,
      cy: 0,
      r: 6,
      fill: 'rgba(232, 195, 90, 0.25)',
      stroke: '#f6f0dc',
      'stroke-width': 1.6,
      visibility: 'hidden',
    });
    svg.append(crossLine, crossRing);

    chartRefs.worm = {
      show(pt) {
        const cx = xScale(pt.oversFloat);
        const cy = yScale(pt.runs);
        crossLine.setAttribute('x1', cx);
        crossLine.setAttribute('x2', cx);
        crossLine.setAttribute('visibility', 'visible');
        crossRing.setAttribute('cx', cx);
        crossRing.setAttribute('cy', cy);
        crossRing.setAttribute('visibility', 'visible');
      },
      hide() {
        crossLine.setAttribute('visibility', 'hidden');
        crossRing.setAttribute('visibility', 'hidden');
      },
    };

    bindPlotHover(
      svg,
      { left: pad.left, top: pad.top, width: plotW, height: plotH },
      timeline,
      maxOvers,
      W,
      H,
      xScale,
      el.chartTooltip,
      (pt) => yScale(pt.runs)
    );
  }

  function renderWinChart(timeline) {
    const svg = el.winChartSvg;
    svg.innerHTML = '';
    const W = 860;
    const H = 210;
    const pad = { top: 22, right: 28, bottom: 38, left: 56 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const first = timeline[0];
    const last = timeline[timeline.length - 1];
    const maxOvers = Math.max(state.maxOvers, last.oversFloat, 1);

    const xScale = (ov) => pad.left + (ov / maxOvers) * plotW;
    const yScale = (pct) => pad.top + plotH - (pct / 100) * plotH;

    // Update model badge
    const ciTxt = last.ci95 > 0 ? ` • ±${last.ci95.toFixed(1)}% CI` : '';
    const regTxt = last.regime ? last.regime.replace('_', ' ') : 'MODEL';
    el.winModelBadge.textContent = `${regTxt}${ciTxt}`;

    // Gradients for 3 stacked outcome bands
    const defs = svgEl('defs');
    const mkGrad = (id, cTop, oTop, cBot, oBot) => {
      const g = svgEl('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
      g.appendChild(svgEl('stop', { offset: '0%', 'stop-color': cTop, 'stop-opacity': oTop }));
      g.appendChild(svgEl('stop', { offset: '100%', 'stop-color': cBot, 'stop-opacity': oBot }));
      return g;
    };
    defs.appendChild(mkGrad('bandWinGrad', '#3ea364', 0.62, '#3ea364', 0.2));
    defs.appendChild(mkGrad('bandDrawGrad', '#c9a74b', 0.5, '#c9a74b', 0.22));
    defs.appendChild(mkGrad('bandLossGrad', '#c84539', 0.45, '#c84539', 0.18));
    svg.appendChild(defs);

    // Subtle full-plot background frame
    svg.appendChild(
      svgEl('rect', {
        x: pad.left,
        y: pad.top,
        width: plotW,
        height: plotH,
        fill: 'rgba(10, 24, 16, 0.55)',
      })
    );

    // Stacked area rendering
    if (timeline.length >= 2) {
      const winTop = timeline.map((pt) => `${xScale(pt.oversFloat).toFixed(1)},${yScale(pt.win).toFixed(1)}`);
      const winBot = [...timeline]
        .reverse()
        .map((pt) => `${xScale(pt.oversFloat).toFixed(1)},${yScale(0).toFixed(1)}`);
      svg.appendChild(
        svgEl('polygon', {
          points: `${winTop.join(' ')} ${winBot.join(' ')}`,
          fill: 'url(#bandWinGrad)',
        })
      );

      const drawTop = timeline.map(
        (pt) => `${xScale(pt.oversFloat).toFixed(1)},${yScale(Math.min(100, pt.win + pt.draw)).toFixed(1)}`
      );
      const drawBot = [...timeline]
        .reverse()
        .map((pt) => `${xScale(pt.oversFloat).toFixed(1)},${yScale(pt.win).toFixed(1)}`);
      svg.appendChild(
        svgEl('polygon', {
          points: `${drawTop.join(' ')} ${drawBot.join(' ')}`,
          fill: 'url(#bandDrawGrad)',
        })
      );

      const lossTop = timeline.map((pt) => `${xScale(pt.oversFloat).toFixed(1)},${yScale(100).toFixed(1)}`);
      const lossBot = [...timeline]
        .reverse()
        .map((pt) => `${xScale(pt.oversFloat).toFixed(1)},${yScale(Math.min(100, pt.win + pt.draw)).toFixed(1)}`);
      svg.appendChild(
        svgEl('polygon', {
          points: `${lossTop.join(' ')} ${lossBot.join(' ')}`,
          fill: 'url(#bandLossGrad)',
        })
      );

      // Crisp boundary strokes
      const winStroke = timeline
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xScale(pt.oversFloat).toFixed(1)} ${yScale(pt.win).toFixed(1)}`)
        .join(' ');
      svg.appendChild(
        svgEl('path', {
          d: winStroke,
          fill: 'none',
          stroke: '#72c48c',
          'stroke-width': 2.5,
          'stroke-linejoin': 'round',
        })
      );
      const wdStroke = timeline
        .map(
          (pt, i) =>
            `${i === 0 ? 'M' : 'L'} ${xScale(pt.oversFloat).toFixed(1)} ${yScale(Math.min(100, pt.win + pt.draw)).toFixed(1)}`
        )
        .join(' ');
      svg.appendChild(
        svgEl('path', {
          d: wdStroke,
          fill: 'none',
          stroke: '#e8c35a',
          'stroke-width': 1.6,
          'stroke-linejoin': 'round',
        })
      );
    } else {
      // Single snapshot: show full-height vertical probability column at the current over
      const colW = 34;
      const cx = Math.max(pad.left + 4, Math.min(W - pad.right - colW - 4, xScale(last.oversFloat) - colW / 2));
      const yWin = yScale(last.win);
      const yWD = yScale(Math.min(100, last.win + last.draw));
      svg.appendChild(
        svgEl('rect', { x: cx, y: pad.top, width: colW, height: Math.max(0, yWD - pad.top), fill: 'url(#bandLossGrad)', stroke: 'rgba(238,116,104,0.5)', 'stroke-width': 1 })
      );
      svg.appendChild(
        svgEl('rect', { x: cx, y: yWD, width: colW, height: Math.max(0, yWin - yWD), fill: 'url(#bandDrawGrad)', stroke: 'rgba(232,195,90,0.5)', 'stroke-width': 1 })
      );
      svg.appendChild(
        svgEl('rect', { x: cx, y: yWin, width: colW, height: Math.max(0, pad.top + plotH - yWin), fill: 'url(#bandWinGrad)', stroke: 'rgba(114,196,140,0.7)', 'stroke-width': 1 })
      );
    }

    // Horizontal grid lines (0/25/50/75/100)
    [0, 25, 50, 75, 100].forEach((pct) => {
      const y = yScale(pct);
      svg.appendChild(
        svgEl('line', {
          x1: pad.left,
          y1: y,
          x2: W - pad.right,
          y2: y,
          stroke: pct === 50 ? 'rgba(232,195,90,0.48)' : pct === 0 || pct === 100 ? 'rgba(240,231,207,0.3)' : 'rgba(244,238,216,0.1)',
          'stroke-dasharray': pct === 50 ? '5 4' : 'none',
          'stroke-width': pct === 50 ? 1.2 : 1,
        })
      );
      const txt = svgEl('text', {
        x: pad.left - 10,
        y: y + 4,
        fill: pct === 50 ? '#e8c35a' : '#c2bba2',
        'font-size': 10,
        'font-family': 'Courier Prime, monospace',
        'text-anchor': 'end',
      });
      txt.textContent = `${pct}%`;
      svg.appendChild(txt);
    });

    // Matching X-axis over ticks
    const xTickStep = maxOvers <= 20 ? 2 : maxOvers <= 50 ? 5 : 10;
    for (let ov = 0; ov <= maxOvers; ov += xTickStep) {
      const x = xScale(ov);
      svg.appendChild(
        svgEl('line', {
          x1: x,
          y1: pad.top,
          x2: x,
          y2: pad.top + plotH,
          stroke: ov === 0 ? 'rgba(240,231,207,0.3)' : 'rgba(244,238,216,0.06)',
          'stroke-width': ov === 0 ? 1.2 : 1,
        })
      );
      const txt = svgEl('text', {
        x,
        y: H - 17,
        fill: '#c2bba2',
        'font-size': 10,
        'font-family': 'Courier Prime, monospace',
        'text-anchor': 'middle',
      });
      txt.textContent = `${ov}ov`;
      svg.appendChild(txt);
    }

    // Axis labels
    const yTitle = svgEl('text', {
      x: 16,
      y: pad.top + plotH / 2,
      fill: '#9f9880',
      'font-size': 10,
      'font-family': 'Barlow Condensed, sans-serif',
      'font-weight': 700,
      'letter-spacing': 2,
      'text-anchor': 'middle',
      transform: `rotate(-90 16 ${pad.top + plotH / 2})`,
    });
    yTitle.textContent = 'PROB %';
    svg.appendChild(yTitle);

    const xTitle = svgEl('text', {
      x: pad.left + plotW / 2,
      y: H - 3,
      fill: '#9f9880',
      'font-size': 10,
      'font-family': 'Barlow Condensed, sans-serif',
      'font-weight': 700,
      'letter-spacing': 2,
      'text-anchor': 'middle',
    });
    xTitle.textContent = 'OVERS';
    svg.appendChild(xTitle);

    // Wicket drop lines
    for (const pt of timeline) {
      if (!pt.isWicket) continue;
      const wx = xScale(pt.oversFloat);
      svg.appendChild(
        svgEl('line', {
          x1: wx,
          y1: pad.top,
          x2: wx,
          y2: pad.top + plotH,
          stroke: 'rgba(217, 72, 59, 0.72)',
          'stroke-width': 1.2,
          'stroke-dasharray': '3 3',
        })
      );
    }

    // Right-side summary outcome pills (stacked cleanly, never overlapping)
    const tags = [
      { label: `LOSS ${last.loss.toFixed(1)}%`, pctCenter: Math.min(100, last.win + last.draw) + last.loss / 2, color: '#f5aba4', border: 'rgba(238,116,104,0.55)', bg: 'rgba(72,22,18,0.9)' },
      { label: `DRAW ${last.draw.toFixed(1)}%`, pctCenter: last.win + last.draw / 2, color: '#f3d27c', border: 'rgba(232,195,90,0.55)', bg: 'rgba(58,45,16,0.9)' },
      { label: `WIN ${last.win.toFixed(1)}%`, pctCenter: last.win / 2, color: '#9be0b0', border: 'rgba(114,196,140,0.6)', bg: 'rgba(18,54,32,0.92)' },
    ];
    let lastTagY = pad.top - 6;
    for (const t of tags) {
      const tw = t.label.length * 6.2 + 12;
      const th = 16;
      const rawY = yScale(t.pctCenter) - th / 2;
      const ty = Math.max(lastTagY + 4, Math.min(pad.top + plotH - th - 2, rawY));
      lastTagY = ty + th;
      const tx = W - pad.right - tw - 6;
      svg.appendChild(
        svgEl('rect', { x: tx, y: ty, width: tw, height: th, rx: 3, fill: t.bg, stroke: t.border, 'stroke-width': 1 })
      );
      const txt = svgEl('text', {
        x: tx + tw / 2,
        y: ty + 11.2,
        fill: t.color,
        'font-size': 9.2,
        'font-family': 'Courier Prime, monospace',
        'font-weight': 700,
        'text-anchor': 'middle',
      });
      txt.textContent = t.label;
      svg.appendChild(txt);
    }

    // Current win point dot
    if (timeline.length >= 2) {
      svg.appendChild(
        svgEl('circle', {
          cx: xScale(last.oversFloat),
          cy: yScale(last.win),
          r: 4.5,
          fill: '#72c48c',
          stroke: '#08120c',
          'stroke-width': 1.6,
        })
      );
    }

    // Synchronized crosshair
    const crossLine = svgEl('line', {
      x1: 0,
      y1: pad.top,
      x2: 0,
      y2: pad.top + plotH,
      stroke: 'rgba(232, 195, 90, 0.72)',
      'stroke-width': 1.2,
      'stroke-dasharray': '3 3',
      visibility: 'hidden',
    });
    const crossDot = svgEl('circle', {
      cx: 0,
      cy: 0,
      r: 5,
      fill: '#72c48c',
      stroke: '#f6f0dc',
      'stroke-width': 1.5,
      visibility: 'hidden',
    });
    svg.append(crossLine, crossDot);

    chartRefs.win = {
      show(pt) {
        const cx = xScale(pt.oversFloat);
        const cy = yScale(pt.win);
        crossLine.setAttribute('x1', cx);
        crossLine.setAttribute('x2', cx);
        crossLine.setAttribute('visibility', 'visible');
        crossDot.setAttribute('cx', cx);
        crossDot.setAttribute('cy', cy);
        crossDot.setAttribute('visibility', 'visible');
      },
      hide() {
        crossLine.setAttribute('visibility', 'hidden');
        crossDot.setAttribute('visibility', 'hidden');
      },
    };

    bindPlotHover(
      svg,
      { left: pad.left, top: pad.top, width: plotW, height: plotH },
      timeline,
      maxOvers,
      W,
      H,
      xScale,
      el.winChartTooltip,
      (pt) => yScale(pt.win)
    );
  }

  // Ground theme toggle (visual only)
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ground = btn.dataset.ground;
      render();
    });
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
      state.maxOvers = estimateMaxOvers(data, liveLegalBalls);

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
      if (el.liveUpdatedAt) {
        const hitsPart =
          Number.isFinite(Number(data.dailyHitsUsed)) && Number.isFinite(Number(data.dailyHitCap))
            ? ` • ${data.dailyHitsUsed}/${data.dailyHitCap} hits`
            : '';
        el.liveUpdatedAt.textContent = `Last updated: ${data.updatedAt}${hitsPart}`;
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
