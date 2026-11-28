FROM python:3.13-slim
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng tesseract-ocr-osd \
    && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home --uid 10001 ocr
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY veloce_ocr ./veloce_ocr
USER ocr
EXPOSE 8081
HEALTHCHECK CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8081/health')" || exit 1
CMD ["gunicorn", "-w", "2", "-t", "120", "-b", "0.0.0.0:8081", "veloce_ocr.app:create_app()"]
