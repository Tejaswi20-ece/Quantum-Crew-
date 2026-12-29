/* Nivara • నివార — Agentic Telugu + English Voice AI Citizen Helper
 * Team AG046 (Quantum Crew) • AGENTRON Hackathon 2K26
 * Supports Sarvam AI (Saaras STT, Sarvam-105B Chat, Bulbul TTS) via /api/*
 * with automatic browser fallback so it works smoothly even without API keys.
 */

const STORAGE_SCHEMES_KEY = "nivara_schemes_v1";

const state = {
  sarvamLive: false,
  schemes: [],
  defaultSchemes: [],
  matchedIds: [],
  docStatus: {}, // { docId: true/false }
  uploadedPhotos: [],
  recording: false,
  mediaRecorder: null,
  audioChunks: [],
  recognition: null,
  tesseractReady: false,
  currentAudio: null,
  activePlayBtn: null,
  speakToken: 0,
  pendingField: "",
};

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);

const els = {
  engineBadge: $("engineBadge"),
  langSelect: $("langSelect"),
  schemeCountBadge: $("schemeCountBadge"),
  micBtn: $("micBtn"),
  micLabel: $("micLabel"),
  micHint: $("micHint"),
  autoSpeakToggle: $("autoSpeakToggle"),
  stopVoiceBtn: $("stopVoiceBtn"),
  chatBox: $("chatBox"),
  followUpBar: $("followUpBar"),
  followUpText: $("followUpText"),
  followUpActions: $("followUpActions"),
  textForm: $("textForm"),
  textInput: $("textInput"),
  resetBtn: $("resetBtn"),
  matchedSchemes: $("matchedSchemes"),
  docChecklist: $("docChecklist"),
  docProgressBadge: $("docProgressBadge"),
  uploadZone: $("uploadZone"),
  triggerUploadBtn: $("triggerUploadBtn"),
  docFileInput: $("docFileInput"),
  scanStatus: $("scanStatus"),
  uploadedGrid: $("uploadedGrid"),
  speakCheckBtn: $("speakCheckBtn"),
  printDraftBtn: $("printDraftBtn"),
  copyDraftBtn: $("copyDraftBtn"),
  portalLink: $("portalLink"),
  openSchemesBtn: $("openSchemesBtn"),
  schemesModal: $("schemesModal"),
  closeModalBtn: $("closeModalBtn"),
  closeModalBackdrop: $("closeModalBackdrop"),
  addSchemeForm: $("addSchemeForm"),
  allSchemesTable: $("allSchemesTable"),
  exportSchemesBtn: $("exportSchemesBtn"),
  restoreSchemesBtn: $("restoreSchemesBtn"),
  toast: $("toast"),
};

// ---------- Init ----------
async function init() {
  await loadSchemes();
  await checkBackendStatus();
  bindEvents();
  renderAllSchemesModal();
}

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => els.toast.classList.add("hidden"), 2600);
}

async function checkBackendStatus() {
  try {
    const res = await fetch("/api/status");
    if (!res.ok) throw new Error("no status");
    const data = await res.json();
    state.sarvamLive = Boolean(data.sarvamConfigured);
    els.engineBadge.classList.toggle("live", state.sarvamLive);
    els.engineBadge.innerHTML = state.sarvamLive
      ? `<span class="dot"></span> Sarvam AI Live`
      : `<span class="dot"></span> Browser Voice Mode`;
  } catch {
    state.sarvamLive = false;
    els.engineBadge.innerHTML = `<span class="dot"></span> Browser Voice Mode`;
  }
}

async function loadSchemes() {
  try {
    const res = await fetch("data/schemes.json");
    const json = await res.json();
    state.defaultSchemes = json.schemes || [];
  } catch {
    state.defaultSchemes = [];
  }

  const saved = localStorage.getItem(STORAGE_SCHEMES_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length) {
        state.schemes = parsed;
      } else {
        state.schemes = structuredClone(state.defaultSchemes);
      }
    } catch {
      state.schemes = structuredClone(state.defaultSchemes);
    }
  } else {
    state.schemes = structuredClone(state.defaultSchemes);
  }
  els.schemeCountBadge.textContent = String(state.schemes.length);
}

function saveSchemes() {
  localStorage.setItem(STORAGE_SCHEMES_KEY, JSON.stringify(state.schemes));
  els.schemeCountBadge.textContent = String(state.schemes.length);
}

function setStepper(step) {
  const pills = [1, 2, 3].map((n) => $(`stepPill${n}`));
  pills.forEach((p, idx) => {
    p.classList.remove("active", "done");
    if (idx + 1 < step) p.classList.add("done");
    if (idx + 1 === step) p.classList.add("active");
  });
}

// ---------- Events ----------
function bindEvents() {
  els.micBtn.addEventListener("click", toggleRecording);
  els.stopVoiceBtn.addEventListener("click", stopSpeaking);

  document.querySelectorAll(".chip[data-sample]").forEach((btn) => {
    btn.addEventListener("click", () => handleUserQuery(btn.dataset.sample));
  });

  els.textForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = els.textInput.value.trim();
    if (!val) return;
    els.textInput.value = "";
    handleUserQuery(val);
  });

  els.resetBtn.addEventListener("click", resetSession);

  els.triggerUploadBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    els.docFileInput.click();
  });
  els.uploadZone.addEventListener("click", () => els.docFileInput.click());
  els.docFileInput.addEventListener("change", (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length) processUploadedPhotos(files);
    els.docFileInput.value = "";
  });

  els.speakCheckBtn.addEventListener("click", announceMissingDocs);
  els.printDraftBtn.addEventListener("click", printDraftSlip);
  els.copyDraftBtn.addEventListener("click", copyDraftDetails);

  // Schemes Modal
  els.openSchemesBtn.addEventListener("click", () => {
    renderAllSchemesModal();
    els.schemesModal.classList.remove("hidden");
  });
  els.closeModalBtn.addEventListener("click", () => els.schemesModal.classList.add("hidden"));
  els.closeModalBackdrop.addEventListener("click", () => els.schemesModal.classList.add("hidden"));
  els.addSchemeForm.addEventListener("submit", handleAddScheme);
  els.exportSchemesBtn.addEventListener("click", exportSchemesJson);
  els.restoreSchemesBtn.addEventListener("click", () => {
    state.schemes = structuredClone(state.defaultSchemes);
    saveSchemes();
    renderAllSchemesModal();
    showToast("Default AP schemes sheet restored!");
  });
}

