#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const model = require('./model.js');

const { computeTestProbabilities, estimateMaxOvers, computeNewBall, SIM_RUNS } = model;

console.log(`Testing CricketModel (SIM_RUNS=${SIM_RUNS})\n`);

// 1. Exact terminal states
const won = computeTestProbabilities({ runs: 285, wickets: 4, legalBalls: 400, target: 285, maxOvers: 90 });
assert.strictEqual(won.win, 100);
assert.strictEqual(won.draw, 0);
assert.strictEqual(won.loss, 0);
assert.strictEqual(won.ci95, 0);

const allOut = computeTestProbabilities({ runs: 200, wickets: 10, legalBalls: 400, target: 285, maxOvers: 90 });
assert.strictEqual(allOut.win, 0);
assert.strictEqual(allOut.draw, 0);
assert.strictEqual(allOut.loss, 100);

const drawn = computeTestProbabilities({ runs: 200, wickets: 5, legalBalls: 540, target: 285, maxOvers: 90 });
assert.strictEqual(drawn.win, 0);
assert.strictEqual(drawn.draw, 100);
assert.strictEqual(drawn.loss, 0);
console.log('[PASS] Terminal boundary conditions exact (100/0/0)');

// 2. Empirical Test 4th-innings calibration benchmarks (Day 5 fresh, 90 ov, 10 wkts)
const t0 = Date.now();
const targets = [
  { t: 200, min: 68, max: 84 },
  { t: 250, min: 45, max: 64 },
  { t: 300, min: 22, max: 42 },
  { t: 350, min: 8, max: 24 },
  { t: 400, min: 1, max: 12 },
];

const targetResults = [];
console.log('\nDay 5 Fresh (90 ov, 10 wkts) Calibration:');
for (const { t, min, max } of targets) {
  const res = computeTestProbabilities({ runs: 0, wickets: 0, legalBalls: 0, target: t, maxOvers: 90 });
  assert.ok(Math.abs(res.win + res.draw + res.loss - 100) < 1e-6, `Simplex failed for target ${t}`);
  console.log(
    `  Target ${t}: Win ${res.win.toFixed(1)}% | Draw ${res.draw.toFixed(1)}% | Loss ${res.loss.toFixed(1)}% | ±${res.ci95.toFixed(2)}% CI | ${res.regime}`
  );
  assert.ok(
    res.win >= min && res.win <= max,
    `Target ${t} win ${res.win.toFixed(1)}% outside realistic band [${min}%, ${max}%]`
  );
  targetResults.push(res.win);
}
const benchMs = Date.now() - t0;
console.log(`[PASS] Calibration benchmarks passed (${benchMs} ms for 5 × ${SIM_RUNS} sims)`);

// 3. Monotonicity: target
for (let i = 1; i < targetResults.length; i++) {
  assert.ok(targetResults[i - 1] > targetResults[i], 'Win% must strictly decrease as target rises');
}
console.log('[PASS] Target monotonicity');

// 4. Monotonicity: wickets in hand
const wktWins = [0, 2, 4, 6, 8].map((wkts) =>
  computeTestProbabilities({ runs: 100, wickets: wkts, legalBalls: 180, target: 280, maxOvers: 90 }).win
);
console.log('  Wickets lost [0,2,4,6,8] Win%:', wktWins.map((v) => v.toFixed(1)).join(' > '));
for (let i = 1; i < wktWins.length; i++) {
  assert.ok(wktWins[i - 1] > wktWins[i], 'Win% must strictly decrease as wickets fall');
}
console.log('[PASS] Wicket monotonicity');

