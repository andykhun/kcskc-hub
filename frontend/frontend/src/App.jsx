import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";

import NavigationBar from "./components/NavigationBar";
import ProtectedRoute from "./components/ProtectedRoute"; // Make sure this path is correct!

import Dashboard from "./pages/dashboard";
import Events from "./pages/events";
import People from "./pages/people";
import Attendance from "./pages/attendance";
import PermissionSlips from "./pages/permissionSlips";
import Login from "./pages/Login";
import Users from "./pages/users";
import Documents from "./pages/Documents";
import Reports from './pages/Reports';

// 1. Create a Layout that includes the NavigationBar and the ProtectedRoute logic
function ProtectedLayout() {
  return (
    <ProtectedRoute>
      {/* FIX: Added flexDirection: "column" so the page content goes under the navbar */}
      <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
        <NavigationBar />
        <div style={{ flex: 1, width: "100%" }}>
          {/* Outlet tells React Router where to render the nested routes (Dashboard, Events, etc.) */}
          <Outlet /> 
        </div>
      </div>
    </ProtectedRoute>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* PUBLIC ROUTE: The Login page gets its own full screen, NO Navigation Bar */}
        <Route path="/login" element={<Login />} />

        {/* PROTECTED ROUTES: Everything inside here goes through the ProtectedLayout */}
        <Route element={<ProtectedLayout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/events" element={<Events />} />
          <Route path="/people" element={<People />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/permissionSlips" element={<PermissionSlips />} />
          <Route path="/users" element={<Users />} />
          <Route path="/documents" element={<Documents />} />
          <Route path="/Reports" element={<Reports/>} />
        </Route>

        {/* FALLBACK: Any random URL typed by a user will redirect to Login */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;