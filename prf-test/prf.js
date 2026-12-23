// Passkey secret (WebAuthn PRF) test. The same page runs on the test website and inside the
// test extension. It asks a passkey for two secrets derived from two fixed inputs and prints a
// short one-way fingerprint of each, so results from different devices and browsers can be
// compared without ever showing the secret itself.
//
// The native test apps use the same two inputs, so a passkey that behaves consistently shows
// the same two fingerprints everywhere.

const text = new TextEncoder();
const INPUT_1 = text.encode("passwalt-prf-test/first");
const INPUT_2 = text.encode("passwalt-prf-test/second");

// The extension build sets PRF_RP_ID to the test domain; on the website it is the page's host.
const rpId = window.PRF_RP_ID || location.hostname;
const inExtension = /^(chrome|moz|safari-web)-extension:$/.test(location.protocol);

const out = document.getElementById("log");
const lines = [];

function log(line) {
  lines.push(line);
  out.textContent = lines.join("\n");
}

function random(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}

/** First six bytes of SHA-256, as hex: enough to compare, useless for recovering the secret. */
async function fingerprint(bytes) {
  if (!bytes) return "none";
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash.slice(0, 6), (b) => b.toString(16).padStart(2, "0")).join("");
}

function attachment() {
  const chosen = document.getElementById("attachment").value;
  return chosen ? { authenticatorAttachment: chosen } : {};
}

async function report(action, credential) {
  const prf = credential.getClientExtensionResults().prf || {};
  const results = prf.results || {};
  log(`${action}: ok`);
  log(`  passkey      ${await fingerprint(credential.rawId)}`);
  log(`  stored in    ${credential.authenticatorAttachment || "not reported"}`);
  if (credential.response.getTransports) {
    log(`  transports   ${credential.response.getTransports().join(", ") || "none reported"}`);
  }
  if (action === "create") log(`  prf enabled  ${prf.enabled === undefined ? "not reported" : prf.enabled}`);
  log(`  secret 1     ${await fingerprint(results.first)}`);
  log(`  secret 2     ${await fingerprint(results.second)}`);
}

async function run(action, request) {
  log("");
  try {
    await report(action, await request());
  } catch (error) {
    log(`${action}: FAILED  ${error.name}: ${error.message}`);
  }
}

function create() {
  const label = `prf-test ${new Date().toISOString().slice(0, 16)}`;
  return run("create", () => navigator.credentials.create({
    publicKey: {
      rp: { id: rpId, name: "Passwalt PRF test" },
      user: { id: random(16), name: label, displayName: label },
      challenge: random(32),
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { residentKey: "required", userVerification: "required", ...attachment() },
      extensions: { prf: { eval: { first: INPUT_1, second: INPUT_2 } } },
    },
  }));
}

function use() {
  return run("use", () => navigator.credentials.get({
    publicKey: {
      rpId,
      challenge: random(32),
      userVerification: "required",
      // No list of passkeys: any passkey for this domain can be picked, including one made on
      // another device and synced here.
      extensions: { prf: { eval: { first: INPUT_1, second: INPUT_2 } } },
    },
  }));
}

async function describe() {
  log(`where        ${inExtension ? "extension" : "website"}  ${location.origin}`);
  log(`domain       ${rpId}`);
  log(`browser      ${navigator.userAgent}`);
  if (!window.PublicKeyCredential) {
    log("passkeys     NOT AVAILABLE in this browser or page");
    return;
  }
  if (PublicKeyCredential.getClientCapabilities) {
    try {
      const can = await PublicKeyCredential.getClientCapabilities();
      log(`browser says prf=${can["extension:prf"]}  platform passkeys=${can.userVerifyingPlatformAuthenticator}  phone scan=${can.hybridTransport}`);
    } catch (error) {
      log(`browser says capabilities unavailable (${error.name})`);
    }
  }
}

document.getElementById("create").addEventListener("click", create);
document.getElementById("use").addEventListener("click", use);
document.getElementById("copy").addEventListener("click", () => navigator.clipboard.writeText(lines.join("\n")));
describe();
