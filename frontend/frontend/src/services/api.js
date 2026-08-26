import axios from "axios";

const api = axios.create({
    baseURL: "https://staff-archive-backend.onrender.com",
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