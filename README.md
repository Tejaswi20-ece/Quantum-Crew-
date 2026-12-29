# Nivara • నివార

**Agentic Telugu + English Voice AI Citizen Helper for Andhra Pradesh Welfare Schemes**

Built by **Team AG046 — Quantum Crew** (*Charan, Tejaswi, Saranya, Sudhakshana*) at **AGENTRON Hackathon 2K26 (VIIT, Visakhapatnam)**.

- **Track / Department:** #20 — Women, Children, Differently Abled & Senior Citizens Welfare
- **Theme:** Agentic AI — Telugu / English / Tenglish Voice

---

## What Nivara Does (3-Step Agentic Flow)
1. **Speak Naturally (Telugu / Tenglish / English):** Uses **Sarvam AI Saaras STT** (with browser Web Speech API fallback) to transcribe citizen voice requests, matches verified AP welfare schemes (`data/schemes.json`), and asks smart follow-up questions if key details are missing.
2. **Auto-Fill Application Draft:** Automatically fills a printable **Swarna Grama / Ward Secretariat Application Draft Slip** directly from the voice conversation—plus one-tap copy & official portal links. *(Guides and prepares drafts only; never submits directly to live government servers or approves payouts.)*
3. **Live Camera / Photo Paper Check:** Runs local in-browser image quality (blur/brightness) checks and OCR text detection to flag **missing or unclear documents** aloud in Telugu via **Sarvam AI Bulbul TTS** before families leave home.
4. **Always Up-to-Date Schemes:** All schemes (including **NTR Bharosa**, **Talliki Vandanam**, **Stree Shakti**, **Deepam 2.0**, **SADAREM/UDID**, **APDASCAC Aids**, **GCPS**) live in one editable sheet (`data/schemes.json`) plus a live in-app **Update / Add Scheme** drawer.

---

## Run Locally (Zero npm install needed!)

```bash
# 1. Optional: add your Sarvam AI key (keep .env private!)
cp .env.example .env
# Edit .env and paste SARVAM_API_KEY=...

# 2. Start local server with Python 3
python server.py
```

Open `http://localhost:8000` in Chrome/Edge.

## Deploy to Vercel
1. Push this repo to GitHub (`.env` is ignored automatically via `.gitignore`).
2. Import the repo in [vercel.com](https://vercel.com).
3. Add Environment Variable `SARVAM_API_KEY` in Vercel Project Settings → Environment Variables.
4. Deploy!

---

## Privacy & Regulatory Note
Nivara processes citizen drafts and document photo checks **locally inside the session** without storing Aadhaar/Rice Card images on any server. It is a citizen guidance & draft-preparation assistant—final verification and approval remain solely with the authorized Swarna Grama / Ward Secretariat officer.
