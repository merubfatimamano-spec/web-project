
const API_URL = (
  import.meta.env.VITE_API_URL?.trim() ||
  (import.meta.env.DEV ? "http://localhost:5001" : "")
).replace(/\/$/, "");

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

  let response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers
    });
  } catch {
    throw new Error(
      "Cannot reach the server. Please check the connection."
    );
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
