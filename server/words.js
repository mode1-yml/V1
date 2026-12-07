// Words for Scribble Race, by difficulty.
// With GEMINI_API_KEY set, Gemini writes fresh words for the chosen theme.
// Without it (or if the call fails), the built-in lists below are used.

const BUILTIN = {
  easy: [
    'apple', 'banana', 'house', 'tree', 'car', 'sun', 'cat', 'dog', 'fish', 'boat', 'star', 'flower', 'moon', 'ball', 'cake', 'egg',
    'hat', 'shoe', 'sock', 'cup', 'book', 'door', 'key', 'bed', 'chair', 'table', 'clock', 'phone', 'pizza', 'cookie', 'bird', 'frog',
    'duck', 'pig', 'cow', 'bee', 'snake', 'spider', 'heart', 'cloud', 'rain', 'snowman', 'kite', 'drum', 'bell', 'candle', 'lamp',
    'pencil', 'ice cream', 'balloon', 'robot', 'ghost', 'crown', 'rocket', 'train', 'bus', 'bike', 'smile', 'eye', 'hand', 'nose',
    'tooth', 'mouse', 'lion', 'bear', 'whale', 'turtle', 'carrot', 'grapes', 'cherry', 'lemon', 'donut', 'bread', 'milk', 'sandwich',
    'umbrella', 'glasses', 'ring', 'gift', 'flag', 'tent', 'leaf', 'mushroom', 'rainbow', 'fire', 'bone', 'socks', 'window', 'box',
    'spoon', 'fork', 'knife', 'bucket', 'ladder', 'shark', 'owl', 'pear', 'corn', 'tv', 'computer', 'guitar', 'piano', 'sword',
  ],
  medium: [
    'castle', 'dragon', 'pirate', 'volcano', 'island', 'bridge', 'butterfly', 'octopus', 'penguin', 'giraffe', 'kangaroo', 'dinosaur',
    'unicorn', 'mermaid', 'wizard', 'vampire', 'skeleton', 'zombie', 'astronaut', 'telescope', 'microscope', 'helicopter', 'submarine',
    'lighthouse', 'windmill', 'waterfall', 'tornado', 'lightning', 'campfire', 'treasure', 'compass', 'backpack', 'skateboard',
    'roller coaster', 'ferris wheel', 'hot air balloon', 'parachute', 'scarecrow', 'sandcastle', 'igloo', 'pyramid', 'cactus',
    'palm tree', 'snail', 'jellyfish', 'peacock', 'flamingo', 'hedgehog', 'raccoon', 'squirrel', 'chameleon', 'crab', 'lobster',
    'popcorn', 'spaghetti', 'hamburger', 'hot dog', 'pancake', 'watermelon', 'pineapple', 'birthday', 'fireworks', 'wedding',
    'magnet', 'battery', 'toothbrush', 'hairdryer', 'headphones', 'microphone', 'camera', 'calendar', 'envelope', 'stapler',
    'trophy', 'medal', 'anchor', 'chimney', 'fountain', 'statue', 'traffic light', 'mailbox', 'swing', 'slide', 'trampoline',
    'basketball', 'football', 'bowling', 'archery', 'karate', 'surfing', 'skiing', 'fishing', 'juggling', 'sneeze', 'yawn',
    'tattoo', 'beard', 'mustache', 'ponytail', 'superhero', 'knight', 'ninja', 'chef', 'doctor', 'farmer', 'firefighter',
  ],
  hard: [
    'black hole', 'gravity', 'evolution', 'jet lag', 'déjà vu', 'nightmare', 'daydream', 'echo', 'shadow', 'reflection',
    'time travel', 'invisible', 'electricity', 'friendship', 'jealousy', 'freedom', 'democracy', 'recycling', 'global warming',
    'solar eclipse', 'northern lights', 'stock market', 'traffic jam', 'social media', 'virtual reality', 'artificial intelligence',
    'password', 'wifi', 'screenshot', 'selfie stick', 'group chat', 'homework', 'procrastination', 'insomnia', 'hiccups',
    'brain freeze', 'sunburn', 'goosebumps', 'stage fright', 'fairy tale', 'happily ever after', 'cold shoulder', 'piece of cake',
    'raining cats and dogs', 'elephant in the room', 'butterflies in stomach', 'needle in a haystack', 'tip of the iceberg',
    'hide and seek', 'musical chairs', 'tug of war', 'rock paper scissors', 'speed limit', 'lost and found', 'hall of fame',
    'quicksand', 'avalanche', 'earthquake', 'tsunami', 'mirage', 'constellation', 'photosynthesis', 'skeleton key', 'ventriloquist',
    'origami', 'hibernation', 'migration', 'metamorphosis', 'pickpocket', 'sleepwalking', 'birthday surprise', 'zero gravity',
    'midlife crisis', 'chain reaction', 'ghost town', 'self-checkout', 'lullaby', 'blindfold', 'crossroads', 'domino effect',
  ],
};

