# خدمة الذكاء الاصطناعي (Python) — يستدعيها الباك إند C# على http://ai:8001
FROM python:3.12-slim
WORKDIR /ai
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 SCQ_MODEL_DIR=/ai/ml_models
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-ara poppler-utils \
    libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
# موديلات tessdata_best (الأدق) — مجانية من مستودع Tesseract الرسمي
RUN python -c "import urllib.request,glob,os; d=glob.glob('/usr/share/tesseract-ocr/*/tessdata')[0]; [urllib.request.urlretrieve(f'https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/main/{l}.traineddata', os.path.join(d, l+'.traineddata')) for l in ('ara','eng')]"
COPY pyproject.toml README.md ./
COPY scq_ai ./scq_ai
RUN pip install --no-cache-dir ".[service]"
COPY service ./service
RUN useradd -m ai && mkdir -p ml_models && chown -R ai /ai
USER ai
EXPOSE 8001
CMD ["uvicorn", "service.main:app", "--host", "0.0.0.0", "--port", "8001"]
