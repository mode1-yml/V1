package com.partygames.games;

import com.partygames.PartyGames;
import com.partygames.ai.QuestionBank;
import com.partygames.ai.QuestionBank.Prompt;
import com.partygames.ai.QuestionBank.Verdict;
import com.partygames.core.GameType;
import com.partygames.util.Items;
import com.partygames.util.Msg;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.Particle;
import org.bukkit.Sound;
import org.bukkit.entity.Creeper;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.scheduler.BukkitTask;

import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;

import static com.partygames.ai.QuestionBank.*;

/**
 * Minemillion - name things that fit the prompt; rarer answers score more.
 * Classic: everyone answers each round; anyone failing loses a heart and the prompt changes.
 * Creeper Party: hot-potato - only the creeper holder answers; a valid answer passes the creeper;
 * when the hidden fuse runs out the holder loses a heart.
 */
public class Minemillion extends QuizGame {
    private enum Mode { CLASSIC, CREEPER }
    private enum Phase { VOTE, LOADING, ANSWER, JUDGING, CREEPER, BETWEEN }

    private volatile Mode mode;
    private volatile Phase phase = Phase.VOTE;
    private final Map<UUID, Integer> votes = new HashMap<>();
    private final Map<UUID, Integer> hearts = new HashMap<>();
    private int maxHearts, answerSeconds, maxRounds, round = 0;

    private Prompt prompt;
    private CompletableFuture<Prompt> nextPrompt;
    private final Set<String> used = new HashSet<>();
    private int promptId = 0;

    // classic
    private final Map<UUID, String> roundAnswers = new ConcurrentHashMap<>();
    private boolean batching = false;

    // creeper party
    private volatile UUID holder;
    private volatile boolean pending = false;
    private Creeper creeper;
    private BukkitTask fuseTask;
    private int fuseLeft, hissIn;

    public Minemillion(PartyGames plugin) { super(plugin, GameType.MINEMILLION); }

    @Override
    protected String statId() { return mode == Mode.CREEPER ? "creeper_party" : "minemillion"; }

    @Override
    protected void onStart() {
        setupStage();
        maxHearts = cfg().getInt("hearts", 3);
        answerSeconds = cfg().getInt("answer-seconds", 25);
        maxRounds = cfg().getInt("max-rounds", 40);
        for (UUID u : players) hearts.put(u, maxHearts);
        nextPrompt = plugin.questions().prompt(); // start fetching right away
        for (Player p : online()) {
            p.getInventory().setItem(0, Items.model(Items.of(Material.BOOK, "<yellow><b>1 · Classic", "Everyone answers each round"), "mode_classic"));
            p.getInventory().setItem(1, Items.model(Items.of(Material.CREEPER_HEAD, "<green><b>2 · Creeper Party", "Hot potato with a charged creeper!"), "mode_creeper"));
        }
        Msg.send(online(), "<yellow>Vote for a mode! <gray>Right-click an item or type <white>1</white> (Classic) or <white>2</white> (Creeper Party).");
        screen("<yellow><b>MINEMILLION</b>\n\n<white>Vote for a mode!\n<yellow>1 Classic   <green>2 Creeper Party");
        timer(10, "<yellow>Mode vote", null, this::endVote);
        updateSidebar();
    }

    private void endVote() {
        int c = 0, k = 0;
        for (int v : votes.values()) if (v == 0) c++; else k++;
        mode = c > k ? Mode.CLASSIC : k > c ? Mode.CREEPER : (rnd.nextBoolean() ? Mode.CLASSIC : Mode.CREEPER);
        for (Player p : online()) p.getInventory().clear();
        if (mode == Mode.CLASSIC) {
            Msg.raw(online(), "<yellow><b>CLASSIC MODE</b><gray> - Type an answer in chat each round. Rarer = more points. "
                    + "No answer, a wrong one or a repeat costs a ❤, and the prompt changes.");
        } else {
            Msg.raw(online(), "<green><b>CREEPER PARTY</b><gray> - Only the player holding the <green>charged creeper</green> answers. "
                    + "A valid answer passes it on. When the hidden fuse runs out... 💥 you lose a ❤!");
            List<UUID> al = new ArrayList<>(alive);
            holder = al.get(rnd.nextInt(al.size()));
        }
        Msg.raw(online(), "<gray>Points: " + tierLegend());
        later(40, this::startPrompt);
    }

