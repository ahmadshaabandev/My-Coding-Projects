# QR scan test (software, not a phone camera)

Decoder: zxing-cpp 3.2.0.post1 for Python, QR format only, default options. Resizing: Pillow 13.0.0, LANCZOS.
Each image was decoded as downloaded from staging, then at 50%, 25% and 12.5% of its width, as JPEG quality 60 at 50%,
and at 25% with a 2-pixel Gaussian blur. Each SVG was rendered to PNG by headless Chromium (Playwright) at its own size.
"Exact" means the decoded text equals the requested URL character for character.

**This is a software test. It says nothing about phone cameras: no perspective, glare, focus blur, screen moiré, print or lighting.**

Result: 38 of 41 cases decoded to the exact URL (38 decoded at all).

Cases that did not give the exact URL: qr-5.png 25% + Gaussian blur 2 px; qr-preview.png 12.5%; qr-preview.png 25% + Gaussian blur 2 px.

| File | URL chars | Full | 50% | 25% | 12.5% | JPEG q60 at 50% | 25% + blur 2 px | SVG via Chromium |
|---|---:|---|---|---|---|---|---|---|
| qr-1.png | 26 | exact (2048x2048) | exact (1024x1024) | exact (512x512) | exact (256x256) | exact (1024x1024) | exact (512x512) | exact (624x624) |
| qr-2.png | 73 | exact (2048x2048) | exact (1024x1024) | exact (512x512) | exact (256x256) | exact (1024x1024) | exact (512x512) | exact (816x816) |
| qr-3.png | 33 | exact (2048x2048) | exact (1024x1024) | exact (512x512) | exact (256x256) | exact (1024x1024) | exact (512x512) | exact (688x688) |
| qr-4.png | 20 | exact (2048x2048) | exact (1024x1024) | exact (512x512) | exact (256x256) | exact (1024x1024) | exact (512x512) | exact (560x560) |
| qr-5.png | 165 | exact (2048x2048) | exact (1024x1024) | exact (512x512) | exact (256x256) | exact (1024x1024) | NO DECODE (512x512) | exact (1136x1136) |
| qr-preview.png | 38 | exact (600x600) | exact (300x300) | exact (150x150) | NO DECODE (75x75) | exact (300x300) | NO DECODE (150x150) | n/a |

URLs:

- qr-1: `https://www.wikipedia.org/`
- qr-2: `https://en.wikipedia.org/wiki/List_of_national_parks_of_the_United_States`
- qr-3: `https://www.python.org/downloads/`
- qr-4: `https://example.com/`
- qr-5: `https://en.wikipedia.org/w/index.php?search=history+of+the+printing+press+in+europe&title=Special%3ASearch&profile=advanced&fulltext=1&ns0=1&ns14=1&limit=50&offset=0`
- qr-preview: `https://www.mozilla.org/en-US/firefox/`
