import concurrent.futures
import hashlib
import secrets

import pytest
import requests
from conftest import api

pytestmark = pytest.mark.multiservice
FRONTEND = "http://frontend"
COOKIE = "travelapp_site_access"
PREFIX = "travelapp:v1:site:"


@pytest.fixture
def invitation(cache):
    code = secrets.token_hex(32)
    invite_id = hashlib.sha256(code.encode()).hexdigest()
    cache.set(PREFIX + "invite:" + invite_id, "1", ex=60)
    return code, invite_id


def accept(code, session=None):
    client = session or requests
    return client.post(FRONTEND + "/api/users/site-access/accept", json={"code": code}, timeout=10)


@pytest.mark.parametrize("path", ["/", "/index.html", "/assets/unknown.js", "/api/trips/trips", "/api/users/auth/register"])
def test_uninvited_browser_cannot_read_the_site_or_api(path):
    response = requests.get(FRONTEND + path, timeout=10)
    assert response.status_code == 403
    assert response.headers["X-TravelApp-Site-Access"] == "required"
    assert "no-store" in response.headers["Cache-Control"]


def test_invitation_landing_and_health_are_public_but_internal_check_is_not():
    response = requests.get(FRONTEND + "/invite", timeout=10)
    assert response.status_code == 200 and "Принять приглашение" in response.text
    assert response.headers["Referrer-Policy"] == "no-referrer"
    assert requests.get(FRONTEND + "/health", timeout=10).status_code == 200
    assert requests.get(FRONTEND + "/_site-access-check", timeout=10).status_code == 404


def test_single_use_invitation_grants_browser_access_but_not_account_authentication(invitation, cache):
    code, invite_id = invitation
    with requests.Session() as client:
        response = accept(code, client)
        assert response.status_code == 204
        assert "HttpOnly" in response.headers["Set-Cookie"] and "SameSite=Lax" in response.headers["Set-Cookie"]
        cookie = client.cookies.get(COOKIE)
        assert cookie and cookie != code
        assert not cache.exists(PREFIX + "invite:" + invite_id)
        assert cache.get(PREFIX + "session:" + hashlib.sha256(cookie.encode()).hexdigest()) == invite_id
        assert client.get(FRONTEND + "/", timeout=10).status_code == 200
        assert client.get(FRONTEND + "/api/trips/trips", timeout=10).status_code == 401
    assert accept(code).status_code == 403


def test_concurrent_redemption_has_exactly_one_winner(invitation):
    code, _ = invitation
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: accept(code).status_code, range(2)))
    assert sorted(results) == [204, 403]


def test_expired_invitation_and_forged_cookie_do_not_admit_browser(invitation, cache):
    code, invite_id = invitation
    cache.delete(PREFIX + "invite:" + invite_id)
    assert accept(code).status_code == 403
    response = requests.get(FRONTEND + "/", cookies={COOKIE: "a" * 64}, timeout=10)
    assert response.status_code == 403


def test_expired_browser_cookie_requires_a_new_invitation(invitation, cache):
    code, _ = invitation
    with requests.Session() as client:
        assert accept(code, client).status_code == 204
        cookie = client.cookies.get(COOKIE)
        cache.delete(PREFIX + "session:" + hashlib.sha256(cookie.encode()).hexdigest())
        assert client.get(FRONTEND + "/", timeout=10).status_code == 403


def test_failed_redis_write_does_not_consume_invite_or_admit_guest(invitation, cache):
    code, invite_id = invitation
    cache.config_set("min-replicas-to-write", 1)
    try:
        response = accept(code)
        assert response.status_code == 503 and "Set-Cookie" not in response.headers
        assert cache.exists(PREFIX + "invite:" + invite_id)
        assert requests.get(FRONTEND + "/", timeout=10).status_code == 403
    finally:
        cache.config_set("min-replicas-to-write", 0)
    assert accept(code).status_code == 204


def test_revoking_invitation_revokes_its_existing_browser_session(invitation, cache):
    code, invite_id = invitation
    with requests.Session() as client:
        assert accept(code, client).status_code == 204
        assert client.get(FRONTEND + "/", timeout=10).status_code == 200
        cache.delete(PREFIX + "invite:" + invite_id, PREFIX + "grant:" + invite_id)
        assert client.get(FRONTEND + "/", timeout=10).status_code == 403


def test_admitted_browser_keeps_another_invitation_unused(invitation, cache):
    first, _ = invitation
    other = secrets.token_hex(32)
    invite_id = hashlib.sha256(other.encode()).hexdigest()
    cache.set(PREFIX + "invite:" + invite_id, "1", ex=60)
    with requests.Session() as client:
        assert accept(first, client).status_code == 204
        assert accept(other, client).status_code == 204
        assert cache.exists(PREFIX + "invite:" + invite_id)
    assert accept(other).status_code == 204


def test_gate_does_not_replace_account_login_or_trip_permissions(invitation, account, journey):
    code, _ = invitation
    outsider = journey["outsider"]
    with requests.Session() as client:
        assert accept(code, client).status_code == 204
        response = client.post(FRONTEND + "/api/users/auth/login", timeout=10,
                               json={"username": outsider["username"], "password": "Compass!Trip42"})
        assert response.status_code == 200
        response = client.get(FRONTEND + f"/api/trips/trips/{journey['trip']['id']}", timeout=10,
                              headers={"Authorization": "Bearer " + response.json()["accessToken"]})
        assert response.status_code == 403


def test_expired_jwt_does_not_break_gate_or_block_account_login(invitation):
    code, _ = invitation
    with requests.Session() as client:
        assert accept(code, client).status_code == 204
        response = client.post(FRONTEND + "/api/users/auth/login", timeout=10,
                               headers={"Authorization": "Bearer invalid"}, json={})
        # The account filter may reject this JWT, but the access gate must pass it through.
        assert response.status_code == 401 and response.headers.get("X-TravelApp-Site-Access") is None