    private String tierLegend() {
        StringBuilder sb = new StringBuilder();
        for (int i = 1; i <= 6; i++) sb.append(TIER_COLORS[i]).append(TIER_NAMES[i]).append(" ").append(TIER_POINTS[i]).append("<gray>  ");
        return sb.toString();
    }

    // ------------------------------------------------------------------ prompts

    private void startPrompt() {
        phase = Phase.LOADING;
        bar.name(Msg.mm("<gray>Thinking of a prompt..."));
        screen("<yellow><b>MINEMILLION</b>\n\n<gray>Thinking of a prompt...");
        CompletableFuture<Prompt> f = nextPrompt != null ? nextPrompt : plugin.questions().prompt();
        nextPrompt = null;
        f.thenAccept(p -> sync(() -> {
            prompt = p;
            used.clear();
            promptId++;
            nextPrompt = plugin.questions().prompt(); // prefetch the next one
            Msg.raw(online(), "");
            Msg.raw(online(), "<gold>⛏ <b>PROMPT:</b> <white><b>" + Msg.esc(p.text) + "</b>");
            Msg.title(online(), "<gold><b>NEW PROMPT", "<white>" + Msg.esc(p.text));
            Msg.sound(online(), Sound.BLOCK_NOTE_BLOCK_PLING, 0.8f);
            if (mode == Mode.CLASSIC) startRound(); else startFuse();
        }));
    }

    // ------------------------------------------------------------------ classic

    private void startRound() {
        round++;
        if (round > maxRounds) { endByPoints(); return; }
        roundAnswers.clear();
        phase = Phase.ANSWER;
        screen("<gold><b>" + Msg.esc(prompt.text) + "</b>\n\n<gray>Round " + round + " · type your answer in chat"
                + (used.isEmpty() ? "" : "\n<dark_gray>Used: " + Msg.esc(String.join(", ", usedDisplay()))));
        for (Player p : alivePlayers()) Msg.actionBar(p, "<yellow>Type your answer in chat!");
        timer(answerSeconds, "<gold>" + Msg.esc(prompt.text) + " <gray>|", s -> {
            if (s <= 5 && s > 0) Msg.sound(online(), Sound.BLOCK_NOTE_BLOCK_HAT, 2f);
        }, this::resolveRound);
    }

    private List<String> usedDisplay() {
        List<String> l = new ArrayList<>();
        for (String k : used) l.add(prompt.display.getOrDefault(k, k));
        return l.size() > 12 ? l.subList(l.size() - 12, l.size()) : l;
    }

    @Override
    protected boolean interceptChat(Player p, String msg) {
        if (phase == Phase.VOTE) return msg.matches("[12]");
        if (mode == Mode.CLASSIC) return phase == Phase.ANSWER && !roundAnswers.containsKey(p.getUniqueId());
        if (mode == Mode.CREEPER) return phase == Phase.CREEPER && p.getUniqueId().equals(holder) && !pending;
        return false;
    }

    @Override
    protected void onChat(Player p, String msg) {
        if (phase == Phase.VOTE) { vote(p, Integer.parseInt(msg) - 1); return; }
        if (msg.isBlank() || msg.length() > 48) { Msg.actionBar(p, "<red>Keep it short!"); return; }
        if (mode == Mode.CLASSIC) {
            if (phase != Phase.ANSWER || roundAnswers.containsKey(p.getUniqueId())) return;
            roundAnswers.put(p.getUniqueId(), msg);
            Msg.actionBar(p, "<green>Locked in: <white>" + Msg.esc(msg));
            Msg.sound(p, Sound.UI_BUTTON_CLICK, 1.2f);
            Msg.send(online(), "<gray>" + p.getName() + " locked in an answer.");
            if (roundAnswers.keySet().containsAll(alive)) { cancelTasks(); resolveRound(); }
        } else creeperAnswer(p, msg);
    }

    @Override
    protected void onItem(Player p, int slot) {
        if (phase == Phase.VOTE && slot < 2) vote(p, slot);
    }

    private void vote(Player p, int v) {
        votes.put(p.getUniqueId(), v);
        Msg.actionBar(p, "<green>You voted: <white>" + (v == 0 ? "Classic" : "Creeper Party"));
        Msg.sound(p, Sound.UI_BUTTON_CLICK, 1.2f);
    }

