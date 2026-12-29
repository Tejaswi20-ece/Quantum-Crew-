export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "SARVAM_API_KEY not configured", fallback: true });
  }

  try {
    const { text, languageCode = "te-IN", speaker = "priya" } = req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: "Missing text" });
    }
    const cleanText = String(text).slice(0, 1200);

    const callTts = async (spk) => fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        text: cleanText,
        target_language_code: languageCode,
        speaker: spk,
        model: "bulbul:v3",
        speech_sample_rate: 22050,
        pace: 1.0,
        output_audio_codec: "mp3"
      })
    });

    let upstream = await callTts(speaker);
    if (!upstream.ok && speaker !== "shubh") {
      upstream = await callTts("shubh");
    }

    const data = await upstream.json();
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: data.message || data.error || "TTS failed", details: data });
    }
    return res.status(200).json({
      audioBase64: (data.audios && data.audios[0]) || "",
      mimeType: "audio/mpeg"
    });
  } catch (err) {
    return res.status(500).json({ error: String(err.message || err) });
  }
}
