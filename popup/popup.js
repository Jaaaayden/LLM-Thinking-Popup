document.addEventListener('DOMContentLoaded', () => {
  const chessToggle = document.getElementById('chessToggle');
  const videoToggle = document.getElementById('videoToggle');
  const puzzleStatus = document.getElementById('puzzleStatus');
  const resetPuzzleBtn = document.getElementById('resetPuzzleBtn');
  const resetStatsBtn = document.getElementById('resetStatsBtn');
  const difficultySlider = document.getElementById('difficultySlider');
  const difficultyLabelEl = document.getElementById('difficultyLabel');

  const DIFFICULTY_LEVELS = ['easiest', 'easier', 'normal', 'harder', 'hardest'];
  const DIFFICULTY_LABELS = ['Easiest', 'Easier', 'Normal', 'Harder', 'Hardest'];
  const DIFFICULTY_COLORS = ['#4CAF50', '#8bc34a', '#ffc107', '#ff9800', '#ff6b6b'];

  // Validate elements exist
  if (!chessToggle || !videoToggle) {
    console.error('Toggle elements not found!');
    return;
  }

  // Load difficulty setting
  chrome.storage.sync.get(['puzzleDifficulty'], (data) => {
    const idx = DIFFICULTY_LEVELS.indexOf(data.puzzleDifficulty || 'normal');
    const safeIdx = idx >= 0 ? idx : 2;
    difficultySlider.value = safeIdx;
    updateDifficultyLabel(safeIdx);
  });

  difficultySlider.addEventListener('input', () => {
    const idx = parseInt(difficultySlider.value, 10);
    updateDifficultyLabel(idx);
    chrome.storage.sync.set({ puzzleDifficulty: DIFFICULTY_LEVELS[idx] });
  });

  function updateDifficultyLabel(idx) {
    difficultyLabelEl.textContent = DIFFICULTY_LABELS[idx];
    difficultyLabelEl.style.color = DIFFICULTY_COLORS[idx];
  }

  // 1. Load Settings with a Default Fallback
  chrome.storage.sync.get(['chessEnabled', 'videoEnabled'], (data) => {
    if (chrome.runtime.lastError) {
      console.error('Storage error:', chrome.runtime.lastError);
      return;
    }

    // Logic: If BOTH are undefined (first run), default Chess to TRUE.
    if (data.chessEnabled === undefined && data.videoEnabled === undefined) {
      chessToggle.checked = true;
      videoToggle.checked = false;
      // Save this default state immediately so it persists
      saveSettings();
    } else {
      // Otherwise, load what the user saved
      chessToggle.checked = data.chessEnabled || false;
      videoToggle.checked = data.videoEnabled || false;
    }
  });

  // 2. Load Puzzle Status
  updatePuzzleStatus();

  // 3. Load Statistics
  loadStatistics();

  // 4. Mutual Exclusivity Listeners
  chessToggle.addEventListener('change', () => {
    if (chessToggle.checked) {
      videoToggle.checked = false; // Turn off video if chess is on
    }
    saveSettings();
  });

  videoToggle.addEventListener('change', () => {
    if (videoToggle.checked) {
      chessToggle.checked = false; // Turn off chess if video is on
    }
    saveSettings();
  });

  // 5. Reset Puzzle Button
  resetPuzzleBtn.addEventListener('click', async () => {
    await chrome.storage.local.remove(['solvedPuzzleId', 'solvedPuzzleDate']);
    updatePuzzleStatus();
    // Visual feedback
    resetPuzzleBtn.textContent = 'Reset!';
    setTimeout(() => {
      resetPuzzleBtn.textContent = 'Reset Daily Progress';
    }, 1000);
  });

  // 6. Reset Stats Button
  resetStatsBtn.addEventListener('click', async () => {
    await BrainTease.stats.reset();
    loadStatistics();
    // Visual feedback
    resetStatsBtn.textContent = 'Reset!';
    setTimeout(() => {
      resetStatsBtn.textContent = 'Reset All Stats';
    }, 1000);
  });

  function saveSettings() {
    chrome.storage.sync.set({
      activity: chessToggle.checked ? 'chess' : videoToggle.checked ? 'video' : 'off',
      chessEnabled: chessToggle.checked,
      videoEnabled: videoToggle.checked
    }, () => {
      if (chrome.runtime.lastError) {
        console.error('Failed to save settings:', chrome.runtime.lastError);
      } else {
        console.log('Settings saved:', {
          chess: chessToggle.checked,
          video: videoToggle.checked
        });
      }
    });
  }

  async function updatePuzzleStatus() {
    try {
      // Fetch today's daily puzzle
      const response = await fetch('https://lichess.org/api/puzzle/daily');
      if (!response.ok) throw new Error('Failed to fetch');
      
      const data = await response.json();
      const todayPuzzleId = data.puzzle.id;
      
      // Check storage
      const stored = await chrome.storage.local.get(['solvedPuzzleId']);

      if (stored.solvedPuzzleId === todayPuzzleId) {
        puzzleStatus.textContent = "✓ You've solved today's puzzle!";
        puzzleStatus.className = 'status-text solved';
      } else {
        puzzleStatus.textContent = "○ Daily puzzle waiting for you";
        puzzleStatus.className = 'status-text pending';
      }
    } catch (error) {
      puzzleStatus.textContent = "Unable to check status";
      puzzleStatus.className = 'status-text error';
    }
  }

  async function loadStatistics() {
    const stats = await BrainTease.stats.load();

    document.getElementById('streakValue').textContent = BrainTease.stats.currentStreak(stats, new Date());
    document.getElementById('mostPuzzlesValue').textContent = stats.best;
    document.getElementById('avgTimeValue').textContent = formatTime(BrainTease.stats.average(stats));
    document.getElementById('totalPuzzlesValue').textContent = stats.solved;
  }

  function formatTime(ms) {
    if (ms === 0) return '-';
    const seconds = Math.round(ms / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
  }
});