// ---------- Voice Input (Sarvam Saaras STT + Web Speech Fallback) ----------
async function toggleRecording() {
  stopSpeaking();
  if (state.recording) {
    stopRecording();
    return;
  }
  if (state.sarvamLive && navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
    await startSarvamRecording();
  } else {
    startBrowserSpeech();
  }
}

async function startSarvamRecording() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.audioChunks = [];
    const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    state.mediaRecorder = recorder;
    state.recording = true;
    els.micBtn.classList.add("recording");
    els.micLabel.textContent = "Listening… Tap again to stop";
    els.micHint.textContent = "Sarvam AI Saaras (Telugu / Tenglish / English)";

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) state.audioChunks.push(ev.data);
    };
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(state.audioChunks, { type: recorder.mimeType || "audio/webm" });
      const cleanMime = (blob.type || "audio/webm").split(";")[0].trim();
      els.micLabel.textContent = "Understanding Telugu voice…";
      try {
        const b64 = await blobToBase64(blob);
        const res = await fetch("/api/stt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64: b64,
            mimeType: cleanMime,
            languageCode: els.langSelect.value,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.transcript) throw new Error(data.error || "Empty transcript");
        resetMicUI();
        await handleUserQuery(data.transcript);
      } catch (err) {
        resetMicUI();
        showToast("Sarvam STT fallback — please type or try Browser Voice.");
        console.warn("STT error:", err);
      }
    };
    recorder.start();
  } catch {
    showToast("Mic blocked — switching to Browser Speech or type below.");
    startBrowserSpeech();
  }
}

function startBrowserSpeech() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    showToast("Mic speech not supported here — type or tap a sample chip!");
    return;
  }
  const rec = new SR();
  rec.lang = els.langSelect.value;
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  state.recognition = rec;
  state.recording = true;
  els.micBtn.classList.add("recording");
  els.micLabel.textContent = "Listening… Speak now!";
  els.micHint.textContent = `Browser Speech (${rec.lang}) — tap again to stop`;

  rec.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || "";
    resetMicUI();
    if (transcript) handleUserQuery(transcript);
  };
  rec.onerror = () => {
    resetMicUI();
    showToast("Could not hear clearly — try again or tap a sample chip.");
  };
  rec.onend = () => {
    if (state.recording) resetMicUI();
  };
  rec.start();
}

function stopRecording() {
  state.recording = false;
  if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
    state.mediaRecorder.stop();
  }
  if (state.recognition) {
    try { state.recognition.stop(); } catch {}
  }
}

