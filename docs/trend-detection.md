# CareRing trend detector and synthetic data

Pass one person's records to the detector in [call-data.js](../demo/call-data.js). It sorts observations by calendar date and excludes invalid dates and all records on duplicate dates. Each metric uses up to seven valid observations from the preceding 14 days and requires at least five. Missing or invalid values are excluded independently for each metric.

For each metric, calculate the median and median absolute deviation (MAD) of those observations. Measure the current change in the direction below and flag it at or above the threshold `max(floor, 3 × MAD)`. The current observation and future observations never contribute to the baseline.

| Metric | Flag direction | Floor |
|---|---|---:|
| Emotion score | Lower | 6 points |
| Response latency | Higher | 0.6 seconds |
| Speech rate | Lower | 9 WPM |
| Pauses | Higher | 3 pauses |

The history badge is `주의` if any metric crosses its threshold, `관심` if any metric reaches two-thirds of its threshold without crossing, and `정상` otherwise. A call may have insufficient history for one or more metrics. The insights list the relevant metrics and baselines alongside the badge. On April 4 the score of 69 fell eight points below its baseline of 77, crossing the six-point threshold. On April 14 the score and pause count approached their thresholds.

These illustrative rules prompt wellness check-ins. A rolling baseline can adapt to sustained change or miss slow drift. All records are synthetic and the demo uses precomputed features.

## Call record format

| Field | JSON type | Meaning |
|---|---|---|
| `date` | string | Unique date within one person's records, ISO YYYY-MM-DD |
| `time` | string | Local call time, HH:mm |
| `dur` | string | Display duration, e.g. `8m 42s` |
| `score` | number | Synthetic emotion score between 0 and 100 |
| `lat` | number | Average response latency in seconds |
| `wpm` | number | Synthetic speech rate in words per minute |
| `pau` | integer | Count of pauses of at least one second |
| `status` | string | Badge derived by the demo from the metrics |
| `note` | string | Fictional call note, empty when no note is available |

In Node, `require('./demo/call-data.js').trendDips(calls, { includeMetrics: true })` returns the flagged dates with each flagged metric's value and baseline. `trendSignals(calls)` also returns near-threshold evidence and the badge for each date.

## Reproduce the benchmark

```sh
node scripts/generate-benchmark.cjs --results
node scripts/generate-benchmark.cjs --study --persons 50 --days 180 --seed 7 > calls.json
node scripts/generate-benchmark.cjs --persons 50 --days 180 --seed 7 --format csv > calls.csv
node --test tests/analytics.test.cjs
```

The generator cycles through stable, isolated-dip, two-dip, noisy, gradual decline, sustained decline, weekday variation, long gap, and three voice-only scenarios. Each synthetic person has an ID, a scenario, call records, and inclusive event intervals with the affected field. The CSV flattens the records and places that field in `event_field` on labeled dates. A severe score after the long gap tests the detector's abstention with insufficient recent history. The no-argument command keeps the original two exact-match fixtures.

Default results for seed 7, 30 people, and 60 calendar days per person

| Measure | Rolling median/MAD |
|---|---:|
| Alert precision | 64.6% |
| Event recall | 95.2% (20 of 21) |
| False alerts | 17 |
| False alerts per 100 unlabeled calls | 1.09 |
| Mean delay among detected events | 0.6 days |

An alert matches when its date and a flagged field overlap a labeled event. Recall counts events with at least one match. Delay uses the first match and omits missed events. The simulated population and injected changes are designed to exercise the rule, with no clinical or population-level interpretation.
