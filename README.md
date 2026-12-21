# PR Desk

Public relations pitch tracker for Bianca East: media contacts, story angles, pitches with an
approval gate, follow-ups due, and coverage. Runs only on the Mini (port 5195, tailnet :8453).
Nothing is ever emailed by the app; pitches open in Mail for Bianca to send.

Spec: https://claude.ai/artifact/Ejrk1aNE6kwa5d6C3PeFX8

```bash
npm test      # Node's built-in runner, zero dependencies
npm start     # http://127.0.0.1:5195/  (PORT and HOST env vars override)
```

Data lives in `data/pr.json` (not in git), with the 10 newest copies in `data/backups/`.
