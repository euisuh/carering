# CareRing trend detector and synthetic data

Pass one person's records to the detector in [call-data.js](../demo/call-data.js). It sorts calls by date and time. Each call is a separate observation. Calls with invalid dates or times are ignored, and repeated timestamps are excluded from the baseline and receive an insufficient-records badge. A date-only record can be evaluated when it is the only valid record on that date. When timed records share its date, the date-only record receives an insufficient-records badge and is excluded from all baselines. Each metric uses up to seven valid observations from the preceding 14 days and requires at least five. Missing or invalid values are excluded independently for each metric.

For each metric, calculate the median and median absolute deviation (MAD) of those observations. Measure the current change in the direction below and flag it at or above the threshold `max(floor, 3 × MAD)`. The current observation and future observations never contribute to the baseline.

| Metric | Flag direction | Floor |
|---|---|---:|
| Emotion score | Lower | 6 points |
| Response latency | Higher | 0.6 seconds |
| Speech rate | Lower | 9 WPM |
| Pauses | Higher | 3 pauses |

The history badge is `주의` if any metric crosses its threshold, `관심` if any metric reaches two-thirds of its threshold or crosses its floor against the older reference, `정상` if a metric can be evaluated and none meet either condition, and `기록 부족` when no metric can be evaluated. Each signal exposes `severity` (`flagged`, `near`, `normal`, or `insufficient`), `notify`, and `deliverAt`. A threshold crossing fewer than three calendar days after the last scheduled delivery on that field keeps its severity and suppresses the notification. Suppressed notifications leave the cooldown unchanged. Set `refractoryDays: 0` to disable it. A call may have insufficient history for one or more metrics. The insights list the relevant metrics and baselines alongside the badge. On April 4 the score of 69 fell eight points below its baseline of 77, crossing the six-point threshold. On April 14 the score and pause count approached their thresholds.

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

Open the [benchmark playground](../demo/benchmark.html) to compare the default and tuned median/MAD rules with CUSUM and EWMA by scenario. The **Family policy** row replays the tuned thresholds with your choice of metrics, a calendar-day cooldown, and local quiet hours. Quiet hours defer delivery to the next end of the quiet interval. Quiet hours include the start time and exclude the end time, can span midnight, and apply when both times differ and the call has a time. CUSUM and EWMA use the same selected metrics as Family policy, with their own alert rules. Default and Tuned remain all-metric references. Compare total alerts and missed alert events across rows. Expand the replay details to inspect the source call and scheduled delivery timestamps and missed event dates for an individual synthetic person. Select **Show second seed** to see precision and recall on seed + 1 (wrapping to 0 after the maximum seed). This estimates variation across draws from the same scenario family.

```sh
node scripts/generate-benchmark.cjs --list-scenarios
node scripts/generate-benchmark.cjs --results
node scripts/generate-benchmark.cjs --compare
node scripts/generate-benchmark.cjs --compare --seeds 20
node scripts/generate-benchmark.cjs --sweep-policy --seeds 20
node scripts/generate-benchmark.cjs --dataset --persons 50 --days 180 --seed 7 > calls.json
node scripts/generate-benchmark.cjs --persons 50 --days 180 --seed 7 --format csv > calls.csv
node --test tests/analytics.test.cjs
```

The [scenario library](../demo/benchmark-data.js) lists the version and IDs used by the generator. Library version 1 includes recurring same-metric drops after an unlabeled disturbance, intermittent calls, and a persistent pause-count shift from a simulated microphone change. Run `--list-scenarios` for the machine-readable catalog. To contribute a scenario, add its ID, description, seeded behavior, and a regression test for its expected observations or labels.

Assignment cycles through the 14 scenarios in catalog order. With 30 people, the first two scenarios get three people each and the rest get two each. **All scenarios** pools counts. Use a multiple of 14 for equal person counts. The seed controls each person's baselines, event onset, duration, magnitude, and gap length. The weaker second drop in the original two-dip case remains labeled `expect: 'watch'` (CSV `expect`). Call times vary daily within seeded morning, afternoon, or evening windows (CSV `time`). The intermittent case can switch windows and skip calls.

The playground download and CLI `--dataset` flag export schema version 2 as JSON. The top-level object contains `schemaVersion`, `seed`, `persons`, `days` (calendar days per person), `series`, and `config` with the tuned thresholds, comparator parameters, Family policy settings and second-seed toggle. Replay the table with `studyResults(series, config.thresholds, config.policy)`. For the second seed, generate the series for seed + 1 with the same dimensions and apply the same config. Each entry in `series` has an `id`, a `scenario`, `calls`, and `events` with inclusive ISO `start` and `end` dates and an affected `field`. The existing `--study` flag exports the series array directly. The CSV flattens the records and places that field in `event_field` on labeled dates. A severe score after the long gap is labeled `expectAbstain: true` (CSV `expect_abstain`). It falls within the first five calls with insufficient history after the gap. The no-argument command keeps the original two exact-match fixtures.

Comparison across seeds 0–19, with 30 people and 60 calendar days per seed. Each cell reports the mean ± sample standard deviation [95% bootstrap confidence interval].