export const THEMES = [
  ['mixed', 'Anything'], ['animals', 'Animals'], ['food', 'Food & drinks'], ['home', 'Around the house'], ['places', 'Places & buildings'],
  ['actions', 'Actions & verbs'], ['nature', 'Nature & weather'], ['sports', 'Sports & games'], ['jobs', 'Jobs & people'],
  ['fantasy', 'Fantasy & myths'], ['popculture', 'Movies, games & pop culture'], ['science', 'Science & space'],
  ['holidays', 'Holidays & festivals'], ['india', 'Indian life & culture'], ['kids', 'Super easy (kids)'],
];
const THEME_TEXT = Object.fromEntries(THEMES);

const API_BASE = process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com';
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
export const aiEnabled = () => !!process.env.GEMINI_API_KEY;

const cache = new Map(); // theme -> { at, words: {easy, medium, hard} }
const CACHE_MS = 30 * 60 * 1000;

// Latin letters only, so guesses can be compared after stripping accents
const okWord = (w) => typeof w === 'string' && /^[a-zà-ÿ][a-zà-ÿ' -]{0,28}[a-zà-ÿ]$/i.test(w.trim()) && w.trim().split(/\s+/).length <= 4;
function cleanList(list) {
  const seen = new Set();
  const out = [];
  for (const w of Array.isArray(list) ? list : []) {
    if (!okWord(w)) continue;
    const t = w.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!seen.has(t)) { seen.add(t); out.push(t); }
  }
  return out;
}

async function askGemini(theme, n) {
  const prompt = `You pick words for a drawing-and-guessing party game: one player draws the word, the others race to guess it.
Theme: ${THEME_TEXT[theme] || 'Anything'}.
Give ${n} words for each difficulty:
- "easy": very common, concrete things anyone can draw in a few lines (single words like "apple", "rocket").
- "medium": less common objects, animals, places or simple actions, sometimes two words ("lighthouse", "roller coaster").
- "hard": still drawable but tricky: compound ideas, phrases, idioms or concepts ("black hole", "stage fright").
Rules: lowercase, 1 to 4 words, letters and spaces only, family friendly, no repeats, avoid the most obvious picks so games feel fresh. Variety seed: ${Math.random().toString(36).slice(2, 8)}.`;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(`${API_BASE}/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 1,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: { easy: { type: 'ARRAY', items: { type: 'STRING' } }, medium: { type: 'ARRAY', items: { type: 'STRING' } }, hard: { type: 'ARRAY', items: { type: 'STRING' } } },
            required: ['easy', 'medium', 'hard'],
          },
        },
      }),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const json = JSON.parse(text);
    const words = { easy: cleanList(json.easy), medium: cleanList(json.medium), hard: cleanList(json.hard) };
    if (words.easy.length < 3 || words.medium.length < 3 || words.hard.length < 3) throw new Error('Gemini returned too few words');
    return words;
  } finally {
    clearTimeout(t);
  }
}

/** Built-in words, copied so a game can remove words it used. */
export const builtinWords = () => ({ easy: [...BUILTIN.easy], medium: [...BUILTIN.medium], hard: [...BUILTIN.hard] });

/**
 * Fresh AI words for a theme, or null when AI is off or fails.
 * `need` = how many words of each level the game wants.
 */
export async function aiWords(theme, need = 12) {
  if (!aiEnabled()) return null;
  const hit = cache.get(theme);
  if (hit && Date.now() - hit.at < CACHE_MS && Math.min(hit.words.easy.length, hit.words.medium.length, hit.words.hard.length) >= need) {
    // reuse, but refresh in the background so the next game gets new words
    if (!hit.refreshing) { hit.refreshing = true; askGemini(theme, 30).then((w) => cache.set(theme, { at: Date.now(), words: w })).catch(() => { hit.refreshing = false; }); }
    return { easy: [...hit.words.easy], medium: [...hit.words.medium], hard: [...hit.words.hard] };
  }
  try {
    const words = await askGemini(theme, Math.max(20, Math.min(40, need + 8)));
    cache.set(theme, { at: Date.now(), words });
    return { easy: [...words.easy], medium: [...words.medium], hard: [...words.hard] };
  } catch (e) {
    console.warn('[words] Gemini unavailable, using built-in words:', e.message);
    return null;
  }
}
