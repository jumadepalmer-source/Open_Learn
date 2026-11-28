FROM python:3.13-slim
WORKDIR /app
COPY backend/ai_engine/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home cyiper
COPY backend/ai_engine /app/backend/ai_engine
COPY backend/__init__.py /app/backend/__init__.py
USER cyiper
ENV APP_ENV=production AI_ENGINE_HOST=:: AI_ENGINE_PORT=8001
RUN PYTHONDONTWRITEBYTECODE=1 python -m backend.ai_engine.main --check
EXPOSE 8001
CMD ["python", "-m", "backend.ai_engine.main"]
