# CareRing trend detector and synthetic data

CareRing compares each call's demo emotion score with the same person's previous scores. The browser uses the detector in [call-data.js](../demo/call-data.js). Pass one person's records per run. Record dates sort in ascending order, with one call per date. Gaps in call dates are allowed.

For each call, take the median of the previous seven scores, or all available preceding scores when there are five or six. Calculate the median absolute deviation (MAD) from that median. Flag the call if its score is at least `max(6, 3 × MAD)` points below the median. The six-point floor keeps a stable baseline from flagging trivial changes. The current score and future scores never contribute to its baseline. The demo's April 4 score of 69 falls eight points below its baseline of 77.

The thresholds are illustrative. Flags are prompts for a wellness check and have no diagnostic use. A rolling baseline can adapt to a sustained change. The demo contains fabricated metrics and does not perform audio or speech analysis.

## Call record format

| Field | JSON type | Meaning |
|---|---|---|
| `date` | string | Unique date within one person's records, ISO YYYY-MM-DD |
| `time` | string | Local call time, HH:mm |
| `dur` | string | Display duration, e.g. `8m 42s` |
| `score` | number | Synthetic emotion score between 0 and 100 |
| `lat` | number | Average response latency in seconds |
| `wpm` | number | Demo speech rate in words per minute |
| `pau` | integer | Count of pauses of at least one second |
| `status` | string | Demo label, one of `정상`, `관심`, or `주의` |
| `note` | string | Fictional call note, empty when no note is available |

## Reproduce the benchmark

```sh
node scripts/generate-benchmark.cjs > /tmp/carering-benchmark.json
node --test tests/analytics.test.cjs
```

The JSON contains a stable series and a series with one isolated dip followed by recovery. Each case has an `id`, a `calls` array, and `expectedDipDates` that label the injected dip. The cases exercise expected behavior on synthetic scores.
