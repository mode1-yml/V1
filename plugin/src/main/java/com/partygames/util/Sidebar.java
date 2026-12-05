package com.partygames.util;

import io.papermc.paper.scoreboard.numbers.NumberFormat;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.scoreboard.Criteria;
import org.bukkit.scoreboard.DisplaySlot;
import org.bukkit.scoreboard.Objective;
import org.bukkit.scoreboard.Scoreboard;
import org.bukkit.scoreboard.Team;

import java.util.List;

/** One shared scoreboard per game: sidebar lines + a team that can hide name tags. */
public class Sidebar {
    private final Scoreboard board;
    private final Objective obj;
    private final Team team;
    private int lastSize = 0;

    public Sidebar(String title, boolean hideNames) {
        board = Bukkit.getScoreboardManager().getNewScoreboard();
        obj = board.registerNewObjective("pg", Criteria.DUMMY, Msg.mm(title));
        obj.setDisplaySlot(DisplaySlot.SIDEBAR);
        obj.numberFormat(NumberFormat.blank());
        team = board.registerNewTeam("pg");
        team.setOption(Team.Option.NAME_TAG_VISIBILITY, hideNames ? Team.OptionStatus.NEVER : Team.OptionStatus.ALWAYS);
        team.setOption(Team.Option.COLLISION_RULE, Team.OptionStatus.NEVER);
        team.setCanSeeFriendlyInvisibles(false);
    }

    public void show(Player p) {
        p.setScoreboard(board);
        team.addEntry(p.getName());
    }

    public Scoreboard board() { return board; }

    /** Set lines (top to bottom). Each line uses a hidden unique entry + team prefix so it can contain anything. */
    public void lines(List<String> lines) {
        int n = Math.min(lines.size(), 15);
        for (int i = 0; i < n; i++) {
            String entry = "§" + Integer.toHexString(i) + "§r";
            Team t = board.getTeam("l" + i);
            if (t == null) { t = board.registerNewTeam("l" + i); t.addEntry(entry); }
            t.prefix(Msg.mm(lines.get(i)));
            obj.getScore(entry).setScore(n - i);
        }
        for (int i = n; i < lastSize; i++) board.resetScores("§" + Integer.toHexString(i) + "§r");
        lastSize = n;
    }

    public void title(String t) { obj.displayName(Msg.mm(t)); }
}
