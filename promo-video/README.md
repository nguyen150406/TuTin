# TrustMart promo video

Tạo video quảng bá từ app thật, toàn bộ bằng công cụ miễn phí chạy trên máy:
Playwright (quay màn hình) → Piper TTS (giọng tiếng Việt, offline) → Remotion (dựng video, đã kèm ffmpeg).

```bash
cd promo-video
npm install --no-workspaces
npx playwright install chromium
pip install piper-tts            # tùy chọn: pip install edge-tts
# chạy app ở thư mục trustmart: npm run dev
node scripts/make.mjs ngang      # hoặc: doc | ca-hai
npm run studio                   # xem/chỉnh trực tiếp trong Remotion Studio
```

Kịch bản, lời thoại, cảnh quay nằm trong `storyboard.json`. Hướng dẫn đầy đủ cho agent: `../.claude/skills/promo-video/SKILL.md`.

Giấy phép: Remotion miễn phí cho cá nhân và công ty tối đa 3 người (xem remotion.dev/license); Piper (GPL), Playwright (Apache-2.0).
