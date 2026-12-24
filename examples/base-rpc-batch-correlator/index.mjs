function keyForId(id) {
  if (typeof id === "string") return `string:${id}`;
  if (typeof id === "number" && Number.isSafeInteger(id)) return `number:${id}`;
  throw new TypeError("JSON-RPC batch ids must be strings or safe integers");
}

export function correlateRpcBatch(requests, responses) {
  if (!Array.isArray(requests) || requests.length === 0) {
    throw new TypeError("requests must be a non-empty array");
  }
  if (!Array.isArray(responses)) {
    throw new TypeError("responses must be an array");
  }

  const requestIds = new Map();
  for (const request of requests) {
    if (!request || typeof request !== "object" || Array.isArray(request)) {
      throw new TypeError("each request must be an object");
    }
    const key = keyForId(request.id);
    if (requestIds.has(key)) {
      throw new Error(`duplicate JSON-RPC request id: ${String(request.id)}`);
    }
    requestIds.set(key, request.id);
  }

  const responseById = new Map();
  for (const response of responses) {
    if (!response || typeof response !== "object" || Array.isArray(response)) {
      throw new TypeError("each response must be an object");
    }
    const key = keyForId(response.id);
    if (!requestIds.has(key)) {
      throw new Error(`unexpected JSON-RPC response id: ${String(response.id)}`);
    }
    if (responseById.has(key)) {
      throw new Error(`duplicate JSON-RPC response id: ${String(response.id)}`);
    }

    const hasResult = Object.hasOwn(response, "result");
    const hasError = Object.hasOwn(response, "error");
    if (hasResult === hasError) {
      throw new TypeError("each response must contain exactly one of result or error");
    }
    if (hasError && (!response.error || typeof response.error !== "object" || !Number.isInteger(response.error.code) || typeof response.error.message !== "string")) {
      throw new TypeError("JSON-RPC error must contain an integer code and message");
    }
    responseById.set(key, response);
  }

  const missing = [];
  for (const [key, id] of requestIds) {
    if (!responseById.has(key)) missing.push(String(id));
  }
  if (missing.length > 0) {
    throw new Error(`missing JSON-RPC batch responses for ids: ${missing.join(", ")}`);
  }

  return requests.map((request) => responseById.get(keyForId(request.id)));
}
