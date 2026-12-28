// Every setting, its default, and how the 1.1 settings map on to it.
(function (BT) {
  const DEFAULTS = {
    activity: 'chess', // chess, cards, sudoku, meander, parcels, video, feed or off
    startDelay: 3, // seconds of waiting before anything shows, one of DELAYS
    onReady: 'close', // close once the puzzle, card or video at hand is done, or stay
    view: 'small', // small (corner card) or full (whole page)
    sitesOff: [], // adapter ids
    puzzleDifficulty: 'auto', // auto follows the level; or a band in choose.js
    baseSudoku: 'easy', // easy, medium or hard: where ramp.js starts
    baseMeander: 'easy',
    baseParcels: 'easy',
    harder: true, // a streak of quick solves makes the next one harder
    daily: true,
    sound: true,
    videoTopics: null, // ids in topics.js, 'mine' for own links; null: not chosen yet
    feedSite: 'youtube', // youtube or instagram
    feedMix: 'never', // open a topic instead of the own feed: never, sometimes, always
    feedTopics: null, // ids in topics.js; null: all of them
    feedOwnTopics: '', // more of them, such as 'jazz, street photography'
    feedOnReady: 'minimize' // minimize or leave
  };

  const DELAYS = [0, 3, 5, 10, 20];
  const nearest = (n) => DELAYS.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));

  function fromStored(stored) {
    const settings = { ...DEFAULTS };
    for (const key of Object.keys(DEFAULTS)) {
      if (stored[key] !== undefined) settings[key] = stored[key];
    }
    // 1.2 had a slider from 0 to 15.
    settings.startDelay = nearest(settings.startDelay);
    // 1.1 had two switches instead of one choice.
    if (stored.activity === undefined && stored.chessEnabled !== undefined) {
      settings.activity = stored.chessEnabled ? 'chess' : stored.videoEnabled ? 'video' : 'off';
    }
    return settings;
  }

  const load = async () =>
    fromStored(await chrome.storage.sync.get([...Object.keys(DEFAULTS), 'chessEnabled', 'videoEnabled']));

  const save = (changes) => chrome.storage.sync.set(changes);

  // Calls back with fresh settings whenever one changes, in any tab.
  function onChange(callback) {
    chrome.storage.onChanged.addListener((_changes, area) => {
      if (area === 'sync') load().then(callback).catch(() => {});
    });
  }

  BT.settings = { DEFAULTS, DELAYS, fromStored, load, save, onChange };
})(globalThis.BrainTease = globalThis.BrainTease || {});
