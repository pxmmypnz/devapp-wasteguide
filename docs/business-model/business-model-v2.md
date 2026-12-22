# Recycle Smart — Business Model v2 (Track 1 vs Track 3)
**CMU Zero-Waste Hackathon 2026 · Draft for team decision · 2 Dec 2026**

This replaces the business-model *story* in `business-model-canvas.md`, which stays as the evidence log. The product is the same in both versions. What changes is **who the hero is, who pays, and what we must prove on stage.**

**Labels used here:** **Verified [n]**: has a source (list at the bottom). **Estimate**: our best number, method shown. **Hypothesis**: our proposal, still untested. Only Verified items can be stated as fact in the pitch.

---

## 0. TL;DR

| | **Track 1: Digital & Waste-Smart Tourism** | **Track 3: Tourism Entrepreneurship & Waste Innovation** |
|---|---|---|
| One-line pitch | "Any tourist sorts their waste right in 2 seconds, in any language, and the city finally sees what tourists throw away." | "Sorting-as-a-Service: hotels and attractions get a smart sorting station plus monthly proof of separation for green certification, for one monthly fee." |
| Hero | The tourist + the data | The paying venue |
| What judges will test | Does the tech improve the tourist experience **and** track/reduce waste? | Can this become a **real business**? Who pays, how much, does it grow? |
| Our strength here | Working AI demo, 4-language UI, live dashboard | A clear, cheap product with no moving parts |
| Our weakness here | Revenue is thin (acceptable for this track) | No customer conversations, no prices, no costs yet |
| Must add before pitch | Speed metric, insights view on dashboard, before/after measurement plan | Cost quotes, a price hypothesis, ≥3 venue interviews, growth path |

**Recommendation: Track 1**, unless the decision rule in §5 flips it to Track 3. Track 1's wording ("AI, apps, data analytics … improve the tourist experience while tracking, reducing and managing waste") describes our product almost word for word, and it rewards what we already have: a working demo. Track 3 rewards business evidence, which we can only start collecting now.

---

## 1. Same in both versions (shared core)

These fixes come from the review of v1 and apply whichever track we pick.

1. **One problem, said one way:** tourists don't know local sorting rules and can't read Thai bin signs, so recyclables get mixed and contaminated. Thailand produced 26.95M t of waste in 2023; 34% was reused or recovered **Verified [1][3]**. Drop "19%" and "450 years".
2. **2-second promise:** item in front of the camera → right bin lights up in about 2 s, with nothing else required. Points are optional and come **once per visit**: after the last item, one QR covers all items scanned in that visit. No QR per item. **Hypothesis**: product change, needs team OK.
3. **Rewards a tourist can actually use:** an instant coupon at a shop within walking distance, or "donate my points" to a community project. Points capped per visit, and earned only when a new item enters the frame, to stop people re-waving one bottle. **Hypothesis**
4. **Community income goes to the community, not us:** the cleaner recyclable stream goes to the people who already collect it (cleaners, saleng, local buyers such as Papanprasit Recycle **Verified [10]** that a buyer exists; prices not verified). Selling recyclables is **removed from our revenue**. It becomes an impact claim.
5. **Privacy by design (PDPA):** AI runs on the device. Store only cropped item thumbnails, never full frames with faces. Add a "camera in use, no faces stored" sticker. Thailand's PDPC is drafting guidance that covers CCTV **Verified [15]** (draft only). **Must fix in code:** the kiosk currently stores a thumbnail of the whole camera frame.
6. **Proof it works: the pilot audit.** Spend 1 week at one site with plain bins, then 1–2 weeks with the station. Sample the bins daily and record contamination % in the RECYCLE bin and recyclables % in the GENERAL bin. This single before/after number is the strongest slide in **either** track. **Hypothesis**: plan, not yet run.
7. **Tech described as it actually is:** MobileCLIP-S0 running in the browser. It matches items against text descriptions without training (zero-shot), and staff can teach it new items, so adding an item means editing `config.json`, with no retraining. Hardware is Raspberry Pi 5 **Verified [8]** (฿3,980 board only), **or** one Android tablet (camera + screen + battery). That second option is a **Hypothesis** needing a team decision, because "Raspberry Pi" is in the agreed design.

---

## 2. The two canvases side by side

