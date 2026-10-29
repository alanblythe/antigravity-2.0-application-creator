FROM python:3.11-slim AS backend
WORKDIR /app
RUN useradd --create-home --uid 1000 appuser
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ .
RUN chown -R appuser:appuser /app
USER appuser
EXPOSE {{PORT}}
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "{{PORT}}"]