    private enum Kind { NONE, REPEAT, KNOWN, UNKNOWN }

    private record Ans(UUID u, String raw, Kind kind, String key, int tier) {}

    private void resolveRound() {
        if (phase != Phase.ANSWER) return;
        phase = Phase.JUDGING;
        bar.name(Msg.mm("<gray>Judging answers..."));
        List<Ans> list = new ArrayList<>();
        List<String> unknown = new ArrayList<>();
        for (UUID u : players) {
            if (!alive.contains(u)) continue;
            String raw = roundAnswers.get(u);
            if (raw == null) { list.add(new Ans(u, null, Kind.NONE, null, 0)); continue; }
            String k = prompt.match(raw);
            if (k != null) {
                list.add(used.contains(k) ? new Ans(u, raw, Kind.REPEAT, k, 0) : new Ans(u, raw, Kind.KNOWN, k, prompt.key.get(k)));
            } else {
                String n = norm(raw);
                if (used.contains(n)) list.add(new Ans(u, raw, Kind.REPEAT, n, 0));
                else { list.add(new Ans(u, raw, Kind.UNKNOWN, n, 0)); if (!unknown.contains(raw)) unknown.add(raw); }
            }
        }
        int id = promptId;
        if (!unknown.isEmpty() && plugin.gemini().enabled()) {
            screen("<gold><b>" + Msg.esc(prompt.text) + "</b>\n\n<gray>The AI judge is checking answers...");
            plugin.questions().judge(prompt.text, unknown, 8).whenComplete((v, ex) -> sync(() -> {
                if (id == promptId && phase == Phase.JUDGING) finishRound(list, ex == null ? v : null, true);
            }));
        } else finishRound(list, null, false);
    }

    private void finishRound(List<Ans> list, Map<String, Verdict> verdicts, boolean aiTried) {
        // resolve unknown answers
        List<Ans> resolved = new ArrayList<>();
        Map<UUID, String> reason = new HashMap<>();
        for (Ans a : list) {
            if (a.kind() != Kind.UNKNOWN) { resolved.add(a); continue; }
            if (verdicts != null) {
                Verdict v = verdicts.get(a.key());
                if (v != null && v.valid()) {
                    prompt.add(a.raw(), v.tier());
                    resolved.add(new Ans(a.u(), a.raw(), Kind.KNOWN, a.key(), v.tier()));
                } else {
                    if (v != null && !v.reason().isBlank()) reason.put(a.u(), v.reason());
                    resolved.add(new Ans(a.u(), a.raw(), Kind.NONE, a.key(), 0));
                }
            } else if (aiTried) {
                reason.put(a.u(), "AI judge too slow - counted as Common");
                prompt.add(a.raw(), 1);
                resolved.add(new Ans(a.u(), a.raw(), Kind.KNOWN, a.key(), 1));
            } else {
                reason.put(a.u(), "not on the answer list");
                resolved.add(new Ans(a.u(), a.raw(), Kind.NONE, a.key(), 0));
            }
        }
        Map<String, Integer> dupes = new HashMap<>();
        for (Ans a : resolved) if (a.kind() == Kind.KNOWN) dupes.merge(a.key(), 1, Integer::sum);

        boolean anyLost = false;
        List<String> lines = new ArrayList<>();
        for (Ans a : resolved) {
            Player p = Bukkit.getPlayer(a.u());
            String name = p != null ? p.getName() : "?";
            if (a.kind() == Kind.KNOWN) {
                int pts = TIER_POINTS[a.tier()];
                boolean dup = dupes.get(a.key()) > 1;
                if (dup) pts = (pts + 1) / 2;
                score.merge(a.u(), pts, Integer::sum);
                used.add(a.key());
                lines.add("<white>" + name + "<gray>: <white>" + Msg.esc(a.raw()) + " " + TIER_COLORS[a.tier()] + "<b>"
                        + TIER_NAMES[a.tier()] + "</b> <yellow>+" + pts + (dup ? " <gray>(shared)" : "")
                        + (reason.containsKey(a.u()) ? " <dark_gray>(" + Msg.esc(reason.get(a.u())) + ")" : ""));
                if (p != null) {
                    Msg.title(p, TIER_COLORS[a.tier()] + "<b>" + TIER_NAMES[a.tier()].toUpperCase(), "<yellow>+" + pts + " points", 0, 30, 10);
                    Msg.sound(p, a.tier() >= 4 ? Sound.UI_TOAST_CHALLENGE_COMPLETE : Sound.ENTITY_EXPERIENCE_ORB_PICKUP, 1.2f);
                }
            } else {
                anyLost = true;
                hearts.merge(a.u(), -1, Integer::sum);
                String why = a.kind() == Kind.NONE && a.raw() == null ? "no answer"
                        : a.kind() == Kind.REPEAT ? "already used" : "invalid" + (reason.containsKey(a.u()) ? " - " + Msg.esc(reason.get(a.u())) : "");
                lines.add("<white>" + name + "<gray>: " + (a.raw() != null ? "<strikethrough>" + Msg.esc(a.raw()) + "</strikethrough> " : "")
                        + "<red>✖ " + why + " <dark_red>-❤");
                if (p != null) {
                    Msg.title(p, "<red><b>-1 ❤", "<gray>" + why, 0, 30, 10);
                    Msg.sound(p, Sound.ENTITY_VILLAGER_NO, 1f);
                }
            }
        }
        Msg.raw(online(), "<dark_gray>— <gold>Round " + round + " results <dark_gray>—");
        for (String l : lines) Msg.raw(online(), "  " + l);
        screen("<gold><b>" + Msg.esc(prompt.text) + "</b>\n\n" + String.join("\n", lines.subList(0, Math.min(6, lines.size()))));
        updateSidebar();
        phase = Phase.BETWEEN;
        final boolean newPrompt = anyLost;
        later(90, () -> {
            eliminateDead();
            if (!running) return;
            if (newPrompt) {
                Msg.raw(online(), "<gray>Someone lost a heart - <yellow>new prompt!");
                startPrompt();
            } else startRound();
        });
    }

