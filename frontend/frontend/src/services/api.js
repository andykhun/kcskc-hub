import axios from "axios";

const api = axios.create({
    baseURL: "https://staff-archive-backend.onrender.com",
    withCredentials: true,
});

// Automatically attach the token to every request header if it exists
api.interceptors.request.use((config) => {
    const token = localStorage.getItem("token");
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

export default api;