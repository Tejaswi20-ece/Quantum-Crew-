export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "SARVAM_API_KEY not configured", fallback: true });
  }

  try {
    const { message, schemes = [], currentForm = {}, language = "te-IN" } = req.body || {};
    if (!message) {
      return res.status(400).json({ error: "Missing message" });
    }

    const schemeSummary = schemes.map(s => ({
      id: s.id,
      name: s.name,
      benefit: s.benefit,
      summary: s.summary
    }));

    const systemPrompt = `You are Nivara (నివార), a warm, trustworthy Telugu/Tenglish/English Voice AI assistant helping families in Andhra Pradesh find Dept #20 welfare schemes, auto-fill a Secretariat Application Draft, and check required documents.
Rules:
- Never claim to approve pensions or submit directly to government servers; say you prepare a ready draft for the Swarna Grama / Ward Secretariat.
- Match ONLY from these scheme IDs: ${JSON.stringify(schemeSummary)}.
- Extract any applicant details mentioned (name, age, gender, village, district, phone, rice_card: "Yes"/"No"/"", sadarem: "Yes"/"No"/"", disability_note, device_needed, student_class, notes). Never ask for a card number — only whether they have a White Rice Card.
- Keep reply_te and reply_en VERY short and clear (1 simple sentence, easy for elderly citizens to listen to).
- ALWAYS check which key field in Current draft form is still missing (priority: for disability schemes ask sadarem; then rice_card; then name; then age; then village; then phone). Put EXACTLY ONE short, warm next follow-up question in follow_up_te and follow_up_en. Leave follow_up empty ONLY when name, age, village, rice_card, and phone are all filled.
- Respond ONLY with valid JSON in this exact shape:
{
  "reply_te": "Friendly spoken reply in natural simple Telugu script",
  "reply_en": "Short English/Tenglish summary of the same reply",
  "matched_scheme_ids": ["id1"],
  "extracted_fields": { "name": "", "age": "", "village": "", "district": "", "phone": "", "rice_card": "", "sadarem": "", "category": "", "notes": "" },
  "follow_up_te": "One short Telugu follow-up question if an important detail is missing, else empty string",
  "follow_up_en": "Same short follow-up in English, else empty string"
}`;

    const upstream = await fetch("https://api.sarvam.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "sarvam-105b-conversations",
        temperature: 0.15,
        max_tokens: 450,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Current draft form: ${JSON.stringify(currentForm)}\nPreferred language: ${language}\nCitizen says: "${message}"` }
        ]
      })
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: data.message || data.error || "Chat failed", details: data });
    }

    const raw = data?.choices?.[0]?.message?.content || "{}";
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    let parsed = null;
    if (jsonMatch) {
      try { parsed = JSON.parse(jsonMatch[0]); } catch { parsed = null; }
    }
    if (!parsed || typeof parsed !== "object") {
      return res.status(200).json({ reply_te: "", reply_en: "", matched_scheme_ids: [], extracted_fields: {}, fallback: true });
    }
    return res.status(200).json(parsed);
  } catch (err) {
    return res.status(500).json({ error: String(err.message || err), fallback: true });
  }
}
