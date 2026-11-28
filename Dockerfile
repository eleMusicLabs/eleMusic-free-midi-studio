FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=7860 \
    HOST=0.0.0.0 \
    SITE_ORIGIN=https://elemusic.studio \
    CANONICAL_ORIGIN=https://elemusic.studio \
    SHARE_DB_PATH=/tmp/elemusic-free-midi-shares.sqlite3

RUN useradd -m -u 1000 user
WORKDIR /home/user/app

COPY --chown=user:user requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=user:user app ./app
COPY --chown=user:user LICENSE THIRD-PARTY-NOTICES.md README.md ./

USER user
EXPOSE 7860

CMD ["python", "-m", "app.serve"]
