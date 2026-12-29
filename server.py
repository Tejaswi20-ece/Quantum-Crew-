"""Zero-dependency local server for Nivara (serves static files + proxies /api/* to Sarvam AI using .env)."""
import base64
import json
import mimetypes
import os
import re
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def load_env():
    env_path = ROOT / ".env"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and v and k not in os.environ:
            os.environ[k] = v


load_env()


def get_api_key():
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if key in ("", "your_sarvam_api_key_here"):
        return ""
    return key


def build_multipart(fields, file_field, filename, content_bytes, content_type):
    boundary = "----NivaraBoundary7f9a2b"
    chunks = []
    for k, v in fields.items():
        if v is None or v == "":
            continue
        chunks.append(f"--{boundary}\r\n".encode())
        chunks.append(f'Content-Disposition: form-data; name="{k}"\r\n\r\n'.encode())
        chunks.append(f"{v}\r\n".encode())
    chunks.append(f"--{boundary}\r\n".encode())
    chunks.append(
        f'Content-Disposition: form-data; name="{file_field}"; filename="{filename}"\r\n'.encode()
    )
    chunks.append(f"Content-Type: {content_type}\r\n\r\n".encode())
    chunks.append(content_bytes)
    chunks.append(f"\r\n--{boundary}--\r\n".encode())
    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"


class NivaraHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self):
        if self.path.split("?")[0] == "/api/status":
            key = get_api_key()
            return self.send_json(
                200,
                {
                    "sarvamConfigured": bool(key),
                    "engine": "Sarvam AI (Saaras + Bulbul)" if key else "Browser Voice Fallback",
                },
            )
        return super().do_GET()

    def do_POST(self):
        route = self.path.split("?")[0]
        api_key = get_api_key()
        if not api_key:
            return self.send_json(503, {"error": "SARVAM_API_KEY not configured", "fallback": True})

        try:
            body = self.read_json()
            if route == "/api/stt":
                audio_b64 = body.get("audioBase64", "")
                raw_mime = str(body.get("mimeType", "audio/webm"))
                mime = raw_mime.split(";")[0].strip().lower() or "audio/webm"
                lang = body.get("languageCode", "te-IN")
                raw = base64.b64decode(audio_b64)
                ext = "wav" if "wav" in mime else "mp4" if "mp4" in mime else "ogg" if "ogg" in mime else "webm"
                fields = {"model": "saaras:v4", "mode": "codemix"}
                if lang and lang != "auto":
                    fields["language_code"] = lang
                payload, ctype = build_multipart(fields, "file", f"speech.{ext}", raw, mime)
                req = urllib.request.Request(
                    "https://api.sarvam.ai/speech-to-text",
                    data=payload,
                    headers={"api-subscription-key": api_key, "Content-Type": ctype},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=25) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                return self.send_json(200, {"transcript": data.get("transcript", ""), "language_code": data.get("language_code", lang)})

            if route == "/api/tts":
                text = str(body.get("text", "")).strip()[:700]
                lang = body.get("languageCode", "te-IN")
                speaker = body.get("speaker", "priya")
                if not text:
                    return self.send_json(400, {"error": "Missing text"})

                def call(spk):
                    req = urllib.request.Request(
                        "https://api.sarvam.ai/text-to-speech",
                        data=json.dumps({
                            "text": text,
                            "target_language_code": lang,
                            "speaker": spk,
                            "model": "bulbul:v3",
                            "speech_sample_rate": 16000,
                            "pace": 1.0,
                            "output_audio_codec": "mp3",
                        }).encode("utf-8"),
                        headers={"api-subscription-key": api_key, "Content-Type": "application/json"},
                        method="POST",
                    )
                    with urllib.request.urlopen(req, timeout=15) as resp:
                        return json.loads(resp.read().decode("utf-8"))

                try:
                    data = call(speaker)
                except urllib.error.HTTPError:
                    data = call("shubh")
                audios = data.get("audios") or []
                return self.send_json(200, {"audioBase64": audios[0] if audios else "", "mimeType": "audio/mpeg"})

            if route == "/api/chat":
                message = body.get("message", "")
                schemes = body.get("schemes", [])
                current_form = body.get("currentForm", {})
                lang = body.get("language", "te-IN")
                scheme_summary = [
                    {"id": s.get("id"), "name": s.get("name"), "benefit": s.get("benefit"), "summary": s.get("summary")}
                    for s in schemes
                ]
                sys_prompt = (
                    "You are Nivara (నివార), a warm Telugu/Tenglish/English Voice AI assistant helping AP families "
                    "find Dept #20 welfare schemes, auto-fill a Secretariat Application Draft, and check documents. "
                    "Never claim to approve payouts or submit directly to govt servers. "
                    "Keep reply_te and reply_en VERY short and clear (1 simple sentence, easy for elderly citizens). "
                    "For rice_card and sadarem return ONLY 'Yes', 'No', or ''. Never ask for a card number — only whether they have it. "
                    "ALWAYS check which field in Current draft form is still empty (priority: sadarem for disability, rice_card, name, age, village, phone) "
                    "and ask EXACTLY ONE warm next question in follow_up_te and follow_up_en so the form gets completely filled through conversation. "
                    "Leave follow_up empty ONLY when name, age, village, rice_card, and phone are all filled. "
                    f"Match ONLY from these scheme IDs: {json.dumps(scheme_summary, ensure_ascii=False)}. "
                    "Respond ONLY with valid JSON: "
                    '{"reply_te":"","reply_en":"","matched_scheme_ids":[],"extracted_fields":{"name":"","age":"","village":"","district":"","phone":"","rice_card":"","sadarem":"","category":"","notes":""},"follow_up_te":"","follow_up_en":""}'
                )
                req = urllib.request.Request(
                    "https://api.sarvam.ai/v1/chat/completions",
                    data=json.dumps({
                        "model": "sarvam-105b-conversations",
                        "temperature": 0.15,
                        "max_tokens": 450,
                        "messages": [
                            {"role": "system", "content": sys_prompt},
                            {"role": "user", "content": f"Current draft form: {json.dumps(current_form)}\nLanguage: {lang}\nCitizen says: {message}"},
                        ],
                    }).encode("utf-8"),
                    headers={"api-subscription-key": api_key, "Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                raw = data.get("choices", [{}])[0].get("message", {}).get("content", "{}")
                match = re.search(r"\{[\s\S]*\}", raw)
                parsed = None
                if match:
                    try:
                        parsed = json.loads(match.group(0))
                    except json.JSONDecodeError:
                        parsed = None
                if not isinstance(parsed, dict):
                    return self.send_json(200, {"reply_te": "", "reply_en": "", "matched_scheme_ids": [], "extracted_fields": {}, "fallback": True})
                return self.send_json(200, parsed)

            return self.send_json(404, {"error": "Unknown API route"})
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            return self.send_json(e.code, {"error": err_body, "fallback": True})
        except Exception as exc:
            return self.send_json(500, {"error": str(exc), "fallback": True})


if __name__ == "__main__":
    mimetypes.add_type("application/json", ".json")
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), NivaraHandler)
    status = "SARVAM AI LIVE" if get_api_key() else "BROWSER VOICE FALLBACK (add .env for Sarvam AI)"
    print(f"\nNivara running at http://localhost:{port}  [{status}]\n")
    server.serve_forever()
