# Non-root Agent Runtime / Cloud Run container matching agents-cli deploy conventions
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT={{PORT}} \
    GOOGLE_CLOUD_LOCATION=global

WORKDIR /app

# Agent Runtime base images omit git by default; install git cleanly for repo/tool workflows
RUN apt-get update \
    && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1000 appuser \
    && useradd --uid 1000 --gid 1000 --create-home --shell /usr/sbin/nologin appuser

COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

# Keep /app owned by root:root (read-only at runtime); ADK automatically uses in-memory storage
COPY pyproject.toml main.py /app/
COPY app/ /app/app/
RUN chmod -R u=rwX,go=rX /app

USER 1000:1000
EXPOSE {{PORT}}

CMD ["sh", "-c", "exec adk api_server --host 0.0.0.0 --port ${PORT:-8080} ."]
