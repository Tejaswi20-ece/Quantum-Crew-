export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "SARVAM_API_KEY not configured", fallback: true });
  }

  try {
    const { audioBase64, mimeType = "audio/webm", languageCode = "te-IN" } = req.body || {};
    if (!audioBase64) {
      return res.status(400).json({ error: "Missing audioBase64" });
    }

    const buffer = Buffer.from(audioBase64, "base64");
    const cleanMime = String(mimeType || "audio/webm").split(";")[0].trim().toLowerCase();
    const ext = cleanMime.includes("wav") ? "wav" : cleanMime.includes("mp4") ? "mp4" : cleanMime.includes("ogg") ? "ogg" : "webm";
    const blob = new Blob([buffer], { type: cleanMime });
    const form = new FormData();
    form.append("file", blob, `speech.${ext}`);
    form.append("model", "saaras:v4");
    form.append("mode", "codemix");
    if (languageCode && languageCode !== "auto") {
      form.append("language_code", languageCode);
    }

    const upstream = await fetch("https://api.sarvam.ai/speech-to-text", {
      method: "POST",
      headers: { "api-subscription-key": apiKey },
      body: form
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: data.message || data.error || "STT failed", details: data });
    }
    return res.status(200).json({
      transcript: data.transcript || "",
      language_code: data.language_code || languageCode
    });
  } catch (err) {
    return res.status(500).json({ error: String(err.message || err) });
  }
}
