(() => {
  'use strict';

  // Live Roman-numeral clock hands (1912 Adelaide Oval clock tower)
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

  const {
    formatOvers,
    parseOversInput,
    computeNewBall,
    estimateMaxOvers,
    computeTestProbabilities,
  } = window.CricketModel;

  function computePartnershipFromSnapshots(snapshots, curRuns, curWkts, curBalls, notOutBatters) {
    if (curWkts === 0) {
      const rr = curBalls > 0 ? ((curRuns / curBalls) * 6).toFixed(2) : '0.00';
      return { value: `${curRuns} (${curBalls})`, sub: `OPENING STAND • RR ${rr}` };
    }

    if (Array.isArray(snapshots) && snapshots.length > 1) {
      for (let i = snapshots.length - 1; i > 0; i--) {
        const prev = snapshots[i - 1];
        const cur = snapshots[i];
        if ((Number(cur.wickets) || 0) > (Number(prev.wickets) || 0)) {
          const wktRuns = Number(cur.runs) || 0;
          const wktBalls = parseOversInput(cur.overs);
          const dRuns = Math.max(0, curRuns - wktRuns);
          const dBalls = Math.max(0, curBalls - wktBalls);
          const rr = dBalls > 0 ? ((dRuns / dBalls) * 6).toFixed(2) : '0.00';
          return { value: `${dRuns} (${dBalls})`, sub: `SINCE LAST WKT • RR ${rr}` };
        }
      }
    }

    if (Array.isArray(notOutBatters) && notOutBatters.length > 0) {
      const sumR = notOutBatters.reduce((acc, b) => acc + (Number(b.r) || 0), 0);
      const summary = notOutBatters
        .map((b) => {
          const parts = String(b.name || '').trim().split(/\s+/);
          return `${parts[parts.length - 1] || b.name} ${Number(b.r) || 0}*`;
        })
        .join(' & ');
      return { value: `${sumR}*`, sub: `CREASE COMBINED (${summary})` };
    }

    return { value: '—', sub: 'AWAITING WICKET OR DATA' };
  }

  function computeLast10FromSnapshots(snapshots, curRuns, curWkts, curBalls) {
    if (!Array.isArray(snapshots) || snapshots.length < 2) {
      return { label: 'LAST 10 OV', value: '—', sub: 'BUILDING LIVE HISTORY' };
    }
    const cutoff = Math.max(0, curBalls - 60);
    let ref = snapshots[0];
    for (let i = 0; i < snapshots.length; i++) {
      if (parseOversInput(snapshots[i].overs) >= cutoff) {
        ref = snapshots[i];
        break;
      }
    }
    const refBalls = parseOversInput(ref.overs);
    const dBalls = curBalls - refBalls;
    if (dBalls <= 0) {
      return { label: 'LAST 10 OV', value: '—', sub: 'BUILDING LIVE HISTORY' };
    }
    const dRuns = Math.max(0, curRuns - (Number(ref.runs) || 0));
    const dWkts = Math.max(0, curWkts - (Number(ref.wickets) || 0));
    const rr = ((dRuns / dBalls) * 6).toFixed(2);
    const label = dBalls >= 60 ? 'LAST 10 OV' : `LAST ${formatOvers(dBalls)} OV`;
    return { label, value: `${dRuns}/${dWkts}`, sub: `RR ${rr} (${dBalls} BALLS)` };
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function cleanInningLabel(str, idx) {
    const s = String(str || '').trim();
    if (!s) return `INNINGS ${idx + 1}`;
    return s.split(',')[0].replace(/\s+inning\s*/i, ' INN ').trim().toUpperCase();
  }

  let latestData = null;
  let selectedCardIdx = null;
  let lastUpdatedAt = null;

  const el = {
    groundTitle: document.getElementById('sbGroundTitle'),
    matchName: document.getElementById('sbMatchName'),
    statusBadge: document.getElementById('sbStatusBadge'),
    inningsStrip: document.getElementById('inningsStrip'),
    battingTeamHeading: document.getElementById('sbBattingTeamHeading'),
    matchStatusText: document.getElementById('sbMatchStatusText'),
    total: document.getElementById('sbTotal'),
    wkts: document.getElementById('sbWkts'),
    overs: document.getElementById('sbOvers'),
    lastWkt: document.getElementById('sbLastWkt'),
    target: document.getElementById('sbTarget'),
    toWin: document.getElementById('sbToWin'),
    crr: document.getElementById('sbCrr'),
    rrr: document.getElementById('sbRrr'),
    newBall: document.getElementById('sbNewBall'),
    newBallSub: document.getElementById('sbNewBallSub'),
    partnership: document.getElementById('sbPartnership'),
    partnershipSub: document.getElementById('sbPartnershipSub'),
    last10Label: document.getElementById('sbLast10Label'),
    last10: document.getElementById('sbLast10'),
    last10Sub: document.getElementById('sbLast10Sub'),
    creaseStrip: document.getElementById('sbCreaseStrip'),
    creaseBatters: document.getElementById('sbCreaseBatters'),
    inningsTabs: document.getElementById('inningsTabs'),
    battingContainer: document.getElementById('battingContainer'),
    bowlingContainer: document.getElementById('bowlingContainer'),
    cardInningLabel: document.getElementById('sbCardInningLabel'),
    winPct: document.getElementById('sbWinPct'),
    drawPct: document.getElementById('sbDrawPct'),
    lossPct: document.getElementById('sbLossPct'),
    updatedAt: document.getElementById('sbUpdatedAt'),
    hitsBadge: document.getElementById('sbHitsBadge'),
  };

  function renderInningsStrip(data) {
    const innings = Array.isArray(data.innings) ? data.innings : [];
    const ordinals = ['1ST INNINGS', '2ND INNINGS', '3RD INNINGS', '4TH INNINGS'];
    el.inningsStrip.innerHTML = '';

    for (let i = 0; i < 4; i++) {
      const inn = innings[i];
      const div = document.createElement('div');
      div.className = 'inn-plate';
      if (inn) {
        div.innerHTML = `
          <div class="inn-plate-lbl" title="${escapeHtml(inn.inning)}">${escapeHtml(cleanInningLabel(inn.inning, i))}</div>
          <div class="inn-plate-score">${Number(inn.r) || 0}/${Number(inn.w) || 0}</div>
          <div class="inn-plate-ov">${escapeHtml(inn.o || '0.0')} OV</div>
        `;
      } else {
        div.innerHTML = `
          <div class="inn-plate-lbl">${ordinals[i]}</div>
          <div class="inn-plate-score">&mdash;</div>
          <div class="inn-plate-ov">&mdash;</div>
        `;
      }
      el.inningsStrip.appendChild(div);
    }
  }

  function renderScorecardTables(data) {
    const cards = Array.isArray(data.scorecard) ? data.scorecard : [];
    if (cards.length === 0) {
      el.inningsTabs.innerHTML = '';
      el.cardInningLabel.textContent = 'NO SCORECARD DATA';
      el.battingContainer.innerHTML =
        '<div class="empty-slate">Waiting for live scorecard snapshot from poller...</div>';
      el.bowlingContainer.innerHTML =
        '<div class="empty-slate">Waiting for live bowling figures from poller...</div>';
      return;
    }

    if (selectedCardIdx === null || selectedCardIdx >= cards.length) {
      selectedCardIdx = cards.length - 1;
    }

    el.inningsTabs.innerHTML = '';
    cards.forEach((c, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `inn-tab${idx === selectedCardIdx ? ' active' : ''}`;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', idx === selectedCardIdx ? 'true' : 'false');
      btn.textContent = cleanInningLabel(c.inning, idx);
      btn.addEventListener('click', () => {
        selectedCardIdx = idx;
        renderScorecardTables(data);
      });
      el.inningsTabs.appendChild(btn);
    });

    const card = cards[selectedCardIdx];
    const innSummary = (Array.isArray(data.innings) && data.innings[selectedCardIdx]) || null;
    el.cardInningLabel.textContent = cleanInningLabel(card.inning, selectedCardIdx);

    // Batsmen table
    if (!Array.isArray(card.batting) || card.batting.length === 0) {
      el.battingContainer.innerHTML = '<div class="empty-slate">No batting entries yet.</div>';
    } else {
      const rowsHtml = card.batting
        .map((b) => {
          const name = `${escapeHtml(b.name)}${b.notOut ? ' *' : ''}`;
          const srText = Number.isFinite(Number(b.sr)) ? Number(b.sr).toFixed(1) : '0.0';
          return `
            <tr class="${b.notOut ? 'not-out' : ''}">
              <td class="player-name">${name}</td>
              <td class="dismissal">${escapeHtml(b.dismissal || 'not out')}</td>
              <td class="num">${Number(b.r) || 0}</td>
              <td class="num">${Number(b.b) || 0}</td>
              <td class="num">${Number(b.fours) || 0}</td>
              <td class="num">${Number(b.sixes) || 0}</td>
              <td class="num">${srText}</td>
            </tr>
          `;
        })
        .join('');

      const sumBatterRuns = card.batting.reduce((acc, b) => acc + (Number(b.r) || 0), 0);
      const rawExTotal =
        card.extras && Number.isFinite(Number(card.extras.total)) ? Number(card.extras.total) : 0;
      const summaryRuns = innSummary ? Number(innSummary.r) || 0 : null;
      const exTotal =
        rawExTotal > 0
          ? rawExTotal
          : summaryRuns !== null && summaryRuns > sumBatterRuns
            ? summaryRuns - sumBatterRuns
            : 0;
      const exText =
        card.extras && card.extras.text
          ? ` (${escapeHtml(card.extras.text)})`
          : rawExTotal === 0 && exTotal > 0
            ? ' (implied)'
            : '';
      const footTotal = innSummary
        ? `${Number(innSummary.r) || 0}/${Number(innSummary.w) || 0} (${escapeHtml(innSummary.o || '0.0')} ov)`
        : `${Number(data.runs) || 0}/${Number(data.wickets) || 0} (${escapeHtml(data.overs || '0.0')} ov)`;

      el.battingContainer.innerHTML = `
        <table class="heritage-table">
          <thead>
            <tr>
              <th>BATSMAN</th>
              <th>HOW OUT</th>
              <th class="num">R</th>
              <th class="num">B</th>
              <th class="num">4s</th>
              <th class="num">6s</th>
              <th class="num">SR</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="2">SUNDRIES / EXTRAS${exText}</td>
              <td class="num">${exTotal}</td>
              <td colspan="4" class="num">TOTAL: ${footTotal}</td>
            </tr>
          </tfoot>
        </table>
      `;
    }

    // Bowlers table
    if (!Array.isArray(card.bowling) || card.bowling.length === 0) {
      el.bowlingContainer.innerHTML = '<div class="empty-slate">No bowling entries yet.</div>';
    } else {
      const bowlRows = card.bowling
        .map((bw) => {
          const ecoText = Number.isFinite(Number(bw.eco)) ? Number(bw.eco).toFixed(2) : '0.00';
          return `
            <tr>
              <td class="player-name">${escapeHtml(bw.name)}</td>
              <td class="num">${escapeHtml(bw.o || '0')}</td>
              <td class="num">${Number(bw.m) || 0}</td>
              <td class="num">${Number(bw.r) || 0}</td>
              <td class="num">${Number(bw.w) || 0}</td>
              <td class="num">${ecoText}</td>
            </tr>
          `;
        })
        .join('');

      el.bowlingContainer.innerHTML = `
        <table class="heritage-table">
          <thead>
            <tr>
              <th>BOWLER</th>
              <th class="num">O</th>
              <th class="num">M</th>
              <th class="num">R</th>
              <th class="num">W</th>
              <th class="num">ECON</th>
            </tr>
          </thead>
          <tbody>${bowlRows}</tbody>
        </table>
      `;
    }
  }

  function renderAll(data) {
    latestData = data;
    const isScg = String(data.venue || '').toLowerCase().includes('sydney');
    document.body.classList.toggle('ground-scg', isScg);
    document.body.classList.toggle('ground-adelaide', !isScg);
    el.groundTitle.textContent = isScg ? 'SYDNEY CRICKET GROUND' : 'ADELAIDE OVAL';

    el.matchName.textContent = data.matchName || 'AUSTRALIAN TEST MATCH';
    el.statusBadge.textContent = data.matchEnded ? 'STATUS: MATCH ENDED' : 'STATUS: LIVE SYNC';
    el.battingTeamHeading.textContent = `${String(data.batTeam || 'BATTING').toUpperCase()} INNINGS`;
    el.matchStatusText.textContent = data.statusText || '—';

    renderInningsStrip(data);

    const runs = Number(data.runs) || 0;
    const wickets = Number(data.wickets) || 0;
    const target = Number(data.target) || 0;
    const legalBalls = parseOversInput(data.overs) ?? 0;
    const estMaxOvers = estimateMaxOvers(data, legalBalls);

    // Last wicket from latest scorecard card
    const cards = Array.isArray(data.scorecard) ? data.scorecard : [];
    const latestCard = cards.length > 0 ? cards[cards.length - 1] : null;
    const lastWkt = latestCard && latestCard.lastWicket ? latestCard.lastWicket : '—';
    const notOutBatters =
      latestCard && Array.isArray(latestCard.batting)
        ? latestCard.batting.filter((b) => b && b.notOut)
        : [];

    const prob =
      target > 0
        ? computeTestProbabilities({
            runs,
            wickets,
            legalBalls,
            target,
            maxOvers: Math.max(estMaxOvers, Math.ceil((legalBalls + 6) / 6)),
            creaseBatters: notOutBatters,
          })
        : null;

    el.total.textContent = String(runs);
    el.wkts.textContent = String(wickets);
    el.overs.textContent = String(data.overs || '0.0');
    el.lastWkt.textContent = lastWkt;
    el.target.textContent = target > 0 ? String(target) : '—';
    el.toWin.textContent = target > 0 ? String(Math.max(0, target - runs)) : '—';
    el.crr.textContent = prob ? prob.crr.toFixed(2) : legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : '0.00';
    el.rrr.textContent = prob && Number.isFinite(prob.rrr) ? prob.rrr.toFixed(2) : '—';

    const nb = computeNewBall(legalBalls);
    el.newBall.textContent = nb.value;
    el.newBall.classList.toggle('new-ball-alert', nb.alert);
    el.newBallSub.textContent = nb.sub;

    const ps = computePartnershipFromSnapshots(data.snapshots, runs, wickets, legalBalls, notOutBatters);
    el.partnership.textContent = ps.value;
    el.partnershipSub.textContent = ps.sub;

    const l10 = computeLast10FromSnapshots(data.snapshots, runs, wickets, legalBalls);
    el.last10Label.textContent = l10.label;
    el.last10.textContent = l10.value;
    el.last10Sub.textContent = l10.sub;

    if (notOutBatters.length > 0) {
      el.creaseStrip.hidden = false;
      el.creaseBatters.innerHTML = '';
      notOutBatters.forEach((b) => {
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

    if (prob) {
      el.winPct.textContent = `${String(data.batTeam || 'BAT').toUpperCase()} WIN: ${prob.win.toFixed(1)}%`;
      el.drawPct.textContent = `DRAW: ${prob.draw.toFixed(1)}%`;
      el.lossPct.textContent = `${String(data.bowlTeam || 'BOWL').toUpperCase()} WIN: ${prob.loss.toFixed(1)}%`;
      const meta = document.getElementById('sbMetaLine');
      if (meta) {
        const ciTxt = prob.ci95 > 0 ? `±${prob.ci95.toFixed(1)}% 95% CI • ` : '';
        meta.innerHTML = `${ciTxt}<a href="index.html" style="color: #e8c35a;">Open Win % &amp; Worm &rarr;</a>`;
      }
    }

    renderScorecardTables(data);

    el.updatedAt.textContent = `Last updated: ${data.updatedAt || '—'}`;
    if (Number.isFinite(Number(data.dailyHitsUsed)) && Number.isFinite(Number(data.dailyHitCap))) {
      el.hitsBadge.textContent = `API usage: ${data.dailyHitsUsed} / ${data.dailyHitCap} hits today`;
    } else {
      el.hitsBadge.textContent = 'API usage: —';
    }
  }

  async function syncFromLiveJson() {
    try {
      const resp = await fetch(`live_state.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      if (!data || !data.updatedAt || data.updatedAt === lastUpdatedAt) return;
      lastUpdatedAt = data.updatedAt;
      renderAll(data);
    } catch {
      if (!latestData) {
        el.statusBadge.textContent = 'STATUS: WAITING FOR live_state.json';
      }
    }
  }

  startHeritageClock();
  syncFromLiveJson();
  setInterval(syncFromLiveJson, 15000);
})();