    // ------------------------------------------------------------------ creeper party

    private void startFuse() {
        if (holder == null || !alive.contains(holder)) holder = nextAlive(holder);
        int min = cfg().getInt("creeper-fuse-min", 20), max = Math.max(min, cfg().getInt("creeper-fuse-max", 45));
        fuseLeft = (min + rnd.nextInt(max - min + 1)) * 20;
        hissIn = 20;
        pending = false;
        phase = Phase.CREEPER;
        giveCreeper(holder);
        screen("<green><b>CREEPER PARTY</b>\n<gold><b>" + Msg.esc(prompt.text) + "</b>");
        fuseTask = every(0, 2, this::fuseTick);
    }

    private void fuseTick() {
        if (phase != Phase.CREEPER) return;
        fuseLeft -= 2;
        Player h = holder == null ? null : Bukkit.getPlayer(holder);
        if (h == null) { holder = nextAlive(holder); giveCreeper(holder); return; }
        hissIn -= 2;
        int interval = Math.max(4, Math.min(30, fuseLeft / 12));
        if (hissIn <= 0) {
            hissIn = interval;
            h.getWorld().playSound(h.getLocation(), Sound.ENTITY_CREEPER_PRIMED, 1f, 0.8f + (30 - interval) / 30f);
            h.getWorld().spawnParticle(Particle.SMOKE, h.getLocation().add(0, 2.6, 0), 6, .2, .2, .2, 0.01);
        }
        bar.name(Msg.mm("<green>🧨 " + h.getName() + " <gray>has the creeper! <dark_gray>| <gold>" + Msg.esc(prompt.text)));
        bar.progress(1f);
        Msg.actionBar(h, pending ? "<gray>Checking your answer..." : "<green><b>YOU HAVE THE CREEPER!</b> <white>Type an answer: <gold>" + Msg.esc(prompt.text));
        if (fuseLeft <= 0) explode();
    }

