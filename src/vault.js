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

// V2 binds the encrypted payload to its provider and mode. Device keys are
// structured-cloned by IndexedDB and never pass through JSON serialization.
function params(provider, mode, iv) {
  return {
    name: "AES-GCM",
    iv,
    additionalData: encoder.encode("MaoGai-QUIZ/v2/" + provider + "/" + mode),
  };
}
export async function protect(provider, payload, mode, password = "") {
  if (!["device", "password", "legacy", "address"].includes(mode))
    throw Error("请选择凭据保存方式");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const record = { version: 2, mode, iv };
  let key;
  if (mode === "password") {
    if (password.length < 10) throw Error("请设置至少 10 个字符的本地密码");
    record.salt = crypto.getRandomValues(new Uint8Array(16));
    key = await derive(password, record.salt);
  } else {
    key = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    record.key = key;
  }
  record.bytes = await crypto.subtle.encrypt(
    params(provider, mode, iv),
    key,
    encoder.encode(JSON.stringify(payload)),
  );
  return record;
}
export async function unprotect(provider, record, password = "") {
  if (record?.version !== 2) throw Error("未找到有效的本地凭据");
  try {
    const key =
      record.mode === "password"
        ? await derive(password, record.salt)
        : record.key;
    const bytes = await crypto.subtle.decrypt(
      params(provider, record.mode, record.iv),
      key,
      record.bytes,
    );
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (record.mode === "legacy") {
      payload.token = await unlock(payload.vault, password);
      delete payload.vault;
    }
    return payload;
  } catch {
    throw Error(
      ["password", "legacy"].includes(record.mode)
        ? "本地密码错误或凭据已损坏"
        : "设备密钥不可用，请重新绑定",
    );
  }
}
