---
name: pitch-scout
description: Every morning, find up to 5 press and media openings that fit Bianca's brands and put them in PR Desk's Opportunities inbox. Finds only, never pitches sent.
---

# Pitch scout

Run once a day at 7:15 AM (America/New_York), after the idea scout. Install: copy this folder to
`~/.openclaw/skills/pitch-scout` on the Mini. Settings live in the environment:
`PR_DESK_MARGOT_KEY` (required, the same value as in PR Desk's launchd plist), `PR_DESK_URL`
(default `http://127.0.0.1:5195`), `BLUESKY_REQUEST_TAGS` (default
`journorequest,prrequest,mediarequest`), and optionally `BLUESKY_HANDLE` + `BLUESKY_APP_PASSWORD`
(only used if Bluesky refuses the public search), `PR_REQUESTS_MAILBOX` (default `PR requests`, the
Mail mailbox that PR request digests are filed into).

## Steps

1. Context: `node ~/Projects/pr-desk/scout/scout.mjs context`. It prints Bianca's brands (with
   `live` true or false) and each brand's story angles. Match only against these. It also prints
   `terms`: her own research terms from Terms Studio (name, kind, a short description, and
   `aiDrafted` when that description is a draft rather than her words). Use them only for ideas
   (step 6). They are unpublished research: never put a term in a web search or anywhere outside
   PR Desk.
2. Requests: `node ~/Projects/pr-desk/scout/scout.mjs requests`. It prints new public request
   posts since the last run, each with `sourceUrl`, `requester`, `text`, `postedAt` and `routes`
   (ways to reach them, best first). If it fails, note the error in the run log and carry on.
