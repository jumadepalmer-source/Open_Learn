import { httpError } from "./errors.js";

export async function readBody(request, max = 65536) {
  const size = request.headers.get("content-length");
  if (size && (!/^\d+$/.test(size) || Number(size) > max))
    throw httpError(413, "Request is too large.");
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel();
        throw httpError(413, "Request is too large.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export async function readJson(request, max = 65536) {
  const body = await readBody(request, max);
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw httpError(400, "Invalid JSON request.");
  }
}

export async function readFormData(request, max) {
  const body = await readBody(request, max);
  try {
    return await new Request(request.url, {
      method: "POST",
      headers: { "Content-Type": request.headers.get("content-type") || "" },
      body,
    }).formData();
  } catch {
    throw httpError(
      400,
      "The upload could not be read. Choose your file and try again.",
    );
  }
}
