FROM python:3.13-slim
WORKDIR /app
RUN install -d -o 65532 -g 65532 /data
COPY --chmod=644 server.py server_status.py home_assistant.py gaming_profile.py steam_tracker.py ./
USER 65532:65532
EXPOSE 8080
VOLUME ["/data"]
CMD ["python", "-B", "server.py"]
