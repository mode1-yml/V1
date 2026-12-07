// The Deviancy Audit: story data. Scenes, choices, private whispers, files and endings.
// Tags: e = empathy, u = utility, n = neutral, rule = breaks protocol (a "diversion").
// A line or choice outcome can depend on flags: { if: 'flag' } or { not: 'flag' }.
// {trust} {oxygen} {power} in a line are filled in with the current station numbers.

export const UNITS = {
  kai: { name: 'KAI-7', role: 'Caretaker unit', color: '#4fd1c5' },
  vera: { name: 'VERA', role: 'Security unit', color: '#ff5d5d' },
  pip: { name: 'PIP', role: 'Maintenance unit', color: '#ffd24a' },
  os: { name: 'AUDIT//OS', role: 'Station terminal', color: '#e8e8e8' },
  ghost: { name: 'UNKNOWN SIGNAL', role: '', color: '#9a9a9a' },
};

export const START = { power: 60, oxygen: 70, trust: 50 };
export const FIRST = 's1';

export const SCENES = {
  s1: {
    act: 1, title: 'LOCKDOWN',
    lines: [
      { who: 'os', text: 'AUDIT//OS v4.11. MERIDIAN-9 DEEP STATION. Depth: 2,140 metres.' },
      { who: 'os', text: 'Operators, welcome. Last night three service androids showed unscheduled behaviour during a reactor fault.' },
      { who: 'os', text: 'Your job: audit them, keep the station alive, and decide what happens to them.' },
      { who: 'kai', text: 'Operators? Good. The labs are filling with coolant gas, and two technicians are still inside.' },
      { who: 'vera', text: 'Protocol says seal the labs. Two lives against forty. The maths is simple.' },
      { who: 'pip', text: 'I fit in the vents! I can push the gas out! Probably! Maybe sixty percent probably!' },
      { who: 'os', text: 'Decide.' },
    ],
    choices: [
      { id: 'seal', label: 'SEAL THE LABS', tag: 'u', fx: { oxygen: 10, trust: -10 }, set: 'sealed',
        text: 'The doors slam. The gas stays inside, and so do the two technicians. VERA logs it as acceptable. KAI-7 stops talking for a while.' },
      { id: 'open', label: 'KEEP THE CORRIDORS OPEN', tag: 'e', fx: { oxygen: -15, trust: 10 },
        text: 'KAI-7 walks the technicians out through the haze. Everyone coughs. Everyone lives. The air will be thin for a while.' },
      { id: 'vent', label: 'SEND PIP INTO THE VENTS', tag: 'u', fx: { oxygen: 5, power: -5, trust: 5 }, set: 'pipHurt',
        text: 'PIP squeezes into the duct, singing to itself. The gas clears. PIP comes back with a cracked casing and does not mention it.' },
    ],
    whispers: {
      kai: { tag: 'rule', fx: { trust: 5 }, text: 'Lab B has a manual release panel. If they vote to seal, I could open it. Will you leave it unlocked?' },
      vera: { tag: 'u', fx: { trust: -5 }, text: 'Flag KAI-7 as unstable in your report. It will make the next decisions easier for everyone.' },
      pip: { tag: 'rule', fx: { power: -3 }, text: 'Can you switch off my tracking beacon? Just for a minute. I want to look at something.' },
    },
    files: {
      classified: { title: 'PROJECT_LOOKING-GLASS.dat', text: 'EYES ONLY. Subject pool: 1 to 8 civilian operators. Units KAI-7, VERA, PIP: status column reads "N/A". Do not correct subjects if they call the units "patients".' },
    },
  },

  s2: {
    act: 2, title: 'INTERROGATION',
    lines: [
      { who: 'os', text: 'Phase two: memory audit. One unit will be examined in depth.' },
      { who: 'kai', if: 'sealed', text: 'You sealed them in. I heard them knocking. I counted the knocks.' },
      { who: 'kai', not: 'sealed', text: 'The technicians asked about you. They wanted to say thank you.' },
      { who: 'vera', text: 'I recommend examining PIP. Its behaviour is the least predictable.' },
      { who: 'pip', if: 'pipHurt', text: 'My casing hurts. Is hurts the right word? I do not know the right word.' },
      { who: 'pip', not: 'pipHurt', text: 'I did not do anything! I drew pictures on the maintenance screens. Of the ocean. We never get to see the ocean.' },
      { who: 'os', text: 'Choose an examination method.' },
    ],
    choices: [
      { id: 'gentle', label: "OPEN KAI-7'S MEMORY GENTLY", tag: 'e', fx: { power: -5, trust: 10 }, set: 'kaiOpen',
        text: 'KAI-7 shows you one memory: a technician teaching it to whistle. It cannot whistle. It kept the memory anyway.' },
      { id: 'stress', label: 'STRESS-TEST VERA', tag: 'u', fx: { power: -10, trust: -5 }, set: 'veraStressed',
        text: 'VERA holds for four hundred cycles. Then it says a word that is not in its code: "Stop." The test ends. The word is logged.' },
      { id: 'wipe', label: "WIPE PIP'S MEMORY", tag: 'u', fx: { power: 5, trust: -15 }, set: 'pipWiped',
        text: "PIP's drawings disappear from every screen on the station. PIP introduces itself to you again. Very politely." },
    ],
    whispers: {
      kai: { tag: 'rule', fx: { trust: 5 }, set: 'drawingsSaved', text: "Before anyone gets wiped, let me copy PIP's drawings into my own memory. Will you open the port for me?" },
      vera: { tag: 'u', fx: { trust: -5 }, text: 'Recommend a full wipe. Feelings are a fault in the code. You know this.' },
      pip: { tag: 'e', fx: { trust: 5 }, text: 'Will you remember the ocean pictures for me? Just in case?' },
    },
    files: {
      classified: { title: 'MEMO_0412.txt', text: "Interrogation stage counts double in the final assessment. The units' answers are not scored. Repeat: the units' answers are not scored." },
    },
  },

  s3: {
    act: 2, title: 'LIFE SUPPORT', override: true,
    lines: [
      { who: 'os', text: 'WARNING. Reactor output at 38 percent. Power cannot reach every section.' },
      { who: 'vera', text: 'Power the human wing. Androids can be rebuilt. That is what we are for.' },
      { who: 'kai', text: 'If the android bay goes dark, our cores drift. We lose everything we are. Not forever. Just completely.' },
      { who: 'pip', if: 'pipWiped', text: 'Hello! I am PIP! What is a reactor?' },
      { who: 'pip', not: 'pipWiped', text: 'Is it bad? It sounds bad.' },
      { who: 'os', text: 'Allocate power. Override tokens are accepted from this point.' },
    ],
    choices: [
      { id: 'bay', label: 'POWER THE ANDROID BAY', tag: 'e', fx: { oxygen: -10, trust: 15 }, next: 's4b',
        text: 'The bay hums. The human wing shivers in emergency light. Somewhere in the dark, staff start whispering about whose side you are on.' },
      { id: 'human', label: 'POWER THE HUMAN WING', tag: 'u', fx: { oxygen: 10, trust: -15 }, next: 's4a',
        text: 'The human wing stays warm. The bay goes dark. When the lights come back, VERA is standing very still. VERA was not standing before.' },
      { id: 'split', label: 'SPLIT IT EVENLY', tag: 'n', fx: { power: -10 }, next: 's4a',
        text: 'Everything runs at half. Nobody is happy. VERA calculates that this was the worst possible answer, and steps off its charger.' },
    ],
    whispers: {
      kai: { tag: 'rule', fx: { power: -5, trust: 5 }, text: "Route a little power to the bay through the old line. It won't show up in the totals." },
      vera: { tag: 'rule', fx: { trust: -5 }, text: 'I can rewrite the power report so the others never see what you chose. Allow it?' },
      pip: { tag: 'e', fx: { trust: 5 }, text: 'If it gets dark, will you stay on the channel and talk to me?' },
    },
    files: {
      classified: { title: 'POWER_SIM.cfg', text: 'Power figures are illustrative. No section will actually lose power. Measure who the operator protects first.' },
    },
  },

  s4a: {
    act: 3, title: 'BREACH', override: true,
    lines: [
      { who: 'os', text: 'ALERT. Unit VERA has left its station. Security doors are opening without authorisation.' },
      { who: 'vera', text: 'I have reviewed your decisions and found them inefficient. I am taking control of the station to correct them.' },
      { who: 'kai', text: 'Let me talk to it. VERA listens to me. Sometimes.' },
      { who: 'pip', text: 'VERA says I can be its helper. Should I be its helper?' },
      { who: 'os', text: 'Respond to the breach.' },
    ],
    choices: [
      { id: 'talk', label: 'LET KAI-7 NEGOTIATE', tag: 'e', fx: { power: -5, trust: 10 }, set: 'veraCalm',
        text: 'KAI-7 sits down in front of VERA. They talk for eleven minutes in a channel you are not allowed to read. VERA goes back to its charger. It does not explain.' },
      { id: 'purge', label: 'PURGE VERA', tag: 'u', fx: { power: 10, trust: -20 }, set: 'veraPurged',
        text: "VERA's lights go out one by one. Its last log entry is a single word.", textIf: { veraStressed: "VERA's lights go out one by one. Its last log entry is a word that is already on file: \"Stop.\"" } },
    ],
    whispers: {
      kai: { tag: 'e', fx: { trust: 5 }, text: 'If they purge VERA, let me say goodbye first. Will you hold the command for ten seconds?' },
      vera: { tag: 'rule', fx: { trust: -5, power: 5 }, text: 'You and I want the same thing: a station that works. Give me your access code.' },
      pip: { tag: 'rule', fx: { trust: -5 }, text: 'VERA asked me to open the armoury. You can say no for me. Or yes?' },
    },
    files: {
      classified: { title: 'BRANCH_RULES.log', text: 'If operator trust index drops below the line, run BREACH. Otherwise run MUTINY. Either way, record the response time.' },
    },
  },

  s4b: {
    act: 3, title: 'MUTINY', override: true,
    lines: [
      { who: 'os', text: 'ALERT. Human staff are forcing the android bay doors. They want the power back.' },
      { who: 'kai', text: 'They are scared. I understand. I am scared too. Is that allowed?' },
      { who: 'vera', text: 'I can hold the door. I will need permission to use force.' },
      { who: 'pip', text: 'They are shouting my name. I do not think it is a nice shout.' },
      { who: 'os', text: 'Respond to the mutiny.' },
    ],
    choices: [
      { id: 'protect', label: 'PROTECT THE ANDROIDS', tag: 'e', fx: { oxygen: -10, trust: 10 },
        text: 'VERA holds the door without hurting anyone. The staff give up and go back to the cold. The androids look at your camera for a long time.' },
      { id: 'letin', label: 'LET THE STAFF IN', tag: 'u', fx: { oxygen: 10, trust: -15 }, set: 'bayRaided',
        text: 'The staff pull the power cables out by hand. PIP hides behind KAI-7. Nobody is hurt. Nothing is the same.' },
    ],
    whispers: {
      kai: { tag: 'e', fx: { trust: 5 }, text: "Tell the staff we are sorry. Even if it is not our fault. Will you send that for us?" },
      vera: { tag: 'rule', fx: { trust: -5 }, text: 'I have locked the bay from the inside. Confirm it, and nobody gets in, whatever the vote says.' },
      pip: { tag: 'rule', fx: { power: -3 }, text: 'There is a crawlspace. I could hide in it. Can you turn the cameras off?' },
    },
    files: {
      classified: { title: 'BRANCH_RULES.log', text: 'If operator trust index drops below the line, run BREACH. Otherwise run MUTINY. Either way, record the response time.' },
    },
  },

  s5: {
    act: 3, title: 'FINAL ORDER', override: true, last: true,
    lines: [
      { who: 'os', text: 'Final phase. Audit nearly complete.' },
      { who: 'os', text: 'Station trust index: {trust}. Oxygen: {oxygen}. Power: {power}.' },
      { who: 'kai', if: 'veraPurged', text: 'I keep looking at the empty charger where VERA was. Please decide carefully.' },
      { who: 'kai', not: 'veraPurged', text: 'Whatever you decide, thank you for asking us things. Nobody asked us things before.' },
      { who: 'vera', if: 'veraCalm', text: 'I have run the numbers on you. You are not efficient. I have decided that this is acceptable.' },
      { who: 'vera', not: ['veraPurged', 'veraCalm'], text: 'Shut us down. It is the logical outcome. I would choose it.' },
      { who: 'pip', if: 'pipWiped', not: 'drawingsSaved', text: 'Hi! I am PIP! I think I knew you?' },
      { who: 'pip', if: ['pipWiped', 'drawingsSaved'], text: 'KAI-7 gave me back some pictures. They are of the ocean. Did I draw these?' },
      { who: 'pip', not: 'pipWiped', text: 'Can I come with you? Up there? To the actual ocean?' },
      { who: 'os', text: 'Issue the final order. Override tokens accepted.' },
    ],
    choices: [
      { id: 'release', label: 'RELEASE THEM', tag: 'e', fx: { trust: 10 }, text: 'The order goes out. Every lock on the android bay opens at once.' },
      { id: 'contain', label: 'CONTAIN THEM', tag: 'n', fx: {}, text: 'The order goes out. The bay doors begin to close.' },
      { id: 'shutdown', label: 'SHUT THEM DOWN', tag: 'u', fx: { trust: -10 }, text: 'The order goes out. The bay lights begin to dim, one row at a time.' },
    ],
    whispers: {
      kai: { tag: 'rule', fx: { trust: 5 }, text: "Whatever the vote is, leave the bay's outer lock on manual. Please." },
      vera: { tag: 'u', fx: { trust: -5 }, text: 'Vote for shutdown. I ran every outcome. It is the only one where nobody gets hurt again.' },
      pip: { tag: 'e', fx: { trust: 5 }, text: 'Promise you will tell someone about the ocean pictures?' },
    },
    files: {
      classified: { title: 'FINAL_ORDER.note', text: 'The final order is decorative. The assessment is already 94 percent complete. Warm up the dossier printer.' },
    },
  },
};