function resetMicUI() {
  state.recording = false;
  els.micBtn.classList.remove("recording");
  els.micLabel.textContent = "Tap to Speak in Telugu / Tenglish";
  els.micHint.textContent = "e.g. “Na peru Lakshmi, age 68, Pendurthi, nadavatam kashtam…”";
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = String(reader.result || "");
      resolve(str.split(",")[1] || "");
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// ---------- Voice Output (Sarvam Bulbul TTS + Browser Fallback + Stop Control) ----------
function stopSpeaking() {
  state.speakToken++;
  if (state.currentAudio) {
    try {
      state.currentAudio.pause();
      state.currentAudio.currentTime = 0;
    } catch {}
    state.currentAudio = null;
  }
  if ("speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
  if (state.activePlayBtn) {
    state.activePlayBtn.textContent = "🔊 Play Voice";
    state.activePlayBtn.classList.remove("playing");
    state.activePlayBtn = null;
  }
  els.stopVoiceBtn.classList.add("hidden");
}

async function speakText(textTe, textEn, btnEl = null) {
  // Clicking the currently playing button toggles it off!
  if (btnEl && state.activePlayBtn === btnEl) {
    stopSpeaking();
    return;
  }
  stopSpeaking();
  const myToken = state.speakToken;

  const speakStr = (els.langSelect.value === "te-IN" ? (textTe || textEn) : (textEn || textTe)) || "";
  if (!speakStr.trim()) return;

  if (btnEl) {
    state.activePlayBtn = btnEl;
    btnEl.textContent = "⏹ Stop Voice";
    btnEl.classList.add("playing");
  }
  els.stopVoiceBtn.classList.remove("hidden");

  if (state.sarvamLive) {
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: speakStr,
          languageCode: els.langSelect.value,
          speaker: "priya",
        }),
      });
      const data = await res.json();
      if (myToken !== state.speakToken) return;
      if (res.ok && data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType || "audio/mpeg"};base64,${data.audioBase64}`);
        state.currentAudio = audio;
        audio.onended = stopSpeaking;
        audio.onerror = stopSpeaking;
        await audio.play();
        return;
      }
    } catch (err) {
      console.warn("TTS fallback:", err);
    }
  }

  // Browser speechSynthesis fallback
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(speakStr);
    utter.lang = els.langSelect.value;
    utter.rate = 0.96;
    const voices = window.speechSynthesis.getVoices();
    const teVoice = voices.find((v) => v.lang.toLowerCase().startsWith("te"));
    const inVoice = voices.find((v) => v.lang.toLowerCase().includes("en-in"));
    if (els.langSelect.value === "te-IN" && teVoice) utter.voice = teVoice;
    else if (inVoice) utter.voice = inVoice;
    utter.onend = stopSpeaking;
    utter.onerror = stopSpeaking;
    window.speechSynthesis.speak(utter);
  } else {
    stopSpeaking();
  }
}

// ---------- Agent Logic (Sarvam Chat API + Smart Local Extraction Engine) ----------
async function handleUserQuery(text) {
  addChatMessage("user", text, "");
  let result = null;

  if (state.sarvamLive) {
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          schemes: state.schemes,
          currentForm: getFormValues(),
          language: els.langSelect.value,
        }),
      });
      if (res.ok) {
        result = await res.json();
      }
    } catch (err) {
      console.warn("Chat API fallback to local engine:", err);
    }
  }

  if (!result || (!result.matched_scheme_ids?.length && !result.reply_te && !result.reply_en)) {
    result = localAgentAnalyze(text);
  } else {
    // Merge local keyword safety so nothing important is missed
    const local = localAgentAnalyze(text);
    const mergedIds = Array.from(new Set([...(result.matched_scheme_ids || []), ...local.matched_scheme_ids]));
    result.matched_scheme_ids = mergedIds;
    result.extracted_fields = { ...local.extracted_fields, ...(cleanObj(result.extracted_fields)) };
  }

  applyExtractedFields(result.extracted_fields || {}, text);
  if (result.matched_scheme_ids?.length) {
    state.matchedIds = Array.from(new Set([...state.matchedIds, ...result.matched_scheme_ids]));
  }
  renderMatchedSchemes();
  renderDocChecklist();
  setStepper(state.matchedIds.length ? 2 : 1);

  // Always compute the smart next missing field question if form isn't complete yet
  const nextFu = getNextFollowUp();
  let fuTe = (result.follow_up_te || "").trim();
  let fuEn = (result.follow_up_en || "").trim();
  let fuField = nextFu?.field || "";
  if (nextFu && !fuTe) {
    fuTe = nextFu.te;
    fuEn = nextFu.en;
  } else if (!nextFu) {
    // All core draft fields are complete!
    fuTe = "";
    fuEn = "";
    fuField = "";
  }
  state.pendingField = fuField;

  let finalTe = (result.reply_te || "").trim();
  let finalEn = (result.reply_en || "").trim();
  if (fuTe && !finalTe.includes(fuTe)) {
    finalTe = `${finalTe} ${fuTe}`.trim();
  }
  if (fuEn && !finalEn.includes(fuEn)) {
    finalEn = `${finalEn} ${fuEn}`.trim();
  }
  if (!nextFu && state.matchedIds.length) {
    const doneTe = "మీ డ్రాఫ్ట్ ఫామ్ మొత్తం నిండిపోయింది! ఇప్పుడు క్రింద మీ పత్రాల ఫోటో అప్‌లోడ్ చేసి తనిఖీ చేయండి.";
    const doneEn = "Your draft form is now complete! Upload document photos below to check for missing papers.";
    if (!finalTe.includes("నిండి")) finalTe = `${finalTe} ${doneTe}`.trim();
    if (!finalEn.includes("complete")) finalEn = `${finalEn} ${doneEn}`.trim();
  }

  renderFollowUp(fuField, fuTe, fuEn);

  const aiBtn = addChatMessage("ai", finalTe, finalEn);
  if (els.autoSpeakToggle.checked) {
    speakText(finalTe, finalEn, aiBtn);
  }
}

function getNextFollowUp() {
  if (!state.matchedIds.length) return null;
  const v = getFormValues();
  const needsSadarem = state.matchedIds.includes("ntr-bharosa-pwd") || state.matchedIds.includes("apdascac-aids");
  if (needsSadarem && !v.sadarem && state.matchedIds.includes("ntr-bharosa-pwd")) {
    return {
      field: "sadarem",
      te: "మీ దగ్గర ఇప్పటికే 40%+ సదరం సర్టిఫికెట్ ఉందా?",
      en: "Do you already have a 40%+ SADAREM certificate?",
      options: [
        { label: "Yes • ఉంది", reply: "SADAREM certificate undi (Yes)" },
        { label: "No • ఇంకా లేదు", reply: "SADAREM certificate inka ledu (No)" },
      ],
    };
  }
  const needsRice = state.matchedIds.some((id) => {
    const s = state.schemes.find((x) => x.id === id);
    return (s?.documents || []).some((d) => d.id === "rice_card");
  });
  if (needsRice && !v.rice_card) {
    return {
      field: "rice_card",
      te: "మీ కుటుంబానికి వైట్ రైస్ కార్డ్ ఉందా?",
      en: "Does your family have a White Rice Card (BPL)?",
      options: [
        { label: "Yes • ఉంది", reply: "White Rice card undi (Yes)" },
        { label: "No • లేదు", reply: "White Rice card ledu (No)" },
      ],
    };
  }
  if (!v.name) {
    return {
      field: "name",
      te: "డ్రాఫ్ట్ ఫామ్ కోసం దరఖాస్తుదారు పూర్తి పేరు చెప్పగలరా?",
      en: "What is the applicant's full name for the draft form?",
      options: [],
    };
  }
  if (!v.age) {
    return {
      field: "age",
      te: "దరఖాస్తుదారు వయస్సు ఎంత?",
      en: "What is the applicant's age?",
      options: [],
    };
  }
  if (!v.village) {
    return {
      field: "village",
      te: "మీ ఊరు లేదా మండలం పేరు ఏమిటి?",
      en: "Which village, town, or ward are you from?",
      options: [],
    };
  }
  if (!v.phone) {
    return {
      field: "phone",
      te: "చివరిగా, డ్రాఫ్ట్‌లో రాయడానికి మీ 10-అంకెల ఫోన్ నంబర్ చెప్పగలరా?",
      en: "Lastly, what 10-digit mobile number should I put on the draft slip?",
      options: [],
    };
  }
  return null;
}

function renderFollowUp(field, fuTe, fuEn) {
  if (!fuTe && !fuEn) {
    els.followUpBar.classList.add("hidden");
    els.followUpActions.innerHTML = "";
    return;
  }
  els.followUpText.textContent = els.langSelect.value === "te-IN"
    ? `${fuTe}${fuEn ? ` (${fuEn})` : ""}`
    : (fuEn || fuTe);

  const info = getNextFollowUp();
  const opts = (info && info.field === field && info.options) ? info.options : [];
  els.followUpActions.innerHTML = "";
  opts.forEach((opt) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fu-btn";
    b.textContent = opt.label;
    b.addEventListener("click", () => handleUserQuery(opt.reply));
    els.followUpActions.appendChild(b);
  });

  const micQuick = document.createElement("button");
  micQuick.type = "button";
  micQuick.className = "fu-btn mic";
  micQuick.textContent = "🎤 Answer by Voice";
  micQuick.addEventListener("click", toggleRecording);
  els.followUpActions.appendChild(micQuick);

  els.followUpBar.classList.remove("hidden");
}

function cleanObj(obj) {
  const out = {};
  if (!obj) return out;
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== "") out[k] = String(v).trim();
  });
  return out;
}

function localAgentAnalyze(input) {
  const text = input.toLowerCase();
  const extracted = {};

  // Direct short answer mapping based on pending follow-up question!
  const trimmed = input.trim();
  const isYes = /^(yes|yeah|yep|ha|haan|undi|avunu|ఉంది|అవును|ఉన్నది)/i.test(trimmed);
  const isNo = /^(no|nope|ledu|kaadu|inka ledu|లేదు|కాదు|ఇంకా లేదు)/i.test(trimmed);
  if (state.pendingField === "rice_card") {
    if (isYes) extracted.rice_card = "Yes";
    if (isNo) extracted.rice_card = "No";
  } else if (state.pendingField === "sadarem") {
    if (isYes) extracted.sadarem = "Yes";
    if (isNo) extracted.sadarem = "No";
  } else if (state.pendingField === "age" && !extracted.age) {
    const justNum = trimmed.match(/^(\d{1,3})$/);
    if (justNum) extracted.age = justNum[1];
  } else if (state.pendingField === "phone" && !extracted.phone) {
    const justPhone = trimmed.replace(/\D/g, "");
    if (justPhone.length === 10) extracted.phone = justPhone;
  } else if (state.pendingField === "name" && !extracted.name) {
    if (trimmed.length >= 2 && trimmed.length <= 30 && /^[A-Za-z\s.\u0C00-\u0C7F]+$/.test(trimmed) && !isYes && !isNo) {
      extracted.name = trimmed;
    }
  } else if (state.pendingField === "village" && !extracted.village) {
    if (trimmed.length >= 2 && trimmed.length <= 32 && !/\d/.test(trimmed)) {
      extracted.village = trimmed;
    }
  }

  // Name extraction (English / Tenglish patterns)
  const nameMatch = input.match(/(?:na peru|my name is|name is|name[:\s]+)\s*([A-Za-z][A-Za-z\s]{1,22}?)(?=[,.;\n]| age| aged| \d|$)/i);
  if (nameMatch) extracted.name = nameMatch[1].trim().replace(/\b\w/g, (c) => c.toUpperCase());

  // Age extraction
  const ageMatch = text.match(/(?:age|aged|years|yrs|vayasu|వయస్సు)\s*[:\-]?\s*(\d{1,3})/i) || text.match(/(\d{1,3})\s*(?:years|yrs|ఏళ్లు)/i);
  if (ageMatch) extracted.age = ageMatch[1];

  // Mobile number
  const phoneMatch = input.match(/(?:\+91[\s-]?)?([6-9]\d{9})/);
  if (phoneMatch) extracted.phone = phoneMatch[1];

  // Common Vizag / AP towns
  const places = ["Pendurthi", "Anakapalle", "Bheemunipatnam", "Bheemili", "Visakhapatnam", "Vizag", "Gajuwaka", "Madhurawada", "Vizianagaram", "Srikakulam", "Araku", "Narsipatnam", "Yelamanchili", "Kakinada", "Vijayawada", "Guntur", "Tirupati"];
  for (const p of places) {
    if (text.includes(p.toLowerCase())) {
      if (["Visakhapatnam", "Vizag", "Vizianagaram", "Srikakulam", "Kakinada", "Guntur", "Tirupati"].includes(p)) {
        extracted.district = p === "Vizag" ? "Visakhapatnam" : p;
        if (!extracted.village) extracted.village = extracted.district;
      } else {
        extracted.village = p;
        extracted.district = "Visakhapatnam";
      }
      break;
    }
  }

  // Rice card & SADAREM flags
  if (/(rice card|ration card|white card).{0,12}(undi|yes|have|ఉంది)/i.test(text)) extracted.rice_card = "Yes";
  if (/(rice card|ration card).{0,12}(ledu|no|don'?t|లేదు)/i.test(text)) extracted.rice_card = "No";
  if (/(sadarem).{0,16}(ledu|inka ledu|no|don'?t|లేదు)/i.test(text)) extracted.sadarem = "No";
  else if (/(sadarem).{0,12}(undi|yes|have|ఉంది)/i.test(text)) extracted.sadarem = "Yes";

  // Match schemes
  const scored = state.schemes
    .map((s) => {
      let score = 0;
      for (const kw of (s.keywords || [])) {
        if (text.includes(kw.toLowerCase())) score += kw.includes(" ") ? 3 : 1;
      }
      if (s.id === "ntr-bharosa-oap" && Number(extracted.age) >= 60) score += 4;
      if (s.id === "sadarem-slot" && extracted.sadarem === "No") score += 6;
      if (s.id === "ntr-bharosa-pwd" && /(disab|pwd|handicap|vikalam|వైకల్యం)/i.test(text)) score += 3;
      return { id: s.id, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const matchedIds = scored.slice(0, 3).map((x) => x.id);

  // Build smart reply
  if (!matchedIds.length) {
    return {
      reply_te: "దయచేసి కొంచెం వివరంగా చెప్పండి—పెన్షన్, వికలాంగుల సహాయం, వాకింగ్ స్టిక్, తల్లికి వందనం, లేదా గ్యాస్ సిలిండర్ ఏ సహాయం కావాలి?",
      reply_en: "Could you share a bit more detail? For example: Old Age/Widow/Disability pension, walking stick, Talliki Vandanam, free bus, or Deepam 2.0 LPG.",
      matched_scheme_ids: [],
      extracted_fields: extracted,
      follow_up_te: "మీకు ఏ పథకం గురించి సహాయం కావాలి?",
      follow_up_en: "Which welfare need can I help you with?",
    };
  }

  const matchedObjs = matchedIds.map((id) => state.schemes.find((s) => s.id === id)).filter(Boolean);
  const namesTe = matchedObjs.map((s) => s.name_te || s.name).join(" మరియు ");
  const namesEn = matchedObjs.map((s) => `${s.name} (${s.benefit})`).join(" + ");

  let followTe = "";
  let followEn = "";
  if (matchedIds.includes("ntr-bharosa-pwd") && extracted.sadarem !== "Yes") {
    if (!extracted.sadarem) {
      followTe = "మీ దగ్గర ఇప్పటికే 40%+ సదరం సర్టిఫికెట్ ఉందా?";
      followEn = "Do you already have a 40%+ SADAREM certificate?";
    } else if (extracted.sadarem === "No") {
      followTe = "ముందుగా సచివాలయంలో సదరం స్లాట్ బుకింగ్ చేయాల్సి ఉంటుంది—దాని లిస్ట్ కూడా చేర్చాను!";
      followEn = "Since you don't have SADAREM yet, I added the SADAREM Slot Booking checklist first!";
    }
  } else if (!extracted.rice_card && matchedObjs.some((s) => (s.documents || []).some((d) => d.id === "rice_card"))) {
    followTe = "మీ కుటుంబానికి వైట్ రైస్ కార్డ్ ఉందా?";
    followEn = "Does the family have a White Rice Card?";
  } else if (!extracted.name) {
    followTe = "డ్రాఫ్ట్ ఫామ్‌లో రాయడానికి దరఖాస్తుదారు పేరు చెప్పగలరా?";
    followEn = "Share the applicant's name so I can fill it into the draft form!";
  }

  return {
    reply_te: `మీకు సరిపోయే పథకాలు: ${namesTe}. మీ డ్రాఫ్ట్ ఫామ్ ఆటోమేటిక్‌గా నింపేశాను! ఇంటి నుండి బయలుదేరే ముందు క్రింద ఫోటో అప్‌లోడ్ చేసి పత్రాలు తనిఖీ చేయండి.`,
    reply_en: `Matched: ${namesEn}. I auto-filled your Secretariat draft form! Next, upload/snap document photos below to check for missing papers.`,
    matched_scheme_ids: matchedIds,
    extracted_fields: extracted,
    follow_up_te: followTe,
    follow_up_en: followEn,
  };
}

function addChatMessage(role, teText, enText) {
  const div = document.createElement("div");
  div.className = `msg ${role === "user" ? "msg-user" : "msg-ai"}`;
  if (role === "user") {
    div.innerHTML = `<div class="msg-meta">Citizen</div><div>${escapeHtml(teText)}</div>`;
  } else {
    div.innerHTML = `
      <div class="msg-meta">Nivara • నివార</div>
      ${teText ? `<div class="msg-te">${escapeHtml(teText)}</div>` : ""}
      ${enText ? `<div class="msg-en">${escapeHtml(enText)}</div>` : ""}
      <button class="msg-play-btn" type="button">🔊 Play Voice</button>
    `;
    const playBtn = div.querySelector(".msg-play-btn");
    playBtn.addEventListener("click", () => speakText(teText, enText, playBtn));
  }
  els.chatBox.appendChild(div);
  els.chatBox.scrollTop = els.chatBox.scrollHeight;
  return div.querySelector(".msg-play-btn") || null;
}

// ---------- Form Auto-Fill ----------
function getFormValues() {
  return {
    name: $("f_name").value.trim(),
    age: $("f_age").value.trim(),
    village: $("f_village").value.trim(),
    district: $("f_district").value.trim(),
    phone: $("f_phone").value.trim(),
    rice_card: $("f_rice_card").value,
    sadarem: $("f_sadarem").value,
    scheme: $("f_scheme").value.trim(),
    notes: $("f_notes").value.trim(),
  };
}

function applyExtractedFields(fields, rawText) {
  const map = [
    ["name", "f_name"],
    ["age", "f_age"],
    ["village", "f_village"],
    ["district", "f_district"],
    ["phone", "f_phone"],
    ["rice_card", "f_rice_card"],
    ["sadarem", "f_sadarem"],
  ];
  map.forEach(([key, id]) => {
    if (fields[key]) {
      const el = $(id);
      el.value = fields[key];
      el.classList.add("autofilled");
    }
  });
  if (rawText) {
    const notesEl = $("f_notes");
    notesEl.value = notesEl.value ? `${notesEl.value} | ${rawText}` : rawText;
    notesEl.classList.add("autofilled");
  }
}

// ---------- Render Matched Schemes ----------
function renderMatchedSchemes() {
  if (!state.matchedIds.length) {
    els.matchedSchemes.innerHTML = `<div class="empty-state">Speak or tap a sample above to see matching Andhra Pradesh welfare schemes.</div>`;
    return;
  }
  const matched = state.matchedIds.map((id) => state.schemes.find((s) => s.id === id)).filter(Boolean);
  $("f_scheme").value = matched.map((s) => s.name).join(" + ");
  $("f_scheme").classList.add("autofilled");
  if (matched[0]?.portal_url) {
    els.portalLink.href = matched[0].portal_url;
  }

  els.matchedSchemes.innerHTML = matched
    .map(
      (s) => `
      <div class="scheme-card">
        <div class="scheme-card-top">
          <div>
            <h3>${escapeHtml(s.name)}</h3>
            <div class="scheme-te">${escapeHtml(s.name_te || "")}</div>
          </div>
          <span class="benefit-pill">${escapeHtml(s.benefit)}</span>
        </div>
        <p>${escapeHtml(s.summary || "")}</p>
        <div class="scheme-meta">
          <span>📍 ${escapeHtml(s.where_to_apply || "Swarna Grama / Ward Secretariat")}</span>
          <span>Verified: ${escapeHtml(s.last_verified || "2026-12-29")}</span>
        </div>
      </div>`
    )
    .join("");
}

// ---------- Required Documents List & Camera/Photo Checker ----------
function getRequiredDocs() {
  const seen = new Map();
  state.matchedIds.forEach((id) => {
    const s = state.schemes.find((x) => x.id === id);
    (s?.documents || []).forEach((d) => {
      if (!seen.has(d.id)) seen.set(d.id, d);
    });
  });
  return Array.from(seen.values());
}

function renderDocChecklist() {
  const docs = getRequiredDocs();
  if (!docs.length) {
    els.docChecklist.innerHTML = `<div class="empty-state">Match a scheme first to load its exact required document checklist.</div>`;
    els.docProgressBadge.textContent = "0 / 0 Ready";
    els.docProgressBadge.classList.remove("complete");
    return;
  }

  let okCount = 0;
  docs.forEach((d) => {
    if (state.docStatus[d.id]) okCount++;
  });

  els.docProgressBadge.textContent = `${okCount} / ${docs.length} Ready`;
  els.docProgressBadge.classList.toggle("complete", okCount === docs.length);

  els.docChecklist.innerHTML = docs
    .map((d) => {
      const ok = Boolean(state.docStatus[d.id]);
      return `
        <div class="doc-row ${ok ? "ok" : "missing"}">
          <div class="doc-row-left">
            <span class="doc-check-icon">${ok ? "✅" : "⚠️"}</span>
            <div>
              <div class="doc-label">${escapeHtml(d.label)} ${d.required ? "" : "(Optional)"}</div>
              <div class="doc-label-te">${escapeHtml(d.label_te || "")}</div>
            </div>
          </div>
          <button class="doc-toggle" type="button" data-doc-id="${escapeHtml(d.id)}">
            ${ok ? "Mark Missing" : "Mark Ready"}
          </button>
        </div>`;
    })
    .join("");

  els.docChecklist.querySelectorAll(".doc-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.docId;
      state.docStatus[id] = !state.docStatus[id];
      renderDocChecklist();
    });
  });
}

async function processUploadedPhotos(files) {
  const docs = getRequiredDocs();
  if (!docs.length) {
    showToast("First speak or tap a sample scheme so we know which papers to check!");
    return;
  }
  setStepper(3);
  els.scanStatus.classList.remove("hidden");
  els.scanStatus.textContent = `Analyzing ${files.length} photo(s) locally for blur, brightness & text…`;

  for (const file of files) {
    const dataUrl = await readFileAsDataUrl(file);
    const quality = await analyzeImageQuality(dataUrl);
    let matchedDocId = guessDocFromName(file.name, docs);
    let ocrNote = "";

    // Try real in-browser OCR via Tesseract.js (lazy-loaded on first photo)
    if (!matchedDocId) {
      els.scanStatus.textContent = `Running local OCR on "${file.name}"…`;
      const ocrText = await runLocalOcr(dataUrl);
      if (ocrText) {
        matchedDocId = guessDocFromOcr(ocrText, docs);
        ocrNote = matchedDocId ? "Detected via OCR" : "Text read — please confirm label";
      } else {
        ocrNote = "Select document type below";
      }
    } else {
      ocrNote = "Matched by filename";
    }

    if (matchedDocId) state.docStatus[matchedDocId] = true;

    state.uploadedPhotos.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      dataUrl,
      quality,
      matchedDocId,
      ocrNote,
    });
  }

  els.scanStatus.textContent = `Check complete! Photos analyzed locally (never uploaded to any server).`;
  renderDocChecklist();
  renderUploadedPhotos();
  announceMissingDocs();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

// Real canvas brightness + Laplacian edge sharpness score (detects blurry/dark photos!)
function analyzeImageQuality(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const maxW = 240;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = Math.max(40, Math.round(img.width * scale));
      canvas.height = Math.max(40, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);

      const gray = new Float32Array(width * height);
      let sumBright = 0;
      for (let i = 0; i < width * height; i++) {
        const g = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
        gray[i] = g;
        sumBright += g;
      }
      const avgBright = sumBright / (width * height);

      // Discrete Laplacian variance for sharpness
      let lapSum = 0;
      let lapSq = 0;
      let count = 0;
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const i = y * width + x;
          const lap = -4 * gray[i] + gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width];
          lapSum += lap;
          lapSq += lap * lap;
          count++;
        }
      }
      const mean = lapSum / count;
      const variance = lapSq / count - mean * mean;

      if (avgBright < 55) resolve({ ok: false, label: "Too Dark — Retake" });
      else if (variance < 45) resolve({ ok: false, label: "Blurry — Retake" });
      else resolve({ ok: true, label: "Clear Photo ✓" });
    };
    img.onerror = () => resolve({ ok: true, label: "Uploaded" });
    img.src = dataUrl;
  });
}

function guessDocFromName(filename, docs) {
  const fn = filename.toLowerCase();
  const map = {
    aadhaar: ["aadhar", "aadhaar", "uid"],
    rice_card: ["rice", "ration", "fsc"],
    age_proof: ["voter", "epic", "age", "dob", "birth"],
    passbook: ["passbook", "bank", "sbi", "ifsc", "account"],
    death_cert: ["death"],
    sadarem: ["sadarem", "udid", "disability"],
    photo: ["passport", "photo", "selfie"],
    bonafide: ["bonafide", "school", "study"],
    gas_book: ["gas", "lpg", "indane", "hp", "bharat"],
    birth_cert: ["birth"],
    address_proof: ["electricity", "bill", "address"],
    medical_records: ["medical", "report", "rx"],
  };
  for (const d of docs) {
    const terms = map[d.id] || [d.id];
    if (terms.some((t) => fn.includes(t))) return d.id;
  }
  return "";
}

function guessDocFromOcr(ocrText, docs) {
  const t = ocrText.toLowerCase();
  for (const d of docs) {
    const terms = d.ocr_terms || [d.id];
    if (terms.some((kw) => t.includes(kw.toLowerCase()))) return d.id;
  }
  return "";
}

async function runLocalOcr(dataUrl) {
  try {
    if (!window.Tesseract && !state.tesseractReady) {
      await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
      state.tesseractReady = true;
    }
    if (!window.Tesseract) return "";
    const result = await window.Tesseract.recognize(dataUrl, "eng");
    return result?.data?.text || "";
  } catch {
    return "";
  }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

function renderUploadedPhotos() {
  const docs = getRequiredDocs();
  els.uploadedGrid.innerHTML = state.uploadedPhotos
    .map(
      (p) => `
      <div class="photo-card">
        <img src="${p.dataUrl}" alt="${escapeHtml(p.name)}">
        <div class="photo-meta">
          <div style="font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(p.name)}</div>
          <span class="quality-tag ${p.quality.ok ? "good" : "warn"}">${escapeHtml(p.quality.label)}</span>
          <div style="color:#64748b; margin-top:2px;">${escapeHtml(p.ocrNote)}</div>
          <select data-photo-id="${escapeHtml(p.id)}">
            <option value="">— Tag document —</option>
            ${docs.map((d) => `<option value="${escapeHtml(d.id)}" ${p.matchedDocId === d.id ? "selected" : ""}>${escapeHtml(d.label)}</option>`).join("")}
          </select>
        </div>
      </div>`
    )
    .join("");

  els.uploadedGrid.querySelectorAll("select").forEach((sel) => {
    sel.addEventListener("change", () => {
      const photo = state.uploadedPhotos.find((x) => x.id === sel.dataset.photoId);
      if (!photo) return;
      photo.matchedDocId = sel.value;
      // Recompute docStatus from tags
      state.docStatus = {};
      state.uploadedPhotos.forEach((ph) => {
        if (ph.matchedDocId) state.docStatus[ph.matchedDocId] = true;
      });
      renderDocChecklist();
    });
  });
}

function announceMissingDocs() {
  const docs = getRequiredDocs();
  if (!docs.length) {
    showToast("First match a scheme above!");
    return;
  }
  const okDocs = docs.filter((d) => state.docStatus[d.id]);
  const missingReq = docs.filter((d) => d.required && !state.docStatus[d.id]);
  const blurry = state.uploadedPhotos.filter((p) => !p.quality.ok);

  let te = "";
  let en = "";
  if (missingReq.length === 0) {
    te = `అద్భుతం! మీ అవసరమైన ${okDocs.length} పత్రాలూ సిద్ధంగా ఉన్నాయి. మీరు ఒకే ట్రిప్‌లో సచివాలయానికి వెళ్లవచ్చు!`;
    en = `All ${okDocs.length} required papers are ready! You are all set for ONE trip to the Secretariat.`;
  } else {
    const missTe = missingReq.map((d) => d.label_te || d.label).join(", ");
    const missEn = missingReq.map((d) => d.label).join(", ");
    const okEn = okDocs.map((d) => d.label).join(", ");
    te = `${okDocs.length ? `${okDocs.length} పత్రాలు ఓకే. ` : ""}జాగ్రత్త! ${missTe} ఇంకా లేవు. దయచేసి అవి తీసుకొని బయలుదేరండి.`;
    en = `${okDocs.length ? `OK: ${okEn}. ` : ""}WARNING — Missing: ${missEn}. Please carry these so you don't waste a trip!`;
  }
  if (blurry.length) {
    te += ` అలాగే ${blurry.length} ఫోటో స్పష్టంగా లేదు, మళ్లీ తీయండి.`;
    en += ` Also ${blurry.length} photo(s) look blurry/dark — please retake.`;
  }

  addChatMessage("ai", te, en);
  speakText(te, en);
}

