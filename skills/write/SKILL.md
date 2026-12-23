---
name: write
description: Write a long-form YouTube script with the creator in this chat, on their own Claude plan, and check it with Retti's quality check until it is ready to film. Research as deep as they want with this chat's own tools, draft with them, run quality_check, fix every flagged place, and run it again until the verdict is ready. Use when the user runs /retti:write, or asks to write, draft or fix a script "the Retti way" or with Retti's check.
when_to_use: Phrases like /retti:write, write my script with Retti, draft a script and check it, is my script ready to film, fix my script with Retti. Needs the Retti MCP server connected (the plugin's own connection). Long-form only (about 3 minutes of speech or more).
allowed-tools: mcp__plugin_retti_retti__quality_check mcp__plugin_retti_retti__list_my_channels mcp__plugin_retti_retti__list_my_videos mcp__plugin_retti_retti__get_channel_insights mcp__plugin_retti_retti__my_retti_rules mcp__plugin_retti_retti__get_transcript mcp__plugin_retti_retti__get_usage WebSearch WebFetch Read Write Edit Glob Grep
---

# Write a script the Retti way

You write the script here, with the creator, on their own Claude plan: research and drafts cost them no Retti credits,
so go as deep as the story needs and redo as often as they like. Retti supplies the check: `quality_check` reads the
draft on Retti's side and answers with a verdict (ready to film, or fix these first) and numbered fixes. Retti's
measured patterns stay on Retti's side; you only ever see the fixes for this draft, and that is all you need.

If they want it done for them instead, Script Writer on retti.ai writes the whole script (credits). Say that once if
they ask, then carry on here.

## 1. Set up

- `list_my_channels`. More than one channel: ask which this script is for, and keep its id for `quality_check`'s
  `channel` (with Retti Personal that checks their own rules too).
- Ask only what you cannot work out: the topic or title (the creator owns titles and thumbnails, so
  take theirs as given and never rewrite it), roughly how long, and anything they already have (notes, a draft, sources).
- Optional, when it helps: `get_channel_insights` for what holds and loses their audience, `my_retti_rules` (Personal)
  for their own rules, `list_my_videos` and `get_transcript` to hear how they talk on camera. Match their voice.

## 2. Research

Use this chat's own tools (web search, pages, files they give you). Real sources only:
- Every name, number, date and quote is checked against a source you actually opened. Never invent or tidy up a quote.
- Keep a short source list as you go (claim, where it came from). Show it with the draft.
- Length comes from the story, never from padding. A thin story is a shorter video; say so rather than stretch it.

## 3. Draft

Write the spoken words, with any shot or graphic notes in [brackets] (the check ignores them). Plain spoken language,
the way the creator talks. The title's promise is proved in the video, and the opening shows that promise early.

## 4. Check, fix, check again

1. `quality_check` with the whole draft (and `channel`). It takes 15-60 s.
2. Show the creator the verdict and the fixes in plain words, numbered as Retti numbered them.
3. Fix each one in the draft where it says (the time range or "Opening"), keeping their voice and every checked fact.
   A broken rule of theirs ("Your rule") is fixed the way the rule says, or you ask them if they want to keep it.
4. Run `quality_check` again on the revised draft. Repeat until it says ready, or they say it is done.

Each check is free on a paid Retti plan, up to 20 a day; a free account is told it needs a plan. `DAILY_LIMIT` means it is used up until tomorrow: say so,
and finish the fixes from the last answer. `TOO_SHORT` means it is a Short or too brief to judge: read it yourself
(hook in the first 1-2 seconds, a loop back to the start).

Never claim the check passed when it did not, and never paste Retti's answer as if it were your own analysis: say
"Retti's check" when you report it.

## 5. Hand over

Give the final script, the source list, and the last verdict. Offer to save it to a file in their folder.
