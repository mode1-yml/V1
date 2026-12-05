package com.partygames.ai;

import com.google.gson.*;
import com.partygames.PartyGames;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * Minimal Google Gemini client (async, JSON output). Never call .join() on the main thread.
 */
public class Gemini {
    private final PartyGames plugin;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    private final Deque<Long> calls = new ArrayDeque<>();
    private volatile String key = "", model = "gemini-flash-latest";
    private volatile int thinking = 0, timeout = 12, perMinute = 12;
    private volatile boolean thinkingRejected = false;

    public Gemini(PartyGames plugin) {
        this.plugin = plugin;
        reload();
    }

    public void reload() {
        var c = plugin.getConfig();
        key = c.getString("gemini.api-key", "").trim();
        model = c.getString("gemini.model", "gemini-flash-latest").trim();
        thinking = c.getInt("gemini.thinking-budget", 0);
        timeout = c.getInt("gemini.timeout-seconds", 12);
        perMinute = c.getInt("gemini.max-calls-per-minute", 12);
        thinkingRejected = false;
    }

    public boolean enabled() { return !key.isEmpty(); }

    /** True if we are under the per-minute limit (and records a call). */
    private synchronized boolean takeSlot() {
        long now = System.currentTimeMillis();
        while (!calls.isEmpty() && now - calls.peekFirst() > 60_000) calls.pollFirst();
        if (calls.size() >= perMinute) return false;
        calls.addLast(now);
        return true;
    }

    public synchronized boolean hasSlot() {
        long now = System.currentTimeMillis();
        while (!calls.isEmpty() && now - calls.peekFirst() > 60_000) calls.pollFirst();
        return calls.size() < perMinute;
    }

    /**
     * Ask Gemini and parse the reply as JSON. Completes exceptionally on any problem
     * (no key, rate limit, network, bad JSON) so callers can fall back.
     */
    public CompletableFuture<JsonElement> json(String prompt, double temperature, int timeoutSeconds) {
        if (!enabled()) return CompletableFuture.failedFuture(new IllegalStateException("No Gemini API key set"));
        if (!takeSlot()) return CompletableFuture.failedFuture(new IllegalStateException("AI rate limit reached"));
        return send(prompt, temperature, timeoutSeconds, !thinkingRejected && thinking >= 0)
                .exceptionallyCompose(ex -> {
                    // Some models don't accept thinkingConfig - retry once without it.
                    if (ex.getMessage() != null && ex.getMessage().contains("HTTP 400") && !thinkingRejected && thinking >= 0) {
                        thinkingRejected = true;
                        return send(prompt, temperature, timeoutSeconds, false);
                    }
                    return CompletableFuture.failedFuture(ex);
                });
    }

    public CompletableFuture<JsonElement> json(String prompt, double temperature) {
        return json(prompt, temperature, timeout);
    }

    private CompletableFuture<JsonElement> send(String prompt, double temperature, int timeoutSeconds, boolean withThinking) {
        JsonObject body = new JsonObject();
        JsonArray contents = new JsonArray();
        JsonObject msg = new JsonObject();
        msg.addProperty("role", "user");
        JsonArray parts = new JsonArray();
        JsonObject part = new JsonObject();
        part.addProperty("text", prompt);
        parts.add(part);
        msg.add("parts", parts);
        contents.add(msg);
        body.add("contents", contents);
        JsonObject gen = new JsonObject();
        gen.addProperty("responseMimeType", "application/json");
        gen.addProperty("temperature", temperature);
        if (withThinking) {
            JsonObject th = new JsonObject();
            th.addProperty("thinkingBudget", thinking);
            gen.add("thinkingConfig", th);
        }
        body.add("generationConfig", gen);

        String url = "https://generativelanguage.googleapis.com/v1beta/models/"
                + URLEncoder.encode(model, StandardCharsets.UTF_8) + ":generateContent";
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(Math.max(2, timeoutSeconds)))
                .header("Content-Type", "application/json")
                .header("x-goog-api-key", key)
                .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                .build();
        return http.sendAsync(req, HttpResponse.BodyHandlers.ofString())
                .orTimeout(Math.max(2, timeoutSeconds) + 1, TimeUnit.SECONDS)
                .thenApply(res -> {
                    if (res.statusCode() != 200) {
                        String b = res.body();
                        throw new IllegalStateException("Gemini HTTP " + res.statusCode() + ": "
                                + (b.length() > 300 ? b.substring(0, 300) : b));
                    }
                    JsonObject root = JsonParser.parseString(res.body()).getAsJsonObject();
                    JsonArray cands = root.getAsJsonArray("candidates");
                    if (cands == null || cands.isEmpty()) throw new IllegalStateException("Gemini returned no answer");
                    JsonArray ps = cands.get(0).getAsJsonObject().getAsJsonObject("content").getAsJsonArray("parts");
                    StringBuilder text = new StringBuilder();
                    for (JsonElement p : ps) {
                        JsonObject o = p.getAsJsonObject();
                        if (o.has("thought") && o.get("thought").getAsBoolean()) continue;
                        if (o.has("text")) text.append(o.get("text").getAsString());
                    }
                    return parseLoose(text.toString());
                });
    }

    /** Parse JSON even if wrapped in ``` fences or with text around it. */
    public static JsonElement parseLoose(String s) {
        String t = s.trim();
        if (t.startsWith("```")) {
            int nl = t.indexOf('\n');
            t = nl > 0 ? t.substring(nl + 1) : t.substring(3);
            if (t.endsWith("```")) t = t.substring(0, t.length() - 3);
        }
        t = t.trim();
        try {
            return JsonParser.parseString(t);
        } catch (JsonParseException ex) {
            int a = Math.min(idx(t, '{'), idx(t, '[')), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
            if (a < Integer.MAX_VALUE && b > a) return JsonParser.parseString(t.substring(a, b + 1));
            throw ex;
        }
    }

    private static int idx(String s, char c) { int i = s.indexOf(c); return i < 0 ? Integer.MAX_VALUE : i; }

    /** Quick check used by /pg aitest and /pg setkey. */
    public CompletableFuture<String> test() {
        if (!enabled()) return CompletableFuture.completedFuture("No API key set. Use /pg setkey <key>.");
        return json("Reply with JSON {\"ok\": true, \"joke\": \"<a 1-line Minecraft joke>\"}", 0.7)
                .thenApply(j -> "AI works! " + (j.isJsonObject() && j.getAsJsonObject().has("joke")
                        ? j.getAsJsonObject().get("joke").getAsString() : j.toString()))
                .exceptionally(ex -> "AI test failed: " + rootMsg(ex));
    }

    public static String rootMsg(Throwable ex) {
        while (ex.getCause() != null) ex = ex.getCause();
        return ex.getMessage() == null ? ex.toString() : ex.getMessage();
    }
}
