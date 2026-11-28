import { requireUser, httpError } from "@backend/lib/auth";
import { api, readFormData, privateJson } from "@backend/lib/api";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
import { callKnowledge } from "@backend/lib/knowledge";
export const POST = api(async (request) => {
  const user = await requireUser();
  const rate = hit(`dictation:${user.id}`, { max: 15, windowMs: 3600000 });
  if (!rate.allowed) return tooManyAttempts(rate.retryAfter);
  const form = await readFormData(request, 6 * 1024 * 1024 + 4096),
    audio = form.get("audio");
  if (
    !audio ||
    typeof audio.arrayBuffer !== "function" ||
    audio.size < 32 ||
    audio.size > 6 * 1024 * 1024
  )
    throw httpError(400, "Record a message of up to 6 MB.");
  const buffer = Buffer.from(await audio.arrayBuffer());
  const mimeType = audio.type.split(";")[0];
  const valid =
    mimeType === "audio/webm"
      ? buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
      : mimeType === "audio/mp4"
        ? buffer.subarray(4, 8).toString() === "ftyp"
        : mimeType === "audio/ogg"
          ? buffer.subarray(0, 4).toString() === "OggS"
          : mimeType === "audio/wav"
            ? buffer.subarray(0, 4).toString() === "RIFF"
            : false;
  if (!valid)
    throw httpError(
      400,
      "This audio format could not be read. Try recording in another browser.",
    );
  try {
    const result = await callKnowledge("/v1/transcribe", buffer, {
      mimeType,
      timeout: 55000,
      signal: request.signal,
    });
    return privateJson({
      transcript: String(result.transcript || "").slice(0, 4000),
    });
  } catch {
    throw httpError(
      503,
      "Your recording could not be transcribed. Please try again.",
    );
  }
});
