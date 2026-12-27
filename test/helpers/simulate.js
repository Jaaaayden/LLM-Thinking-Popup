// A player of known strength, solving the bundled puzzles as the card picks
// them. `settledAfter` is the first puzzle from which the average of 10 levels
// in a row is within 100 points of the true strength.
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load');

const { level, choose } = load('src/activities/chess/level.js', 'src/activities/chess/choose.js');
const rows = JSON.parse(fs.readFileSync(path.join(load.ROOT, 'data/puzzles.json'), 'utf8'));

// Repeatable random numbers (mulberry32).
function randomFrom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate({ strength, linked = false, puzzles = 100, seed = 1, band = null, perDay = 10 }) {
  const random = randomFrom(seed * 7919);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  // A linked rating is off by about 250 points, as the published spread says.
  let now = { ...level.START, ...(linked && { rating: strength + 250 * normal(), rd: 250 }) };
  let history = choose.empty();
  let time = 1e12;
  const log = [];
  while (log.length < puzzles) {
    time += choose.DAY / perDay;
    const { row, again } = choose.choose(rows, history, { target: level.target(now), band }, time, random);
    history = choose.shown(history, row, again);
    const won = random() < level.chance(strength, row[3]);
    history = choose.result(history, row[0], won, time);
    if (again) continue; // not rated
    now = level.rate(now, row[3], won, time);
    log.push({ id: row[0], rating: row[3], theme: row[4], won, level: now.rating, rd: now.rd });
  }
  const levels = log.map((l) => l.level);
  const mean = (from) => levels.slice(from, from + 10).reduce((a, b) => a + b) / 10;
  let settledAfter = 1;
  while (settledAfter < puzzles && Math.abs(mean(settledAfter - 1) - strength) > 100) settledAfter++;
  const solved = (from, to) => log.slice(from, to).filter((l) => l.won).length / (to - from);
  return { log, levels, settledAfter, solved, themes: new Set(log.map((l) => l.theme)).size, history };
}

module.exports = { simulate, randomFrom, rows };
