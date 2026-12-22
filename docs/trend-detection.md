# CareRing trend detector and synthetic data

Pass one person's records to the detector in [call-data.js](../demo/call-data.js). It sorts calls by date and time. Each call is a separate observation. Calls with invalid dates or times are ignored, and repeated timestamps are excluded from the baseline and receive an insufficient-records badge. A date-only record can be evaluated when it is the only valid record on that date. When timed records share its date, the date-only record receives an insufficient-records badge and is excluded from all baselines. Each metric uses up to seven valid observations from the preceding 14 days and requires at least five. Missing or invalid values are excluded independently for each metric.

For each metric, calculate the median and median absolute deviation (MAD) of those observations. Measure the current change in the direction below and flag it at or above the threshold `max(floor, 3 × MAD)`. The current observation and future observations never contribute to the baseline.

| Metric | Flag direction | Floor |
|---|---|---:|
| Emotion score | Lower | 6 points |
| Response latency | Higher | 0.6 seconds |
| Speech rate | Lower | 9 WPM |
| Pauses | Higher | 3 pauses |

The history badge is `주의` if any metric crosses its threshold, `관심` if any metric reaches two-thirds of its threshold or crosses its floor against the older reference, `정상` if a metric can be evaluated and none meet either condition, and `기록 부족` when no metric can be evaluated. A call may have insufficient history for one or more metrics. The insights list the relevant metrics and baselines alongside the badge. On April 4 the score of 69 fell eight points below its baseline of 77, crossing the six-point threshold. On April 14 the score and pause count approached their thresholds.

These illustrative rules prompt wellness check-ins. For a metric with enough recent observations, the older reference is the median of its latest five to seven valid calls from days 15–42 before the call. This can keep the badge at `관심` after the recent baseline adapts. The older reference can also adapt during a prolonged change. All records are synthetic and the demo uses precomputed features.

## Call record format

| Field | JSON type | Meaning |
|---|---|---|
| `date` | string | Call date, ISO YYYY-MM-DD |
| `time` | string | Local call time, HH:mm. Unique with date within one person's records. |
| `id` | string | Derived in the demo from `date + 'T' + time`. |
| `dur` | string | Display duration, e.g. `8m 42s` |
| `score` | number | Synthetic emotion score between 0 and 100 |
| `lat` | number | Average response latency in seconds |
| `wpm` | number | Synthetic speech rate in words per minute |
| `pau` | integer | Count of pauses of at least one second |
| `status` | string | Badge derived by the demo from the metrics |
| `note` | string | Fictional call note, empty when no note is available |

In Node, `require('./demo/call-data.js').trendDips(calls, { includeMetrics: true })` returns the flagged dates with each flagged metric's value and baseline. `trendSignals(calls)` also returns near-threshold evidence, call ID, and badge. Pass `trendDescription(visibleCalls, completeHistory)` to explain a visible subset using its own history.

## Reproduce the benchmark

Open the [benchmark playground](../demo/benchmark.html) to compare the default and tuned median/MAD rules with CUSUM and EWMA by scenario. The held-out column reports precision and recall on seed + 1 (wrapping to 0 after the maximum seed). Keep that seed out of threshold selection when using it for validation.

```sh
node scripts/generate-benchmark.cjs --results
node scripts/generate-benchmark.cjs --compare
node scripts/generate-benchmark.cjs --persons 50 --days 180 --seed 7 > calls.json
node scripts/generate-benchmark.cjs --persons 50 --days 180 --seed 7 --format csv > calls.csv
node --test tests/analytics.test.cjs
```

The generator cycles through stable, isolated-dip, two-dip, noisy, gradual decline, sustained decline, weekday variation, long gap, and three voice-only scenarios. Each synthetic person has an ID, a scenario, call records, and inclusive event intervals with the affected field. The CSV flattens the records and places that field in `event_field` on labeled dates. A severe score after the long gap is labeled `expectAbstain: true` (CSV `expect_abstain`). It falls within the first five calls with insufficient history after the gap. The no-argument command keeps the original two exact-match fixtures.

Default results for seed 7, 30 people, and 60 calendar days per person

| Measure | Rolling median/MAD | CUSUM | EWMA |
|---|---:|---:|---:|
| Event precision | 54.1% | 60.0% | 72.4% |
| Event recall | 95.2% (20 of 21) | 57.1% (12 of 21) | 100.0% (21 of 21) |
| Events in abstention | 3 of 3 | 3 of 3 | 3 of 3 |
| False alerts | 17 | 8 | 8 |
| Repeat alerts | 11 | 59 | 27 |
| Total alerts | 48 | 79 | 56 |
| False alerts per 100 unlabeled calls | 1.09 | 0.51 | 0.51 |
| Mean delay among detected events | 0.60 days | 2.58 days | 1.10 days |

An alert matches when its date and a flagged field overlap a labeled event. The first match credits one event and contributes its delay. Precision divides credited events by credited events plus false alerts. Repeat matches are counted in alert burden alongside first matches and false alerts. Recall divides credited events by all detection events. The three post-gap events have a separate abstention check that expects an insufficient-records badge.

CUSUM and EWMA use adverse changes from the same rolling median in units of each metric's floor. Per metric, CUSUM adds the change minus 0.5, clips at zero, and flags at 1.5. EWMA weights the current change at 0.4 and the previous EWMA at 0.6, and flags at 0.65. Both start from zero and reset a metric's state when it lacks enough evidence. The comparator thresholds illustrate trade-offs on the synthetic histories. They have no clinical or population-level interpretation.
