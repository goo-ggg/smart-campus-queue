from app.models import Staff, hash_nid
from tests.conftest import PW

NID1 = "30604241600001"  # الطالب 101


def reg(c, **kw):
    return c.post("/auth/student/register", json={"code": "101", "national_id": NID1, "password": PW, "accept_terms": True, **kw})


def login(c, nid=NID1, pw=PW):
    return c.post("/auth/login", json={"national_id": nid, "password": pw})


def test_register_login_me(env):
    assert reg(env.client, email="a@test.eg").status_code == 201
    tok = login(env.client).json()["access_token"]
    me = env.client.get("/auth/me", headers={"Authorization": f"Bearer {tok}"}).json()
    assert me["role"] == "student" and me["code"] == "101" and me["email"] == "a@test.eg"


def test_register_rejections(env):
    c = env.client
    assert reg(c, national_id="30604241699999").status_code == 400
    assert c.post("/auth/student/register", json={"code": "999", "national_id": NID1, "password": PW, "accept_terms": True}).status_code == 400
    assert reg(c, password="123").status_code == 422
    assert reg(c, email="bad").status_code == 422
    assert reg(c).status_code == 201
    assert reg(c).status_code == 409


def test_staff_activate(env):
    with env.S() as db:
        db.add(Staff(full_name="جديد", nid_hash=hash_nid("28004089966237"), nid_last4="6237", department_id=env.dept))
        db.commit()
    c = env.client
    body = {"national_id": "28004089966237", "password": PW}
    assert c.post("/auth/staff/activate", json={**body, "national_id": "29999999999999"}).status_code == 400
    assert c.post("/auth/staff/activate", json=body).status_code == 201
    assert c.post("/auth/staff/activate", json=body).status_code == 409
    tok = login(c, "28004089966237").json()["access_token"]
    me = c.get("/auth/me", headers={"Authorization": f"Bearer {tok}"}).json()
    assert me["role"] == "staff" and me["department"] == "شؤون الطلاب"


def test_lockout(env):
    reg(env.client)
    for _ in range(5):
        assert login(env.client, pw="wrong1234").status_code == 401
    assert login(env.client).status_code == 429


def test_refresh_logout_invalidates(env):
    c = env.client
    tok = reg(c).json()
    assert c.post("/auth/refresh", json={"refresh_token": tok["access_token"]}).status_code == 401
    h = {"Authorization": f"Bearer {tok['access_token']}"}
    assert c.post("/auth/logout", headers=h).status_code == 204
    assert c.get("/auth/me", headers=h).status_code == 401
    assert c.post("/auth/refresh", json={"refresh_token": tok["refresh_token"]}).status_code == 401


def test_password_reset_flow(env, monkeypatch):
    sent = {}
    monkeypatch.setattr("app.routers.auth.send_email", lambda to, s, body: sent.update(to=to, body=body))
    c = env.client
    reg(c, email="r@test.eg")
    assert c.post("/auth/password/forgot", json={"national_id": NID1}).status_code == 202
    assert c.post("/auth/password/forgot", json={"national_id": "30604241699999"}).status_code == 202  # نفس الرد
    token = sent["body"].split("token=")[1].strip()
    assert c.post("/auth/password/reset", json={"token": token, "new_password": "NewPass123"}).status_code == 204
    assert c.post("/auth/password/reset", json={"token": token, "new_password": "NewPass123"}).status_code == 400
    assert login(c, pw="NewPass123").status_code == 200


def test_change_password_and_role_guard(env):
    c = env.client
    h = env.h(student_code="101")
    assert c.post("/auth/password/change", json={"old_password": "x", "new_password": "NewPass123"},
                  headers=h).status_code == 400
    assert c.post("/auth/password/change", json={"old_password": PW, "new_password": "NewPass123"},
                  headers=h).status_code == 204
    # الطالب لا يدخل لوحة الإدارة
    assert c.get("/admin/services", headers=env.h(student_code="102")).status_code == 403
    assert c.get("/admin/services").status_code == 401
