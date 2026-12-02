"""Đọc lời thoại bằng Piper TTS (open source, chạy offline bằng CPU).
Dùng: python scripts/tts_piper.py <model.onnx> <jobs.json>
jobs.json: [{"text": "...", "out": "public/audio/x.wav"}, ...]
"""
import json
import sys
import wave

from piper import PiperVoice, SynthesisConfig

model_path, jobs_path = sys.argv[1], sys.argv[2]
length_scale = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
voice = PiperVoice.load(model_path)
cfg = SynthesisConfig(length_scale=length_scale)
with open(jobs_path, encoding="utf-8") as f:
    jobs = json.load(f)
for job in jobs:
    with wave.open(job["out"], "wb") as w:
        voice.synthesize_wav(job["text"], w, syn_config=cfg)
    print("ok", job["out"], flush=True)
