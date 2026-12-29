export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    sarvamConfigured: Boolean(process.env.SARVAM_API_KEY && process.env.SARVAM_API_KEY.trim().length > 8),
    engine: process.env.SARVAM_API_KEY ? "Sarvam AI (Saaras + Bulbul)" : "Browser Voice Fallback"
  });
}