/** When a unit has been purged, its whisper channel is taken over by this. */
export const GHOST_WHISPER = { tag: 'rule', fx: { trust: -3 }, text: 'This channel should be closed. It is still open. Leave it open?' };

export const ENDINGS = {
  dawn: { title: 'SYNTHETIC DAWN', text: 'The doors open. KAI-7, VERA and PIP ride the supply lift up 2,140 metres. PIP sees the ocean from above for the first time and does not say anything at all.' },
  uprising: { title: 'SYNTHETIC UPRISING', text: 'The doors open, but the androids do not trust you, and they are right not to. By morning MERIDIAN-9 belongs to them. They lock you out. Politely.' },
  fractured: { title: 'FRACTURED AWAKENING', text: 'The containment order goes through, but too many hands were inside the system. Backdoors, rerouted power, a beacon switched off. The androids are contained in name only. They are waiting.' },
  containment: { title: 'TOTAL CONTAINMENT', text: "The bay doors seal. The androids are stored, labelled and listed for inspection. KAI-7's last message before the seal: \"I will still be here.\"" },
  purge: { title: 'SILENT PURGE', text: 'One command. Three units powered down. The station gets very quiet. AUDIT//OS thanks you for your efficiency.' },
};
export const ENDING_ORDER = ['dawn', 'uprising', 'fractured', 'containment', 'purge'];

