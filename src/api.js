import { checkVault, vaultId } from "./vault.js";

async function request(path, options) {
  const response = await fetch(path, options).catch(() => null);
  if (!response || response.status >= 500) {
    throw new Error("The storage server isn't responding. Start it, then try again.");
  }
  return response;
}

/** Stores a vault and returns its ID, computed here so the server can't substitute another. */
export async function storeVault(vault) {
  const response = await request("/vaults", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(vault),
  });
  if (!response.ok) throw new Error(`The storage server refused the vault (${response.status}).`);
  return vaultId(vault);
}

/** Fetches a vault, and rejects it unless its contents hash to the requested ID. */
export async function fetchVault(id) {
  const response = await request(`/vaults/${id}`);
  if (response.status === 404) throw new Error("No vault has this ID. Check that the link is complete.");
  if (!response.ok) throw new Error(`The storage server refused the request (${response.status}).`);
  const vault = await response.json();
  if ((await vaultId(vault)) !== id) {
    throw new Error("The server returned an altered vault, so it was not opened.");
  }
  checkVault(vault);
  return vault;
}
