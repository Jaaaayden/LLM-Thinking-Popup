// Saves each solve as it happens, so closing the overlay twice (Close, then the
// end of the reply) has nothing left to count again.
class StatsService {
  recordSolve(ms, solvedInSession) {
    return BrainTease.stats.update((s) => BrainTease.stats.addSolve(s, ms, solvedInSession));
  }

  updateStreak() {
    return BrainTease.stats.update((s) => BrainTease.stats.touchDay(s, new Date()));
  }
}

window.StatsService = StatsService;
