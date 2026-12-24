# CareRing (케어링)

[![Static and browser checks](https://github.com/euisuh/carering/actions/workflows/check.yml/badge.svg)](https://github.com/euisuh/carering/actions/workflows/check.yml)

**GitHub Pages (requires deployment):** [Live demo](https://euisuh.github.io/carering/demo/app.html) · [Landing](https://euisuh.github.io/carering/website/landing.html) · [Benchmark](https://euisuh.github.io/carering/demo/benchmark.html)

[Interactive demo source](demo/app.html) · [Demo screens](demo/index.html)

> AI가 매일 어르신께 전화하고, 가족에게 건강 리포트를 보내드립니다.

**Competition entry — 공군창업경진대회 (Air Force Startup Competition), 2026**
**My role: 팀장 · AI & Architecture** — I led the team and designed the AI call / voice-analysis architecture.

CareRing is an AI-powered wellness call platform that places regular phone calls to elderly parents on behalf of their adult children, analyzes voice and speech patterns for health signals, and delivers weekly health reports back to the family.

**Status:** Concept and mockup. Sample data only. No backend.

---

## The problem

Korea entered super-aged society in 2025 — over 20% of the population is now 65+. More than 2.2 million elderly people live alone, and roughly 3,600 lonely deaths (고독사) occur each year, with an average of 4.2 days passing before discovery. Existing solutions are either government-run programs with no family visibility, or expensive, device-dependent products most families won't adopt.

<p align="center"><img src="figures/market_size.svg" width="640" alt="TAM/SAM/SOM market size diagram"></p>

*Domestic digital-care market sizing: TAM ₩1.2T → SAM ₩360B (households with an elderly parent living alone, guardians aged 40–60) → SOM ₩12B (50,000 households within 3 years).*

---

## The idea

**One-liner:** AI가 매일 어르신께 전화하고, 가족에게 건강 리포트를 보내드립니다.
*(The AI calls your elderly parent every day and sends your family a health report.)*

The guardian sets a call schedule, the AI calls the parent on any existing phone (no app or device needed on their end), each call is analyzed for health/emotional signals, and the guardian receives a plain-language report.

<p align="center"><img src="figures/service_flow.svg" width="640" alt="Service flow: guardian setup, AI call, voice analysis, report"></p>

*Four-step service loop: 보호자 설정 (guardian setup) → AI 발신 통화 (AI places the call) → 음성 분석 (voice analysis) → 리포트 전송 (report delivered).*

---

## My role: designing the AI / voice architecture

As team lead, I owned the technical core of CareRing — the part that turns "a phone call" into a health signal. This built directly on my prior work building an emotion-analysis system for video interviews at QCRI (Qatar Computing Research Institute), adapted here from video to voice-only, real-time conversation.

I designed:
- **The voice health pipeline** — extracting physical indicators (response latency, speech rate in WPM, pause frequency) and emotional/cognitive trend signals (embedding-based mood tracking) from each call, without relying on any wearable or app
- **The AI call engine** — real-time Korean conversation via LLM + TTS/STT, tuned to keep an elderly speaker comfortable and talking naturally rather than answering a survey
- **The escalation path** — keyword-based emergency detection mid-call, triggering an immediate push alert to the guardian. `demo/emergency.js` has a tested rule-based Korean phrase classifier and the confirm → guardian alert → retry → escalate state machine. Negation is judged per match, so a later "괜찮지 않아요" does not cancel an earlier distress phrase. A fall becomes `concern` rather than `emergency` only when an affirmative "괜찮" appears in the same short sentence (not negated, not a question). Explicit requests (119, 구급차 불러줘, 못 움직여) alarm. The [emergency page](demo/emergency_alert.html) has a live demo: type a phrase, or speak Korean where the browser supports speech recognition, and step the escalation with senior-OK, guardian-ack and timeout buttons. It runs in the browser with no backend, and nothing is sent anywhere. Scores come from [`data/emergency-ko-v1.jsonl`](data/README.md) (103 synthetic rows, CC-BY-4.0): the rules score 1.0 on the tuning and adversarial splits they were written against, but only about 0.73 recall and 0.80 precision on the held-out split (`npm run eval:emergency` prints confusion tables). Known misses: indirect phrasing such as "숨쉬기가 너무 힘들어요" and "몸이 안 움직여요", and quoted speech such as "드라마에서 주인공이 쓰러졌어" (false alarm), plus "아침에 일어나지 못했어" (oversleeping) and "숙제 좀 도와줘" (a literal help request), which alarm by design. "안"/"못" cancel a match only as a standalone word, so "한참 동안 쓰러져 있었어" still alarms; "쓰러지면 어떡하지" (future worry) is a concern; polite thanks ("도와주셔서") do not alarm. "넘어졌어요. 괜찮아요" counts as fine despite the period, since speech-to-text punctuation is unreliable. The demo has a "처음부터" reset and a listening indicator. Phrase submissions go through an issue form into the held-out split. Not validated with real older speakers; no LLM comparison yet
- **The "wellness, not diagnosis" framing** — a deliberate constraint: the system tracks *trends* and flags *changes*, and avoids medical/diagnostic language, both for regulatory reasons and to keep the product trustworthy rather than alarming

<p align="center"><img src="figures/tech_architecture.svg" width="640" alt="Three-layer technical architecture: client, backend, AI/data"></p>

*Three-layer architecture: Guardian app (client) → call/report backend → AI call engine and voice-analysis pipeline.*

---

## Product

| Guardian home | Desktop analytics | Mobile analytics |
|---|---|---|
| ![Guardian home with the latest call and emotion trend](figures/screens/demo-home.png) | ![Desktop analytics showing four metrics and the weekly insight](figures/screens/demo-analytics.png) | ![Analytics view on a phone-width screen](figures/screens/demo-mobile.png) |

| Feature | Description |
|---|---|
| AI 발신 통화 | Scheduled outbound calls in natural Korean conversation |
| 음성 건강 분석 | Physical + emotional trend tracking across 30/90-day windows |
| 주간 리포트 | Plain-language weekly report delivered to the guardian |
| 응급 키워드 감지 | Instant push alert when distress keywords are detected mid-call |
| 수신 통화 (Premium) | Elderly parent can call the AI anytime |
| 가족 공유 | Share reports with up to 5 family members |

| Plan | Price | Includes |
|---|---|---|
| 베이직 | ₩9,900/mo | 주 3회 AI 통화, 주간 텍스트 요약 |
| 스탠다드 | ₩19,900/mo | 매일 통화, 그래프 리포트, 이상 징후 알림 |
| 프리미엄 | ₩34,900/mo | 매일 통화 + 어르신 발신 무제한, 월간 PDF, 5인 공유 |

The [interactive guardian demo](demo/app.html) shows home, analytics, and call history. The dashboards, reports, charts, and call details use the same synthetic records. Weekly averages use Monday through the snapshot date. Changes compare the displayed period’s average with the previous period’s average. The snapshot ends on April 16, 2026. The 30- and 90-day views contain the same observations when no older records are available. The [emergency alert](demo/emergency_alert.html) is a separate fictional scenario.

### How the trend flag works

CareRing compares each call with the median of up to seven recent observations and uses median absolute deviation (MAD) to account for the person's usual variability. The score threshold is `max(6, 3 × MAD)`; response latency, speech rate, and pauses use the same calculation with their own thresholds and directions. On April 4, a score of 69 was eight points below the baseline of 77 and triggered a wellness flag.

Across 20 synthetic seeds, median/MAD has **47.2% mean event precision** and **88.9% mean event recall** (95% bootstrap intervals of 44.8–49.5% and 86.3–91.6%). The benchmark CLI compares all three detectors and sweeps alert cooldowns to show missed events, alert volume, and detection delay. In the [interactive benchmark playground](demo/benchmark.html), compare scenarios, adjust a family alert policy, and export labeled call logs with replay settings. The CLI lists the versioned scenario library and exports CSV. [Detector rules and benchmark results](docs/trend-detection.md).

## Run locally

Open [index.html](index.html) in a browser or serve the repository with `python3 -m http.server --bind 127.0.0.1`. The [landing page](website/landing.html) is the canonical marketing page.

```sh
npm ci
npm test
npm run links
npm run benchmark -- --compare --seeds 20
npm run benchmark -- --sweep-policy
npm run benchmark -- --list-scenarios
npx playwright-core install chromium
npm run test:browser
```

The static site requires no build. The browser check captures desktop home, desktop analytics, and mobile analytics when `CARERING_SCREENSHOTS` is set to an output directory. CI stores these captures as its `demo-screenshots` artifact. [GitHub Actions](https://github.com/euisuh/carering/actions/workflows/check.yml).

Enable GitHub Actions as the publishing source in **Settings → Pages**. Once Pages is enabled, deployment runs after the static and browser checks on a push to `master` or a manual run on `master`. Set the repository homepage to `https://euisuh.github.io/carering/` after the first successful deployment. [GitHub Pages setup guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

---

## Market & competition

The closest existing product is 클로바 케어콜 (Naver/LINE) — but it's B2G only: municipalities choose which elderly residents receive calls, and families get no visibility at all. CareRing is B2C: families sign up directly and are the ones who receive the reports.

<p align="center"><img src="figures/competitive_matrix.svg" width="640" alt="Competitive positioning matrix: family report access vs B2C/B2G"></p>

*Positioning matrix — access model (B2G vs. B2C) × whether the family receives a report. CareRing is the only B2C option with direct family reporting.*

---

## Roadmap

<p align="center"><img src="figures/roadmap.svg" width="720" alt="Four-phase roadmap from MVP to global expansion"></p>

*Planned path: MVP (0–6mo, 200-household beta) → launch (6–12mo) → B2B expansion (1–2yr) → global (3yr).*

---

## Team

| Role | Name | Background |
|---|---|---|
| 팀장 / AI & Architecture | 정의서 | CMU CS; AI researcher at QCRI; built emotion-analysis system for video interviews |
| Web Platform | 최지현 | SW engineer; national R&D government website development |
| Security Architecture | 조성윤 | 정보보호병; 정보보안기사 certified; prior security-firm experience |
| App & Server | 홍준서 | Fullstack SW engineer; app, web, and server real-service deployment experience |

---

## Status

This was our team's entry to the **공군창업경진대회 (Air Force Startup Competition), 2026** — written and designed during my military service. The repo contains the [full competition application (Korean)](application_v1.md), supporting figures, and a working front-end demo of the guardian app and marketing site.

*Positioning line from the application: "내가 매일 전화드릴 수 없을 때, 케어링이 대신합니다." — "When I can't call every day, CareRing calls for me."*

---

## License

MIT, see [LICENSE](LICENSE).
