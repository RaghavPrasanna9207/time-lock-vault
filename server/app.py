"""Untrusted vault storage. It only ever sees the public fields of a vault."""

import hashlib
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field

DB_PATH = Path(__file__).with_name("vaults.db")
MAX_CIPHERTEXT_HEX = 2 * (1024 * 1024 + 16)  # 1 MiB payload plus the GCM tag, in hex

app = FastAPI(max_body_size=MAX_CIPHERTEXT_HEX + 4096)


class Vault(BaseModel):
    # Rejecting unknown fields stops a buggy client from storing p, q, or the key.
    model_config = ConfigDict(extra="forbid")

    N: Annotated[str, Field(pattern="^[89a-f][0-9a-f]{511}$")]
    a: Annotated[str, Field(pattern="^[0-9a-f]{512}$")]
    t: Annotated[int, Field(strict=True, ge=1, le=2**53 - 1)]
    Ck: Annotated[str, Field(pattern="^[0-9a-f]{64}$")]
    nonce: Annotated[str, Field(pattern="^[0-9a-f]{24}$")]
    ciphertext: Annotated[
        str, Field(pattern="^([0-9a-f]{2})+$", min_length=32, max_length=MAX_CIPHERTEXT_HEX)
    ]


def connect():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    db.execute(
        "CREATE TABLE IF NOT EXISTS vaults (id TEXT PRIMARY KEY, N TEXT NOT NULL, a TEXT NOT NULL,"
        " t INTEGER NOT NULL, Ck TEXT NOT NULL, nonce TEXT NOT NULL, ciphertext TEXT NOT NULL)"
    )
    return db


def vault_id(vault: Vault) -> str:
    """Must match vaultId in src/vault.js."""
    fields = [vault.N, vault.a, vault.t, vault.Ck, vault.nonce, vault.ciphertext]
    return hashlib.sha256(json.dumps(fields, separators=(",", ":")).encode()).hexdigest()


@app.post("/vaults", status_code=201)
def create_vault(vault: Vault):
    id = vault_id(vault)
    with closing(connect()) as db, db:
        # The ID is a hash of the content, so a repeat is the same vault.
        db.execute(
            "INSERT OR IGNORE INTO vaults VALUES (:id, :N, :a, :t, :Ck, :nonce, :ciphertext)",
            {"id": id, **vault.model_dump()},
        )
    return {"id": id}


@app.get("/vaults/{id}")
def read_vault(id: str) -> Vault:
    with closing(connect()) as db:
        row = db.execute(
            "SELECT N, a, t, Ck, nonce, ciphertext FROM vaults WHERE id = ?", (id,)
        ).fetchone()
    if row is None:
        raise HTTPException(404, "No such vault")
    return Vault(**row)
