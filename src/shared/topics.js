// Topics for the built-in videos and the feed window, and the hashtags that the
// feed window opens for each. `tags` are single words, so that they work as a
// hashtag on both sites.
(function (BT) {
  BT.topics = [
    { id: 'science', name: 'Science', tags: ['physics', 'chemistry', 'biology', 'scienceexperiments', 'neuroscience'] },
    { id: 'space', name: 'Space', tags: ['astronomy', 'astrophotography', 'nasa', 'jameswebb', 'planets'] },
    { id: 'maths', name: 'Maths', tags: ['math', 'geometry', 'mathtricks', 'fractals', 'puzzles'] },
    { id: 'history', name: 'History', tags: ['history', 'archaeology', 'ancientrome', 'ancientegypt', 'medieval'] },
    { id: 'nature', name: 'Nature', tags: ['wildlife', 'oceanlife', 'birds', 'insects', 'forest'] },
    { id: 'cooking', name: 'Cooking', tags: ['cooking', 'baking', 'recipe', 'streetfood', 'knifeskills'] },
    { id: 'sport', name: 'Sport', tags: ['climbing', 'gymnastics', 'athletics', 'cycling', 'tabletennis'] },
    { id: 'engineering', name: 'Engineering', tags: ['engineering', 'robotics', 'woodworking', 'machining', 'bridges'] },
    { id: 'art', name: 'Art and film', tags: ['painting', 'pottery', 'architecture', 'animation', 'filmmaking'] },
    { id: 'music', name: 'Music', tags: ['jazz', 'classicalmusic', 'piano', 'musictheory', 'drumming'] },
    { id: 'places', name: 'Places', tags: ['geography', 'travel', 'cityscape', 'mountains', 'maps'] },
    { id: 'chess', name: 'Chess', tags: ['chess', 'chesspuzzle', 'chesstactics', 'chessendgame'] }
  ];
})(globalThis.BrainTease = globalThis.BrainTease || {});