| Block | **Track 1 version** | **Track 3 version** |
|---|---|---|
| **Customer segments** | **Users:** international & Thai tourists at Chiang Mai hotspots (Nimman, Old City, Night Bazaar, Doi Suthep). **Hosts/data users:** site operators and the municipality. Payer is secondary. Visitor scale for context only: 11.49M visitors to Chiang Mai province in 2024 **Verified [6]** (not unique tourists, not a market size). | **Beachhead payer: hotels in Chiang Mai** (one decision-maker, budget, guests are tourists, mostly indoor so less weather and vandalism). **Next:** malls & paid attractions with ESG reporting. **Later:** municipalities (slow procurement). **Hypothesis**: to be tested with interviews. |
| **Value propositions** | **Tourist:** sort correctly in ~2 s without reading Thai; small instant reward. **Site/city:** live data on *what* tourists throw away, *where* and *when* (e.g. "most recyclables at the Night Bazaar are bubble-tea cups"; until real scans exist, show it as a **simulated** example) → plan collection, measure campaigns. | **Hotel:** (1) evidence for green certification: Thailand's Green Hotel Plus is GSTC-recognised and includes waste criteria **Verified [11]**; the ASEAN Green Hotel Standard has a waste-separation section **Verified [12]**; (2) guests see a modern green experience; (3) no capex, no staff training: one monthly fee. Exact scoring rules not yet read: **verify**. |
| **Channels** | Station on site · QR web page (no app) · public dashboard / city view · social proof on screen ("Chiang Mai sorted 1,204 items today", simulated until real) | Direct sales to hotel GMs / sustainability managers · referrals through hotel associations and green-certification consultants · pilot case study as the main sales tool **Hypothesis** |
| **Customer relationships** | Self-service, gamified, zero sign-up | Free 1-month pilot → monthly subscription with included maintenance; monthly auto-generated report as the "touchpoint" |
| **Revenue streams** | Light, just enough to show it can last: pilot funded by host site / municipality / sustainability grants; later a station subscription. Not the focus of the pitch. | **(1) Station subscription** per station per month: hardware + maintenance + dashboard included (hardware-as-a-service). **(2) Certification/ESG report add-on.** **(3) Sponsored rewards** later: local shops or brands pay to appear as rewards. Prices: see §4.2 worksheet. All **Hypothesis**. |
| **Key resources** | In-browser AI + config-driven item list; 4-language icon-first UI; scan dataset of real tourist waste | Same, plus: report templates matched to certification criteria; install & maintenance capacity; pilot case-study data |
| **Key activities** | Improve accuracy with taught examples from real scans; keep time-to-bin ≤2 s; turn scan data into insights for the site | Sales & pilots; installation & maintenance; monthly reporting; support |
| **Key partners** | CMU (pilot host; CMU has a stated zero-waste goal **Verified [14]**: confirm a pilot is possible), site operators, partner shops, local recyclers / saleng | Hotels (pilot), green-certification consultants, hardware supplier, local recyclers / saleng, partner shops for rewards |
| **Cost structure** | Station hardware + upkeep; cloud close to zero (runs offline) | Hardware (amortised), installation, maintenance visits, connectivity, support, sales time. All **unpriced**: quotes needed (§6). |
| **Key metrics** (extra block, worth showing) | Time-to-bin (target ≤2 s) · % of passers-by who use it · contamination % before/after · items scanned per day | Pilots → paid conversion · monthly revenue per station · payback months · churn · same contamination before/after as proof |

---

## 3. Track 1 version in detail

**Pitch story (90 s):**
1. A tourist at the Night Bazaar holds a bubble-tea cup and three bins with Thai labels. They guess wrong. *(problem)*
2. Live demo: hold up the cup → GENERAL lights in about 2 s → bottle → RECYCLE lights → one QR → coupon at the stall next door. *(experience)*
3. Dashboard: what tourists throw away, by place and hour, labelled *simulated* until real scans exist. *(tracking)*
4. The pilot audit plan: contamination before vs after. *(reducing)*
5. One slide on sustainability: who hosts it and who funds it. *(business, briefly)*

**What to build/show for Track 1:**
- Speed fixes (detect in 2 frames, keep scanning during the result screen, result screen ~3 s) and a **time-to-bin number** logged with every scan.
- A dashboard **insights panel**: top items per location, peak hours, and the share of scans where the AI was unsure and the visitor had to pick the bin (this shows where the AI needs more taught examples).
- Points once per visit (one QR after the last item).

**Track 2 link:** the community-income points (rewards spent at local shops, the cleaner stream going to local collectors) are a supporting point. Keep them to one line so the pitch stays focused.

---

## 4. Track 3 version in detail

### 4.1 Why hotels first (beachhead logic, Hypothesis)
- **Who signs:** one GM or sustainability manager. A municipality needs procurement, which is slow.
- **Why they pay:** certification and ESG reporting need *evidence*, and a sign can't produce evidence. **Verify**: check the Green Hotel Plus waste criteria [11] to see exactly what evidence they ask for.
- **Where it runs:** indoors or under a roof, so less heat, rain, glare and vandalism than at Doi Suthep, which means lower maintenance cost.
- **Who uses it:** hotel guests are exactly our tourist users.
- **Risk:** hotels may already separate waste *behind the scenes* through staff. The guest-facing station only matters where guests throw things away themselves (lobby, pool, breakfast area, rooftop bar). Ask about this in interviews.

### 4.2 Pricing worksheet (fill in after quotes; no made-up numbers)

