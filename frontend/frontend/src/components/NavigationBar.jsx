import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { 
  Box, Button, Stack, Container, Divider, IconButton, 
  Drawer, List, ListItem, ListItemButton, ListItemIcon, ListItemText, Typography 
} from "@mui/material";
import MenuIcon from "@mui/icons-material/Menu";
import DashboardIcon from "@mui/icons-material/Dashboard";
import EventIcon from "@mui/icons-material/Event";
import PeopleIcon from "@mui/icons-material/People";
import QrCodeScannerIcon from "@mui/icons-material/QrCodeScanner";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import FolderIcon from "@mui/icons-material/Folder";
import ManageAccountsIcon from "@mui/icons-material/ManageAccounts";
import LogoutIcon from "@mui/icons-material/Logout";
import AssessmentIcon from "@mui/icons-material/Assessment";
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
  const [mobileOpen, setMobileOpen] = useState(false);

  const userRole = localStorage.getItem("role");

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

  const handleDrawerToggle = () => {
    setMobileOpen(!mobileOpen);
  };

  // The Drawer content (used only on mobile)
  const drawer = (
    <Box onClick={handleDrawerToggle} sx={{ textAlign: "left", bgcolor: palette.surface, height: "100%" }}>
      <Box sx={{ p: 2, bgcolor: palette.ink, color: palette.surface }}>
        <Typography variant="h6" sx={{ fontFamily: fontBody, fontWeight: 700 }}>
          Staff Archive
        </Typography>
      </Box>
      <List>
        {navItems.map((item) => {
          const isActive = location.pathname.includes(item.path) || (item.path === '/dashboard' && location.pathname === '/');
          return (
            <ListItem key={item.label} disablePadding>
              <ListItemButton 
                onClick={() => navigate(item.path)}
                sx={{ 
                  bgcolor: isActive ? palette.brassSoft : "transparent",
                  "&:hover": { bgcolor: isActive ? palette.brassSoft : palette.paper }
                }}
              >
                <ListItemIcon sx={{ color: isActive ? palette.ink : palette.inkSoft }}>
                  {item.icon}
                </ListItemIcon>
                <ListItemText 
                  primary={item.label} 
                  primaryTypographyProps={{ fontFamily: fontBody, fontWeight: 600, color: isActive ? palette.ink : palette.inkSoft }} 
                />
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>
      <Divider sx={{ borderColor: palette.rule }} />
      <List>
        <ListItem disablePadding>
          <ListItemButton onClick={handleSignOut} sx={{ "&:hover": { bgcolor: "#FDECEC" } }}>
            <ListItemIcon sx={{ color: "#C62828" }}>
              <LogoutIcon />
            </ListItemIcon>
            <ListItemText 
              primary="Sign Out" 
              primaryTypographyProps={{ fontFamily: fontBody, fontWeight: 600, color: "#C62828" }} 
            />
          </ListItemButton>
        </ListItem>
      </List>
    </Box>
  );

  return (
    <Box sx={{ bgcolor: palette.surface, borderBottom: `1px solid ${palette.rule}` }}>
      
      {/* MOBILE HEADER (Visible only on xs and sm screens) */}
      <Box sx={{ display: { xs: "flex", md: "none" }, alignItems: "center", justifyContent: "space-between", p: 2 }}>
        <Typography variant="h6" sx={{ fontFamily: fontBody, fontWeight: 700, color: palette.ink }}>
          Staff Archive
        </Typography>
        <IconButton color="inherit" aria-label="open drawer" edge="end" onClick={handleDrawerToggle}>
          <MenuIcon sx={{ color: palette.ink }} />
        </IconButton>
      </Box>

      {/* MOBILE DRAWER */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={handleDrawerToggle}
        ModalProps={{ keepMounted: true }} // Better open performance on mobile
        sx={{
          display: { xs: "block", md: "none" },
          "& .MuiDrawer-paper": { boxSizing: "border-box", width: 250 },
        }}
      >
        {drawer}
      </Drawer>

      {/* DESKTOP NAVBAR (Visible only on md screens and up) */}
      <Container maxWidth="lg" sx={{ display: { xs: "none", md: "block" } }}>
        <Stack direction="row" spacing={1} sx={{ py: 1.5, overflowX: "auto" }}>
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
                  py: 1, // Fixed from 5 to 1 (normal padding)
                  "&:hover": { bgcolor: isActive ? palette.brassSoft : palette.paper },
                }}
              >
                {item.label}
              </Button>
            );
          })}
          <Box sx={{ flexGrow: 1 }} /> {/* Pushes Logout to the right on desktop */}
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
              py: 1, 
              "&:hover": { bgcolor: "#FDECEC", color: "#C62828" },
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