| Detector | Event precision | Event recall |
|---|---:|---:|
| Median/MAD | 47.2% ± 5.4% [44.8%, 49.5%] | 88.9% ± 6.1% [86.3%, 91.6%] |
| CUSUM | 60.3% ± 10.7% [55.7%, 64.8%] | 42.4% ± 9.3% [38.4%, 46.3%] |
| EWMA | 57.3% ± 7.9% [54.0%, 60.8%] | 59.7% ± 8.9% [55.8%, 63.7%] |

Each seed contributes one equally weighted result per metric. The percentile interval uses 2,000 reproducible resamples of those seed results and describes uncertainty in the mean for this synthetic generator. Undefined ratios are omitted per metric, and the CLI reports the number of defined samples. With fewer than two defined samples, the spread and interval are unavailable. Use `--seeds` for a range of 2–100 consecutive seeds and `--seed` to set its starting point. The range wraps at the unsigned 32-bit boundary.

### Seed 7 replay

The playground opens on seed 7. Its 30 people over 60 calendar days give these replay counts and rates.

| Measure | Rolling median/MAD | CUSUM | EWMA |
|---|---:|---:|---:|
| Event precision | 47.1% | 60.0% | 57.9% |
| Event recall | 84.2% (16 of 19) | 47.4% (9 of 19) | 57.9% (11 of 19) |
| Watch recall | 50.0% (1 of 2) | — | — |
| Events in abstention | 2 of 2 | 2 of 2 | 2 of 2 |
| False alerts | 18 | 6 | 8 |
| Repeat alerts | 2 | 4 | 4 |
| Total alerts | 37 | 19 | 23 |
| Alerts per detected event | 2.31 | 2.11 | 2.09 |
| False alerts per 100 unlabeled calls | 1.09 | 0.36 | 0.48 |
| Mean delay among detected events | 0.50 days | 0.11 days | 0.82 days |

A notification matches when its source call date and a notifying field overlap a labeled alert event. Delivery can occur after the event window. The first delivery credits one event. Mean delay combines calendar days from event onset to the source call with any quiet-hours deferral in fractional days. Precision divides credited events by credited events plus false alerts. Alert recall uses only the alert events. Watch recall credits a matching field at `관심` or `주의` regardless of delivery. Alerts matching only watch fields and repeat matches count toward alert burden and are outside event precision. Post-gap events have a separate abstention check.

CUSUM and EWMA use adverse changes from the same rolling median in units of each metric's floor. Per metric, CUSUM adds the change minus 0.5, clips at zero, and flags at 1.5. Its implementation accumulates fixed-point values in metric units for exact threshold crossings on the synthetic data. EWMA weights the current change at 0.4 and the previous EWMA at 0.6, and flags at 0.65 using a comparison rounded to 10 decimal places. Both start at zero, reset the flagged metric to zero after an alert, and keep each metric’s state across missing values for up to 14 days after its last update. Median/MAD uses its three-day cooldown. Repeat counts reflect these detector-specific alert policies. The comparison marks watch recall as unavailable for CUSUM and EWMA because their configuration has no watch threshold. Alerts per detected event includes repeats, false alerts, and alerts on watch events in its numerator.

### Sweep alert cooldowns

The policy sweep evaluates median/MAD with cooldowns of 0, 3, 7 and 14 days on the same series for each seed. It uses the default thresholds and all four metrics. It reports alerts, misses and delay among detected events, with the same seed-level statistics as the comparison. `efficientCooldowns` lists policies for which no tested policy improves mean alerts or misses without worsening the other. Delay is available separately because it describes only detected events. On seeds 0–19, the 14-day cooldown averages 27.25 alerts and 6.1 misses, compared with 38.65 alerts and 2.1 misses at three days. Mean delay among detected events rises from 0.49 to 0.65 days. These results describe synthetic histories.

### Compare your own detector

In Node, pass your detector as the third argument to `evaluateStudy(dataset.series, undefined, detector)` from [benchmark-data.js](../demo/benchmark-data.js). The evaluator advances one timestamp at a time. Each invocation receives an isolated chronological prefix of valid calls through that timestamp, and the evaluator keeps only predictions for the newest timestamp. Earlier predictions stay fixed. Return chronological signals with a `date`, a call `id` (required when several calls share a date), a `status` and `metrics` entries containing `field`, boolean `flagged` and optional boolean `near`. Use `주의` when any metric is flagged, `관심` when any metric is near and none is flagged, `정상` when metrics were evaluated and none is flagged or near, and `기록 부족` with an empty metrics array. By default, a flagged field notifies immediately. A detector may set per-metric `notify` and a signal-level `deliverAt` using an ISO local call date or date and time. Unknown calls or fields, contradictory statuses and out-of-order signals are rejected. Match the seed, person count and day count when sharing results so others can reproduce the comparison.

## Library contract

`trendSignals` throws a `RangeError` for a non-positive `floorScale` or `madMultiplier`, a negative or non-integer `refractoryDays`, quiet-hour times that are not `HH:MM`, and a quiet-hour setting with only one end. Every default cooldown, including the benchmark playground and study export, uses `DEFAULT_REFRACTORY_DAYS` (3). Each metric in a signal carries its `threshold`; the call detail page lists the flagged or near metrics with value, baseline and threshold. A `?d=<date>` link opens that day's latest call and links to the others.
