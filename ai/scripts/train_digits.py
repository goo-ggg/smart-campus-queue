"""تدريب قارئ الأرقام العربية الهندية (٠-٩) المستخدم في OCR:
  python scripts/train_digits.py [مجلد الخطوط]
لو المجلد فارغ ينزّل 18 خطًا عربيًا مجانيًا من مستودع Google Fonts. الناتج: scq_ai/models/digits.joblib"""
import glob
import os
import sys
import urllib.request

import cv2
import joblib
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from sklearn.svm import SVC

from scq_ai.ocr import MODEL, digit_features

DIG = "٠١٢٣٤٥٦٧٨٩"
FONTS = ["amiri/Amiri-Regular.ttf", "amiri/Amiri-Bold.ttf", "cairo/Cairo%5Bslnt,wght%5D.ttf",
         "notosansarabic/NotoSansArabic%5Bwdth,wght%5D.ttf", "tajawal/Tajawal-Regular.ttf", "tajawal/Tajawal-Bold.ttf",
         "lateef/Lateef-Regular.ttf", "scheherazadenew/ScheherazadeNew-Regular.ttf",
         "ibmplexsansarabic/IBMPlexSansArabic-Regular.ttf", "ibmplexsansarabic/IBMPlexSansArabic-Bold.ttf",
         "reemkufi/ReemKufi%5Bwght%5D.ttf", "elmessiri/ElMessiri%5Bwght%5D.ttf", "harmattan/Harmattan-Regular.ttf",
         "notonaskharabic/NotoNaskhArabic%5Bwght%5D.ttf", "almarai/Almarai-Regular.ttf", "changa/Changa%5Bwght%5D.ttf",
         "markazitext/MarkaziText%5Bwght%5D.ttf", "mada/Mada%5Bwght%5D.ttf"]


def download(folder):
    os.makedirs(folder, exist_ok=True)
    for p in FONTS:
        out = os.path.join(folder, p.split("/")[-1].split("%5B")[0].replace(".ttf", "") + ".ttf")
        if not os.path.exists(out):
            urllib.request.urlretrieve("https://raw.githubusercontent.com/google/fonts/main/ofl/" + p, out)


def samples(font_path, rng, n_aug=12):
    """كل رقم بأحجام مختلفة + تدوير وتمويه وتخانة ودقة منخفضة (تحاكي صور الموبايل)."""
    X, y = [], []
    for size in (30, 44, 60, 76):
        f = ImageFont.truetype(font_path, size)
        imgs = []
        for d in DIG:
            im = Image.new("L", (size * 3, size * 3), 0)
            ImageDraw.Draw(im).text((size, size // 2), d, font=f, fill=255)
            imgs.append(np.array(im))
        hs = [np.ptp(np.where(a > 0)[0]) + 1 for a in imgs]
        ref = float(np.median(hs[1:]))  # «٠» نقطة صغيرة فنستبعدها من الطول المرجعي
        for k, a in enumerate(imgs):
            for _ in range(n_aug):
                M = cv2.getRotationMatrix2D((a.shape[1] / 2, a.shape[0] / 2), rng.uniform(-7, 7), rng.uniform(0.9, 1.1))
                b = cv2.warpAffine(a, M, (a.shape[1], a.shape[0]))
                if rng.random() < 0.5:
                    b = cv2.GaussianBlur(b, (0, 0), rng.uniform(0.3, 1.4))
                op = rng.choice([0, 1, 2])
                if op == 1:
                    b = cv2.dilate(b, np.ones((2, 2), np.uint8))
                elif op == 2:
                    b = cv2.erode(b, np.ones((2, 2), np.uint8))
                if rng.random() < 0.6:
                    hh = max(8, int(b.shape[0] * rng.uniform(0.18, 0.45)))
                    sm = cv2.resize(b, (int(b.shape[1] * hh / b.shape[0]), hh), interpolation=cv2.INTER_AREA)
                    b = cv2.resize(sm, (b.shape[1], b.shape[0]), interpolation=cv2.INTER_CUBIC)
                b = (b > rng.uniform(60, 160)).astype(np.uint8) * 255
                ys, xs = np.where(b > 0)
                if len(xs):
                    X.append(digit_features(b, (np.ptp(ys) + 1) / ref * rng.uniform(0.9, 1.1), (np.ptp(xs) + 1) / ref))
                    y.append(k)
    return X, y


def main(folder="fonts"):
    download(folder)
    rng = np.random.default_rng(0)
    X, y = [], []
    for fp in sorted(glob.glob(os.path.join(folder, "*.ttf"))):
        a, b = samples(fp, rng)
        X += a
        y += b
    clf = SVC(C=10, gamma="scale", probability=True).fit(np.array(X, np.float32), np.array(y))
    joblib.dump(clf, MODEL, compress=3)
    print(f"trained on {len(X)} samples → {MODEL}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "fonts")
