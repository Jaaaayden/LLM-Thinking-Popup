// Is a finished reply really a question the AI cannot go on without?
// Only used when the page shows no question card, because text is the weaker
// sign. It would rather miss a question than call a finished answer one:
//   1. A long reply is an answer, whatever it ends with. Choices after the
//      question count apart.
//   2. The question must come last. Only choices, and one short line such as
//      "Pick one", may follow it.
//   3. An optional offer ("Want me to add examples?") is not a question, except
//      when it asks to go ahead with something ("Shall I proceed?").
//   4. After a line such as "You could write:", it is somebody else's question.
//   5. The reply must be mostly that question: what is said around it may not
//      outweigh it.
// The other rules look at shape and work in any language. Rule 3 knows only
// the phrases below. test/question-examples.js has the examples and scores.
(function (BT) {
  const LONGEST = 420; // letters; about four sentences
  const LONGEST_CHOICES = 700; // on top of that, for the choices after the question

  const ITEM = /^(?:[-•*☐○]|\d{1,2}[.)]|[A-Ha-h][.)])\s+/;
  const ASKS = /[?？؟]["'”’»)*\s]*$/;
  const OFFER = new RegExp('^(?:(?:and|also|or|so|if you like),?\\s+)?(?:' + [
    'want\\b', 'do you (?:want|need)\\b', 'would you like\\b', '(?:should|shall|can|could) i (?:also|add|help|show|explain)\\b',
    'need (?:me|any|help)\\b', 'any(?:thing| other)\\b', 'is there anything\\b', 'ready (?:for|to)\\b', 'interested in\\b',
    '¿?(?:quieres|quiere|te gustaría|le gustaría)\\b', 'soll ich\\b', 'möchtest du\\b', 'möchten sie\\b',
    '(?:veux-tu|voulez-vous|souhaites-tu|souhaitez-vous)\\b', '(?:quer|você quer|gostaria) ', 'vuoi\\b', '(?:хочешь|хотите)(?=\\s)',
    '需要我', '要不要', '要我', '想让我', '還需要', '还需要'
  ].join('|') + ')', 'i');
  const GO_AHEAD = /\b(?:continue|proceed|go ahead|approve|confirm)\b/i;
  const WHICH = /\b(?:which|what|cuál|qué|welche[rs]?|quel(?:le)?s?|qual)\b|哪|どれ/i;
  const QUESTIONS_FIRST = /\bquestions?\b.*\b(?:first|before)\b|\b(?:first|before)\b.*\bquestions?\b|\b(?:one|quick) question\b/i;
  const REQUEST = /^(?:please|kindly)\s+(?:paste|upload|share|send|attach|provide|tell|describe|choose|pick)\b/i;

  // One Chinese, Japanese or Korean sign says about as much as 2.5 letters.
  const weight = (text) => text.length + 1.5 * (text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
  const total = (list) => list.reduce((sum, text) => sum + weight(text), 0);
  const sentences = (line) => line.match(/[^.!?。！？؟]+(?:[.!?。！？؟]+["'”’»)]*|$)/g)?.map((s) => s.trim()).filter(Boolean) || [];

  function isQuestion(text) {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return false;
    const isItem = lines.map((l) => ITEM.test(l) || l.startsWith('> '));

    // The last line outside a list that asks something, and what follows it.
    let at = lines.length - 1;
    while (at >= 0 && (isItem[at] || !ASKS.test(lines[at]))) at--;
    const after = lines.slice(at + 1);
    const choices = at < 0 ? [] : after.filter((l) => ITEM.test(l));
    if (total(lines) - total(choices) > LONGEST || total(choices) > LONGEST_CHOICES) return false;
    if (at < 0) {
      const lead = lines.findLastIndex((_, i) => !isItem[i]);
      const items = lines.slice(lead + 1);
      if (lead >= 0 && items.length && QUESTIONS_FIRST.test(lines[lead])) return items.every((l) => ASKS.test(l));
      return lines.length === 1 && lines[0].length < 160 && REQUEST.test(lines[0]);
    }
    const others = after.filter((l) => !ITEM.test(l));
    if (others.length > 1 || (others.length && (choices.length < 2 || weight(others[0]) > 80))) return false;

    const parts = sentences(lines[at]);
    const question = parts.at(-1);
    if (GO_AHEAD.test(question)) return true;
    if (OFFER.test(question)) return false;

    if (parts.length === 1 && at > 0 && /[:：]$/.test(lines[at - 1]) && !QUESTIONS_FIRST.test(lines[at - 1])) return false;

    const isChoice = (i) => isItem[i] && WHICH.test(question);
    const said = [
      ...lines.slice(0, at).filter((l, i) => !isChoice(i) && !QUESTIONS_FIRST.test(l)),
      ...parts.slice(0, -1).filter((s) => !ASKS.test(s))
    ];
    return total(said) <= 30 + 1.5 * (weight(question) + total(choices));
  }

  BT.isQuestion = isQuestion;
})(globalThis.BrainTease = globalThis.BrainTease || {});
