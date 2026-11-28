import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import http from "node:http";
import https from "node:https";
// Pin the validated DNS result to the connection. Redirects are validated afresh.
export function publicAddress(address) {
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0)) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (isIP(address) === 6) {
    const value = address.toLowerCase();
    return value.startsWith("2") || value.startsWith("3");
  }
  return false;
}
export async function readPublicDocument(value, redirects = 0) {
  const url = new URL(value);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && !["80", "443"].includes(url.port))
  )
    throw new Error("Only public document URLs are supported.");
  const addresses = await lookup(url.hostname, { all: true });
  if (
    !addresses.length ||
    addresses.some((item) => !publicAddress(item.address))
  )
    throw new Error("Private network URLs cannot be read.");
  const chosen = addresses[0];
  const response = await new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method: "GET",
        headers: {
          "User-Agent": "OpenLearnDocumentIndexer/1.0",
          Accept:
            "text/html,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        },
        lookup: (_host, options, callback) =>
          options.all
            ? callback(null, [chosen])
            : callback(null, chosen.address, chosen.family),
        timeout: 20000,
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
          res.resume();
          resolve({ redirect: res.headers.location });
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error("The linked document is unavailable."));
          return;
        }
        const chunks = [];
        let size = 0;
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > 20 * 1024 * 1024) {
            request.destroy(new Error("The linked document is too large."));
            return;
          }
          chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () =>
          resolve({
            buffer: Buffer.concat(chunks),
            mimeType: (res.headers["content-type"] || "").split(";")[0].trim(),
          }),
        );
      },
    );
    request.on("timeout", () =>
      request.destroy(new Error("The linked page took too long.")),
    );
    request.on("error", reject);
    request.end();
  });
  if (response.redirect) {
    if (redirects >= 3) throw new Error("Too many document redirects.");
    return readPublicDocument(
      new URL(response.redirect, url).href,
      redirects + 1,
    );
  }
  return response;
}
