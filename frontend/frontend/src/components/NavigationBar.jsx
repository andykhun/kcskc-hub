import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { 
  Box, Button, Stack, Container, Divider, IconButton, 
  Drawer, List, ListItem, ListItemButton, ListItemIcon, ListItemText, Typography, AppBar, Toolbar 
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

  // The customized two-tone branding logo
  const BrandLogo = () => (
    <Typography variant="h6" sx={{ fontFamily: fontBody, fontWeight: 800, color: palette.ink, letterSpacing: "-0.5px" }}>
      Staff<Box component="span" sx={{ color: palette.brass }}>Archive</Box>
    </Typography>
  );

  // The Drawer content (used only on mobile)
  const drawer = (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", bgcolor: palette.surface }}>
      
      {/* Elevated Header inside Drawer */}
      <Box sx={{ p: 3, bgcolor: palette.paper, borderBottom: `1px solid ${palette.rule}` }}>
        <BrandLogo />
      </Box>
      
      <List sx={{ flexGrow: 1, px: 2, pt: 2 }}>
        {navItems.map((item) => {
          const isActive = location.pathname.includes(item.path) || (item.path === '/dashboard' && location.pathname === '/');
          return (
            <ListItem key={item.label} disablePadding sx={{ mb: 1 }}>
              <ListItemButton 
                onClick={() => {
                  navigate(item.path);
                  setMobileOpen(false); // Close drawer after clicking
                }}
                sx={{ 
                  borderRadius: 3, // Pill-shaped buttons
                  bgcolor: isActive ? palette.brassSoft : "transparent",
                  "&:hover": { bgcolor: isActive ? palette.brassSoft : palette.paper }
                }}
              >
                <ListItemIcon sx={{ color: isActive ? palette.brass : palette.inkSoft, minWidth: 40 }}>
                  {item.icon}
                </ListItemIcon>
                <ListItemText 
                  primary={item.label} 
                  primaryTypographyProps={{ 
                    fontFamily: fontBody, 
                    fontWeight: isActive ? 700 : 600, 
                    color: isActive ? palette.ink : palette.inkSoft 
                  }} 
                />
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>
      
      <Divider sx={{ borderColor: palette.rule, mx: 2 }} />
      
      <List sx={{ px: 2, pb: 3, pt: 1 }}>
        <ListItem disablePadding>
          <ListItemButton onClick={handleSignOut} sx={{ borderRadius: 3, "&:hover": { bgcolor: "#FDECEC" } }}>
            <ListItemIcon sx={{ color: "#C62828", minWidth: 40 }}>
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
    <>
      {/* MOBILE HEADER - Sticky to the top */}
      <AppBar 
        position="sticky" 
        elevation={0}
        sx={{ 
          display: { xs: "block", md: "none" }, 
          bgcolor: palette.surface, 
          borderBottom: `1px solid ${palette.rule}` 
        }}
      >
        <Toolbar sx={{ justifyContent: "space-between", px: 2 }}>
          <BrandLogo />
          <IconButton color="inherit" aria-label="open drawer" edge="end" onClick={handleDrawerToggle}>
            <MenuIcon sx={{ color: palette.ink }} />
          </IconButton>
        </Toolbar>
      </AppBar>

      {/* MOBILE DRAWER - Slides from the right */}
      <Drawer
        anchor="right"
        variant="temporary"
        open={mobileOpen}
        onClose={handleDrawerToggle}
        ModalProps={{ keepMounted: true }} 
        sx={{
          display: { xs: "block", md: "none" },
          "& .MuiDrawer-paper": { boxSizing: "border-box", width: 280, borderLeft: `1px solid ${palette.rule}` },
        }}
      >
        {drawer}
      </Drawer>

      {/* DESKTOP NAVBAR */}
      <Box sx={{ display: { xs: "none", md: "block" }, bgcolor: palette.surface, borderBottom: `1px solid ${palette.rule}` }}>
        <Container maxWidth="lg">
          <Stack direction="row" spacing={1} alignItems="center" sx={{ py: 1.5, overflowX: "auto" }}>
            
            <Box sx={{ mr: 4 }}>
              <BrandLogo />
            </Box>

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
                    fontWeight: isActive ? 700 : 600,
                    textTransform: "none",
                    borderRadius: 5, // Pill shape for desktop too
                    px: 2,
                    py: 1, 
                    "&:hover": { bgcolor: isActive ? palette.brassSoft : palette.paper },
                  }}
                >
                  {item.label}
                </Button>
              );
            })}
            
            <Box sx={{ flexGrow: 1 }} />
            
            <Button
              startIcon={<LogoutIcon />}
              onClick={handleSignOut}
              sx={{
                color: palette.inkSoft, 
                fontFamily: fontBody,
                fontWeight: 600,
                textTransform: "none",
                borderRadius: 5,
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
    </>
  );
}

export default NavigationBar;