```
H  = hardware per station (board/tablet + camera + screen + LED + pole/mount + bins)   ← quotes
I  = installation per station                                                          ← estimate
L  = station life in months (assume 24–36)
M  = maintenance per station per month (visits, cleaning, repairs)                     ← estimate
C  = connectivity + cloud per station per month (≈ 0 if offline-first)
S  = support + sales overhead per station per month

Monthly cost per station   = (H + I) / L + M + C + S
Monthly price (hypothesis) = cost × (1 + margin)      → test against 5 hotel interviews
Payback for us (months)    = (H + I) / (price − M − C − S)
```
Only verified input today: Raspberry Pi 5 4GB board ฿3,980 **[8]**.

### 4.3 Growth path (Hypothesis)
1. **Pilot (month 0–1):** 1 station at CMU or 1 hotel, free. Run the before/after audit.
2. **Chiang Mai hotels (month 2–6):** 3–5 paid stations, using the pilot case study as the sales tool.
3. **Attractions & malls (6–12):** sell the data/insight dashboard as an upsell.
4. **Other tourist cities (12+):** Phuket, Bangkok, Krabi. The item list is config-only, so adding local items is cheap.

### 4.4 Why us vs alternatives
| Alternative | Why a venue might still choose us |
|---|---|
| Multilingual picture signs | Signs can't measure anything; we deliver evidence and data. |
| Staff standing at the bins | Costs a person per site; we cost one subscription. |
| Mechanical sorting smart bins | Moving parts mean expensive hardware and repairs; we decided against them. |
| Do nothing | Fails certification evidence and gives a weak green image. |

**What's hard to copy:** a growing dataset of *Thai tourist waste* (bubble-tea cups, foam boxes, banana leaves) plus site-taught examples. Every station makes the AI better.

### 4.5 What must exist before a Track 3 pitch
- ≥3 real conversations with hotels or venues (notes, not just "they liked it"); a letter of intent is a bonus.
- Hardware quotes, so §4.2 has real numbers.
- One price we can defend from the worksheet.

---

## 5. How to decide (decision rule)

Pick **Track 3** only if **all** of these are true by the team's chosen deadline:
- [ ] ≥3 venue conversations done, and at least 1 says they would pilot or pay.
- [ ] Hardware quotes in hand (worksheet §4.2 filled).
- [ ] The MMIT member has time to own the business slides while the 3 engineers own the demo.

Otherwise pick **Track 1**, and keep the Track 3 material as one slide: "how this becomes a business".

Either way, the shared core (§1) and the demo are the same, so starting work now loses nothing.

---

## 6. To verify (owners are suggestions)

| # | Item | Why | Suggested owner |
|---|---|---|---|
| 1 | Hardware quotes (camera, screen, LED, mount, bins; tablet option) | Cost block / pricing | MMIT member |
| 2 | Green Hotel Plus waste criteria: what evidence they ask for | Track 3 value prop | MMIT member |
| 3 | 3–5 hotel / venue conversations | Track 3 decision rule | MMIT member + Day |
| 4 | CMU pilot site possible? | Pilot audit for both tracks | Day |
| 5 | Chiang Mai tourism-area waste figure (the city figure found was 300–320 t/day collected, date unclear **[13]**) | Problem slide | Anyone |
| 6 | Local recyclable buy prices | Impact claim for collectors | MMIT member |
| 7 | PDPA: final PDPC CCTV guidance | Privacy slide | Anyone |
| 8 | Team OK: points once per visit; tablet option | Agreed design changes | Whole team |

---

## Sources
- [1] PCD State of Pollution Report 2023, and [3] NSO Thailand Environment Indicators 2024, Table 7.2 — see `business-model-canvas.md`.
- [6] NSO provincial tourism table 17.1 (2024) — see `business-model-canvas.md`.
- [8] Globaltronic Raspberry Pi 5 listing — see `business-model-canvas.md`.
- [10] Papanprasit Recycle listing page — see `business-model-canvas.md`.
- [11] GSTC, Green Hotel Plus recognition: https://gstcouncil.org/?p=1337197 — *from a search summary; open and confirm before quoting.*
- [12] ASEAN Green Hotel Standard (PDF): https://asean.org/wp-content/uploads/2021/08/ASEAN-Green-Hotel-Standard.pdf
- [13] The 300–320 t/day figure came from a web search summary quoting a municipal official; the exact article and its date are **not yet identified**. Candidates: https://www.chiangmaicitylife.com/citynews/general/municipality-working-hard-to-reduce-and-recycle-waste/ and https://www.chiangmaicitylife.com/citylife-articles/wasting-away-chasing-chiang-mais-rubbish-trail/ — *do not quote until confirmed.*
- [14] Chiang Mai CityLife, CMU zero-waste goal: https://chiangmaicitylife.com/clg/our-city/environment/chiang-mai-universitys-zero-waste-goal
- [15] tilleke.com, PDPA draft guidelines public consultation (2026; from a search summary, open and confirm): https://www.tilleke.com/insights/thailands-public-consultation-on-proposed-pdpa-guidelines-key-updates/
