import { esc, attr, seats, countdown, btn, icon } from './common.js';

export default {
  render(c) {
    const v = c.v;
    const myTurn = v.current === c.me && v.lives[c.me] > 0;
    const last = v.words[v.words.length - 1];
    let html = `<div class="wc">${seats(c, v.order, v.current, (id) => `<span class="lives">${icon('heart', 'ic--heart').repeat(v.lives[id])}${v.lives[id] ? '' : icon('skull')}</span>`)}
      <div class="wc__stage"><div class="wc__letter"><span class="mono">Next word starts with</span><b>${v.letter ? esc(v.letter.toUpperCase()) : 'any letter'}</b></div>${countdown(v.deadline, '⏱ ')}</div>
      <ol class="wc__chain">${v.words.map((w) => `<li style="--pc:${esc(c.member(w.pid)?.color || '#888')}" title="${esc(c.member(w.pid)?.name)}">${esc(w.w)}</li>`).join('')}</ol>
      <p class="small muted">${v.count} words in the chain</p>`;
    html += myTurn ? `<form class="inline-form" data-form='{"type":"word"}' data-reset><input name="word" data-keep="wcw" maxlength="24" required placeholder="${v.letter ? esc(v.letter.toUpperCase()) + '…' : 'Any word…'}" autocomplete="off" autocapitalize="off" autofocus /><button class="btn">Play word</button></form>` : `<p class="turn">${c.chip(v.current)}’s turn…</p>`;
    if (last && last.pid !== c.me && v.lives[c.me] > 0) html += `<p class="small">Is “${esc(last.w)}” a real word? ${btn(`Not a word ${icon('hand')} ${v.veto.length ? `(${v.veto.length})` : ''}`, { type: 'veto' }, `btn-ghost small ${v.veto.includes(c.me) ? 'is-on' : ''}`)}</p>`;
    return html + '</div>';
  },
};
