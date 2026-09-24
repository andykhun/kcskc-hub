import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { CssBaseline } from "@mui/material";
import Settings from './pages/Settings';

import NavigationBar from "./components/NavigationBar";
import ProtectedRoute from "./components/ProtectedRoute"; 

import Dashboard from "./pages/dashboard";
import Events from "./pages/events";
import People from "./pages/people";
import Attendance from "./pages/attendance";
import Login from "./pages/Login";
import Users from "./pages/users";
import Reports from './pages/Reports';
import Account from "./pages/Account";
import { SettingsProvider } from './contexts/SettingsContext';

import { useState, useEffect } from 'react';
import ServerWakeup from './components/ServerWakeup';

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

  const [isServerWaking, setIsServerWaking] = useState(true);

  useEffect(() => {
    if (!navigator.onLine) {
      setIsServerWaking(false);
      return;
    }

    fetch(`${import.meta.env.VITE_API_URL}/health`)
      .then(() => setIsServerWaking(false))
      .catch(() => setIsServerWaking(false));
  }, []);

  if (isServerWaking) return <ServerWakeup />;

  return (
    <SettingsProvider>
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
          <Route path="/users" element={<Users />} />
          <Route path="/reports" element={<Reports/>} />
          <Route path="/account" element={<Account />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
    </SettingsProvider>
  );
}

export default App;