---
name: improve
description: Set up and check Retti Personal's automatic improvement for the creator's channels: switch it on or off per channel, choose how often it runs (after every upload, every N uploads, or every N days), run it now, and explain what it changed. Use when the user runs /retti:improve, or asks about auto-improve, keeping their rules tuned, or how often Retti updates their rules.
when_to_use: Phrases like /retti:improve, turn on auto-improve, how often does Retti update my rules, run auto-improve now, what did auto-improve change. Needs the Retti MCP server connected and Retti Personal on the account.
allowed-tools: mcp__plugin_retti_retti__auto_improve mcp__plugin_retti_retti__list_my_channels mcp__plugin_retti_retti__my_retti_rules
---

# Retti auto-improve

With Retti Personal, Retti reads each channel's own retention curves and keeps a small set of the creator's rules
tuned from them: it adds a rule when a pattern holds on their uploads, updates it as new data comes in, and switches it
off when it stops holding. Their own rules are never changed, only flagged as a question. It is free.

1. `auto_improve` with no action: show each channel's state in plain words (on or off, how often, what changed lately).
2. Ask what they want, then confirm the exact change before calling `auto_improve` with `action: "set"`:
   - on or off, per channel (`on`);
   - how often (`every`): `upload` = after every new upload (the default); `uploads` with `n` 2-20 = every n new
     uploads, counted from now; `days` with `n` 1-90 = at most every n days.
3. "Run it now": `action: "run_now"` (at most once in 10 minutes per channel). Switching a channel on also runs it once.
4. Report what changed, in their words, and where to see it: the Rulebook on retti.ai.

`MY_RETTI_NOT_AVAILABLE` means the account is not on Retti Personal: say it is part of Personal
(retti.ai/pricing?plan=personal) and stop. Several channels and they did not say which: ask, using `list_my_channels`.
