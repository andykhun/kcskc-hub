import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import axios from "axios";
import LogoutIcon from "@mui/icons-material/Logout";

import {
  Box,
  Grid,
  Card,
  CardContent,
  Typography,
  Button,
  Stack,
  Divider,
  Avatar,
} from "@mui/material";

import logo from "../assets/logo.png";
import GroupsIcon from "@mui/icons-material/Groups";
import EventIcon from "@mui/icons-material/Event";
import HistoryIcon from "@mui/icons-material/History";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import QrCodeScannerIcon from "@mui/icons-material/QrCodeScanner";
import FolderIcon from "@mui/icons-material/Folder";

import {
  getUpcomingEvents,
  getAttendanceToday,
  getRecentActivity,
} from "../services/dashboardService";

// ---------------------------------------------------------------------------
// Design tokens
// "Archive ledger": deep ink + warm paper, brass rule accents, serif headers,
// monospace for anything that reads as a record (numbers, dates, times).
//
// Add these once to your index.html <head> (or import via @fontsource):
// <link rel="preconnect" href="https://fonts.googleapis.com">
// <link href="https://fonts.googleapis.com/css2?family=Source+Serif+4:wght@600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@500;600&display=swap" rel="stylesheet">
// ---------------------------------------------------------------------------
const palette = {
  ink: "#1E2430",       // primary text, header band
  inkSoft: "#4A5164",   // secondary text
  paper: "#F6F4EF",     // page background
  surface: "#FFFFFF",   // card background
  brass: "#B8843D",     // primary accent
  brassSoft: "#EFE2CC", // accent tint
  sage: "#5C7C5C",      // secondary accent
  rule: "#E3DFD5",      // borders / dividers
};

const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

function StatCard({ label, value, icon, accent }) {
  return (
    <Card
      variant="outlined"
      sx={{
        borderRadius: 2,
        borderColor: palette.rule,
        bgcolor: palette.surface,
        boxShadow: "none",
        height: "100%",
      }}
    >
      <CardContent sx={{ p: 3 }}>
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between">
          <Box>
            <Typography
              sx={{
                fontFamily: fontBody,
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: palette.inkSoft,
              }}
            >
              {label}
            </Typography>
            <Typography
              sx={{
                fontFamily: fontMono,
                fontSize: 36,
                fontWeight: 600,
                color: palette.ink,
                mt: 0.5,
              }}
            >
              {String(value).padStart(2, "0")}
            </Typography>
          </Box>
          <Avatar
            variant="rounded"
            sx={{
              bgcolor: accent + "1A", // ~10% tint
              color: accent,
              width: 44,
              height: 44,
              borderRadius: 1.5,
            }}
          >
            {icon}
          </Avatar>
        </Stack>
      </CardContent>
    </Card>
  );
}

function QuickAction({ icon, label, onClick }) {
  return (
    <Button
      onClick={onClick}
      startIcon={icon}
      sx={{
        justifyContent: "flex-start",
        fontFamily: fontBody,
        fontWeight: 600,
        fontSize: 14,
        color: palette.ink,
        bgcolor: palette.paper,
        border: `1px solid ${palette.rule}`,
        borderRadius: 1.5,
        px: 2,
        py: 1.4,
        textTransform: "none",
        "&:hover": {
          bgcolor: palette.brassSoft,
          borderColor: palette.brass,
        },
      }}
    >
      {label}
    </Button>
  );
}

