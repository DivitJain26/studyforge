# One image definition for all five services; pick the service with a build arg:
#   docker build --build-arg SERVICE=auth-service -t studyforge-auth backend/
FROM python:3.13-slim

ARG SERVICE
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY ${SERVICE}/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt gunicorn

COPY ${SERVICE}/ ./

RUN useradd --system --no-create-home app
USER app

EXPOSE 8000
# The long timeout covers AI generation over large documents.
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "2", "--threads", "4", "--timeout", "600"]
