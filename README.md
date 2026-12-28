# Time-Lock Vault

Seal a message or file so that opening it takes a set amount of sequential computation. The lock is a Rivest-Shamir-Wagner time-lock puzzle over AES-256-GCM. All cryptography runs in the browser, and the server stores only public values. A vault can also be opened early with Shamir shares.

## Setup

You need Node.js 24 and Python 3.12 or newer. The commands are for PowerShell.

```powershell
npm install
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

## Run

Start the server and the web app in two terminals, then open http://localhost:5173.

```powershell
.venv\Scripts\python -m uvicorn app:app --app-dir server
```

```powershell
npm run dev
```

Use `localhost`, because browsers disable WebCrypto on plain `http` addresses such as `http://192.168.0.10:5173`.

## Test

```powershell
npm test
.venv\Scripts\python -m pytest server
```

## Demo

Everything runs on one laptop without internet access.

Before you start, plug the laptop in and close other programs, since its speed affects the timings. Delete `server\vaults.db` if it exists. Start both servers and open the web app.

1. **Seal a vault.** Reload the page and wait for the measured speed to appear. Type a message, keep 20 seconds, and select "Seal vault".
2. **Show what the server has.** Run this in a third terminal. It prints the start of the vault's ID, the number of squarings, the masked key, and the ciphertext.

   ```powershell
   .venv\Scripts\python -m sqlite3 server/vaults.db "SELECT substr(id,1,12), t, substr(Ck,1,24), substr(ciphertext,1,24) FROM vaults"
   ```

3. **Solve it.** Select "Open this vault", then "Start opening". The message appears after about 20 seconds.
4. **Try more workers.** Open "Breach test" and run it for about 35 seconds. The vault line stays flat while the separate puzzles speed up.
5. **Tamper with a vault.** Seal another message and copy its link. Then act as a dishonest server and cut every lock to 5 squarings:

   ```powershell
   .venv\Scripts\python -m sqlite3 server/vaults.db "UPDATE vaults SET t = 5"
   ```

   Open the link. The app reports an altered vault and refuses to open it.
6. **Use the emergency override.** Seal a message with 3600 seconds and "Let trusted people open it early" selected. Copy three of the five shares, open the vault, and paste them under "Open early with shares". It opens at once.
