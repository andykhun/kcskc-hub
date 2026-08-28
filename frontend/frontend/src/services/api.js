import axios from "axios";

// In production, VITE_API_BASE_URL is left unset, so baseURL falls back to
// "/api" — requests like api.get("/people") become "/api/people", which
// stays on the same origin (staff-archive-frontend2.vercel.app) and gets
// proxied to the Render backend by the rewrites in vercel.json. Using the
// "/api" prefix (instead of proxying every path at the root) keeps these
// backend rewrites from colliding with frontend page routes that happen to
// share the same names, like "/people" or "/events".
//
// This keeps the auth cookie first-party instead of cross-site, which iOS
// Safari's Intelligent Tracking Prevention otherwise silently blocks.
//
// For local development, there's no proxy running on the Vite dev server, so
// set VITE_API_BASE_URL in your .env file to point straight at the Render
// backend (no "/api" prefix needed there, since the backend's own routes are
// mounted at the root, e.g. /people, /events):
//   VITE_API_BASE_URL=https://staff-archive-backend.onrender.com
const api = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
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