import axios from "axios";

const api = axios.create({
    baseURL: "https://staff-archive-backend.onrender.com",
    withCredentials: true,
});

export default api;