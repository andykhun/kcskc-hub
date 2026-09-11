import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
    withCredentials: true,
});

// Routes where a 401 is an expected, in-context error (not a "session expired" signal)
const AUTH_FLOW_ROUTES = ["/auth/login", "/auth/verify-login-2fa"];

// Watch every response coming back from the backend
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = error.config?.url || "";
    const isAuthFlowRoute = AUTH_FLOW_ROUTES.some((route) => requestUrl.includes(route));

    // Catch 401 Unauthorized errors (cookie expired or is missing) —
    // but skip this for login/2FA routes, where a 401 just means "wrong credentials/code"
    if (error.response && error.response.status === 401 && !isAuthFlowRoute) {
      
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