# CareRing trend detector and synthetic data

Pass one person's records to the detector in [call-data.js](../demo/call-data.js). It sorts calls by date and time. Each call is a separate observation. Calls with invalid dates or times are ignored, and repeated timestamps are excluded from the baseline and receive an insufficient-records badge. A date-only record can be evaluated when it is the only valid record on that date. When timed records share its date, the date-only record receives an insufficient-records badge and is excluded from all baselines. Each metric uses up to seven valid observations from the preceding 14 days and requires at least five. Missing or invalid values are excluded independently for each metric.

For each metric, calculate the median and median absolute deviation (MAD) of those observations. Measure the current change in the direction below and flag it at or above the threshold `max(floor, 3 × MAD)`. The current observation and future observations never contribute to the baseline.

| Metric | Flag direction | Floor |
|---|---|---:|
| Emotion score | Lower | 6 points |
| Response latency | Higher | 0.6 seconds |
| Speech rate | Lower | 9 WPM |
| Pauses | Higher | 3 pauses |

The history badge is `주의` if any metric crosses its threshold and is eligible to alert, `관심` if any metric reaches two-thirds of its threshold or crosses its floor against the older reference, `정상` if a metric can be evaluated and none meet either condition, and `기록 부족` when no metric can be evaluated. A threshold crossing within three calendar days of the last alert on the same field is downgraded to `관심`. A suppressed alert does not restart the cooldown. Set `refractoryDays: 0` to disable it. A call may have insufficient history for one or more metrics. The insights list the relevant metrics and baselines alongside the badge. On April 4 the score of 69 fell eight points below its baseline of 77, crossing the six-point threshold. On April 14 the score and pause count approached their thresholds.

These illustrative rules prompt wellness check-ins. For a metric with enough recent observations, the older reference is the median of its latest five to seven valid calls from days 15–42 before the call. This can keep the badge at `관심` after the recent baseline adapts. The older reference can also adapt during a prolonged change. All records are synthetic and the demo uses precomputed features.

## Call record format

| Field | JSON type | Meaning |
|---|---|---|
| `date` | string | Call date, ISO YYYY-MM-DD |
| `time` | string | Optional local call time, HH:mm. Unique with date within one person's records. |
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

Open the [benchmark playground](../demo/benchmark.html) to compare the default and tuned median/MAD rules with CUSUM and EWMA by scenario. The **Family policy** row replays the tuned thresholds with your choice of metrics, a calendar-day cooldown, and local quiet hours. Quiet hours include the start time and exclude the end time, can span midnight, and apply when both times differ and the call has a time. Compare total alerts and missed alert events with the Default and Tuned rows. Expand the replay details to inspect the alert timestamps and missed event dates for an individual synthetic person. Select **Show second seed** to see precision and recall on seed + 1 (wrapping to 0 after the maximum seed). This estimates variation across draws from the same scenario family.

```sh
node scripts/generate-benchmark.cjs --results
node scripts/generate-benchmark.cjs --compare
node scripts/generate-benchmark.cjs --compare --seeds 20
node scripts/generate-benchmark.cjs --sweep-policy --seeds 20
node scripts/generate-benchmark.cjs --dataset --persons 50 --days 180 --seed 7 > calls.json
node scripts/generate-benchmark.cjs --persons 50 --days 180 --seed 7 --format csv > calls.csv
node --test tests/analytics.test.cjs
```

The generator cycles through stable, isolated-dip, two-dip, noisy, gradual decline, sustained decline, weekday variation, long gap, and three voice-only scenarios. The seed controls each person’s baselines, event onset, duration, magnitude and gap length. Daily noise varies across all four metrics. Some score dips also raise latency, and the second dip in each two-dip scenario is roughly 80% of the score floor and carries `expect: 'watch'` (CSV `expect`). The noisy scenario widens the noise ranges. Each person has a seeded morning, afternoon or evening call window with daily variation in the local call time (CSV `time`). The Family policy requires at least one metric.

The playground download and CLI `--dataset` flag export schema version 2 as JSON. The top-level object contains `schemaVersion`, `seed`, `persons`, `days` (calendar days per person), `series`, and `config` with the tuned thresholds, comparator parameters, Family policy settings and second-seed toggle. Replay the table with `studyResults(series, config.thresholds, config.policy)`. For the second seed, generate the series for seed + 1 with the same dimensions and apply the same config. Each entry in `series` has an `id`, a `scenario`, `calls`, and `events` with inclusive ISO `start` and `end` dates and an affected `field`. The existing `--study` flag exports the series array directly. The CSV flattens the records and places that field in `event_field` on labeled dates. A severe score after the long gap is labeled `expectAbstain: true` (CSV `expect_abstain`). It falls within the first five calls with insufficient history after the gap. The no-argument command keeps the original two exact-match fixtures.

