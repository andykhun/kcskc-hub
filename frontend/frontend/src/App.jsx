import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { CssBaseline } from "@mui/material";

import NavigationBar from "./components/NavigationBar";
import ProtectedRoute from "./components/ProtectedRoute"; 

import Dashboard from "./pages/dashboard";
import Events from "./pages/events";
import People from "./pages/people";
import Attendance from "./pages/attendance";
import PermissionSlips from "./pages/permissionSlips";
import Login from "./pages/Login";
import Users from "./pages/users";
import Reports from './pages/Reports';

function ProtectedLayout() {
  return (
    <ProtectedRoute>
      <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
        <NavigationBar />
        <div style={{ flex: 1, width: "100%" }}>
          <Outlet /> 
        </div>
      </div>
    </ProtectedRoute>
  );
}

function App() {
  return (
    <BrowserRouter>
    <CssBaseline />
      <Routes>
        <Route path="/login" element={<Login />} />

        <Route element={<ProtectedLayout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/events" element={<Events />} />
          <Route path="/people" element={<People />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/permissionSlips" element={<PermissionSlips />} />
          <Route path="/users" element={<Users />} />
          <Route path="/Reports" element={<Reports/>} />
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;