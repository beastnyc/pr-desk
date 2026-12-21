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
   `live` true or false) and each brand's story angles. Match only against these.
2. Requests: `node ~/Projects/pr-desk/scout/scout.mjs requests`. It prints new public request
   posts since the last run, each with `sourceUrl`, `requester`, `text`, `postedAt` and `routes`
   (ways to reach them, best first). If it fails, note the error in the run log and carry on.
3. Digests: `node ~/Projects/pr-desk/scout/scout.mjs digests`. It reads PR request emails (HARO,
   Source of Sources, SourceBottle, Help a B2B Writer) that arrived in Mail's `PR requests` mailbox
   since the last run and splits them into one request per query, each with `sourceRef`, `title`,
   `requester`, `outlet`, `text`, `deadline` (or `deadlineText` when it couldn't read the date;
   work out `YYYY-MM-DD` yourself only if it's clear), `routes` and `looksPaid`. If there is no
   such mailbox yet, note it in the run log and carry on.
4. Read each request and keep only real fits: a journalist, podcast host, editor or event asking
   for someone like Bianca or one of her live brands. Skip anything that would announce a brand
   whose `live` is false. Skip anything that asks for money to be featured, and anything with
   `looksPaid: true`.
5. For each fit, write a find:
   - `source`: `bluesky` with `sourceUrl` copied exactly, or `email` with `sourceRef` copied exactly.
   - `title`: what they're looking for, in a few words.
   - `request`: their words, copied, not rewritten.
   - `outlet` and `requester` if the post says them; `role`: journalist, podcast host, editor,
     newsletter or event.
   - `brandId` and, if one fits, `angleId`, from the context.
   - `whyFit`: one sentence on why this fits that brand and angle.
   - `deadline`: `YYYY-MM-DD` if they gave one, else leave it out.
   - `contact`: copy one route from `routes` exactly (`email`, `link` or `dm`). Never invent or
     guess an address.
   - Optional `draftSubject` and `draftBody`: a short reply pitch in Bianca's voice. It is labelled
     "Drafted by Margot" and still needs her approval of the exact text.
6. Keep at most 5, best first. Save the list as JSON to `/tmp/pitch-scout.json` and run
   `node ~/Projects/pr-desk/scout/scout.mjs post /tmp/pitch-scout.json`. `duplicate` and
   `over limit` are fine. Anything `refused` goes in the run log.
7. Run `node ~/Projects/pr-desk/scout/scout.mjs done`, so tomorrow starts from now.

## Rules

- Finds only. Never send, reply to, DM, sign up for or log into anything on Bianca's behalf.
- Never contact anyone. PR Desk refuses finds for people marked do not contact.
- Never approve anything. PR Desk refuses Margot's key on approval and on Use or Dismiss.
- Don't text Bianca about the run unless she asks for it.
