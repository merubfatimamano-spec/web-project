
const API_URL = (
  import.meta.env.VITE_API_URL?.trim() ||
  (import.meta.env.DEV ? "http://localhost:5001" : "")
).replace(/\/$/, "");

function makeIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `k-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function api(path, options = {}) {
  if (!API_URL) {
    throw new Error(
      "The frontend is missing its VITE_API_URL deployment setting."
    );
  }

  const token = localStorage.getItem("token");

  const headers = {
    ...(options.headers || {})
  };

  // FormData ke liye Content-Type browser khud set karega.
  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  // Every change request carries one Idempotency-Key. If the response is lost
  // the same key is sent again, so the server records a single outcome.
  const method = (options.method || "GET").toUpperCase();
  const isMutation = method !== "GET" && method !== "HEAD";
  if (isMutation && !path.startsWith("/api/auth")) {
    headers["Idempotency-Key"] =
      options.idempotencyKey || makeIdempotencyKey();
  }
  const { idempotencyKey, ...fetchOptions } = options;
  const attempts = isMutation ? 3 : 1;

  let response;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      response = await fetch(`${API_URL}${path}`, {
        ...fetchOptions,
        headers
      });
      break;
    } catch {
      if (attempt === attempts) {
        throw new Error(
          "Cannot reach the server. Please check the connection."
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
  }

  let data = {};

  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");

      window.dispatchEvent(new CustomEvent("auth:expired"));
    }

    const error = new Error(data.message || "Request failed.");
    if (Array.isArray(data.conflicts)) error.conflicts = data.conflicts;
    throw error;
  }

  return data;
}