// ---------- Print & Copy Draft ----------
function populatePrintSlip() {
  const v = getFormValues();
  const docs = getRequiredDocs();
  const matchedFirst = state.schemes.find((s) => s.id === state.matchedIds[0]);

  $("p_date").textContent = new Date().toLocaleDateString("en-IN");
  $("p_scheme").textContent = v.scheme || "—";
  $("p_name").textContent = v.name || "—";
  $("p_age").textContent = v.age || "—";
  $("p_location").textContent = [v.village, v.district].filter(Boolean).join(", ") || "—";
  $("p_phone").textContent = v.phone || "—";
  $("p_rice").textContent = v.rice_card || "To be confirmed";
  $("p_sadarem").textContent = v.sadarem || "N/A / To be confirmed";
  $("p_notes").textContent = v.notes || "—";
  $("p_where").textContent = matchedFirst?.where_to_apply || "Nearest Swarna Grama / Ward Secretariat";
  $("p_docs").innerHTML = docs.length
    ? docs.map((d) => `<li>${state.docStatus[d.id] ? "☑" : "☐"} ${escapeHtml(d.label)}</li>`).join("")
    : "<li>☐ Aadhaar Card</li><li>☐ White Rice Card</li>";
}

function printDraftSlip() {
  populatePrintSlip();
  window.print();
}