Comparison across seeds 0–19, with 30 people and 60 calendar days per seed. Each cell reports the mean ± sample standard deviation [95% bootstrap confidence interval].

| Detector | Event precision | Event recall |
|---|---:|---:|
| Median/MAD | 40.4% ± 5.8% [38.0%, 42.8%] | 85.0% ± 8.1% [81.4%, 88.3%] |
| CUSUM | 65.8% ± 10.1% [61.5%, 70.1%] | 42.2% ± 9.3% [38.6%, 46.7%] |
| EWMA | 64.1% ± 9.1% [60.3%, 68.0%] | 59.7% ± 9.0% [56.1%, 63.9%] |

Each seed contributes one equally weighted result per metric. The percentile interval uses 2,000 reproducible resamples of those seed results and describes uncertainty in the mean for this synthetic generator. Undefined ratios are omitted per metric, and the CLI reports the number of defined samples. With fewer than two defined samples, the spread and interval are unavailable. Use `--seeds` for a range of 2–100 consecutive seeds and `--seed` to set its starting point. The range wraps at the unsigned 32-bit boundary.

### Seed 7 replay

The playground opens on seed 7. Its 30 people over 60 calendar days give these replay counts and rates.

| Measure | Rolling median/MAD | CUSUM | EWMA |
|---|---:|---:|---:|
| Event precision | 37.8% | 66.7% | 64.7% |
| Event recall | 77.8% (14 of 18) | 44.4% (8 of 18) | 61.1% (11 of 18) |
| Watch recall | 66.7% (2 of 3) | — | — |
| Events in abstention | 3 of 3 | 3 of 3 | 3 of 3 |
| False alerts | 23 | 4 | 6 |
| Repeat alerts | 2 | 6 | 9 |
| Total alerts | 39 | 18 | 26 |
| Alerts per detected event | 2.79 | 2.25 | 2.36 |
| False alerts per 100 unlabeled calls | 1.41 | 0.25 | 0.37 |
| Mean delay among detected events | 1.36 days | 2.25 days | 1.82 days |

An alert matches when its date and a flagged field overlap a labeled alert event. The first match credits one event and contributes its delay. Precision divides credited events by credited events plus false alerts. Alert recall uses only the alert events. Watch recall credits a matching field at `관심` or `주의`. Alerts matching only watch fields count toward alert burden and are outside event precision. Repeat matches also count toward alert burden. The three post-gap events have a separate abstention check that expects an insufficient-records badge.

CUSUM and EWMA use adverse changes from the same rolling median in units of each metric's floor. Per metric, CUSUM adds the change minus 0.5, clips at zero, and flags at 1.5. Its implementation accumulates fixed-point values in metric units for exact threshold crossings on the synthetic data. EWMA weights the current change at 0.4 and the previous EWMA at 0.6, and flags at 0.65. Both start at zero, reset the flagged metric to zero after an alert, and keep each metric’s state across missing values for up to 14 days after its last update. Median/MAD uses its three-day cooldown. Repeat counts reflect these detector-specific alert policies. The comparison marks watch recall as unavailable for CUSUM and EWMA because their configuration has no watch threshold. Alerts per detected event includes repeats, false alerts, and alerts on watch events in its numerator.

### Sweep alert cooldowns

The policy sweep evaluates median/MAD with cooldowns of 0, 3, 7 and 14 days on the same series for each seed. It uses the default thresholds and all four metrics. It reports alerts, misses and delay among detected events, with the same seed-level statistics as the comparison. `efficientCooldowns` lists policies for which no tested policy improves mean alerts or misses without worsening the other. Delay is available separately because it describes only detected events. On seeds 0–19, the 14-day cooldown averages 31.2 alerts versus 42.2 for the three-day cooldown, with 2.7 missed events and 0.65 days of delay among detections for both. These results describe synthetic histories.

### Compare your own detector

In Node, pass your detector as the third argument to `evaluateStudy(dataset.series, undefined, detector)` from [benchmark-data.js](../demo/benchmark-data.js). The evaluator passes an isolated copy of one person's calls at a time. Return chronological signals with a `date`, a call `id` (required when several calls share a date), a `status` and `metrics` entries containing `field`, boolean `flagged` and optional boolean `near`. Use `주의` when any metric is flagged, `관심` when any metric is near and none is flagged, `정상` when metrics were evaluated and none is flagged or near, and `기록 부족` with an empty metrics array. Unknown calls or fields, contradictory statuses and out-of-order signals are rejected. Match the seed, person count and day count when sharing results so others can reproduce the comparison.
