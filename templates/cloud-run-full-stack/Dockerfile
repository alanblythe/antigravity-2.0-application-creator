# Stage 1: Compile Next.js static export into /frontend/out
FROM node:22-slim AS frontend-build
WORKDIR /frontend

COPY frontend/package*.json ./
RUN npm install --no-audit --no-fund

COPY frontend/ ./
RUN NEXT_OUTPUT_MODE=export npm run build

# Stage 2: Non-root Python 3.11 runtime with read-only /app
FROM python:3.11-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT={{PORT}}

WORKDIR /app

RUN groupadd --gid 1000 appuser \
    && useradd --uid 1000 --gid 1000 --create-home --shell /usr/sbin/nologin appuser

COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

# Keep /app owned by root:root (0755 directories, 0644 files) so it is read-only to uid 1000
COPY backend/ /app/
COPY --from=frontend-build /frontend/out /app/static
RUN chmod -R u=rwX,go=rX /app

USER 1000:1000
EXPOSE {{PORT}}

CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8080}"]
