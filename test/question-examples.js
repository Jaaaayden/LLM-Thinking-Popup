// Endings of AI replies, labelled by hand before the rule in
// src/content/question-rule.js was written.
//   ask   true: the AI cannot go on without the user. false: it has finished,
//         also when it closes with an optional offer.
//   held  true for the 12 examples the rule was not tuned on, 6 of each label,
//         picked by a hash of their text before the rule existed.
// Text is written the way src/content/reply-text.js reads a page: one line per
// paragraph, heading or table row, "- " or "1. " before list items and "> "
// before quotes and code.
const LONG = 'Photosynthesis turns light, water and carbon dioxide into sugar and oxygen. In the thylakoid membranes, chlorophyll absorbs light and splits water, which releases oxygen and charges ATP and NADPH. In the stroma, the Calvin cycle spends that energy to fix carbon dioxide into sugar. ';

module.exports = [
  // The AI is blocked.
  { ask: true, text: 'Which subject do you want to plan for?\nA) Maths\nB) Biology\nC) History\nD) Something else' },
  { ask: true, held: true, text: 'Before I build the schedule, one question:\nHow many hours a day can you study?\n- Less than 1\n- 1 to 2\n- 3 or more' },
  { ask: true, text: 'Sure! What is your budget, and when do you want to travel?' },
  { ask: true, held: true, text: 'I don\'t see an attachment. Could you upload the file again?' },
  { ask: true, text: 'Happy to help with that. A few questions first:\n1. Who is the audience?\n2. How long should it be?\n3. Is there a tone you prefer?' },
  { ask: true, held: true, text: 'Question 1 of 5\nWhich planet has the most moons?\nA. Jupiter\nB. Saturn\nC. Neptune\nD. Mars\nReply with a letter.' },
  { ask: true, text: 'This will permanently delete 14 files. Do you want me to continue?' },
  { ask: true, text: 'Do you mean Paris, France or Paris, Texas?' },
  { ask: true, text: 'Got it. Which version of Python are you using?' },
  { ask: true, text: 'Hello! How can I help you today?' },
  { ask: true, text: 'I found two people with that name. Which one do you mean?\n- Alex Kim, Finance\n- Alex Kim, Design' },
  { ask: true, text: 'To pick the right test I need to know one thing: are your two groups made up of the same people, measured twice, or of different people?' },
  { ask: true, held: true, text: '¿Qué tema quieres estudiar primero?\n- Álgebra\n- Geometría\n- Estadística' },
  { ask: true, text: '在制定计划之前，我需要了解一下：你每天有多少时间学习？\n1. 不到1小时\n2. 1到2小时\n3. 3小时以上' },
  { ask: true, text: 'Gern! Für welches Fach soll ich den Plan erstellen?' },
  { ask: true, text: 'Please paste the error message you are getting, and I\'ll take a look.' },
  { ask: true, text: 'Let\'s start with the first problem.\nSolve 3x + 7 = 22. What is x?' },
  { ask: true, text: 'I can write this in two ways:\n1. A short email, about 80 words\n2. A formal letter, about 300 words\nWhich would you like?' },
  { ask: true, held: true, text: 'Quick check before I start. Should the report cover the whole company or just your team? The two need different data, so I would rather ask now than redo it.' },
  { ask: true, text: 'What time zone are you in?' },
  { ask: true, held: true, text: 'I can\'t open that link. Can you paste the text here instead?' },
  { ask: true, text: 'Here is the plan:\n1. Rename the table\n2. Move the old rows\n3. Drop the old column\nShall I go ahead?' },
  { ask: true, text: 'Just to confirm: you want the meeting moved to Friday at 3 pm, right?' },
  { ask: true, text: 'Which of these fits you best?\n☐ I study in the morning\n☐ I study at night\n☐ It changes every day\nPick one and I\'ll build the plan around it.' },
  { ask: true, text: 'Great, thanks. And how confident do you feel about each topic, from 1 to 5?\n- Limits\n- Derivatives\n- Integrals' },
  { ask: true, text: 'D\'accord. Quel est ton niveau actuel en anglais ?' },
  // The AI has finished.
  { ask: false, held: true, text: `${LONG}\n${LONG}\nWant me to add examples?` },
  { ask: false, text: `${LONG}\nWould you like a diagram of the two stages?` },
  { ask: false, held: true, text: `${LONG}\n${LONG}` },
  { ask: false, text: 'The capital of Peru is Lima. Want to know more about its history?' },
  { ask: false, held: true, text: 'Done. I moved the meeting to Friday at 3 pm. Anything else?' },
  { ask: false, text: '12 x 13 = 156.' },
  { ask: false, text: 'Hi Sam,\nThanks for the update. Could we meet on Friday to go over the numbers?\nBest,\nJordan' },
  { ask: false, text: 'Here are five interview questions:\n1. What drew you to this role?\n2. How do you handle conflict?\n3. What would your last manager say about you?\n4. When did you last change your mind?\n5. What do you want to learn next?' },
  { ask: false, text: 'Here is the function:\nfunction add(a, b) { return a + b; }\nIt returns the sum of two numbers. Let me know if you want types added.' },
  { ask: false, text: 'Yes, you can freeze it for up to three months. Thaw it overnight in the fridge.' },
  { ask: false, text: 'Three good options:\n- Notion, best for teams\n- Obsidian, best for local files\n- Apple Notes, best if you want it simple\nIf you tell me how you work, I can narrow it down.' },
  { ask: false, held: true, text: 'Here\'s a shorter version:\nWe ship on Monday. Tests pass, docs are ready, and support has been briefed.\nWant it more formal?' },
  { ask: false, text: 'Why did the chicken cross the road? To get to the other side!' },
  { ask: false, text: 'The bug was a missing await on line 14. I fixed it and the tests pass now. Would you like me to add a regression test?' },
  { ask: false, text: 'To be, or not to be, that is the question: whether \'tis nobler in the mind to suffer the slings and arrows of outrageous fortune.' },
  { ask: false, text: 'El agua hierve a 100 °C al nivel del mar. ¿Quieres que te explique por qué cambia con la altura?' },
  { ask: false, text: 'Your schedule:\n- Monday: limits, 1 hour\n- Tuesday: derivatives, 1 hour\n- Wednesday: rest\n- Thursday: integrals, 1 hour\n- Friday: practice test\nDoes this work for you, or should I shift anything?' },
  { ask: false, text: 'It means "How are you?" in French.' },
  { ask: false, text: 'Title ideas:\n- Who Moved My Deadline?\n- The Quiet Quarter\n- What Comes After Growth?' },
  { ask: false, text: `Short answer: yes.\n${LONG}\nWhat part of this is your class covering right now?` },
  { ask: false, text: '法国的首都是巴黎。需要我介绍一下它的历史吗？' },
  { ask: false, text: 'I ran the script. It printed 42 lines and finished with no errors.' },
  { ask: false, held: true, text: 'Practice quiz\n1. What is a limit?\n2. State the chain rule.\n3. When is a function continuous?\nAnswers\n1. The value a function approaches.\n2. The derivative of the outside times the derivative of the inside.\n3. When the limit equals the value at every point.' },
  { ask: false, text: 'I can\'t help with that, but I can suggest safer ways to clean the drain.' },
  { ask: false, text: 'Paris is about 340 km from London in a straight line. By train it takes about 2 hours 20 minutes. Are you planning a trip?' },
  { ask: false, text: 'Sure, here is a haiku:\nFrost on the window\nthe kettle begins to sing\nwho else is awake?' },
  { ask: false, text: 'You\'re welcome! Good luck with the exam.' },
  { ask: false, text: 'I saved the file as report.docx. Do you want a PDF version too?' },
  { ask: false, text: 'The answer is x = 5.\n3x + 7 = 22, so 3x = 15, so x = 5.\nReady for the next one?' },
  { ask: false, held: true, text: 'Pick a strong password: at least 14 characters, not used anywhere else. A password manager can make one for you.' },
  // Added after the first scores: a question the AI wrote for somebody else.
  { ask: false, text: 'Here\'s a text you can send:\nHey, are you free on Friday?' },
  { ask: false, text: 'You could write:\n> Would you be open to a call this week, and which day suits you?' },
  { ask: true, text: 'Quick question:\nIs this for a class or for work?' },
  // Seen on the live sites on 2026-12-27 and scored before any change: both
  // right, but the notes left out the text of Gemini's first three choices.
  { ask: true, live: true, text: 'How far away is the exam or deadline you\'re planning your study schedule around?\nA. Less than 1 week\nB. 1 to 4 weeks\nC. 1 to 3 months\nD. More than 3 months, or no fixed date' },
  { ask: true, live: true, text: 'When building a weekly study schedule for a heavy exam period, which approach best prevents falling behind when a topic takes longer than expected?\nA) ...\nB) ...\nC) ...\nD) Planning only one day at a time so you never have to revise a weekly plan\nReply with your choice (A, B, C, or D) whenever you\'re ready.' }
];