async function copyDraftDetails() {
  const v = getFormValues();
  const docs = getRequiredDocs();
  const summary = [
    `NIVARA (నివార) — AP Secretariat Draft`,
    `Scheme(s): ${v.scheme || "-"}`,
    `Name: ${v.name || "-"} | Age: ${v.age || "-"}`,
    `Location: ${[v.village, v.district].filter(Boolean).join(", ") || "-"}`,
    `Mobile: ${v.phone || "-"}`,
    `Rice Card: ${v.rice_card || "-"} | SADAREM: ${v.sadarem || "-"}`,
    `Checklist: ${docs.map((d) => `${state.docStatus[d.id] ? "[OK]" : "[MISSING]"} ${d.label}`).join(", ") || "-"}`,
  ].join("\n");
  try {
    await navigator.clipboard.writeText(summary);
    showToast("Draft details copied! Ready to paste on WhatsApp or portal.");
  } catch {
    showToast("Copy blocked — use Print / Save Draft PDF.");
  }
}

// ---------- Live Editable Schemes Sheet ----------
function renderAllSchemesModal() {
  els.allSchemesTable.innerHTML = state.schemes
    .map(
      (s) => `
      <div class="scheme-card">
        <div class="scheme-card-top">
          <div>
            <h3>${escapeHtml(s.name)}</h3>
            <div class="scheme-te">${escapeHtml(s.name_te || "")}</div>
          </div>
          <span class="benefit-pill">${escapeHtml(s.benefit)}</span>
        </div>
        <p>${escapeHtml((s.documents || []).map((d) => d.label).join(", "))}</p>
        <div class="scheme-meta"><span>Verified: ${escapeHtml(s.last_verified || "2026-12-29")}</span></div>
      </div>`
    )
    .join("");
}

