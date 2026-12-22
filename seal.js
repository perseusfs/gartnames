/* Oda kayıtlarını şifreler. Kayıt oyuncunun tarayıcısında durur ama okunamaz ve değiştirilemez. */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const MAX_AGE = 6 * 3600_000;
function secret() {
  if (process.env.ROOM_SECRET) return process.env.ROOM_SECRET;
  const file = path.join(__dirname, ".room-secret"); // yerelde: ilk açılışta üretilir
  try { return fs.readFileSync(file, "utf8"); } catch { /* yok, üret */ }
  const s = crypto.randomBytes(32).toString("base64");
  try { fs.writeFileSync(file, s, { mode: 0o600 }); } catch { /* salt okunur disk: bu çalışma için bellekte kalır */ }
  return s;
}
const key = crypto.createHash("sha256").update(secret()).digest();

function seal(data) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify({ at: Date.now(), data })), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
function open(text) {
  try {
    const b = Buffer.from(String(text), "base64"), d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    const { at, data } = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]));
    return Date.now() - at < MAX_AGE && data.v === 1 ? data : null;
  } catch { return null; }
}
module.exports = { seal, open };