    private void creeperAnswer(Player p, String msg) {
        if (phase != Phase.CREEPER || !p.getUniqueId().equals(holder) || pending) return;
        String k = prompt.match(msg);
        String n = k != null ? k : norm(msg);
        if (used.contains(n)) { reject(p, msg, "already used!"); return; }
        if (k != null) { acceptCreeper(p, msg, k, prompt.key.get(k), null); return; }
        if (!plugin.gemini().enabled()) { reject(p, msg, "not on the answer list"); return; }
        pending = true;
        int id = promptId;
        UUID who = p.getUniqueId();
        plugin.questions().judge(prompt.text, List.of(msg), 3).whenComplete((v, ex) -> sync(() -> {
            pending = false;
            if (id != promptId || phase != Phase.CREEPER || !who.equals(holder)) return;
            Player pl = Bukkit.getPlayer(who);
            if (pl == null) return;
            if (ex != null || v == null) { prompt.add(msg, 1); acceptCreeper(pl, msg, n, 1, "AI too slow - Common"); return; }
            Verdict ver = v.get(n);
            if (ver == null && v.size() == 1) ver = v.values().iterator().next();
            if (ver != null && ver.valid()) { prompt.add(msg, ver.tier()); acceptCreeper(pl, msg, n, ver.tier(), null); }
            else reject(pl, msg, ver != null && !ver.reason().isBlank() ? ver.reason() : "not valid");
        }));
    }

    private void reject(Player p, String msg, String why) {
        Msg.send(online(), "<white>" + p.getName() + "<gray>: <strikethrough>" + Msg.esc(msg) + "</strikethrough> <red>✖ " + Msg.esc(why));
        Msg.sound(p, Sound.ENTITY_VILLAGER_NO, 1f);
        Msg.actionBar(p, "<red>" + Msg.esc(why) + " <gray>- try again, quick!");
    }

    private void acceptCreeper(Player p, String msg, String key, int tier, String note) {
        used.add(key);
        int pts = TIER_POINTS[tier];
        addScore(p, pts);
        Msg.send(online(), "<white>" + p.getName() + "<gray>: <white>" + Msg.esc(msg) + " " + TIER_COLORS[tier] + "<b>" + TIER_NAMES[tier]
                + "</b> <yellow>+" + pts + (note != null ? " <dark_gray>(" + note + ")" : ""));
        Msg.sound(p, tier >= 4 ? Sound.UI_TOAST_CHALLENGE_COMPLETE : Sound.ENTITY_EXPERIENCE_ORB_PICKUP, 1.3f);
        updateSidebar();
        UUID next = "random".equalsIgnoreCase(cfg().getString("creeper-pass", "clockwise")) ? randomOther(p.getUniqueId()) : nextAlive(p.getUniqueId());
        holder = next;
        giveCreeper(next);
        Player np = Bukkit.getPlayer(next);
        if (np != null && np != p) {
            Msg.title(np, "<green><b>YOU HAVE THE CREEPER!", "<gold>" + Msg.esc(prompt.text), 0, 30, 5);
            Msg.sound(np, Sound.ENTITY_CREEPER_PRIMED, 1.5f);
        }
    }

    private void explode() {
        phase = Phase.BETWEEN;
        if (fuseTask != null) fuseTask.cancel();
        Player h = holder == null ? null : Bukkit.getPlayer(holder);
        removeCreeper();
        if (h != null) {
            h.getWorld().spawnParticle(Particle.EXPLOSION_EMITTER, h.getLocation().add(0, 1, 0), 1);
            h.getWorld().playSound(h.getLocation(), Sound.ENTITY_GENERIC_EXPLODE, 1.2f, 1f);
            hearts.merge(h.getUniqueId(), -1, Integer::sum);
            Msg.title(online(), "<red><b>💥 BOOM!", "<white>" + h.getName() + " <gray>loses a ❤");
            Msg.send(online(), "<red>💥 The creeper exploded on <white>" + h.getName() + "</white>! <gray>Used answers: "
                    + used.size());
        }
        updateSidebar();
        later(70, () -> {
            eliminateDead();
            if (!running) return;
            if (holder == null || !alive.contains(holder)) holder = nextAlive(holder);
            startPrompt();
        });
    }

    private void giveCreeper(UUID u) {
        Player p = u == null ? null : Bukkit.getPlayer(u);
        for (Player o : online()) { o.setGlowing(false); if (o != p) o.getInventory().setHelmet(null); }
        if (p == null) return;
        p.setGlowing(true);
        p.getInventory().setHelmet(new ItemStack(Material.CREEPER_HEAD));
        if (creeper == null || !creeper.isValid()) {
            creeper = p.getWorld().spawn(p.getLocation(), Creeper.class, c -> {
                c.setAI(false);
                c.setInvulnerable(true);
                c.setSilent(true);
                c.setPowered(true);
                c.setPersistent(false);
                c.setCollidable(false);
            });
        }
        if (creeper.getVehicle() != null) creeper.getVehicle().removePassenger(creeper);
        p.addPassenger(creeper);
    }

