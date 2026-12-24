# Korean distress-phrase set (v1)

`emergency-ko-v1.jsonl`: one JSON object per line: `id`, `text`, `label` (`emergency` | `concern` | `benign`), `split`, `case`.

- `tuning`: phrases the rule set was written against. Do not report scores from it.
- `heldout`: natural phrases written after the rules; fixed, never tuned against. Report these.
- `adversarial`: negation before/after the keyword, unrelated 괜찮 nearby, questions, explicit help requests.

All text is synthetic, written by the maintainers, not recorded from real speakers. It is small (about 90 rows) and not validated by older speakers or clinicians. Do not use it to certify a safety system.

Contributions: submit phrases through the "Submit a Korean phrase" issue form. New rows go to `heldout` only, so the rules are never tuned against them; `npm test` validates label, split and unique ids. Adversarial rows added after review fix reported rule bugs.

License: CC-BY-4.0 (attribute "CareRing"). Evaluate any classifier with `npm run eval:emergency -- --classifier ./path/to/module.js` (module exports `classifyEmergency(text) -> {emergency, concern}`).
