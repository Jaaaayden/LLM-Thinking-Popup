// Picks the built-in videos and checks that each one still plays when embedded:
//   node tools/build-videos.mjs          choose again from the channels below
//   node tools/build-videos.mjs --check  only recheck data/videos.json
// Reads public pages only, one at a time: a channel's feed of popular videos,
// the oEmbed address (does it exist, may it be embedded) and the embed page
// (length, and no age or country limit where this runs).
import fs from 'node:fs';

const CHANNELS = {
  science: {
    minutephysics: 'UCUHW94eEFW7hkUMVaZz4eDg', SciShow: 'UCZYTClx2T1of7BRZ86-8fow', AsapSCIENCE: 'UCC552Sd-3nyi_tk2BudLUzA', 'TED-Ed': 'UCsooa4yRKGN_zEE8iknghZA',
    'Steve Mould': 'UCEIwxahdLz7bap-VDs9h35A', 'The Action Lab': 'UC1VLQPn9cYSqx8plbk9RxxQ', Veritasium: 'UCHnyfMqiRRG1u-2MsSQLbXA'
  },
  space: {
    'SciShow Space': 'UCrMePiHCWG4Vwqv3t7W9EFg', Astrum: 'UC-9b7aDP6ZN0coj9-xFnrtw', ESA: 'UCIBaDdAbGlFDeS33shmlD0A',
    NASA: 'UCLA_DiR1FfKNvjuUpBHmylQ', 'Dr. Becky': 'UCYNbYGl89UUowy8oXkipC-Q'
  },
  maths: {
    Numberphile: 'UCoxcjq-8xIDTYp3uz647V5A', 'Stand-up Maths': 'UCSju5G2aFaWMqn-_0YBtq5A', '3Blue1Brown': 'UCYO_jab_esuFRV4b17AJtAw'
  },
  history: {
    'History Matters': 'UC22BdTgxefuvUivrjesETjg', 'Simple History': 'UC510QYlOlKNyhy_zdQxnGYw', 'Extra History': 'UCCODtTcd5M1JavPCOr_Uydg',
    NativLang: 'UCMk_WSPy3EE16aK5HLzCJzw'
  },
  nature: {
    'Deep Look': 'UC-3SbfTPJsL8fJAPKiVqBLg', 'BBC Earth': 'UCwmZiChSryoWQCZMIQezgTg', 'National Geographic': 'UCpVm7bg6pXKo1Pr6k5kxG9A',
    MinuteEarth: 'UCeiYXex_fwgYDonaTcSIk6w'
  },
  cooking: {
    'Food Wishes': 'UCRIZtPl9nb9RiXc9btSTQNw', Tasty: 'UCJFp8uSYCjXOMnkUyb3CQ3Q', 'Adam Ragusea': 'UC9_p50tH3WmMslWRWKnM7dQ',
    'Joshua Weissman': 'UChBEbMKI1eCcejTtmI32UEw'
  },
  sport: {
    Olympics: 'UCTl3QQTvqHFjurroKxexy2Q', 'World Athletics': 'UCQk7fWv15ChjMJLCRVmtApw', 'Red Bull': 'UCblfuW_4rakIf2h6aqANefA',
    GCN: 'UCuTaETsuCOkJ0H_GAztWt0Q', NBA: 'UCWJ2lWNubArHWmf3FIHbfcQ'
  },
  engineering: {
    'Practical Engineering': 'UCMOqf8ab-42UUQIdVoKwjlQ', 'Real Engineering': 'UCR1IuLEqb6UEA_zQ81kwXfg', 'Mark Rober': 'UCY1kMZp36IQSyNx_9h4mpCg',
    'Tom Scott': 'UCBa659QWEk1AI4Tg--mrJ2A', Wintergatan: 'UCcXhhVwCT6_WqjkEniejRJQ'
  },
  art: {
    Nerdwriter1: 'UCJkMlOu7faDgqh4PfzbpLdg', 'Every Frame a Painting': 'UCjFqcJQXGZ6T6sxyFB-5i6A', 'Museum of Modern Art': 'UC9CswYtb5rL31CHwyVoyJvQ',
    'The Art Assignment': 'UCmQThz1OLYt8mb2PU540LOA', 'Great Art Explained': 'UCePDFpCr78_qmVtpoB1Axaw'
  },
  music: {
    'David Bennett': 'UCz2iUx-Imr6HgDC3zAFpjOw', Polyphonic: 'UCXkNod_JcH7PleOjwK_8rYQ', '12tone': 'UCTUtqcDkzw7bisadh6AOx5w',
    'Adam Neely': 'UCnkp4xDOwqqJD7sSM3xdUiQ', 'Andrew Huang': 'UCdcemy56JtVTrsFIOoqvV8g'
  },
  places: {
    'Half as Interesting': 'UCuCkxoKLYO_EQ2GeFtbM_bw', 'CGP Grey': 'UC2C_jShtL725hvbm1arSV9w', RealLifeLore: 'UCP5tjEmvPItGyLhmjdwP7Ww',
    Wendover: 'UC9RM-iSvTu1uPJb8X5yp3EQ', 'Geography Now': 'UCmmPgObSUPw1HL2lq6H4ffA'
  },
  chess: {
    agadmator: 'UCL5YbN5WLFD8dLIegT5QAbA', ChessNetwork: 'UCCDOQrpqLqKVcTCKzqarxLg', GothamChess: 'UCQHX6ViZmPsWiYSFAyS0a3Q'
  }
};
const PER_CHANNEL = 9;
const SECONDS = [45, 12 * 60]; // a wait is short
// Popular uploads lean on shock, and this plays while someone works.
const SKIP = /\b(sex\w*|masturbat\w*|mating|massacre|rampage|punishments?|tsunami|transplant|kamikaze|assassination|depression|paxi|nude|naked|porn\w*|rape\w*|suicid\w*|orgasm\w*|penis|vagina\w*|fuck\w*|shit\w*|murder\w*|executi\w*|holocaust|nazi\w*|hitler|terroris\w*|tortur\w*|trump|biden|israel\w*|gaza|ukrain\w*|abortion|covid|coronavirus|drugs?|cocaine|snipers?|tits?|kill(ed|s|ing)?|dea(d|th)|die[sd]?|war|boner|poop|trailer|livestream|live stream)\b/i;

