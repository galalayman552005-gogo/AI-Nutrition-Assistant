export function json(response, statusCode, payload, headers = {}) {
  const body = JSON.stringify(payload);
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    ...headers,
  });
  response.end(body);
}

export function notFound(response, message = "Resource not found", headers = {}) {
  return json(response, 404, {
    success: false,
    error: {
      code: "NOT_FOUND",
      message,
    },
  }, headers);
}

export function badRequest(response, message, details = [], headers = {}) {
  return json(response, 400, {
    success: false,
    error: {
      code: "BAD_REQUEST",
      message,
      details,
    },
  }, headers);
}

export async function readJsonBody(request, { maxBytes = 1024 * 1024 } = {}) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of request) {
    totalBytes += chunk.length;

    if (totalBytes > maxBytes) {
      throw new Error("Request body exceeds the configured size limit");
    }

    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  const rawBody = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(rawBody);
  } catch {
    throw new Error("Request body must contain valid JSON");
  }
}
