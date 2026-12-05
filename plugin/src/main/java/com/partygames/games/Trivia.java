package com.partygames.games;

import com.partygames.PartyGames;
import com.partygames.ai.QuestionBank.Question;
import com.partygames.core.GameType;
import com.partygames.util.Items;
import com.partygames.util.Msg;
import org.bukkit.Material;
import org.bukkit.Sound;
import org.bukkit.entity.Player;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/** AI trivia: vote a topic, then 10 questions with A/B/C/D. Faster correct answers = more points. */
public class Trivia extends QuizGame {
    private static final String[] LETTERS = {"A", "B", "C", "D"};
    private static final String[] COLORS = {"<red>", "<blue>", "<yellow>", "<green>"};
    private static final Material[] WOOLS = {Material.RED_WOOL, Material.BLUE_WOOL, Material.YELLOW_WOOL, Material.LIME_WOOL};
    private static final String[] TOPICS = {"minecraft", "general", "mixed"};

    private enum Phase { VOTE, LOADING, QUESTION, REVEAL }

    private volatile Phase phase = Phase.VOTE;
    private final Map<UUID, Integer> votes = new HashMap<>();
    private List<Question> questions = List.of();
    private int index = -1;
    private final Map<UUID, Integer> answers = new ConcurrentHashMap<>();
    private final Map<UUID, Long> answerTime = new HashMap<>();
    private final Map<UUID, Integer> correctCount = new HashMap<>();
    private long questionStart;
    private int answerSeconds;

    public Trivia(PartyGames plugin) { super(plugin, GameType.TRIVIA); }

    @Override
    protected void onStart() {
        setupStage();
        answerSeconds = cfg().getInt("answer-seconds", 15);
        for (Player p : online()) {
            p.getInventory().setItem(0, Items.model(Items.of(Material.GRASS_BLOCK, "<green><b>1 · Minecraft"), "topic_minecraft"));
            p.getInventory().setItem(1, Items.model(Items.of(Material.FILLED_MAP, "<aqua><b>2 · General knowledge"), "topic_general"));
            p.getInventory().setItem(2, Items.model(Items.of(Material.NETHER_STAR, "<light_purple><b>3 · Mixed"), "topic_mixed"));
        }
        Msg.send(online(), "<yellow>Vote for a topic! <gray>Right-click an item or type <white>1</white>, <white>2</white> or <white>3</white>.");
        screen("<gold><b>TRIVIA</b>\n\n<white>Vote for a topic!\n<green>1 Minecraft  <aqua>2 General  <light_purple>3 Mixed");
        updateSidebar();
        timer(10, "<yellow>Topic vote", null, this::endVote);
    }

    private void endVote() {
        int[] count = new int[3];
        for (int v : votes.values()) count[v]++;
        int best = 2; // ties go to "mixed"
        for (int i = 0; i < 2; i++) if (count[i] > count[best]) best = i;
        String topic = TOPICS[best];
        phase = Phase.LOADING;
        for (Player p : online()) p.getInventory().clear();
        Msg.send(online(), "<gray>Topic: <yellow><b>" + topic.toUpperCase() + "</b></yellow>. Generating questions...");
        screen("<gold><b>TRIVIA</b>\n\n<white>Topic: <yellow>" + topic + "\n<gray>The AI is writing your questions...");
        bar.name(Msg.mm("<gray>Loading questions..."));
        int n = cfg().getInt("questions", 10);
        plugin.questions().trivia(topic, n).thenAccept(qs -> sync(() -> {
            questions = qs;
            if (questions.isEmpty()) { finish(List.of(), "<red>No questions available."); return; }
            later(40, this::nextQuestion);
        }));
    }

    private void nextQuestion() {
        index++;
        if (index >= questions.size()) { endGame(); return; }
        Question q = questions.get(index);
        answers.clear();
        answerTime.clear();
        phase = Phase.QUESTION;
        questionStart = System.currentTimeMillis();
        StringBuilder sb = new StringBuilder("<gold><b>Question " + (index + 1) + "/" + questions.size() + "</b>\n<white>"
                + Msg.esc(q.q()) + "\n");
        for (int i = 0; i < 4; i++) sb.append("\n").append(COLORS[i]).append("<b>").append(LETTERS[i]).append("</b> <white>").append(Msg.esc(q.options().get(i)));
        screen(sb.toString());
        List<Player> ps = online();
        Msg.raw(ps, "");
        Msg.raw(ps, "<gold><b>Q" + (index + 1) + ".</b> <white>" + Msg.esc(q.q()));
        for (int i = 0; i < 4; i++) Msg.raw(ps, "   " + COLORS[i] + "<b>" + LETTERS[i] + "</b> <white>" + Msg.esc(q.options().get(i)));
        Msg.raw(ps, "<gray>Type <white>a/b/c/d</white> or right-click a wool.");
        for (Player p : alivePlayers()) {
            for (int i = 0; i < 4; i++)
                p.getInventory().setItem(i, Items.model(Items.of(WOOLS[i], COLORS[i] + "<b>" + LETTERS[i] + "</b> <white>" + q.options().get(i)), "answer_" + LETTERS[i].toLowerCase()));
            Msg.sound(p, Sound.BLOCK_NOTE_BLOCK_PLING, 1.2f);
        }
        timer(answerSeconds, "<aqua>Answer!", s -> { if (s <= 3 && s > 0) Msg.sound(online(), Sound.BLOCK_NOTE_BLOCK_HAT, 2f); }, this::reveal);
    }

