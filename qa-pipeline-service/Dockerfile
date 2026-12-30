FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && mkdir /artifacts && chown 10001 /artifacts
COPY pipeline.py providers.py service.py ./
USER 10001
CMD ["uvicorn", "service:app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
