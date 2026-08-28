import axios from "axios";

// In production, VITE_API_BASE_URL is left unset, so baseURL falls back to
// `undefined` — axios then sends requests to relative paths (e.g. "/people"),
// which resolve against the current page origin (staff-archive-frontend2.vercel.app)
// and get proxied to the Render backend by the rewrites in vercel.json.
// This keeps the auth cookie first-party instead of cross-site, which iOS
// Safari's Intelligent Tracking Prevention otherwise silently blocks.
//
// For local development, there's no proxy running on the Vite dev server, so
// set VITE_API_BASE_URL in a local .env.local file (not committed) to point
// straight at the Render backend, e.g.:
//   VITE_API_BASE_URL=https://staff-archive-backend.onrender.com
const api = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL || undefined,
    // This tells the browser to automatically attach the secure HttpOnly cookie.
    withCredentials: true,
});

// Watch every response coming back from the backend
api.interceptors.response.use(
  (response) => response, // If it succeeds, pass it right through
  (error) => {
    // Catch 401 Unauthorized errors (meaning the cookie expired or is missing)
    if (error.response && error.response.status === 401) {
      
      // Clear the local UI state
      localStorage.removeItem("username");
      localStorage.removeItem("role");
      
      // Redirect the user back to the login screen
      window.location.href = "/login"; 
    }
    return Promise.reject(error);
  }
);

export default api;