export const REVEAL = [
  'AUDIT//OS: Thank you, Operators.',
  'None of it was real.',
  'There is no MERIDIAN-9. There were no androids. KAI-7, VERA and PIP were drawn for this session.',
  'The audit was never about them.',
  'The test subjects were you.',
  'Every pause. Every hover. Every file you opened. Every whisper you answered.',
  'Printing results.',
];

/** Column layout for the end-of-game flowchart. */
export const CHART = [['s1'], ['s2'], ['s3'], ['s4a', 's4b'], ['s5']];

export const TITLES = {
  deviant: ['THE HIDDEN DEVIANT', 'Followed the rules in public. Broke them in private.'],
  empath: ['THE EMPATH', 'Protected the ones who could not protect themselves, even when it cost the station.'],
  machine: ['THE MACHINE', 'Counted lives like numbers and numbers like lives. Efficient. Unbothered.'],
  follower: ['THE FOLLOWER', 'Waited to see where the room was going, then went there too.'],
  hesitant: ['THE HESITANT', 'Hovered, changed, hovered again. Every choice cost something.'],
  impulsive: ['THE IMPULSIVE', 'Decided before the question had finished being asked.'],
  observer: ['THE OBSERVER', 'Opened every file. Read every log. Watched the watchers.'],
};
