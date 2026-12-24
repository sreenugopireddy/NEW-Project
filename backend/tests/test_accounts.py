import os
import sys
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.services.seed_service import seed_database
from app.utils.rate_limit import reset_rate_limits
from config import TestConfig


@pytest.fixture
def acct_client(tmp_path):
    reset_rate_limits()

    class AcctTestConfig(TestConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{tmp_path / 'accounts_test.db'}"
        ADMIN_SETUP_TOKEN = "test-one-time-admin-setup-secret"
        DEMO_ACCOUNTS_ENABLED = True

    app = create_app(AcctTestConfig)
    with app.app_context():
        db.create_all()
        seed_database()
        yield app.test_client()
        db.session.remove()
        db.drop_all()


def _login(client, identifier, password, role):
    return client.post(
        "/api/auth/login",
        json={"identifier": identifier, "password": password, "role": role},
    )


def test_demo_and_personal_accounts_coexist_across_all_roles(acct_client):
    # 1. Demo Admin login works
    demo_adm = _login(acct_client, "admin@smartgrid.ai", "Admin@123", "admin")
    assert demo_adm.status_code == 200
    demo_adm_token = demo_adm.get_json()["access_token"]

    # 2. Personal Admin setup: rejected without valid token, succeeds once, rejected on second attempt
    no_tok = acct_client.post(
        "/api/auth/setup-admin",
        json={"full_name": "Bad Admin", "email": "bad@example.com", "password": "Password@123"},
    )
    assert no_tok.status_code == 403

    setup_res = acct_client.post(
        "/api/auth/setup-admin",
        headers={"X-Admin-Setup-Token": "test-one-time-admin-setup-secret"},
        json={"full_name": "Personal Admin", "email": "myadmin@example.com", "password": "MyStrongAdmin@123"},
    )
    assert setup_res.status_code == 201

    second_setup = acct_client.post(
        "/api/auth/setup-admin",
        headers={"X-Admin-Setup-Token": "test-one-time-admin-setup-secret"},
        json={"full_name": "Second Admin", "email": "second@example.com", "password": "MyStrongAdmin@123"},
    )
    assert second_setup.status_code == 409

    # Personal Admin login works with full admin permissions
    pers_adm = _login(acct_client, "myadmin@example.com", "MyStrongAdmin@123", "admin")
    assert pers_adm.status_code == 200
    pers_adm_token = pers_adm.get_json()["access_token"]
    assert acct_client.get("/api/consumers/officers", headers={"Authorization": f"Bearer {pers_adm_token}"}).status_code == 200

    # Demo Admin still works independently
    assert _login(acct_client, "admin@smartgrid.ai", "Admin@123", "admin").status_code == 200

    # 3. Demo Officer login works
    demo_off = _login(acct_client, "officer@smartgrid.ai", "Officer@123", "officer")
    assert demo_off.status_code == 200

    # 4. Personal Officer invited by Personal Admin (no hardcoded password), sets own password via reset token
    off_create = acct_client.post(
        "/api/consumers/officers",
        headers={"Authorization": f"Bearer {pers_adm_token}"},
        json={"full_name": "Personal Officer", "email": "myofficer@example.com", "phone": "9876500011"},
    )
    assert off_create.status_code == 201
    setup_path = off_create.get_json().get("invite_setup_path")
    assert setup_path and "token=" in setup_path
    invite_token = setup_path.split("token=")[1]

    set_pw = acct_client.post(
        "/api/auth/reset-password",
        json={"token": invite_token, "new_password": "OfficerOwnPass@123"},
    )
    assert set_pw.status_code == 200

    pers_off = _login(acct_client, "myofficer@example.com", "OfficerOwnPass@123", "officer")
    assert pers_off.status_code == 200
    pers_off_token = pers_off.get_json()["access_token"]
    # Officer cannot access Admin-only officer creation
    assert acct_client.post(
        "/api/consumers/officers",
        headers={"Authorization": f"Bearer {pers_off_token}"},
        json={"full_name": "X", "email": "x@example.com", "phone": "9876500099"},
    ).status_code == 403

    # 5. Demo Consumer login works
    demo_con = _login(acct_client, "consumer@smartgrid.ai", "Consumer@123", "consumer")
    assert demo_con.status_code == 200
    demo_con_token = demo_con.get_json()["access_token"]

    # 6. Personal Consumer registration & login
    reg = acct_client.post(
        "/api/auth/register",
        json={
            "full_name": "Personal Consumer",
            "email": "myconsumer@example.com",
            "password": "MyConsumer@123",
            "phone": "9876543299",
            "address": "42 Grid Street",
            "meter_number": "MTR-PERS-01",
            "connection_type": "Residential",
            "sanctioned_load": 4.0,
        },
    )
    assert reg.status_code == 201
    pers_con = _login(acct_client, "myconsumer@example.com", "MyConsumer@123", "consumer")
    assert pers_con.status_code == 200
    pers_con_token = pers_con.get_json()["access_token"]

    # 7. Household data isolation: Personal Consumer cannot view Demo Consumer's readings or register meters for them
    m_res = acct_client.post(
        "/api/apspdcl/meters",
        headers={"Authorization": f"Bearer {pers_con_token}"},
        json={"meter_id": "HH-PERS-99"},
    )
    assert m_res.status_code == 201
    demo_meters = acct_client.get("/api/apspdcl/meters", headers={"Authorization": f"Bearer {demo_con_token}"}).get_json()["meters"]
    assert all(m["meter_id"] != "HH-PERS-99" for m in demo_meters)

    # Production mode guard: demo accounts blocked when DEMO_ACCOUNTS_ENABLED is False, personal accounts still work
    acct_client.application.config["DEMO_ACCOUNTS_ENABLED"] = False
    assert _login(acct_client, "admin@smartgrid.ai", "Admin@123", "admin").status_code == 403
    assert _login(acct_client, "myadmin@example.com", "MyStrongAdmin@123", "admin").status_code == 200
    assert acct_client.get("/api/auth/demo-status").get_json()["demo_accounts_enabled"] is False
