package com.partygames.ai;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.partygames.PartyGames;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.*;
import java.util.concurrent.CompletableFuture;

/** Trivia questions and Minemillion prompts - from Gemini, with built-in offline fallbacks. */
public class QuestionBank {

    public record Question(String q, List<String> options, int correct) {}

    /** A Minemillion prompt and its answer key (normalized answer -> tier 1..6). */
    public static class Prompt {
        public final String text;
        public final Map<String, Integer> key = new HashMap<>();
        public final Map<String, String> display = new HashMap<>();
        public final boolean fromAi;

        public Prompt(String text, boolean fromAi) { this.text = text; this.fromAi = fromAi; }

        public void add(String answer, int tier) {
            String n = norm(answer);
            if (n.isEmpty()) return;
            int t = Math.max(1, Math.min(6, tier));
            key.merge(n, t, Math::max);
            display.putIfAbsent(n, answer.trim());
        }

        /** Find the answer key entry that matches what a player typed (with small typo tolerance). */
        public String match(String typed) {
            String n = norm(typed);
            if (n.isEmpty()) return null;
            if (key.containsKey(n)) return n;
            String best = null;
            int bestD = Integer.MAX_VALUE;
            for (String k : key.keySet()) {
                int allowed = k.length() >= 9 ? 2 : k.length() >= 5 ? 1 : 0;
                if (Math.abs(k.length() - n.length()) > allowed) continue;
                int d = lev(k, n);
                if (d <= allowed && d < bestD) { bestD = d; best = k; }
            }
            return best;
        }
    }

    public static final String[] TIER_NAMES = {"", "Common", "Uncommon", "Rare", "Legendary", "Mythic", "One in a Mineillion"};
    public static final String[] TIER_COLORS = {"", "<gray>", "<green>", "<aqua>", "<gold>", "<light_purple>", "<gradient:#ff4d4d:#ffd200:#4dff88>"};
    public static final int[] TIER_POINTS = {0, 3, 5, 7, 10, 14, 18};

    private final PartyGames plugin;
    private final List<Question> mcQuestions = new ArrayList<>(), genQuestions = new ArrayList<>();
    private final List<Prompt> localPrompts = new ArrayList<>();
    private final Deque<String> recentQuestions = new ArrayDeque<>();
    private final Deque<String> recentPrompts = new ArrayDeque<>();
    private final Random rnd = new Random();

    public QuestionBank(PartyGames plugin) {
        this.plugin = plugin;
        load();
    }

    private List<String> lines(String res) {
        List<String> out = new ArrayList<>();
        try (InputStream in = plugin.getResource(res)) {
            if (in == null) return out;
            BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            String l;
            while ((l = r.readLine()) != null) if (!l.isBlank() && !l.startsWith("#")) out.add(l.trim());
        } catch (Exception e) { plugin.getLogger().warning("Could not read " + res + ": " + e); }
        return out;
    }

    private void load() {
        for (String l : lines("trivia.txt")) {
            String[] p = l.split("\\|");
            if (p.length < 7) continue;
            Question q = new Question(p[1], List.of(p[2], p[3], p[4], p[5]), Integer.parseInt(p[6].trim()));
            (p[0].equals("minecraft") ? mcQuestions : genQuestions).add(q);
        }
        for (String l : lines("minemillion.txt")) {
            String[] p = l.split("\\|", 2);
            if (p.length < 2) continue;
            Prompt pr = new Prompt(p[0], false);
            for (String a : p[1].split(",")) {
                int c = a.lastIndexOf(':');
                if (c < 0) continue;
                int tier;
                try { tier = Integer.parseInt(a.substring(c + 1).trim()); } catch (NumberFormatException e) { continue; }
                for (String alias : a.substring(0, c).split("/")) pr.add(alias.replaceAll("\\(.*?\\)", ""), tier);
            }
            localPrompts.add(pr);
        }
        plugin.getLogger().info("Offline banks: " + (mcQuestions.size() + genQuestions.size()) + " trivia questions, "
                + localPrompts.size() + " Minemillion prompts.");
    }

    /** Shuffle the options of a question, keeping track of the right answer. */
    public static Question shuffled(Question q, Random r) {
        List<Integer> idx = new ArrayList<>(List.of(0, 1, 2, 3));
        Collections.shuffle(idx, r);
        List<String> opts = new ArrayList<>();
        int correct = 0;
        for (int i = 0; i < 4; i++) {
            opts.add(q.options().get(idx.get(i)));
            if (idx.get(i) == q.correct()) correct = i;
        }
        return new Question(q.q(), opts, correct);
    }

