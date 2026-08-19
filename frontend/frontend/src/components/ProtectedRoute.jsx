import { Navigate } from "react-router-dom";

export default function ProtectedRoute({ children }) {
  // Check if the user successfully logged in (we saved this in Login.jsx)
  const isAuthenticated = localStorage.getItem("username");

  // If they aren't logged in, bounce them back to the login screen
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // If they are logged in, render the protected component (like the Dashboard)
  return children;
}