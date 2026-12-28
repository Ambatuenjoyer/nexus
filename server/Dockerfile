FROM python:3.13-slim
LABEL org.opencontainers.image.title="Nexus server" \
      org.opencontainers.image.description="Sync, backups and gaming stats for the Nexus game launcher" \
      org.opencontainers.image.source="https://github.com/Ambatuenjoyer/nexus" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
WORKDIR /app
COPY --chmod=644 server.py server_status.py home_assistant.py gaming_profile.py steam_tracker.py ./
EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=4)"]
# Starts as root to read who owns /data, then runs as that user. See leave_root in server.py.
CMD ["python", "-B", "server.py"]