const FILE = new URL('../data/videos.json', import.meta.url);
const pause = () => new Promise((resolve) => setTimeout(resolve, 250));
async function get(url) {
  await pause();
  const response = await fetch(url, { headers: {
    'accept-language': 'en-US', 'user-agent': 'Mozilla/5.0 (compatible; BrainTease video check)',
    referer: 'https://chatgpt.com/' // the player refuses a page that names no site, as in the card
  } });
  return response.ok ? response.text() : null;
}

const plain = (text) => text.replace(/&(amp|quot|lt|gt|#39);/g, (_, name) => ({ amp: '&', quot: '"', lt: '<', gt: '>', '#39': "'" }[name]));

async function popular(channelId) {
  const feed = await get(`https://www.youtube.com/feeds/videos.xml?playlist_id=UULP${channelId.slice(2)}`); // without shorts
  return [...(feed || '').matchAll(/<yt:videoId>([\w-]{11})<\/yt:videoId>[\s\S]*?<media:title>([^<]*)</g)]
    .map(([, id, title]) => ({ id, title: plain(title) }));
}

// null for a video that is gone or may not be embedded.
async function check(id) {
  if (!await get(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`)) return null;
  const page = await get(`https://www.youtube.com/embed/${id}`);
  const status = page?.match(/previewPlayabilityStatus\\?":\{\\?"status\\?":\\?"(\w+)\\?",\\?"playableInEmbed\\?":(\w+)/);
  if (status?.[1] !== 'OK' || status[2] !== 'true') return null;
  return { seconds: Number(page.match(/videoDurationSeconds\\?":\\?"(\d+)/)?.[1]) || 0 };
}

let rows = []; // [id, topic, channel, seconds, title]
if (process.argv.includes('--check')) {
  for (const row of JSON.parse(fs.readFileSync(FILE, 'utf8')).videos.filter((r) => !SKIP.test(r[4]))) {
    if (await check(row[0])) rows.push(row); else console.log('gone:', row[0], row[4]);
  }
} else {
  for (const [topic, channels] of Object.entries(CHANNELS)) {
    for (const [channel, channelId] of Object.entries(channels)) {
      const found = [];
      let blocked = 0;
      for (const { id, title } of await popular(channelId)) {
        if (found.length >= PER_CHANNEL) break;
        if (SKIP.test(title) || rows.some((r) => r[0] === id)) continue;
        const ok = await check(id);
        if (!ok) { blocked++; continue; }
        if (ok.seconds >= SECONDS[0] && ok.seconds <= SECONDS[1]) found.push([id, topic, channel, ok.seconds, title]);
      }
      rows.push(...found);
      console.log(topic, channel, found.length, blocked ? `(${blocked} not embeddable)` : '');
    }
  }
}
const checked = new Date().toISOString().slice(0, 10);
fs.writeFileSync(FILE, `{"checked":"${checked}","videos":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`);
console.log(`${rows.length} videos, checked ${checked}`);
