#!/usr/bin/env python3
import os
import json
import wave
import io
from http.server import HTTPServer, BaseHTTPRequestHandler
from kokoro_onnx import Kokoro

MODEL_PATH  = os.environ.get('KOKORO_MODEL',  'kokoro-v1.0.int8.onnx')
VOICES_PATH = os.environ.get('KOKORO_VOICES', 'voices-v1.0.bin')
PORT        = int(os.environ.get('TTS_PORT',   5002))
VOICE       = os.environ.get('TTS_VOICE',      'af_sarah')

print(f'[tts] loading Kokoro model...', flush=True)
kokoro = Kokoro(MODEL_PATH, VOICES_PATH)
print(f'[tts] model ready. listening on :{PORT}', flush=True)

class TTSHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_GET(self):
        if self.path == '/health':
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'ok')
        else:
            self.send_response(404)
            self.end_headers()

    def do_POST(self):
        if self.path != '/speak':
            self.send_response(404)
            self.end_headers()
            return

        length = int(self.headers.get('Content-Length', 0))
        body   = json.loads(self.rfile.read(length))
        text   = body.get('text', '').strip()
        voice  = body.get('voice', VOICE)

        if not text:
            self.send_response(400)
            self.end_headers()
            return

        try:
            samples, sample_rate = kokoro.create(text, voice=voice, speed=1.0)

            buf = io.BytesIO()
            with wave.open(buf, 'wb') as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(sample_rate)
                wf.writeframes((samples * 32767).astype('int16').tobytes())

            wav_bytes = buf.getvalue()

            self.send_response(200)
            self.send_header('Content-Type', 'audio/wav')
            self.send_header('Content-Length', str(len(wav_bytes)))
            self.end_headers()
            self.wfile.write(wav_bytes)

        except Exception as e:
            print(f'[tts] error: {e}', flush=True)
            self.send_response(500)
            self.end_headers()

HTTPServer.allow_reuse_address = True
HTTPServer(('127.0.0.1', PORT), TTSHandler).serve_forever()
