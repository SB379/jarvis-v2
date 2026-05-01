#!/usr/bin/env python3
"""
OpenWakeWord sidecar — listens on mic, POSTs to webhook when wake word detected.
"""
import os
import time
import urllib.request
import pyaudio
import numpy as np
from openwakeword.model import Model

WAKE_WORD    = os.environ.get('WAKE_WORD',    'hey_jarvis')
WAKE_WEBHOOK = os.environ.get('WAKE_WEBHOOK', 'http://127.0.0.1:5003/wake')
THRESHOLD    = float(os.environ.get('WAKE_THRESHOLD', '0.5'))
CHUNK_SIZE   = 1280
SAMPLE_RATE  = 16000
COOLDOWN_SECS = 2.0

print(f'[wakeword] loading model for: {WAKE_WORD}', flush=True)
oww = Model(wakeword_models=[WAKE_WORD], inference_framework='onnx')
print('[wakeword] ready', flush=True)

pa     = pyaudio.PyAudio()
stream = pa.open(
    rate=SAMPLE_RATE,
    channels=1,
    format=pyaudio.paInt16,
    input=True,
    frames_per_buffer=CHUNK_SIZE,
)

last_trigger = 0.0

try:
    while True:
        raw    = stream.read(CHUNK_SIZE, exception_on_overflow=False)
        audio  = np.frombuffer(raw, dtype=np.int16)
        scores = oww.predict(audio)
        score  = scores.get(WAKE_WORD, 0.0)

        if score >= THRESHOLD:
            now = time.time()
            if now - last_trigger >= COOLDOWN_SECS:
                last_trigger = now
                print(f'[wakeword] triggered! score={score:.3f}', flush=True)
                try:
                    req = urllib.request.Request(
                        WAKE_WEBHOOK,
                        data=b'{}',
                        headers={'Content-Type': 'application/json'},
                        method='POST',
                    )
                    urllib.request.urlopen(req, timeout=2)
                except Exception as e:
                    print(f'[wakeword] webhook error: {e}', flush=True)
finally:
    stream.stop_stream()
    stream.close()
    pa.terminate()
