import hashlib
import json
import sqlite3
import subprocess
from contextlib import closing
from pathlib import Path

import app as server
import pytest
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi.testclient import TestClient

SECRET = "the documents are in locker 42"
SEAL = f"""
import {{ seal, vaultId }} from "./src/vault.js";
const vault = await seal(new TextEncoder().encode("{SECRET}"), 5000);
console.log(JSON.stringify({{ vault, id: await vaultId(vault) }}));
"""

client = TestClient(server.app)


@pytest.fixture(scope="module")
def sealed():
    """A vault sealed by the real JavaScript, with the ID it computed."""
    root = Path(__file__).parent.parent
    command = ["node", "--input-type=module", "-e", SEAL]
    return json.loads(subprocess.run(command, cwd=root, capture_output=True, check=True).stdout)


@pytest.fixture(autouse=True)
def database(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "DB_PATH", tmp_path / "vaults.db")
    return tmp_path / "vaults.db"


def solve(vault):
    """Independent of the JavaScript: repeated squaring by Python's pow."""
    b = pow(int(vault["a"], 16), 1 << vault["t"], int(vault["N"], 16))
    mask = hashlib.sha256(b.to_bytes(256, "big")).digest()
    return bytes(x ^ y for x, y in zip(bytes.fromhex(vault["Ck"]), mask))


def test_vault_sealed_in_js_is_stored_and_opened_in_python(sealed):
    created = client.post("/vaults", json=sealed["vault"])
    assert (created.status_code, created.json()) == (201, {"id": sealed["id"]})

    vault = client.get(f"/vaults/{sealed['id']}").json()
    assert vault == sealed["vault"]
    nonce, ciphertext = bytes.fromhex(vault["nonce"]), bytes.fromhex(vault["ciphertext"])
    assert AESGCM(solve(vault)).decrypt(nonce, ciphertext, None).decode() == SECRET


def test_database_holds_only_public_fields(sealed, database):
    client.post("/vaults", json=sealed["vault"])
    client.post("/vaults", json=sealed["vault"])  # a repeat adds no second row
    with closing(sqlite3.connect(database)) as db:
        rows = db.execute("SELECT * FROM vaults").fetchall()
    assert rows == [(sealed["id"], *sealed["vault"].values())]

    raw = database.read_bytes()
    key = solve(sealed["vault"])
    for secret in (SECRET.encode(), SECRET.encode().hex().encode(), key, key.hex().encode()):
        assert secret not in raw


def test_unknown_id_is_404():
    assert client.get(f"/vaults/{'0' * 64}").status_code == 404


@pytest.mark.parametrize(
    "change",
    [
        {"p": "ab"}, {"key": "ab"}, {"t": 0}, {"t": 2**53}, {"t": "5"}, {"t": 1.5}, {"t": True},
        {"N": "0" * 512}, {"N": "f" * 510}, {"a": "A" * 512}, {"Ck": ""}, {"nonce": None},
        {"ciphertext": "a" * 33}, {"ciphertext": "ab" * 15}, {"ciphertext": "ab" * 16 + "\n"},
    ],
)
def test_bad_vaults_are_rejected_and_not_stored(sealed, database, change):
    assert client.post("/vaults", json={**sealed["vault"], **change}).status_code == 422
    assert not database.exists()


def test_size_limits(sealed):
    largest = "a" * server.MAX_CIPHERTEXT_HEX
    for ciphertext, status in [(largest, 201), (largest + "aa", 422), (largest + "a" * 8192, 413)]:
        response = client.post("/vaults", json={**sealed["vault"], "ciphertext": ciphertext})
        assert response.status_code == status