    private void removeCreeper() {
        if (creeper != null) creeper.remove();
        creeper = null;
        for (Player o : online()) { o.setGlowing(false); o.getInventory().setHelmet(null); }
    }

    /** Next alive player after u in seating order (wraps around). */
    private UUID nextAlive(UUID u) {
        if (alive.isEmpty()) return null;
        int start = u == null ? -1 : players.indexOf(u);
        for (int i = 1; i <= players.size(); i++) {
            UUID c = players.get(Math.floorMod(start + i, players.size()));
            if (alive.contains(c)) return c;
        }
        return null;
    }

    private UUID randomOther(UUID u) {
        List<UUID> l = new ArrayList<>(alive);
        if (l.size() > 1) l.remove(u);
        return l.get(rnd.nextInt(l.size()));
    }

    // ------------------------------------------------------------------ hearts / winning

    private List<UUID> lastOut = new ArrayList<>();

    private void eliminateDead() {
        batching = true;
        lastOut = new ArrayList<>();
        for (Player p : alivePlayers()) {
            if (hearts.getOrDefault(p.getUniqueId(), 0) <= 0) {
                lastOut.add(p.getUniqueId());
                eliminate(p, "<red>☠ " + p.getName() + " ran out of hearts!");
            }
        }
        batching = false;
        if (!lastOut.isEmpty()) {
            // spectators stay on the stage
            for (UUID u : lastOut) { Player p = Bukkit.getPlayer(u); if (p != null) p.teleport(world.getSpawnLocation()); }
            checkWin();
        }
    }

    @Override
    protected void checkWin() {
        if (batching || !running) return;
        if (mode == null) { if (alive.isEmpty()) finish(List.of(), null); return; }
        if (players.size() >= 2) {
            if (alive.size() == 1) finish(List.of(alive.iterator().next()), null);
            else if (alive.isEmpty()) finish(bestOf(lastOut.isEmpty() ? players : lastOut), null);
        } else if (alive.isEmpty()) {
            UUID u = players.isEmpty() ? null : players.get(0);
            int s = u == null ? 0 : score(u);
            finish(s >= 50 && u != null ? List.of(u) : List.of(), "<gray>You scored <yellow>" + s + "</yellow> points" + (s >= 50 ? " - solo win!" : " (50 needed for a solo win)"));
        }
    }

    private void endByPoints() {
        List<UUID> pool = new ArrayList<>(alive);
        finish(bestOf(pool.isEmpty() ? players : pool), "<gray>Round limit reached - highest score wins!");
    }

    private List<UUID> bestOf(Collection<UUID> pool) {
        int best = pool.stream().mapToInt(this::score).max().orElse(0);
        List<UUID> w = new ArrayList<>();
        for (UUID u : pool) if (score(u) == best) w.add(u);
        return w;
    }

    @Override
    protected void onLeave(Player p, boolean wasAlive) {
        if (p.getUniqueId().equals(holder)) {
            removeCreeper();
            holder = nextAlive(holder);
            if (phase == Phase.CREEPER && holder != null) giveCreeper(holder);
        }
    }

    @Override
    protected void onEnd() {
        removeCreeper();
        super.onEnd();
    }

    private void updateSidebar() {
        List<String> lines = new ArrayList<>();
        lines.add(mode == null ? "<gray>Voting..." : mode == Mode.CLASSIC ? "<yellow>Classic <gray>· round " + Math.max(1, round) : "<green>Creeper Party");
        lines.add(" ");
        players.stream().sorted((a, b) -> score(b) - score(a)).limit(12).forEach(u -> {
            int h = Math.max(0, hearts.getOrDefault(u, 0));
            String hs = "<red>" + "❤".repeat(h) + "<dark_gray>" + "❤".repeat(Math.max(0, maxHearts - h));
            String name = Bukkit.getOfflinePlayer(u).getName();
            lines.add(hs + " " + (alive.contains(u) ? "<white>" : "<gray><strikethrough>") + name + "</strikethrough> <yellow>" + score(u));
        });
        sidebar.lines(lines);
    }
}