    // ------------------------------------------------------------------ trivia

    /** topic: "minecraft", "general" or "mixed". Always completes (falls back to offline questions). */
    public CompletableFuture<List<Question>> trivia(String topic, int count) {
        String about = switch (topic) {
            case "minecraft" -> "Minecraft (blocks, mobs, items, crafting, biomes, updates, redstone)";
            case "general" -> "general knowledge for teenagers (science, geography, sport, movies, animals, history, India and the world)";
            default -> "a mix of Minecraft and general knowledge (about half each)";
        };
        String avoid;
        synchronized (recentQuestions) { avoid = String.join(" || ", recentQuestions.stream().limit(40).toList()); }
        String prompt = "Create " + (count + 3) + " multiple-choice quiz questions about " + about + ".\n"
                + "Mix easy, medium and hard. Each question must have exactly 4 short options and exactly ONE correct option. "
                + "Facts must be accurate and not ambiguous. Questions under 100 characters, options under 32 characters.\n"
                + "Do not repeat any of these recent questions: " + (avoid.isEmpty() ? "(none)" : avoid) + "\n"
                + "Return JSON: {\"questions\":[{\"q\":\"question\",\"options\":[\"a\",\"b\",\"c\",\"d\"],\"correct\":0}]} "
                + "where correct is the index (0-3) of the right option.";
        return plugin.gemini().json(prompt, 0.9, 20).thenApply(j -> {
            List<Question> out = new ArrayList<>();
            JsonArray arr = j.getAsJsonObject().getAsJsonArray("questions");
            for (JsonElement e : arr) {
                try {
                    JsonObject o = e.getAsJsonObject();
                    JsonArray opts = o.getAsJsonArray("options");
                    if (opts.size() != 4) continue;
                    List<String> l = new ArrayList<>();
                    for (JsonElement x : opts) l.add(x.getAsString().trim());
                    int c = o.get("correct").getAsInt();
                    if (c < 0 || c > 3 || new HashSet<>(l).size() < 4) continue;
                    String q = o.get("q").getAsString().trim();
                    if (q.isEmpty() || isRecentQuestion(q)) continue;
                    out.add(new Question(q, l, c));
                } catch (Exception ignored) {}
            }
            if (out.size() < count) throw new IllegalStateException("AI gave only " + out.size() + " good questions");
            return out.subList(0, count);
        }).exceptionally(ex -> {
            plugin.getLogger().info("Trivia: using offline questions (" + Gemini.rootMsg(ex) + ")");
            return offlineTrivia(topic, count);
        }).thenApply(list -> {
            List<Question> out = new ArrayList<>();
            for (Question q : list) { out.add(shuffled(q, rnd)); remember(recentQuestions, q.q(), 200); }
            return out;
        });
    }

    private boolean isRecentQuestion(String q) {
        synchronized (recentQuestions) { return recentQuestions.contains(q); }
    }

    private List<Question> offlineTrivia(String topic, int count) {
        List<Question> pool = new ArrayList<>();
        if (!topic.equals("general")) pool.addAll(mcQuestions);
        if (!topic.equals("minecraft")) pool.addAll(genQuestions);
        Collections.shuffle(pool, rnd);
        pool.sort(Comparator.comparingInt(q -> isRecentQuestion(q.q()) ? 1 : 0)); // fresh ones first (stable sort)
        return new ArrayList<>(pool.subList(0, Math.min(count, pool.size())));
    }

    // ------------------------------------------------------------------ minemillion

