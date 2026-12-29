# scq_ai: AI for Smart Campus Queue

A standalone Python package that knows nothing about the database. Each function takes plain data and returns a result.
The C# backend calls it over HTTP through a small service, `service/main.py` (port 8001). The C# side is `backend/src/Scq.Api/Services/AiClient.cs`. If the service is down, the backend falls back to simple rules.

| File | Component | Input → output |
|---|---|---|
| `wait_model.py` | AI-1 Wait-time prediction | service, average duration, people ahead, counters, time → minutes |
| `forecast.py` | AI-2 Congestion forecast | past booking times and service durations → hourly load and number of counters |
| `assistant.py` | AI-3 Student assistant | question and service catalog → answer in Arabic |
| `doc_quality.py` | AI-4 Image quality | image → resolution, brightness, sharpness |
| `sentiment.py` | AI-5 Sentiment analysis | comment and stars → positive/neutral/negative and topics |
| `ocr.py` | AI-6 Document reading | image or PDF → document type, national ID match, transaction number and amount |
| `synthetic.py` | Training data | queue simulation with no personal data |
| `text.py` | Utilities | Arabic text normalization |
| `models/digits.joblib` | Model | reads Arabic-Indic digits (٠-٩) |

## Install and test

```bash
cd ai
pip install -e ".[test]"
sudo apt install tesseract-ocr tesseract-ocr-ara poppler-utils   # needed to read documents
pytest -q
```

## Run the service

```bash
pip install -e ".[service]"
uvicorn service.main:app --port 8001        # http://localhost:8001/docs
```

| Endpoint | Component |
|---|---|
| `POST /wait/predict`, `POST /wait/train` | AI-1 |
| `POST /forecast` | AI-2 |
| `POST /assistant` | AI-3 |
| `POST /documents/analyze` | AI-4 and AI-6 (returns candidate numbers, which C# compares with the stored fingerprint and then discards) |
| `POST /sentiment` | AI-5 |

## Scripts

```bash
python scripts/gen_synthetic_tickets.py 120 data/synthetic_tickets.csv
python scripts/train_wait_model.py data/synthetic_tickets.csv
python scripts/train_digits.py fonts/        # retrains the digit reader
```

## Example

```python
from scq_ai import sentiment, ocr
sentiment.analyze("الخدمة سريعة ومنظمة", stars=5)   # "The service is fast and organized"
ocr.analyze(open("id.jpg", "rb").read(), "image/jpeg", "national_id", is_owner=lambda nid: nid == "...")
```