function Dashboard() {
  const navigate = useNavigate();

  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [todayAttendance, setTodayAttendance] = useState(0);
  const [recentActivity, setRecentActivity] = useState([]);

  const handleLogout = async () => {
    try {
      await axios.post("http://localhost:3000/auth/logout", {}, { withCredentials: true });
      localStorage.removeItem("username");
      navigate("/login");
    } catch (err) {
      console.error("Logout failed:", err);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  async function loadDashboard() {
    let events = await getUpcomingEvents();
    
    const attendance = await getAttendanceToday();
    const activity = await getRecentActivity();

    if (events) {
      const now = new Date();

      // 1. Filter out completed events and past events properly
      events = events.filter((event) => {
        if (event.event_status === "Completed") return false;

        // Safely extract YYYY-MM-DD without timezone shifting
        const eventDateStr = event.event_date.split("T")[0]; 
        const endTimeStr = event.end_time || "23:59:59";
        
        const eventEnd = new Date(`${eventDateStr}T${endTimeStr}`);
        return eventEnd > now;
      });

      // 2. Sort chronologically
      events = events.sort((a, b) => {
        const dateA = a.event_date.split("T")[0];
        const dateB = b.event_date.split("T")[0];
        if (dateA === dateB) {
          return (a.start_time || "").localeCompare(b.start_time || "");
        }
        return dateA.localeCompare(dateB);
      });
    }

    setUpcomingEvents(events ?? []);
    setTodayAttendance(attendance ?? 0);
    setRecentActivity(activity ?? []);
  }

  // Ensure we compare apples to apples by using local YYYY-MM-DD
  const todayDateObj = new Date();
  const todayStr = `${todayDateObj.getFullYear()}-${String(todayDateObj.getMonth() + 1).padStart(2, '0')}-${String(todayDateObj.getDate()).padStart(2, '0')}`;

  // Grab ONLY today's events for the top banner
  const todaysEvents = upcomingEvents.filter((event) => {
    return event.event_date.split("T")[0] === todayStr;
  });

  // Grab STRICTLY future events for the bottom list (so today's don't duplicate)
  const strictlyUpcomingEvents = upcomingEvents.filter((event) => {
    return event.event_date.split("T")[0] > todayStr;
  });

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 } }}>
      {/* Header band */}
      <Card
        sx={{
          mb: 4,
          borderRadius: 3,
          bgcolor: palette.ink,
          color: "#fff",
          boxShadow: "none",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
        {/* Responsive padding: smaller on mobile (py: 3, px: 2), larger on desktop (py: 5, px: 4) */}
        <CardContent sx={{ py: { xs: 3, md: 5 }, px: { xs: 2, md: 4 } }}>
          {/* Responsive spacing between logo and text */}
          <Stack direction="row" alignItems="center" spacing={{ xs: 2, md: 3 }}>
            
            <Box
              component="img"
              src={logo} 
              alt="KCSKC Logo"
              sx={{
                // Responsive size: 56x56 on mobile, 80x80 on desktop
                width: { xs: 56, md: 80 }, 
                height: { xs: 56, md: 80 },
                borderRadius: "50%", 
                bgcolor: "#fff", 
                p: 0.5,
              }}
            />
            
            <Box>
              <Typography
                sx={{
                  fontFamily: fontBody,
                  fontSize: { xs: 10, md: 12 }, // Slightly smaller label on mobile
                  fontWeight: 600,
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                  color: palette.brass,
                }}
              >
                Staff Archive Portal
              </Typography>
              <Typography
                sx={{
                  fontFamily: fontDisplay,
                  // Responsive header text
                  fontSize: { xs: 24, md: 36 },
                  fontWeight: 700,
                  mt: { xs: 0.5, md: 1 },
                  lineHeight: 1.1,
                }}
              >
                Welcome back
              </Typography>
              <Typography
                sx={{
                  fontFamily: fontMono,
                  fontSize: { xs: 12, md: 13 },
                  color: "rgba(255,255,255,0.65)",
                  mt: { xs: 1, md: 1.5 },
                }}
              >
                {new Date().toLocaleDateString(undefined, {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </Typography>
            </Box>

            {/* Pushes the logout button all the way to the right */}
          </Stack>
        </CardContent>
      </Card>

      {/* Stat row */}
      <Grid container spacing={2.5} sx={{ mb: 2.5 }}>
        <Grid size={{ xs: 12, md: 6 }}>
          <StatCard
            label="Checked In Today"
            value={todayAttendance}
            icon={<GroupsIcon />}
            accent={palette.brass}
          />
        </Grid>
        <Grid size={{ xs: 10, md: 6 }}>
          <StatCard
            label="Upcoming Events"
            value={upcomingEvents.length}
            icon={<EventIcon />}
            accent={palette.sage}
          />
        </Grid>
      </Grid>

      {/* Today's event (left) + right sidebar: quick actions, upcoming events, recent activity */}
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 8 }}>
          <Card
            variant="outlined"
            sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", height: "100%" }}
          >
            <CardContent sx={{ p: 4 }}>
              <Typography
                sx={{
                  fontFamily: fontBody,
                  fontSize: 12,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: palette.inkSoft,
                }}
              >
                Today's Events
              </Typography>

              {todaysEvents.length > 0 ? (
                <>
                  <Stack spacing={3} sx={{ mt: 1.5, mb: 3 }}>
                    {todaysEvents.map((event, index) => (
                      <Box key={event.event_id || index}>
                        <Typography
                          sx={{
                            fontFamily: fontDisplay,
                            fontWeight: 700,
                            fontSize: 28,
                            color: palette.ink,
                          }}
                        >
                          {event.event_name}
                        </Typography>

                        <Stack spacing={0.5} sx={{ mt: 1 }}>
                          <Typography sx={{ fontFamily: fontDisplay, fontSize: 16, color: palette.ink }}>
                            {new Date(event.event_date).toLocaleDateString()}
                          </Typography>
                          <Typography sx={{ fontFamily: fontDisplay, fontSize: 16, color: palette.brass }}>
                            {new Date(`1970-01-01T${event.start_time}`).toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                              hour12: true,
                            })}
                            {" – "}
                            {new Date(`1970-01-01T${event.end_time}`).toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                              hour12: true,
                            })}
                          </Typography>
                          <Typography sx={{ fontFamily: fontDisplay, fontSize: 16, color: palette.inkSoft }}>
                            {event.location_place}
                          </Typography>
                        </Stack>

                        <Button
                          variant="contained"
                          size="small"
                          onClick={() => 
                            navigate("/attendance", { 
                              state: { preselectedEventId: event.event_id } 
                            })
                          }
                          sx={{
                            mt: 2, // Added top margin so it doesn't touch the location text
                            borderRadius: 1.5,
                            bgcolor: palette.ink,
                            textTransform: "none",
                            fontFamily: fontBody,
                            fontWeight: 600,
                            fontSize: 12,
                            boxShadow: "none",
                            "&:hover": { bgcolor: palette.brass, boxShadow: "none" },
                          }}
                        >
                          Open Attendance
                        </Button>

                        {/* Add a divider between multiple events, but not after the last one */}
                        {index < todaysEvents.length - 1 && (
                          <Divider sx={{ mt: 3, borderColor: palette.rule }} />
                        )}
                      </Box>
                    ))}
                  </Stack>

                  <Divider sx={{ mb: 4, borderColor: palette.rule }} />
                </>
              ) : (
                <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, mt: 2, mb: 4 }}>
                  No events today.
                </Typography>
              )}

              {/* Upcoming events list lives here too, filling the rest of the left card */}
              <Typography
                sx={{
                  fontFamily: fontBody,
                  fontSize: 12,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: palette.inkSoft,
                  mb: 1.5,
                }}
              >
                Upcoming Events
              </Typography>

              {/* CHANGE 1: Use strictlyUpcomingEvents here */}
              {strictlyUpcomingEvents.length === 0 ? (
                <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14 }}>
                  Nothing scheduled.
                </Typography>
              ) : (
                <Stack divider={<Divider sx={{ borderColor: palette.rule }} />}>
                  
                  {/* CHANGE 2: Use strictlyUpcomingEvents here as well */}
                  {strictlyUpcomingEvents.map((event) => (
                    <Stack
                      key={event.event_id}
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      sx={{ py: 2 }}
                    >
                      {/* Left side */}
                      <Box>
                        <Typography
                          sx={{
                            fontFamily: fontDisplay,
                            fontWeight: 700,
                            fontSize: 18,
                            color: palette.ink,
                          }}
                        >
                          {event.event_name}
                        </Typography>

                        <Typography
                          sx={{
                            fontFamily: fontBody,
                            fontSize: 14,
                            color: palette.inkSoft,
                            mt: 0.5,
                          }}
                        >
                          {event.location_place}
                        </Typography>
                      </Box>

                      {/* Right side */}
                      <Box sx={{ textAlign: "right", minWidth: 130 }}>
                        <Typography
                          sx={{
                            fontFamily: fontDisplay,
                            fontSize: 15,
                            fontWeight: 700,
                            lineHeight: 1,
                            color: palette.inkSoft,
                            mt: 2,
                            mr: 6,
                          }}
                        >
                          {new Date(event.event_date).toLocaleDateString("en-US", {
                            month: "2-digit",
                            day: "2-digit",
                            year: "2-digit",
                          })}
                        </Typography>

                        <Typography
                          sx={{
                            fontFamily: fontMono,
                            fontSize: 13,
                            fontWeight: 600,
                            color: palette.brass,
                            ml: 4,
                          }}
                        >
                          {new Date(`1970-01-01T${event.start_time}`).toLocaleTimeString([], {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                          {" – "}
                          {new Date(`1970-01-01T${event.end_time}`).toLocaleTimeString([], {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </Typography>
                      </Box>
                    </Stack>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Right sidebar: quick actions + recent activity, stacked to fill the right side */}
        <Grid size={{ xs: 12, md: 4 }}>
          <Stack spacing={2.5} sx={{ height: "100%" }}>
            <Card
              variant="outlined"
              sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}
            >
              <CardContent sx={{ p: 3 }}>
                <Typography
                  sx={{
                    fontFamily: fontBody,
                    fontSize: 12,
                    fontWeight: 600,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: palette.inkSoft,
                    mb: 2,
                  }}
                >
                  Quick Actions
                </Typography>
                <Stack spacing={1.25}>
                  <QuickAction icon={<PersonAddIcon />} label="People" onClick={() => navigate("/people")} />
                  <QuickAction icon={<CalendarMonthIcon />} label="Events" onClick={() => navigate("/events")} />
                  <QuickAction icon={<QrCodeScannerIcon />} label="Attendance" onClick={() => navigate("/attendance")} />
                  <QuickAction icon={<FolderIcon />} label="Documents" onClick={() => navigate("/documents")} />
                </Stack>
              </CardContent>
            </Card>

            <Card
              variant="outlined"
              sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", flexGrow: 1 }}
            >
              <CardContent sx={{ p: 3 }}>
                <Typography
                  sx={{
                    fontFamily: fontBody,
                    fontSize: 12,
                    fontWeight: 600,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: palette.inkSoft,
                    mb: 1.5,
                  }}
                >
                  Recent Activity
                </Typography>

                {recentActivity.length === 0 ? (
                  <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14 }}>
                    No activity yet.
                  </Typography>
                ) : (
                  <Stack divider={<Divider sx={{ borderColor: palette.rule }} />}>
                    {recentActivity.map((activity, i) => (
                      <Stack key={`${activity.occurred_at}-${i}`} spacing={0.5} sx={{ py: 1.5 }}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Box
                            sx={{
                              width: 6,
                              height: 6,
                              borderRadius: "50%",
                              bgcolor: activity.type === "event-created" ? palette.sage : palette.brass,
                              flexShrink: 0,
                            }}
                          />
                          <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.ink }}>
                            {activity.description}
                          </Typography>
                        </Stack>
                        <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft, pl: 2 }}>
                          {activity.occurred_at
                            ? new Date(activity.occurred_at).toLocaleString([], {
                                month: "short",
                                day: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                              })
                            : ""}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </CardContent>
            </Card>
          </Stack>
        </Grid>
      </Grid>
    </Box>
  );
}

export default Dashboard;