    /** Get a new prompt with an answer key. Always completes (falls back to offline prompts). */
    public CompletableFuture<Prompt> prompt() {
        String avoid;
        synchronized (recentPrompts) { avoid = String.join(" | ", recentPrompts); }
        String req = "You host the party game 'Minemillion' (like the online game Mineillion). Players get a category prompt and "
                + "type an answer; rarer valid answers score more.\n"
                + "Create ONE prompt. About 75% of the time make it Minecraft-themed (mobs, blocks, items, biomes, enchantments, "
                + "structures, crafting...), otherwise general knowledge that Indian teenagers know. "
                + "It must start with 'Name a' or 'Name an' and have at least 15 valid answers.\n"
                + "Do not reuse any of these prompts: " + (avoid.isEmpty() ? "(none)" : avoid) + "\n"
                + "List as many valid answers as you can (up to 60), each with a rarity tier: 1=Common (most players say it), "
                + "2=Uncommon, 3=Rare, 4=Legendary, 5=Mythic, 6=One in a Mineillion (very obscure but valid). "
                + "Include common alternate names as aliases.\n"
                + "Return JSON: {\"prompt\":\"Name a ...\",\"answers\":[{\"answer\":\"zombie\",\"tier\":1,\"aliases\":[\"zombies\"]}]}";
        return plugin.gemini().json(req, 1.0, 20).thenApply(j -> {
            JsonObject o = j.getAsJsonObject();
            Prompt p = new Prompt(o.get("prompt").getAsString().trim(), true);
            for (JsonElement e : o.getAsJsonArray("answers")) {
                JsonObject a = e.getAsJsonObject();
                int tier = a.has("tier") ? a.get("tier").getAsInt() : 3;
                p.add(a.get("answer").getAsString(), tier);
                if (a.has("aliases") && a.get("aliases").isJsonArray())
                    for (JsonElement al : a.getAsJsonArray("aliases")) p.add(al.getAsString(), tier);
            }
            if (p.key.size() < 8 || p.text.isEmpty()) throw new IllegalStateException("AI prompt too small");
            return p;
        }).exceptionally(ex -> {
            plugin.getLogger().info("Minemillion: using offline prompt (" + Gemini.rootMsg(ex) + ")");
            return offlinePrompt();
        }).thenApply(p -> { remember(recentPrompts, p.text, 30); return p; });
    }

    private Prompt offlinePrompt() {
        List<Prompt> pool = new ArrayList<>(localPrompts);
        Collections.shuffle(pool, rnd);
        synchronized (recentPrompts) {
            for (Prompt p : pool) if (!recentPrompts.contains(p.text)) return p;
        }
        return pool.get(0);
    }

    public record Verdict(boolean valid, int tier, String reason) {}

    /**
     * Ask Gemini to judge answers that weren't in the answer key. Map typed -> verdict.
     * Completes exceptionally if the AI is unavailable or too slow.
     */
    public CompletableFuture<Map<String, Verdict>> judge(String prompt, Collection<String> answers, int timeoutSeconds) {
        JsonArray list = new JsonArray();
        for (String a : answers) list.add(a);
        String req = "Party game judge. Prompt: \"" + prompt + "\".\n"
                + "For each player answer decide if it is a real, correct answer to the prompt (allow small spelling mistakes, "
                + "plurals and common nicknames; reject jokes, made-up things and things that don't fit). "
                + "For valid answers give a rarity tier: 1=Common, 2=Uncommon, 3=Rare, 4=Legendary, 5=Mythic, 6=One in a Mineillion.\n"
                + "Answers: " + list + "\n"
                + "Return JSON: {\"results\":[{\"answer\":\"<exactly as given>\",\"valid\":true,\"tier\":3,\"reason\":\"max 8 words\"}]}";
        return plugin.gemini().json(req, 0.2, timeoutSeconds).thenApply(j -> {
            Map<String, Verdict> out = new HashMap<>();
            for (JsonElement e : j.getAsJsonObject().getAsJsonArray("results")) {
                JsonObject o = e.getAsJsonObject();
                String a = o.get("answer").getAsString();
                boolean v = o.has("valid") && o.get("valid").getAsBoolean();
                int t = o.has("tier") && !o.get("tier").isJsonNull() ? o.get("tier").getAsInt() : 1;
                String r = o.has("reason") ? o.get("reason").getAsString() : "";
                out.put(norm(a), new Verdict(v, Math.max(1, Math.min(6, t)), r));
            }
            return out;
        });
    }

    // ------------------------------------------------------------------ text helpers

    private static void remember(Deque<String> d, String s, int max) {
        synchronized (d) {
            d.addFirst(s);
            while (d.size() > max) d.removeLast();
        }
    }

    /** Lowercase, strip accents/punctuation, drop leading articles and a plural 's'. */
    public static String norm(String s) {
        if (s == null) return "";
        String t = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
        t = t.replace('-', ' ').replace('_', ' ').replaceAll("[^a-z0-9 ]", "").replaceAll("\\s+", " ").trim();
        t = t.replaceFirst("^(a|an|the) ", "");
        if (t.length() > 3 && t.endsWith("s") && !t.endsWith("ss")) t = t.substring(0, t.length() - 1);
        return t;
    }

    public static int lev(String a, String b) {
        int[] prev = new int[b.length() + 1], cur = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) prev[j] = j;
        for (int i = 1; i <= a.length(); i++) {
            cur[0] = i;
            for (int j = 1; j <= b.length(); j++) {
                int c = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                cur[j] = Math.min(Math.min(cur[j - 1] + 1, prev[j] + 1), prev[j - 1] + c);
            }
            int[] tmp = prev; prev = cur; cur = tmp;
        }
        return prev[b.length()];
    }
}
