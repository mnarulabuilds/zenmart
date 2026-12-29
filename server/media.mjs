import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { check, RequestError } from "./errors.mjs";

export async function imagePath(tx, shop, value, upload = false) {
  check(typeof value === "string", "Select a product image.");
  const prefix = "/v1/shops/" + shop + "/media/";
  if (value.startsWith(prefix)) {
    const id = value.slice(prefix.length);
    check(/^[a-f0-9]{64}$/.test(id) &&
      (await tx.query("SELECT 1 FROM shop_media WHERE shop_id=$1 AND id=$2", [shop, id])).rows.length,
      "Unknown store image.");
    return value;
  }
  if (value.startsWith("https://")) {
    check(value.length <= 1500 && URL.canParse(value) && !new URL(value).username && !new URL(value).password,
      "Invalid HTTPS image address.");
    return value;
  }
  check(upload && /^data:image\/(jpeg|png|webp);base64,/.test(value), "Use HTTPS or upload JPEG, PNG or WebP.");
  const input = Buffer.from(value.slice(value.indexOf(",") + 1), "base64");
  check(input.length <= 3 * 1024 * 1024, "Image exceeds 3 MB.");
  let bytes;
  try {
    const processor = sharp(input, { limitInputPixels: 20000000 });
    const info = await processor.metadata();
    if (!["jpeg", "png", "webp"].includes(info.format) || info.pages > 1) throw new Error();
    bytes = await processor.rotate().resize(960, 960, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 }).toBuffer();
  } catch { throw new RequestError(400, "Invalid or oversized image."); }
  const id = createHash("sha256").update(bytes).digest("hex");
  await tx.query("INSERT INTO shop_media VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [shop, id, bytes]);
  return prefix + id;
}
