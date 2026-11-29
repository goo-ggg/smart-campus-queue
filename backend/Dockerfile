# يُبنى من جذر المشروع (لأنه يحتاج مجلدي backend/ و ai/): انظر docker-compose.yml
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core tesseract-ocr tesseract-ocr-ara \
    poppler-utils libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
# موديلات tessdata_best (الأدق) بدل الافتراضية — مجانية من مستودع Tesseract الرسمي
RUN python -c "import urllib.request,glob,os; d=glob.glob('/usr/share/tesseract-ocr/*/tessdata')[0]; [urllib.request.urlretrieve(f'https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/main/{l}.traineddata', os.path.join(d, l+'.traineddata')) for l in ('ara','eng')]"
COPY ai /ai
RUN pip install --no-cache-dir /ai
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend .
RUN useradd -m scq && mkdir -p uploads ml_models && chown -R scq /app
USER scq
EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
