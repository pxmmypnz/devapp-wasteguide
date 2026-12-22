# WasteGuide: one image with the built pages and the Python server.
#   Build:  docker build -t wasteguide .
#   Run:    docker run -p 8000:8000 -v wasteguide-data:/data wasteguide
# The database lives in /data. Mount a volume there (or a host path on EC2) so it survives container replacement.
# Report photos go to /data/reports, or to an S3-compatible bucket when S3_BUCKET is set (see
# app/backend/reports/photo_store.py for the S3_* variables).

# ---- Stage 1: build the pages with Vite (needs Node 20.19+ or 22.12+ for Vite 7) ----
FROM node:22-slim AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY vite.config.js ./
COPY app/web ./app/web
RUN npm run build

# ---- Stage 2: the runtime (Python standard library only, no pip packages) ----
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOST=0.0.0.0 \
    PORT=8000 \
    RS_DB=/data/recycle_smart.db \
    DEMO_SKIP_LOGIN=0

WORKDIR /srv/app

# Python packages (boto3, for report photos in S3). Installed before the app code so this layer is cached.
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Only what the server reads at runtime. The app/ folder is the server's ROOT (see backend/core/config.py).
COPY app/server.py ./server.py
COPY app/backend ./backend
COPY app/config ./config
COPY app/tools ./tools
COPY app/districts.geojson ./districts.geojson
COPY app/web/public/vendor ./web/public/vendor
COPY --from=build /build/app/dist ./dist

# Non-root user; /data is the only place the app writes.
RUN groupadd --system app && useradd --system --gid app --home /srv/app app \
 && mkdir -p /data && chown app:app /data
USER app

VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python3 -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/config', timeout=4).status == 200 else 1)"

CMD ["python3", "server.py"]
