"""استيراد كشف طلاب: python -m scripts.import_students <ملف.xlsx> <الفرقة>"""
import sys

import openpyxl

from app.db import SessionLocal
from app.services.importer import import_students


def main(path: str, year: int):
    ws = openpyxl.load_workbook(path, read_only=True, data_only=True).active
    with SessionLocal() as db:
        res = import_students(db, ws, year)
        db.commit()
    print(f"{path}: جديد={res['new']} محدّث={res['updated']} متخطى={len(res['skipped_codes'])}")
    for code in res["skipped_codes"]:
        print(f"  تخطي كود {code}: رقم قومي غير صالح")


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]))
