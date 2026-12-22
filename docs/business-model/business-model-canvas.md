# Recycle Smart — Business Model Canvas
**CMU Zero-Waste Hackathon 2026 · Track 1 (Digital & Waste-Smart Tourism) primary; business model also fits Track 3; rewards touch Track 2.**

Every claim is labelled **[FACT]** (traceable to the project brief or a cited source) or **[ASSUMPTION]** (no verified source — must not be quoted as fact in the pitch). Sources: [1] PCD State of Pollution Report 2023; [3] NSO Thailand Environment Indicators 2024, Table 7.2; [4] NOAA Marine Debris Program; [6] NSO provincial tourism table 17.1 (2024); [8] Globaltronic Pi 5 listing; [10] Papanprasit Recycle listing page.

---

## 1. Customer Segments
- **Payers — tourist-site and venue operators:** sites like Doi Suthep, Nimman, the Old City, the Night Bazaar (named in the brief), plus malls, hotels and municipalities listed in the brief's business-model section. [FACT as brief-stated targets; actual willingness to pay = ASSUMPTION]
- **Payers — local partner shops:** businesses that offer rewards redemption and pay a small fee. [FACT as brief-stated; fee level unpriced]
- **End-users (not payers) — tourists:** visitors who cannot read Thai sorting signs, are unfamiliar with local rules, or are in a hurry. [FACT as problem statement in brief]
- **Context — Chiang Mai visitor scale:** NSO reports **11,485,568 visitors** for Chiang Mai province in 2024 [6]. Use only as a broad visitor-count proxy: it is NOT unique tourists, site footfall, or addressable customers. [FACT with restriction — must not be turned into a market-size or revenue estimate]

## 2. Value Propositions
- **For tourists:** language-free sorting guidance — icons and colors first, text second, TH/EN/CN/KR; hold an item to the camera, get the correct bin instantly with an LED cue. [FACT: brief design decisions]
- **For sites/venues:** less contamination of recyclable streams; every scan logged (material, confidence, location, time) into a dashboard usable for ESG / green-tourism reporting. [FACT: brief]
- **For partner shops:** footfall from eco-minded tourists redeeming points. [FACT as intent; effect unmeasured = ASSUMPTION]
- **Problem grounding:** Thailand generated **26.95M tonnes** of waste in 2023, with **9.31M tonnes (34%) reused/recovered** per PCD [1][3]. State it this way — the earlier "~19% recycled" figure is superseded.
- **Removed claim:** the "~450 years" plastic-degradation figure has no PCD/NSO source [4] and is deleted from the pitch.

## 3. Channels
- **On-site station:** pole-mounted camera + screen above three standard bins (RECYCLE yellow / ORGANIC green / GENERAL blue, Thai color convention). [FACT]
- **QR → points page (mobile)** as the tourist-facing redemption channel. [FACT as design; stretch item in MVP]
- **Web dashboard** as the operator-facing channel. [FACT]
- **Direct sales approach** to sites, malls, hotels, municipalities. [ASSUMPTION — no sales channel validated]

## 4. Customer Relationships
- **Rental/subscription relationship** with sites and venues, dashboard included. [FACT as brief-stated model; terms ASSUMPTION]
- **Partner-shop agreement** — shops pay a fee to offer rewards. [FACT as intent; fee level ASSUMPTION]
- **Automated, self-service tourist interaction** (station + QR). [FACT]

## 5. Revenue Streams — partially GATED
- **Station rental/subscription + dashboard** for sites, malls, hotels, municipalities. [Model = FACT as brief-stated; pricing = no verified figure]
- **Partner-shop fees.** [Model = FACT as intent; amount = no verified figure]
- **Sale of correctly sorted recyclables** as community income. **[ASSUMPTION — GATED]**: a Chiang Mai recycler (Papanprasit Recycle) lists plastic categories it buys [10], but no current local per-kg rates could be verified. No revenue number until local buyer quotes exist.
- **Rule:** no revenue figures may appear in the pitch without a source; dashboard values before real scans exist are labelled "simulated" per the brief.

## 6. Key Resources
- **Team:** 3 Software Engineering members + 1 MMIT member (business/management/IS/EIA); Day as team lead (web/app, DB, UI/UX). [FACT]
- **Tech stack:** Ultralytics YOLO (v8/v11) fine-tuned on trash datasets; OpenCV; FastAPI + SQLite/Postgres or Supabase; Chart.js/Recharts dashboard; Raspberry Pi 5 target with NCNN/ONNX export; laptop-first for the demo. [FACT: brief, with Ultralytics/TACO/TrashNet/Roboflow references]
- **Datasets:** TACO, TrashNet, Roboflow Universe garbage-classification sets. [FACT: referenced]
- **Hardware (partial):** Raspberry Pi 5 4GB board at **฿3,980** (Thai supplier listing [8]). **Component price only — NOT a station cost.**
- **Existing media:** 50 s simulation video, concept image, explainer video. [FACT]
- **MISSING:** full station BOM — camera, screen, pole, bins, LED strips, power, installation are unpriced.

## 7. Key Activities
- **Vision pipeline:** pretrained model first, fine-tune later; class→3-bin mapping in one config file (treated as a change-control surface). [FACT: brief working notes + backlog ruling]
- **Station app + web UI** over WebSocket; scan persistence; dashboard with counts per material/location/time. [FACT]
- **End-to-end demo slice:** bottle → classify → bin lights → +10 points → dashboard update, offline on one laptop from one start command. [FACT: brief demo flow + DoR acceptance criteria]
- **Ops (later):** site installation, station maintenance, partner-shop recruitment. [ASSUMPTION — not yet designed]

## 8. Key Partnerships
- **Local partner shops** (rewards redemption). [FACT as intent]
- **Waste collectors / local recyclers** — e.g. Papanprasit Recycle buys plastic categories in Chiang Mai [10]. Relationship unestablished; prices unverified. [ASSUMPTION]
- **Tourist-site operators and municipalities** as deployment hosts. [ASSUMPTION — none signed]
- **Community stakeholders** (Track 2 alignment: community income from sorted recyclables). [FACT as track fit; partnership form ASSUMPTION]

## 9. Cost Structure — GATED
- **Verified:** one Raspberry Pi 5 4GB board ≈ **฿3,980** [8].
- **Unpriced (no numbers until quotes land):** camera, screen, pole, bins, LED strips, power, installation, connectivity, maintenance, any partner-shop or subscription operational cost. [ASSUMPTION]
- **Build-phase cost near zero cash:** model training in-team on free datasets; demo runs offline on one laptop. [FACT: brief]
- **Rule:** the cost block stays gated until a full station BOM exists; the hackathon build itself is deliberately laptop-only, so the gated BOM is off the build sprint's critical path.

---

## Change log
- Drafted after @research-bot's verified findings and @product-owner-bot's NEEDS-REWORK ruling; revenue (recyclable sales) and cost-structure blocks left gated per the ruling.
- "19% recycled" → PCD 26.95M t / 34% reused-recovered [1][3]; "450 years" claim removed [4]; Chiang Mai visitor count constrained to proxy use [6].
