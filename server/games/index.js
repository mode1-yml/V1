import { GAME_META } from '../../shared/games-meta.js';
import chess from './chess.js';
import { makeImposter, imposterOptions } from './imposter.js';
import colorrush from './colorrush.js';
import telephone from './telephone.js';
import sketchrace from './sketchrace.js';
import { THEMES, aiEnabled } from '../words.js';
import liarsdice from './liarsdice.js';
import bluff from './bluff.js';
import boomdeck from './boomdeck.js';
import twotruths from './twotruths.js';
import oddquestion from './oddquestion.js';
import mindmeld from './mindmeld.js';
import wordchain from './wordchain.js';
import lineup from './lineup.js';
import dots from './dots.js';
import reaction from './reaction.js';
import typerace from './typerace.js';
import village from './village.js';
import audit from './audit.js';
import lodge from './lodge.js';

const num = (key, label, values, def) => ({ key, label, type: 'select', default: def, choices: values.map((v) => ({ value: v, label: String(v) })) });

const LOGIC = {
  chess: { mod: chess },
  imposter: { mod: makeImposter(false), options: imposterOptions },
  'imposter-sketch': { mod: makeImposter(true), options: imposterOptions },
  colorrush: { mod: colorrush },
  telephone: { mod: telephone },
  sketchrace: {
    mod: sketchrace,
    options: [
      { key: 'theme', label: aiEnabled() ? 'Word theme (AI words)' : 'Word theme', type: 'select', default: 'mixed', choices: THEMES.map(([value, label]) => ({ value, label })) },
      num('rounds', 'Rounds', [1, 2, 3, 4, 5, 6], 3),
      { key: 'drawTime', label: 'Draw time', type: 'select', default: 80, choices: [30, 45, 60, 80, 100, 120, 150, 180].map((v) => ({ value: v, label: `${v}s` })) },
      num('hints', 'Letter hints', [0, 1, 2, 3, 4, 5], 2),
      { key: 'wordMode', label: 'Word mode', type: 'select', default: 'normal', choices: [{ value: 'normal', label: 'Normal (show letters)' }, { value: 'hidden', label: 'Hidden (no letters, no hints)' }] },
    ],
  },
  liarsdice: { mod: liarsdice, options: [num('dice', 'Dice each', [3, 4, 5, 6], 5)] },
  bluff: { mod: bluff },
  boomdeck: { mod: boomdeck },
  twotruths: { mod: twotruths },
  oddquestion: { mod: oddquestion },
  mindmeld: { mod: mindmeld, options: [num('rounds', 'Prompts', [3, 5, 8, 10], 5)] },
  wordchain: { mod: wordchain, options: [num('lives', 'Lives', [1, 2, 3, 5], 3)] },
  lineup: { mod: lineup },
  dots: { mod: dots, options: [{ key: 'size', label: 'Board', type: 'select', default: 'auto', choices: [{ value: 'auto', label: 'Auto' }, ...[4, 5, 6, 8].map((v) => ({ value: v, label: `${v}×${v}` }))] }] },
  reaction: { mod: reaction, options: [num('rounds', 'Rounds', [3, 5, 7, 10], 5)] },
  typerace: { mod: typerace },
  lodge: { mod: lodge },
  audit: {
    mod: audit,
    options: [{ key: 'voteTime', label: 'Voting time', type: 'select', default: 30, choices: [15, 20, 30, 45, 60].map((v) => ({ value: v, label: `${v}s` })) }],
  },
  village: {
    mod: village,
    options: [
      num('tasks', 'Chores per villager', [3, 4, 6, 8, 10], 6),
      { key: 'nightTime', label: 'Night length', type: 'select', default: 60, choices: [30, 45, 60, 90, 120].map((v) => ({ value: v, label: `${v}s` })) },
      { key: 'discussTime', label: 'Discussion time', type: 'select', default: 30, choices: [0, 15, 30, 45, 60, 90].map((v) => ({ value: v, label: v ? `${v}s` : 'None' })) },
      { key: 'voteTime', label: 'Voting time', type: 'select', default: 45, choices: [20, 30, 45, 60, 90].map((v) => ({ value: v, label: `${v}s` })) },
      { key: 'roles', label: 'Seer & Doctor', type: 'select', default: 'on', choices: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off (only wolves and villagers)' }] },
      { key: 'confirm', label: 'Reveal role when banished', type: 'select', default: 'yes', choices: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No (harder)' }] },
    ],
  },
};

export const GAMES = {};
for (const meta of GAME_META) {
  const l = LOGIC[meta.id];
  if (!l) throw new Error(`Missing logic for ${meta.id}`);
  GAMES[meta.id] = { ...l.mod, ...meta, minPlayers: meta.min, maxPlayers: meta.max, options: l.options || [] };
}

export const catalog = () => GAME_META.map((m) => ({ ...m, options: GAMES[m.id].options }));