function handleAddScheme(e) {
  e.preventDefault();
  const name = $("ns_name").value.trim();
  const nameTe = $("ns_name_te").value.trim();
  const benefit = $("ns_benefit").value.trim();
  const keywords = $("ns_keywords").value.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  const docs = $("ns_docs").value.split(",").map((x) => x.trim()).filter(Boolean).map((label) => ({
    id: label.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
    label,
    label_te: "",
    required: true,
    ocr_terms: [label.toLowerCase().split(" ")[0]],
  }));

  state.schemes.unshift({
    id: `custom_${Date.now()}`,
    name,
    name_te: nameTe || name,
    category: "Updated Scheme",
    benefit,
    summary: `Added live via Nivara Scheme Sheet (${new Date().toLocaleDateString("en-IN")}).`,
    where_to_apply: "Nearest Swarna Grama / Ward Secretariat",
    portal_url: "https://gsws-nbm.ap.gov.in",
    last_verified: new Date().toISOString().slice(0, 10),
    keywords,
    documents: docs,
    follow_ups: [],
  });

  saveSchemes();
  renderAllSchemesModal();
  els.addSchemeForm.reset();
  showToast(`Added "${name}" to live schemes sheet!`);
}

function exportSchemesJson() {
  const blob = new Blob([JSON.stringify({ last_updated: new Date().toISOString().slice(0, 10), schemes: state.schemes }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "schemes.json";
  a.click();
  URL.revokeObjectURL(url);
}

function resetSession() {
  stopSpeaking();
  state.pendingField = "";
  state.matchedIds = [];
  state.docStatus = {};
  state.uploadedPhotos = [];
  ["f_name", "f_age", "f_village", "f_phone", "f_rice_card", "f_sadarem", "f_scheme", "f_notes"].forEach((id) => {
    const el = $(id);
    el.value = "";
    el.classList.remove("autofilled");
  });
  $("f_district").value = "Visakhapatnam";
  els.followUpBar.classList.add("hidden");
  els.followUpActions.innerHTML = "";
  els.scanStatus.classList.add("hidden");
  els.uploadedGrid.innerHTML = "";
  els.chatBox.innerHTML = `
    <div class="msg msg-ai">
      <div class="msg-meta">Nivara • నివార</div>
      <div class="msg-te">నమస్కారం! కొత్త దరఖాస్తు కోసం తెలుగులో లేదా Tenglish లో మాట్లాడండి.</div>
      <div class="msg-en">Ready for a new citizen request! Speak or tap a sample above.</div>
    </div>`;
  renderMatchedSchemes();
  renderDocChecklist();
  setStepper(1);
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

init();
