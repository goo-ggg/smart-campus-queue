import os
import tempfile

_tmp = tempfile.mkdtemp()
os.environ.update(DATABASE_URL="sqlite://", ENABLE_SWEEPER="false", UPLOAD_DIR=f"{_tmp}/uploads",
                  MODEL_DIR=f"{_tmp}/models", RATE_LIMIT_PER_MINUTE="1000", KIOSK_KEY="kiosk-test",
                  SMTP_HOST="")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.db import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import (Counter, Department, RequiredDocument, Role, Service, Staff, Student, User,  # noqa: E402
                        hash_nid)
from app.security import hash_password, make_token  # noqa: E402

PW = "Passw0rd1"


class Env:
    """بيئة اختبار: قسم + خدمتان + شباكان + طلاب وموظفون."""

    def __init__(self, S):
        self.S = S
        with S() as db:
            d = Department(name="شؤون الطلاب")
            d2 = Department(name="الخزينة")
            db.add_all([d, d2])
            db.flush()
            s1 = Service(department_id=d.id, name="إثبات قيد", prefix="A", avg_minutes=5,
                         required_documents=[RequiredDocument(name="صورة البطاقة"),
                                             RequiredDocument(name="صورة شخصية", is_mandatory=False)])
            s2 = Service(department_id=d.id, name="بيان درجات", prefix="B", avg_minutes=8)
            s3 = Service(department_id=d2.id, name="سداد المصروفات", prefix="F", avg_minutes=4)
            db.add_all([s1, s2, s3])
            db.flush()
            db.add_all([Counter(department_id=d.id, name="شباك 1", services=[s1, s2]),
                        Counter(department_id=d.id, name="شباك 2", services=[s2]),
                        Counter(department_id=d2.id, name="شباك الخزينة", services=[s3])])
            for i in range(1, 7):
                nid = f"3060424160{i:04d}"
                st = Student(code=f"10{i}", full_name=f"طالب {i}", academic_year=1,
                             nid_hash=hash_nid(nid), nid_last4=nid[-4:])
                db.add(st)
            db.flush()
            for role, name, dept in [(Role.staff, "موظف أ", d), (Role.staff, "موظف ب", d),
                                     (Role.staff, "موظف خزينة", d2), (Role.supervisor, "مشرف", d),
                                     (Role.admin, "أدمن", d)]:
                sf = Staff(full_name=name, nid_hash=hash_nid(name), nid_last4="0000", department_id=dept.id,
                           role=role, is_activated=True)
                db.add(sf)
                db.flush()
                db.add(User(nid_hash=hash_nid(name), password_hash=hash_password(PW), role=role, staff_id=sf.id))
            db.commit()
            self.dept, self.dept2 = d.id, d2.id
            self.s1, self.s2, self.s3 = s1.id, s2.id, s3.id

    def user(self, *, student_code=None, staff_name=None) -> User:
        with self.S() as db:
            if student_code:
                st = db.query(Student).filter_by(code=student_code).one()
                if not st.user:
                    db.add(User(nid_hash=st.nid_hash, password_hash=hash_password(PW), role=Role.student,
                                student_id=st.id, email=f"s{student_code}@test.eg"))
                    db.commit()
                    db.refresh(st)
                return st.user
            sf = db.query(Staff).filter_by(full_name=staff_name).one()
            return db.query(User).filter_by(staff_id=sf.id).one()

    def h(self, **kw) -> dict:
        return {"Authorization": f"Bearer {make_token(self.user(**kw), 'access')}"}

    def counter(self, name) -> int:
        with self.S() as db:
            return db.query(Counter).filter_by(name=name).one().id


@pytest.fixture()
def env():
    eng = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(eng)
    S = sessionmaker(eng, expire_on_commit=False)

    def override():
        with S() as s:
            yield s
    app.dependency_overrides[get_db] = override
    e = Env(S)
    e.client = TestClient(app)
    yield e
    app.dependency_overrides.clear()
