import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
    withCredentials: true,
});

// Watch every response coming back from the backend
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Catch 401 Unauthorized errors (cookie expired or is missing)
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