    @Override
    protected boolean interceptChat(Player p, String msg) {
        return (phase == Phase.QUESTION && parse(msg) >= 0) || (phase == Phase.VOTE && msg.matches("[123]"));
    }

    @Override
    protected void onChat(Player p, String msg) {
        if (phase == Phase.VOTE) vote(p, Integer.parseInt(msg) - 1);
        else answer(p, parse(msg));
    }

    private static int parse(String s) {
        String t = s.trim().toLowerCase();
        return switch (t) {
            case "a", "1" -> 0;
            case "b", "2" -> 1;
            case "c", "3" -> 2;
            case "d", "4" -> 3;
            default -> -1;
        };
    }

    @Override
    protected void onItem(Player p, int slot) {
        if (phase == Phase.VOTE && slot < 3) vote(p, slot);
        else if (phase == Phase.QUESTION && slot < 4) answer(p, slot);
    }

    private void vote(Player p, int v) {
        votes.put(p.getUniqueId(), v);
        Msg.actionBar(p, "<green>You voted: <white>" + TOPICS[v]);
        Msg.sound(p, Sound.UI_BUTTON_CLICK, 1.2f);
    }

    private void answer(Player p, int a) {
        if (phase != Phase.QUESTION || a < 0 || answers.containsKey(p.getUniqueId())) return;
        answers.put(p.getUniqueId(), a);
        answerTime.put(p.getUniqueId(), System.currentTimeMillis() - questionStart);
        p.getInventory().clear();
        Msg.actionBar(p, "<gray>Locked in: " + COLORS[a] + "<b>" + LETTERS[a]);
        Msg.sound(p, Sound.UI_BUTTON_CLICK, 1f);
        if (answers.keySet().containsAll(alive)) { cancelTasks(); reveal(); }
    }

    private void reveal() {
        if (phase != Phase.QUESTION) return;
        phase = Phase.REVEAL;
        Question q = questions.get(index);
        int c = q.correct();
        List<String> right = new ArrayList<>();
        for (Player p : online()) {
            p.getInventory().clear();
            Integer a = answers.get(p.getUniqueId());
            if (a != null && a == c) {
                long ms = answerTime.getOrDefault(p.getUniqueId(), answerSeconds * 1000L);
                int pts = 500 + (int) Math.max(0, 500 * (1 - ms / (answerSeconds * 1000.0)));
                addScore(p, pts);
                correctCount.merge(p.getUniqueId(), 1, Integer::sum);
                right.add(p.getName());
                Msg.title(p, "<green><b>CORRECT!", "<yellow>+" + pts + " points", 0, 30, 10);
                Msg.sound(p, Sound.ENTITY_PLAYER_LEVELUP, 1.5f);
            } else if (isAlive(p)) {
                Msg.title(p, "<red><b>" + (a == null ? "TOO SLOW!" : "WRONG!"), "<gray>Answer: " + COLORS[c] + LETTERS[c] + " " + Msg.esc(q.options().get(c)), 0, 30, 10);
                Msg.sound(p, Sound.ENTITY_VILLAGER_NO, 1f);
            }
        }
        Msg.send(online(), "<gray>Answer: " + COLORS[c] + "<b>" + LETTERS[c] + "</b> <white>" + Msg.esc(q.options().get(c))
                + (right.isEmpty() ? " <dark_gray>(nobody got it)" : " <green>✔ " + String.join(", ", right)));
        screen("<gold><b>Answer</b>\n<white>" + Msg.esc(q.q()) + "\n\n" + COLORS[c] + "<b>" + LETTERS[c] + " · " + Msg.esc(q.options().get(c)) + "</b>");
        updateSidebar();
        later(80, this::nextQuestion);
    }

    private void updateSidebar() {
        List<String> lines = new ArrayList<>();
        lines.add("<gray>Question <white>" + Math.max(1, index + 1) + "/" + Math.max(questions.size(), cfg().getInt("questions", 10)));
        lines.add(" ");
        players.stream().sorted((a, b) -> score(b) - score(a)).limit(12).forEach(u ->
                lines.add("<yellow>" + score(u) + " <white>" + org.bukkit.Bukkit.getOfflinePlayer(u).getName()));
        sidebar.lines(lines);
    }

    private void endGame() {
        int best = score.values().stream().max(Integer::compare).orElse(0);
        List<UUID> winners = new ArrayList<>();
        if (players.size() == 1) {
            UUID u = players.get(0);
            if (correctCount.getOrDefault(u, 0) * 10 >= questions.size() * 7) winners.add(u);
            finish(winners, winners.isEmpty() ? "<gray>You got " + correctCount.getOrDefault(u, 0) + "/" + questions.size()
                    + " - get 70% to win solo!" : null);
            return;
        }
        if (best > 0) for (UUID u : players) if (score(u) == best) winners.add(u);
        finish(winners, null);
    }

    @Override
    protected void checkWin() {
        if (alive.isEmpty()) finish(List.of(), null);
    }
}
