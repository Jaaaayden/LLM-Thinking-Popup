// Makes many levels of one game and checks what every level promises. Used by
// the tests (1,000 each) and by hand for a larger run:
//   node test/helpers/check-levels.js 20000
const load = require('./load');
const { countPaths, countCuts } = require('./count-solutions');
const BT = load('src/activities/levels/random.js', 'src/activities/meander/puzzle.js', 'src/activities/meander/draw.js',
  'src/activities/parcels/puzzle.js', 'src/activities/parcels/draw.js');

const count = { meander: countPaths, parcels: countCuts };
const isSolution = {
  meander: (l) => BT.meander.solved(l, l.path) && l.path.every((cell, i) => !i || BT.meander.blocked(l, l.path.slice(0, i), cell) === null),
  parcels: (l) => l.parcels.every((rect, i) => BT.parcels.check(l, rect) === 'fits' && BT.parcels.clueOf(l, rect) === i)
    && BT.parcels.solved(l, l.parcels.reduce((drawn, rect) => BT.parcels.place(l, drawn, rect), []))
};

function checkLevels(game, difficulty, many, from = 0) {
  const { effort: [low, high] } = BT[game].LEVELS[difficulty];
  const seen = new Set();
  const times = [];
  const efforts = [];
  const bad = { notUnique: [], notSolution: [], effort: [] };
  for (let i = from; i < from + many; i++) {
    const start = performance.now();
    const level = BT[game].generate(difficulty, `check ${i}`);
    times.push(performance.now() - start);
    efforts.push(level.effort);
    seen.add(JSON.stringify([level.stones, level.walls, level.clues]));
    if (count[game](level) !== 1) bad.notUnique.push(i);
    if (!isSolution[game](level)) bad.notSolution.push(i);
    if (level.effort < low || level.effort > high) bad.effort.push(i);
  }
  const at = (list, p) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(p * list.length))];
  return {
    bad, repeats: many - seen.size,
    ms: { median: at(times, 0.5), p99: at(times, 0.99), most: at(times, 1) },
    effort: { least: at(efforts, 0), median: at(efforts, 0.5), most: at(efforts, 1) }
  };
}

module.exports = { BT, checkLevels };

if (require.main === module) {
  const many = Number(process.argv[2]) || 1000;
  for (const game of ['meander', 'parcels']) {
    for (const difficulty of Object.keys(BT[game].LEVELS)) {
      if (process.argv[3] && process.argv[3] !== `${game}-${difficulty}`) continue;
      const { bad, repeats, ms, effort } = checkLevels(game, difficulty, many, 1e6);
      console.log(`${game} ${difficulty}: ${many} levels, not unique ${bad.notUnique.length}, not a solution ${bad.notSolution.length}, ` +
        `outside the band ${bad.effort.length}, repeats ${repeats}, ` +
        `ms median ${ms.median.toFixed(1)} p99 ${ms.p99.toFixed(1)} max ${ms.most.toFixed(1)}, effort ${effort.least}-${effort.median}-${effort.most}`);
    }
  }
}
