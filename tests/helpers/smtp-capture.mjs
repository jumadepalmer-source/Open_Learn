import net from "node:net";
// Loopback-only transport for delivery tests. Rejects every non-fixture recipient.
export async function smtpCapture() {
  const messages = [],
    sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.setEncoding("utf8");
    socket.write("220 localhost OpenLearn test SMTP\r\n");
    let buffer = "",
      data = false,
      message = [],
      recipient = null;
    socket.on("data", (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data) {
          if (line === ".") {
            messages.push({ to: recipient, mime: message.join("\r\n") });
            data = false;
            message = [];
            socket.write("250 captured locally\r\n");
          } else message.push(line.replace(/^\.\./, "."));
        } else if (/^EHLO|^HELO/i.test(line))
          socket.write("250-localhost\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH PLAIN/i.test(line))
          socket.write("235 authenticated fixture\r\n");
        else if (/^MAIL FROM:/i.test(line))
          socket.write("250 sender accepted\r\n");
        else if (/^RCPT TO:/i.test(line)) {
          recipient = line.match(/<([^>]+)>/)?.[1];
          socket.write(
            /^[^\s@]+@example\.test$/i.test(recipient || "")
              ? "250 fixture accepted\r\n"
              : "550 external recipient refused\r\n",
          );
        } else if (/^DATA$/i.test(line)) {
          data = true;
          socket.write("354 send fixture\r\n");
        } else if (/^QUIT$/i.test(line)) socket.end("221 goodbye\r\n");
        else socket.write("250 okay\r\n");
      }
    });
    socket.on("error", () => {});
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    messages,
    port: server.address().port,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
function quotedPrintable(text) {
  const bytes = [];
  const source = text.replace(/=\r?\n/g, "");
  for (let i = 0; i < source.length; i++) {
    if (
      source[i] === "=" &&
      /^[a-f0-9]{2}$/i.test(source.slice(i + 1, i + 3))
    ) {
      bytes.push(parseInt(source.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(...Buffer.from(source[i]));
  }
  return Buffer.from(bytes).toString("utf8");
}
export function mimePart(mime, type) {
  const boundary = mime.match(/boundary="([^"]+)"/)?.[1];
  if (!boundary) throw new Error("Expected multipart email");
  const part = mime
    .split(`--${boundary}`)
    .find((value) => value.includes(`Content-Type: ${type};`));
  if (!part) throw new Error(`Missing ${type} alternate`);
  const [headers, ...body] = part.split("\r\n\r\n");
  const content = body.join("\r\n\r\n").replace(/\r\n$/, "");
  return /Content-Transfer-Encoding: base64/i.test(headers)
    ? Buffer.from(content.replace(/\s/g, ""), "base64").toString("utf8")
    : /quoted-printable/i.test(headers)
      ? quotedPrintable(content)
      : content;
}
