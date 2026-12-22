// The passphrase and the decrypted token never enter the progress file.
const encoder = new TextEncoder();
async function derive(passphrase, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(token, passphrase) {
  if (!token.trim() || passphrase.length < 10)
    throw Error("请填写令牌和至少 10 个字符的本地密码");
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(passphrase, salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(token.trim()),
  );
  return {
    salt: [...salt],
    iv: [...iv],
    bytes: [...new Uint8Array(ciphertext)],
  };
}
export async function unlock(vault, passphrase) {
  const key = await derive(passphrase, new Uint8Array(vault.salt));
  try {
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(vault.iv) },
      key,
      new Uint8Array(vault.bytes),
    );
    return new TextDecoder().decode(bytes);
  } catch {
    throw Error("本地密码错误或凭据已损坏");
  }
}
