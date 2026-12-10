# The office converter's container: Gotenberg with LibreOffice only (no Chromium, no headless browser), for
# src/office/container.ts (the OfficeConverter Durable Object class). wrangler builds this file at deploy time
# (`wrangler deploy --env staging`), which needs a running Docker on the machine that deploys, and pushes the image to
# Cloudflare's own registry. Nothing here is fetched at run time: the container runs without internet.
#
# The tag is pinned; the owner chooses it (9.13.0 was published 2026-12-08, 9.12.0 on 2026-12-03). Before the first
# deploy, check against that version's documentation: the route /forms/libreoffice/convert, the health route /health,
# the port 3000 and the flags below.
FROM gotenberg/gotenberg:9.13.0-libreoffice

# Metric-compatible fonts, so a document's lines break where they did in Office: Carlito (Calibri), Caladea (Cambria)
# and Liberation (Arial, Times New Roman, Courier New). apt-get skips any the image already has. Aptos, Office's
# default font since 2023, has no free metric-compatible font: a document in Aptos is set in a substitute font, so its
# lines and pages can break differently than in Office.
USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends fonts-crosextra-carlito fonts-crosextra-caladea fonts-liberation fonts-liberation2 \
 && rm -rf /var/lib/apt/lists/* \
 && fc-cache -f
USER gotenberg

# Port 3000 (src/config.ts OFFICE.port). LibreOffice starts with the container, so the first conversion does not wait
# for it. Each request's working files (the upload and the PDF) are removed by Gotenberg when the request ends.
CMD ["gotenberg", "--api-port=3000", "--api-timeout=110s", "--libreoffice-auto-start=true", "--log-level=warn"]
