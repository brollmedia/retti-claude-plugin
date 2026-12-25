---
name: write
description: Write a long-form YouTube video with the creator in this chat, on their own Claude plan, checked by Retti at every stage until it is ready to film. Research as deep as they want with this chat's own tools; outline and run outline_check; write several openings and run hook_check; draft the script and run quality_check; fix what each check flags and check again. Use when the user runs /retti:write, or asks to write, outline, hook or fix a script "the Retti way" or with Retti's checks.
when_to_use: Phrases like /retti:write, write my script with Retti, outline my next video, write me some hooks and check them, is my script ready to film, fix my script with Retti. Needs the Retti MCP server connected (the plugin's own connection) and a paid Retti plan. Long-form only (about 3 minutes of speech or more).
allowed-tools: mcp__plugin_retti_retti__outline_check mcp__plugin_retti_retti__hook_check mcp__plugin_retti_retti__quality_check mcp__plugin_retti_retti__list_my_channels mcp__plugin_retti_retti__list_my_videos mcp__plugin_retti_retti__get_channel_insights mcp__plugin_retti_retti__my_retti_rules mcp__plugin_retti_retti__get_transcript mcp__plugin_retti_retti__retention_progress mcp__plugin_retti_retti__get_usage WebSearch WebFetch Read Write Edit Glob Grep
---

# Write a video the Retti way

You write it here, with the creator, on their own Claude plan: research, outlines, hooks and drafts cost them no Retti
credits, so go as deep as the story needs and redo as often as they like. Retti supplies the judgement, as three checks
that run on Retti's side and answer with a verdict and fixes for what you sent:

- `outline_check`: the plan, before any script (sections, beats, what is at stake, how each section ends).
- `hook_check`: 1 to 5 openings at once; it names the strongest.
- `quality_check`: the full script.

Retti's measured patterns stay on Retti's side; you only ever see the fixes, and that is all you need. With Retti
Personal each check also reads the creator's own rules for that stage.

If they want it done for them instead, Script Writer on retti.ai writes the whole script (credits). Say that once if
they ask, then carry on here. They can start at any stage: a finished draft goes straight to step 6.

## 1. Set up

- `list_my_channels`. More than one channel: ask which this is for, and pass it as `channel` to every check (that is
  how their own rules are read).
- Ask only what you cannot work out: the topic and title (the creator owns titles and thumbnails, so take theirs as
  given and never rewrite it), roughly how long, and anything they already have (notes, a draft, sources).
- Optional, when it helps: `get_channel_insights` for what holds and loses their audience, `my_retti_rules` (Personal)
  for their own rules, `list_my_videos` and `get_transcript` to hear how they talk on camera, and `retention_progress`
  (Personal) to see whether their recent changes are working. Match their voice.

## 2. Research

Use this chat's own tools (web search, pages, files they give you). Real sources only:
- Every name, number, date and quote is checked against a source you actually opened. Never invent or tidy up a quote.
- Keep a short source list as you go (claim, where it came from). Show it with the outline and the draft.
- Length comes from the story, never from padding. A thin story is a shorter video; say so rather than stretch it.

## 3. Outline, then outline_check

Lay the video out as sections. For each: a title, roughly where it starts (minutes), its beats, what the viewer is
reminded is at stake, how it ends (cliffhanger, open_question, resolved, summary, none), and any thread it opens that
pays off in a later section. Label every beat honestly for what it does: a beat that only explains is `context`, not
`tension`. A flattering label only hides the problem until the script check finds it.

Run `outline_check`. Fix each flagged section (give it something at stake, end the section before on something left
open, or plant a thread that carries across) and check again until it says ready to script, or the creator decides.

## 4. Openings, then hook_check

Write 3 to 5 different openings: the spoken words of the first 20 to 60 seconds. Run `hook_check` on them together.
Keep the strongest, rewrite the others from its fixes if the creator wants more options, and check again. Show the
creator the strongest with its verdict and let them pick.

## 5. Draft

Write the spoken words from the outline and the chosen opening, with any shot or graphic notes in [brackets] (the
checks ignore them). Plain spoken language, the way the creator talks. The title's promise is proved in the video.

## 6. quality_check, fix, check again

1. `quality_check` with the whole draft and `channel`. It takes 15 to 60 s.
2. Show the creator the verdict and the fixes in plain words, numbered as Retti numbered them.
3. Fix each one where it says (a time range, "Opening", or "Your rule"), keeping their voice and every checked fact.
   A broken rule of theirs is fixed the way the rule says, or you ask them whether to keep it as it is.
4. Run `quality_check` again on the revised draft. Repeat until it says ready, or they say it is done.

## Allowances and answers

Each check is free on a paid Retti plan, up to 20 a day per check (a hook_check covers up to 5 openings). A free
account is told it needs a plan. `DAILY_LIMIT` means that check is used up until midnight UTC: say so, and finish the
fixes from its last answer. `TOO_SHORT` from quality_check means a Short or a draft too brief to judge: read it
yourself (hook in the first 1 to 2 seconds, a loop back to the start). `CHANNEL_NOT_FOUND` lists their channels: ask
which.

Never claim a check passed when it did not, and never present Retti's fixes as your own analysis: say "Retti's check".

## 7. Hand over

Give the final script, the source list, and the last verdict of each check. Offer to save it to a file in their folder.