// 5. Settling ("getting-in") effect
const freshBatters = computeTestProbabilities({
  runs: 150, wickets: 4, legalBalls: 240, target: 280, maxOvers: 90,
  creaseBatters: [{ b: 0 }, { b: 0 }],
});
const setBatters = computeTestProbabilities({
  runs: 150, wickets: 4, legalBalls: 240, target: 280, maxOvers: 90,
  creaseBatters: [{ b: 80 }, { b: 60 }],
});
console.log(`  Fresh batters (0,0) Win%: ${freshBatters.win.toFixed(1)}% vs Set batters (80,60) Win%: ${setBatters.win.toFixed(1)}%`);
assert.ok(setBatters.win > freshBatters.win, 'Set batters must have higher Win% than brand-new batters');
console.log('[PASS] Settling hazard effect');

// 6. Headingley '19 (73 needed, 1 wkt left, Stokes 140b + Leach 1b vs fresh tail)
const headingleySet = computeTestProbabilities({
  runs: 286, wickets: 9, legalBalls: 660, target: 359, maxOvers: 135,
  creaseBatters: [{ b: 140 }, { b: 1 }],
});
const headingleyFresh = computeTestProbabilities({
  runs: 286, wickets: 9, legalBalls: 660, target: 359, maxOvers: 135,
  creaseBatters: [{ b: 0 }, { b: 0 }],
});
console.log(`  Headingley '19 (set Stokes): Win ${headingleySet.win.toFixed(1)}% | Fresh tail: Win ${headingleyFresh.win.toFixed(1)}%`);
assert.ok(headingleySet.win > headingleyFresh.win, 'Set Stokes should beat two fresh tailenders');
console.log('[PASS] Headingley 2019 sanity check');

// 7. Rational draw-block scenario
const drawSave = computeTestProbabilities({ runs: 120, wickets: 6, legalBalls: 360, target: 300, maxOvers: 90 });
console.log(`  Draw-save (180 needed, 30 ov, 4 wkts): Win ${drawSave.win.toFixed(1)}% | Draw ${drawSave.draw.toFixed(1)}% | Loss ${drawSave.loss.toFixed(1)}% | ${drawSave.regime}`);
assert.ok(drawSave.draw > 45, `Expected Draw% > 45%, got ${drawSave.draw.toFixed(1)}%`);
console.log('[PASS] Rational draw-block regime');

// 8. Live Aus vs NZ check (if live_state.json exists)
const livePath = path.join(__dirname, 'live_state.json');
if (fs.existsSync(livePath)) {
  const live = JSON.parse(fs.readFileSync(livePath, 'utf8'));
  const legalBalls = model.parseOversInput(live.overs) || 0;
  const estMax = estimateMaxOvers(live, legalBalls);
  const lastCard = Array.isArray(live.scorecard) && live.scorecard.length ? live.scorecard[live.scorecard.length - 1] : null;
  const crease = lastCard ? (lastCard.batting || []).filter((b) => b.notOut) : [];
  const tLive = Date.now();
  const liveProb = computeTestProbabilities({
    runs: live.runs,
    wickets: live.wickets,
    legalBalls,
    target: live.target,
    maxOvers: estMax,
    creaseBatters: crease,
  });
  const liveMs = Date.now() - tLive;
  console.log(`\nLive Aus vs NZ (${live.statusText}):`);
  console.log(`  Overs: ${live.overs} / est. max ${estMax} ov | Target ${live.target}`);
  console.log(`  Crease: ${crease.map((b) => `${b.name} ${b.r}* (${b.b}b)`).join(' & ')}`);
  console.log(
    `  Win ${liveProb.win.toFixed(1)}% | Draw ${liveProb.draw.toFixed(1)}% | Loss ${liveProb.loss.toFixed(1)}% | ±${liveProb.ci95.toFixed(2)}% CI | ${liveProb.regime} (${liveMs} ms)`
  );
  if (String(live.statusText).toLowerCase().includes('day 5') && String(live.statusText).toLowerCase().includes('lunch')) {
    assert.strictEqual(estMax, Math.ceil(legalBalls / 6) + 60, 'Day 5 Lunch should add 60 remaining overs');
  }
  console.log(`  New ball: ${computeNewBall(legalBalls).value}`);
}

console.log('\nALL MODEL VERIFICATION TESTS PASSED.');
