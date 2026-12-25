---
name: improve
description: The creator's improvement loop with Retti Personal - whether their retention is improving (retention_progress), and the automatic improvement that keeps their rules tuned from their own curves (auto_improve on or off per channel, how often it runs, run it now). Use when the user runs /retti:improve, or asks if their retention is improving, whether a change worked, about auto-improve, or how often Retti updates their rules.
when_to_use: Phrases like /retti:improve, is my retention improving, did that change work, turn on auto-improve, how often does Retti update my rules, run auto-improve now, what did auto-improve change. Needs the Retti MCP server connected and Retti Personal on the account.
allowed-tools: mcp__plugin_retti_retti__retention_progress mcp__plugin_retti_retti__auto_improve mcp__plugin_retti_retti__list_my_channels mcp__plugin_retti_retti__my_retti_rules mcp__plugin_retti_retti__compare_hooks
---

# Improve with Retti

Retti Personal closes the loop on the creator's own channel: it measures whether their newest uploads hold more viewers
than the ones before, and it keeps a small set of their rules tuned from their real curves. All of it is free.

## 1. Is it working?

`retention_progress` for the channel (ask which with `list_my_channels` if there are several). Tell them in plain words,
runtime by runtime: what share is still watching on the newest uploads against the ones before, and whether each move
is a clear rise, a clear drop, or too small to beat luck yet. It compares uploads of similar length. It is never proof
that one change caused it; say so if they read it that way.

- **A clear rise:** ask what they did differently on the newest uploads. If they can name it, offer to keep it as a
  rule (`my_retti_rules` add, after they agree the exact wording).
- **A clear drop:** look at what changed on those uploads (`compare_hooks` for the openings), and suggest a fresh look
  by auto-improve (`auto_improve` run_now).
- **Too early or no clear change:** say how many more uploads it needs, and carry on.

## 2. Automatic improvement

Retti adds a rule when a pattern holds on their uploads, updates it as new data comes in, and switches it off when it
stops holding. Their own rules are never changed, only flagged as a question.

1. `auto_improve` with no action: each channel, on or off, how often, what changed lately.
2. Ask what they want, then confirm the exact change before `auto_improve` with `action: "set"`:
   - on or off, per channel (`on`);
   - how often (`every`): `upload` = after every new upload (the default); `uploads` with `n` 2 to 20 = every n new
     uploads, counted from now; `days` with `n` 1 to 90 = at most every n days.
3. "Run it now": `action: "run_now"` (at most once in 10 minutes per channel). Switching a channel on also runs it once.
4. Report what changed in their words, and where to see it: the Rulebook on retti.ai.

`MY_RETTI_NOT_AVAILABLE` means the account is not on Retti Personal: say these are part of Personal
(retti.ai/pricing?plan=personal) and stop.