3. Digests: `node ~/Projects/pr-desk/scout/scout.mjs digests`. It reads PR request emails (HARO,
   Source of Sources, SourceBottle, Help a B2B Writer) that arrived in Mail's `PR requests` mailbox
   since the last run and splits them into one request per query, each with `sourceRef`, `title`,
   `requester`, `outlet`, `text`, `deadline` (or `deadlineText` when it couldn't read the date;
   work out `YYYY-MM-DD` yourself only if it's clear), `routes` and `looksPaid`. If there is no
   such mailbox yet, note it in the run log and carry on.
4. Web: `node ~/Projects/pr-desk/scout/scout.mjs queries`. It prints up to 12 searches (with
   `kind`, `brandId`, `angleId`) for podcasts taking guests, contributor calls, newsletter features
   and roundups, calls for speakers, and awards with open entries, for live brands only. Run them
   with your web search tool (it needs a search API key set once in OpenClaw; if it has none, note
   it in the run log and skip this step). Open each promising result yourself. Keep a page only if
   it is a real, current opening and the page itself says how to apply or who to contact. Use
   `source: web`, the page's https address as `sourceUrl`, and copy the contact route from that
   page: its form or booking link (`form` or `link`), or an email address printed on it. Never
   guess an address from a name or a domain, never sign up or log in, and skip anything that
   charges a fee.
5. Read each request and keep only real fits: a journalist, podcast host, editor or event asking
   for someone like Bianca or one of her live brands. Skip anything that would announce a brand
   whose `live` is false. Skip anything that asks for money to be featured, and anything with
   `looksPaid: true`.
6. For each fit, write a find:
   - `source`: `bluesky` or `web` with `sourceUrl` copied exactly, or `email` with `sourceRef` copied
     exactly.
   - `title`: what they're looking for, in a few words.
   - `request`: their words, copied, not rewritten.
   - `outlet` and `requester` if the post says them; `role`: journalist, podcast host, editor,
     newsletter or event.
   - `brandId` and, if one fits, `angleId`, from the context.
   - `whyFit`: one sentence on why this fits that brand and angle.
   - `deadline`: `YYYY-MM-DD` if they gave one, else leave it out.
   - `contact`: copy one route from `routes` exactly (`email`, `link` or `dm`). Never invent or
     guess an address.
   - `requirements`: what the opening asks for, as short lines read from its page or post (up to
     10): deadline, format (talk, workshop, panel, episode, written piece), length or word count,
     who can apply, online or in person, what to send (abstract, bio, headshot, links), and any
     pay or fee. Only what the source says; if it says little, list only that.
   - `ideas`: 2 or 3 things Bianca could propose for this opening (up to 5), each
     `{ "format": "talk" | "workshop" | "panel" | "episode" | "essay" | "story" | "other",
     "title": a working title, "pitch": one or two lines on what it would cover }`. Build them from
     her angles and live brands in the context, and fit them to what the opening asks for (a
     speaking call gets talks or workshops, a podcast gets episode topics, a newsletter gets a story
     or essay). They are suggestions for her to choose from, not commitments. Where one of her
     research terms gives the idea a fresher, more distinctive angle, build the idea on it and list
     it in `terms` (up to 3 names, exactly as in the context). Name the term; don't quote its
     description as if Bianca wrote it.
   - Optional `draftSubject` and `draftBody`: a short reply pitch in Bianca's voice. It is labelled
     "Drafted by Margot" and still needs her approval of the exact text.
7. Keep at most 5, best first. Save the list as JSON to `/tmp/pitch-scout.json` and run
   `node ~/Projects/pr-desk/scout/scout.mjs post /tmp/pitch-scout.json`. `duplicate` and
   `over limit` and `skipped: looks paid` are fine. Anything `refused` goes in the run log.
8. Older finds: run `node ~/Projects/pr-desk/scout/scout.mjs finds`. For each one with
   `needsNotes: true`, open its `sourceUrl` (or reread its `request`) and write its `requirements`
   and `ideas` as in step 6. Save `[{ "id", "requirements", "ideas" }, ...]` to
   `/tmp/pitch-scout-notes.json` and run `node ~/Projects/pr-desk/scout/scout.mjs note
   /tmp/pitch-scout-notes.json`.
9. Mentions: run `node ~/Projects/pr-desk/scout/scout.mjs mentions`. It prints one search per name
   Bianca put on her watch list in PR Desk (none = skip this step). Run each with your web search
   tool. Keep only pages that actually mention her or her brand by that name, published recently,
   that are not her own site or her own posts. For each, write `{ "url": the https page, "title":
   what it is in a few words, "outlet": the site or account, "sentiment": "positive" | "neutral" |
   "negative", "brandId": from the context if it's about one brand, "on": "YYYY-MM-DD" if the page
   shows its date, "note": one line on what it says }`. Judge sentiment plainly from the page; when
   unsure, use `neutral`. Save up to 5 to `/tmp/pitch-scout-mentions.json` and run
   `node ~/Projects/pr-desk/scout/scout.mjs post-mentions /tmp/pitch-scout-mentions.json`.
   `duplicate` and `over limit` are fine. Never reply to, comment on, report or share a mention,
   and never open the Crisis room: a negative mention is Bianca's call.
10. Look ahead (once a month): run `node ~/Projects/pr-desk/scout/scout.mjs look-ahead`. If `due` is
    false, skip to step 11. Otherwise:
    - Search the web for dates between `today` and `until` that fit Bianca's live brands and angles from
      the context: awareness days, weeks and months; conference calls for proposals; award entry
      deadlines; seasonal hooks. Skip anything already in `known` (any status, dismissed included).
    - Keep only dates you read on the official source or a reliable calendar page for that year. Never
      guess a date or roll last year's date forward. Each window is `{ "name", "start": "YYYY-MM-DD",
      "end": "YYYY-MM-DD", "kind": "awareness" | "holiday" | "conference" | "awards" | "gift-guides",
      "brandIds": [ids from the context], "sourceUrl": the https page the date is on, "deadline":
      "YYYY-MM-DD" for a call for proposals or entry deadline if the page gives one, "notes": one line
      on why it fits }`. Save up to 5 to `/tmp/pitch-scout-seasons.json` and run
      `node ~/Projects/pr-desk/scout/scout.mjs post-seasons /tmp/pitch-scout-seasons.json`. They arrive
      as suggestions; Bianca accepts or dismisses each.
    - For each window in `needIdeas`, write 2 or 3 short ideas (a pitch angle, a talk, a post series),
      built on her angles and, where it helps, her research terms (named, never quoted, never searched).
      Save `[{ "id", "ideas": ["...", "..."] }]` to `/tmp/pitch-scout-season-ideas.json` and run
      `node ~/Projects/pr-desk/scout/scout.mjs season-ideas /tmp/pitch-scout-season-ideas.json`.
    - Run `node ~/Projects/pr-desk/scout/scout.mjs looked-ahead`, so the next look-ahead is next month.
11. Run `node ~/Projects/pr-desk/scout/scout.mjs done`, so tomorrow starts from now.

## Rules

- Finds only. Never send, reply to, DM, sign up for or log into anything on Bianca's behalf.
- Never contact anyone. PR Desk refuses finds for people marked do not contact.
- Never approve anything. PR Desk refuses Margot's key on approval and on Use or Dismiss.
- Don't text Bianca about the run unless she asks for it.
- Seasons: suggest only; never accept a window or change Bianca's plan. Never guess a date: every
  window carries the link its date comes from.
- Mentions: search only the names on Bianca's watch list, never her research terms.
- Terms Studio is Bianca's private research. Its terms may shape ideas inside PR Desk, but they never
  go into web searches, posts, or anything public. A pitch that uses one still needs her approval of
  the exact text, like every pitch.
