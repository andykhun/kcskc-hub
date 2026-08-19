import { useNavigate, useLocation } from "react-router-dom";
import { Box, Button, Stack, Container, Divider } from "@mui/material";
import DashboardIcon from "@mui/icons-material/Dashboard";
import EventIcon from "@mui/icons-material/Event";
import PeopleIcon from "@mui/icons-material/People";
import QrCodeScannerIcon from "@mui/icons-material/QrCodeScanner";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import FolderIcon from "@mui/icons-material/Folder";
import ManageAccountsIcon from "@mui/icons-material/ManageAccounts";
import LogoutIcon from "@mui/icons-material/Logout";
import AssessmentIcon from "@mui/icons-material/Assessment"; // 1. Imported Reports Icon
import api from "../services/api";

const palette = {
  ink: "#1E2430",
  inkSoft: "#4A5164",
  paper: "#F6F4EF",
  surface: "#FFFFFF",
  brass: "#B8843D",
  brassSoft: "#EFE2CC",
  sage: "#5C7C5C",
  rule: "#E3DFD5",
};

const fontBody = "'Inter', system-ui, sans-serif";

function NavigationBar() {
  const navigate = useNavigate();
  const location = useLocation();

  const userRole = localStorage.getItem("role");

  // 2. Added Reports to the navigation list
  const navItems = [
    { label: "Dashboard", path: "/dashboard", icon: <DashboardIcon /> },
    { label: "Events", path: "/events", icon: <CalendarMonthIcon /> },
    { label: "People", path: "/people", icon: <PeopleIcon /> },
    { label: "Attendance", path: "/attendance", icon: <QrCodeScannerIcon /> },
    { label: "Documents", path: "/documents", icon: <FolderIcon /> },
    { label: "Reports", path: "/reports", icon: <AssessmentIcon /> },
  ];

  if (userRole === "admin") {
    navItems.push({ label: "Staff", path: "/users", icon: <ManageAccountsIcon /> });
  }

  async function handleSignOut() {
    try {
      await api.post("/auth/logout");
    } catch (error) {
      console.error("Logout failed on backend", error);
    }
    
    localStorage.removeItem("username");
    localStorage.removeItem("role");
    
    navigate("/login");
  }

  return (
    <Box sx={{ bgcolor: palette.surface, borderBottom: `1px solid ${palette.rule}` }}>
      <Container maxWidth="md">
        <Stack
          direction="column"
          spacing={1}
          sx={{
            py: 1.5,
            overflowX: "auto", 
            "&::-webkit-scrollbar": { display: "none" } 
          }}
        >
          {navItems.map((item) => {
            const isActive = location.pathname.includes(item.path) || (item.path === '/dashboard' && location.pathname === '/');

            return (
              <Button
                key={item.label}
                startIcon={item.icon}
                onClick={() => navigate(item.path)}
                sx={{
                  color: isActive ? palette.ink : palette.inkSoft,
                  bgcolor: isActive ? palette.brassSoft : "transparent",
                  fontFamily: fontBody,
                  fontWeight: 600,
                  textTransform: "none",
                  borderRadius: 2,
                  px: 2,
                  py: 5,
                  "&:hover": {
                    bgcolor: isActive ? palette.brassSoft : palette.paper,
                  },
                }}
              >
                {item.label}
              </Button>
            );
          })}

          <Divider sx={{ my: 1, borderColor: palette.rule }} />
          <Button
            startIcon={<LogoutIcon />}
            onClick={handleSignOut}
            sx={{
              color: palette.inkSoft, 
              fontFamily: fontBody,
              fontWeight: 600,
              textTransform: "none",
              borderRadius: 2,
              px: 2,
              py: 5, 
              "&:hover": {
                bgcolor: "#FDECEC", 
                color: "#C62828",   
              },
            }}
          >
            Sign Out
          </Button>

        </Stack>
      </Container>
    </Box>
  );
}

export default NavigationBar;