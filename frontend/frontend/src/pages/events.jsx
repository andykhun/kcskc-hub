import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getEvents, createEvent, deleteEvent, updateEvent, bulkDeleteEvents } from "../services/eventService";
import { getAttendanceByEvent } from "../services/attendanceService";

// Icons
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import EventIcon from "@mui/icons-material/Event";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/Delete";
import PlaceIcon from "@mui/icons-material/Place";
import CloseIcon from "@mui/icons-material/Close";
import GroupsIcon from "@mui/icons-material/Groups";
import SearchIcon from "@mui/icons-material/Search";
import DownloadIcon from "@mui/icons-material/Download";
import ViewListIcon from "@mui/icons-material/ViewList";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import CategoryIcon from "@mui/icons-material/Category";
import DoneAllIcon from "@mui/icons-material/DoneAll";

import Papa from "papaparse";
import api from "../services/api";
import FileDownloadIcon from "@mui/icons-material/FileDownload";

const handleExportCSV = async () => {
    try {
        const response = await api.get("/events/export/csv-data");
        const data = response.data;

        if (!data || data.length === 0) {
            alert("No event data available to export.");
            return;
        }

        const csvString = Papa.unparse(data);
        const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", `events_export_${new Date().toISOString().split("T")[0]}.csv`);

        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } catch (error) {
        console.error("Failed to export events CSV", error);
        alert("Failed to export events. Please check the console.");
    }
};

// MUI Components
import {
  Box, Card, CardContent, Typography, Button, IconButton, TextField,
  Select, MenuItem, FormControl, InputLabel, Stack, Divider, Chip, Grid,
  Dialog, DialogContent, InputAdornment, ToggleButton, ToggleButtonGroup, Checkbox, ListItemText,
  FormControlLabel, Switch, Snackbar, Alert, CircularProgress
} from "@mui/material";

// Calendar
import { Calendar, dateFnsLocalizer } from "react-big-calendar";
import format from "date-fns/format";
import parse from "date-fns/parse";
import startOfWeek from "date-fns/startOfWeek";
import getDay from "date-fns/getDay";
import enUS from "date-fns/locale/en-US";
import "react-big-calendar/lib/css/react-big-calendar.css";

// ---------------------------------------------------------------------------
// Google Calendar Link Generator
// ---------------------------------------------------------------------------
function generateGoogleCalendarLink(event) {
  const baseUrl = "https://calendar.google.com/calendar/render?action=TEMPLATE";
  const title = encodeURIComponent(event.event_name || ""); 
  const details = encodeURIComponent(event.details || "Added from Staff Archive");
  const location = encodeURIComponent(event.location_place || "");
  
  try {
    const dateString = event.event_date.split("T")[0];
    const start = new Date(`${dateString}T${event.start_time}`);
    const end = event.end_time ? new Date(`${dateString}T${event.end_time}`) : start;
    const formatGCalDate = (d) => d.toISOString().replace(/-|:|\.\d\d\d/g, "");

    return `${baseUrl}&text=${title}&dates=${formatGCalDate(start)}/${formatGCalDate(end)}&details=${details}&location=${location}`;
  } catch (err) {
    console.error("Date formatting error for Google Calendar:", err);
    return baseUrl;
  }
}

// ---------------------------------------------------------------------------
// Theme Tokens
// ---------------------------------------------------------------------------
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

const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

const locales = { "en-US": enUS };
const localizer = dateFnsLocalizer({ format, parse, startOfWeek, getDay, locales });

const sectionLabelSx = {
  fontFamily: fontBody,
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: palette.inkSoft,
};

const textFieldSx = {
  "& .MuiInputBase-input": { fontFamily: fontBody },
  "& .MuiInputLabel-root": { fontFamily: fontBody },
  "& .MuiOutlinedInput-notchedOutline": { borderColor: palette.rule },
  "& .MuiOutlinedInput-root": { borderRadius: 1.5 },
};

const emptyFormData = {
  event_name: "",
  location_place: "",
  event_date: "",
  start_time: "",
  end_time: "",
  event_status: "",
  target_audience: "All",
  service_type: [], 
};

const SERVICE_TYPES = [
  "Phone Call / Text Message",
  "Interpretation",
  "Transportation",
  "Survey",
  "Other Food Access",
  "In Home Support",
  "Health and Wellness",
  "Education and Personal Growth",
  "Cultural and Celebratory",
  "Service Connections",
  "Received Information"
];

// Helper Function
function getRecurringDates(startDateStr, endDateStr, selectedDaysOfWeek) {
  const dates = [];
  let current = new Date(startDateStr + "T00:00:00");
  const end = new Date(endDateStr + "T23:59:59");

  while (current <= end) {
    if (selectedDaysOfWeek.includes(current.getDay())) {
      const yyyy = current.getFullYear();
      const mm = String(current.getMonth() + 1).padStart(2, '0');
      const dd = String(current.getDate()).padStart(2, '0');
      dates.push(`${yyyy}-${mm}-${dd}`);
    }
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

function serviceTypeColor(serviceType) {
  switch (serviceType) {
    case "Phone Call / Text Message": return "#4A90E2";
    case "Interpretation": return "#9B59B6";
    case "Transportation": return "#E67E22";
    case "Survey": return palette.inkSoft;
    case "Other Food Access": return "#E74C3C";
    case "In Home Support": return palette.sage;
    case "Health and Wellness": return "#27AE60";
    case "Education and Personal Growth": return palette.brass;
    case "Cultural and Celebratory": return "#F1C40F";
    case "Service Connections": return "#34495E";
    case "Received Information": return "#95A5A6";
    default: return palette.inkSoft; 
  }
}

function statusColor(status) {
  if (status === "Cancelled") return "#B3423A";
  if (status === "Completed") return palette.inkSoft;
  return palette.sage; 
}

function personTypeColor(personType) {
  if (personType === "Staff") return palette.ink;
  if (personType === "Volunteer") return palette.sage;
  if (personType === "Youth") return palette.brass;
  if (personType === "Elder") return "#7A5C8F";
  return palette.inkSoft;
}

function audienceColor(audience) {
  if (audience === "Youth") return palette.brass;       
  if (audience === "Staff") return palette.ink;         
  if (audience === "Elders") return "#7A5C8F";          
  if (audience === "Volunteers") return palette.sage;   
  if (audience === "All") return "#4A90E2";             
  return palette.inkSoft;                               
}

function formatTime(timeStr) {
  if (!timeStr) return "";
  return new Date(`1970-01-01T${timeStr}`).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function Events() {
  const navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState(emptyFormData);
  const [editingId, setEditingId] = useState(null);
  
  const [statusFilter, setStatusFilter] = useState("All");
  const [audienceFilter, setAudienceFilter] = useState("Any");
  const [serviceTypeFilter, setServiceTypeFilter] = useState("All"); 
  const [searchTerm, setSearchTerm] = useState("");
  
  const [detailsEvent, setDetailsEvent] = useState(null);
  const [detailsDraft, setDetailsDraft] = useState("");
  const [detailsAttendance, setDetailsAttendance] = useState([]);
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null); 
  const [errors, setErrors] = useState({});
  const [viewMode, setViewMode] = useState("list");
  const [currentDate, setCurrentDate] = useState(new Date()); 
  const [calendarView, setCalendarView] = useState("month");

  // ---- Multi-select delete state ----
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  function toggleSelectMode() {
    setSelectMode((prev) => !prev);
    setSelectedIds(new Set());
    if (viewMode === "calendar") setViewMode("list"); // Force list view for selection
  }

  function toggleSelected(eventId) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  }

  function selectAllVisible() {
    setSelectedIds((prev) => {
      const allVisibleIds = filteredEvents.map((e) => e.event_id);
      const allAlreadySelected = allVisibleIds.every((id) => prev.has(id)) && allVisibleIds.length > 0;
      return allAlreadySelected ? new Set() : new Set(allVisibleIds);
    });
  }

  async function handleBulkDelete() {
    if (selectedIds.size === 0) return;
    setIsBulkDeleting(true);
    const idsToDelete = Array.from(selectedIds);
    try {
      await bulkDeleteEvents(idsToDelete);
      await loadEvents();
      setSelectedIds(new Set());
      setSelectMode(false);
      setSnackbar({ open: true, message: `Deleted ${idsToDelete.length} events.`, severity: "success" });
    } catch (error) {
      console.error(error);
      setSnackbar({ open: true, message: "Failed to delete selected events.", severity: "error" });
    } finally {
      setIsBulkDeleting(false);
      setBulkDeleteConfirmOpen(false);
    }
  }

  // --- NEW MIGRATION STATE ---
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState(null);

  // NEW: State for the sleek system notification
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "error" });

  const handleCloseSnackbar = (event, reason) => {
    if (reason === "clickaway") return;
    setSnackbar({ ...snackbar, open: false });
  };

  const [isSaving, setIsSaving] = useState(false);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringDays, setRecurringDays] = useState([]); // Array of numbers: 0=Sun, 1=Mon, etc.
  const [recurrenceEndDate, setRecurrenceEndDate] = useState("");

  const filteredEvents = events.filter((event) => {
    const matchesStatus = statusFilter === "All" || event.event_status === statusFilter;
    const matchesSearch = event.event_name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesAudience = audienceFilter === "Any" || event.target_audience === audienceFilter;
    
    const matchesService = serviceTypeFilter === "All" || 
      (Array.isArray(event.service_type) && event.service_type.includes(serviceTypeFilter));
      
    return matchesStatus && matchesSearch && matchesAudience && matchesService;
  });

  const calendarEvents = filteredEvents.map((event) => {
    const dateString = event.event_date.split("T")[0];
    const startDate = new Date(`${dateString}T${event.start_time}`);
    const endDate = event.end_time ? new Date(`${dateString}T${event.end_time}`) : startDate;
    return {
      title: event.event_name,
      start: startDate,
      end: endDate,
      resource: event, 
    };
  });

  function validateForm() {
    const newErrors = {};
    if (!formData.event_name.trim()) newErrors.event_name = "Event name is required";
    if (!formData.location_place.trim()) newErrors.location_place = "Location is required";
    if (!formData.event_date) newErrors.event_date = "Event date is required";
    if (!formData.start_time) newErrors.start_time = "Start time is required";
    if (!formData.end_time) newErrors.end_time = "End time is required";
    if (!formData.event_status) newErrors.event_status = "Status is required";
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  // --- CSV MIGRATION HANDLER ---
  function handleEventCSVUpload(e) {
    const file = e.target.files[0];
    if (!file) return;

    setIsImporting(true);
    setImportFeedback(null);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          // Your CSV is one row per event (Activity Type, Activity Date,
          // Activity Status, Location, Activity Details) — send the parsed
          // rows straight through. The backend (/events/bulk) handles the
          // column mapping and header-casing itself.
          const eventsList = results.data;

          const response = await api.post("/events/bulk", { eventsList });

          setImportFeedback({
            type: "success",
            message: `Migration successful! Added ${response.data.eventsAdded} new events, skipped ${response.data.eventsSkipped} duplicates/invalid rows${response.data.attendanceImported ? `, and linked ${response.data.attendanceImported} attendance records` : ""}.`
          });

          loadEvents(); // Refresh event list
        } catch (err) {
          console.error(err);
          setImportFeedback({ type: "error", message: "Failed to process and import events CSV." });
        } finally {
          setIsImporting(false);
        }
      },
      error: (err) => {
        console.error(err);
        setImportFeedback({ type: "error", message: "Error parsing CSV file." });
        setIsImporting(false);
      }
    });
  }

  function handleChange(e) {
    const { name, value } = e.target;
    const finalValue = name === "service_type" && typeof value === 'string' ? value.split(',') : value;
    setFormData({ ...formData, [name]: finalValue });
    if (errors[name]) setErrors({ ...errors, [name]: "" });
  }

  function handleCloseForm() {
    setShowForm(false);
    setEditingId(null);
    setFormData(emptyFormData);
    setErrors({});
    setIsRecurring(false);
    setRecurringDays([]);
    setRecurrenceEndDate("");
  }

 async function handleSubmit(e) {
    e.preventDefault();
    if (!validateForm()) return;
    
    setIsSaving(true);
    try {
      
      // --- NEW BULLETPROOF TIME COMPARISON ---
      // Checks if the current exact time is past the event's end time
      const checkIsCompleted = (eventDateStr, endTimeStr) => {
        const now = new Date();
        // If no end time was provided, default to 11:59 PM (end of the day)
        const timeToUse = endTimeStr ? endTimeStr : "23:59:59";
        
        // Combine the date and time (e.g., "2026-08-24T15:30")
        const eventEndDateTime = new Date(`${eventDateStr}T${timeToUse}`);
        
        // Return true ONLY if right now is completely past the end time
        return now > eventEndDateTime;
      };

      if (editingId) {
        await updateEvent(editingId, formData);
      } else {
        if (isRecurring) {
          if (recurringDays.length === 0) {
            alert("Please select at least one day of the week to repeat on.");
            setIsSaving(false); return;
          }
          if (!recurrenceEndDate) {
            alert("Please select an end date for the repeating events.");
            setIsSaving(false); return;
          }
          
          const dates = getRecurringDates(formData.event_date, recurrenceEndDate, recurringDays);
          if (dates.length === 0) {
            alert("No dates match this pattern. Check your start and end dates.");
            setIsSaving(false); return;
          }

          // Loop through dates and use precise down-to-the-minute comparison
          await Promise.all(dates.map(dateStr => {
            const dynamicStatus = checkIsCompleted(dateStr, formData.end_time) ? "Completed" : "Scheduled";
            return createEvent({ ...formData, event_date: dateStr, event_status: dynamicStatus });
          }));
          
        } else {
          // Precise down-to-the-minute comparison for single events
          const dynamicStatus = checkIsCompleted(formData.event_date, formData.end_time) ? "Completed" : formData.event_status;
          await createEvent({ ...formData, event_status: dynamicStatus });
        }
      }
      
      await loadEvents();
      handleCloseForm(); 
    } catch (err) {
      console.error("Save Error:", err);
      
      if (err.response && err.response.status === 409) {
        setSnackbar({ 
          open: true, 
          message: "This event already exists on this date! Please choose a different name.", 
          severity: "warning" 
        });
      } else {
        setSnackbar({ 
          open: true, 
          message: "Failed to save event. Check console.", 
          severity: "error" 
        });
      }
      
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(id) {
    try {
      await deleteEvent(id);
      await loadEvents();
    } catch (error) {
      console.error(error);
    }
  }

  async function loadEvents() {
    setIsLoading(true);
    try {
      const data = await getEvents();
      setEvents(data);
    } catch (error) {
      console.error("Failed to load events:", error);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadEvents();
  }, []);

  function handleEdit(event) {
    setEditingId(event.event_id);
    
    let safeServiceType = [];
    if (Array.isArray(event.service_type)) safeServiceType = event.service_type;
    else if (typeof event.service_type === "string") safeServiceType = [event.service_type];
    else if (event.service_type === null) safeServiceType = [];

    setFormData({
      event_name: event.event_name,
      location_place: event.location_place,
      event_date: event.event_date ? event.event_date.split("T")[0] : "",
      start_time: event.start_time ? event.start_time.slice(0, 5) : "",
      end_time: event.end_time ? event.end_time.slice(0, 5) : "",
      event_status: event.event_status || "Scheduled",
      target_audience: event.target_audience || "All",
      service_type: safeServiceType, 
    });
    setShowForm(true);
  }

  async function handleOpenDetails(event) {
    setDetailsEvent(event);
    setDetailsDraft(event.details || "");
    setDetailsAttendance([]); 
    try {
      const data = await getAttendanceByEvent(event.event_id);
      setDetailsAttendance(data);
    } catch (error) {
      setDetailsAttendance([]);
    }
  }

  async function handleSaveDetails() {
    if (!detailsEvent) return;
    setIsSavingDetails(true);
    try {
      await updateEvent(detailsEvent.event_id, {
        event_name: detailsEvent.event_name,
        location_place: detailsEvent.location_place,
        event_date: detailsEvent.event_date ? detailsEvent.event_date.split("T")[0] : "",
        start_time: detailsEvent.start_time ? detailsEvent.start_time.slice(0, 5) : "",
        end_time: detailsEvent.end_time ? detailsEvent.end_time.slice(0, 5) : "",
        event_status: detailsEvent.event_status,
        target_audience: detailsEvent.target_audience || "All",
        service_type: detailsEvent.service_type, 
        details: detailsDraft,
      });
      await loadEvents();
      setDetailsEvent(null);
    } catch (error) {
      console.error(error);
      alert("Unable to save details.");
    } finally {
      setIsSavingDetails(false);
    }
  }

  function handleDownloadCSV() {
    if (!detailsAttendance || detailsAttendance.length === 0) return;
    const headers = ["First Name", "Last Name", "Person Type", "Check-In Time"];
    const rows = detailsAttendance.map((record) => [
      record.first_name,
      record.last_name,
      record.person_type || "N/A",
      new Date(record.check_in_time).toLocaleString(),
    ]);
    const csvContent = [
      headers.join(","),
      ...rows.map((row) => row.map((field) => `"${field}"`).join(",")),
    ].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${detailsEvent.event_name}_Attendance.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 } }}>
      <Box sx={{ maxWidth: 900, mx: "auto" }}>
        
        {/* Header */}
        <Card sx={{ mb: 3, borderRadius: 3, bgcolor: palette.ink, color: "#fff", boxShadow: "none", position: "relative", overflow: "hidden" }}>
          <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
          <CardContent sx={{ py: { xs: 3, md: 4 }, px: { xs: 3, md: 4 } }}>
            {/* NEW: direction column on extra-small screens, row on larger screens */}
            <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "flex-start", sm: "center" }} justifyContent="space-between" gap={3}>
              
              {/* Title Section (Left Side) */}
              <Box>
                <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>
                  Staff Archive Portal
                </Typography>
                <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 26, md: 32 }, fontWeight: 700, mt: 1 }}>
                  Events
                </Typography>
              </Box>

              {/* Button Group Container (Right Side) - NEW: gap instead of spacing for safe wrapping */}
              <Stack direction="row" gap={2} alignItems="center" flexWrap="wrap" sx={{ width: { xs: "100%", sm: "auto" } }}>
                <Button
                  variant="outlined"
                  onClick={toggleSelectMode}
                  startIcon={<DoneAllIcon />}
                  sx={{ borderRadius: 1.5, borderColor: selectMode ? palette.brass : "rgba(255,255,255,0.4)", color: palette.surface, textTransform: "none", fontFamily: fontBody, fontWeight: 600, bgcolor: selectMode ? "rgba(184, 132, 61, 0.2)" : "transparent", "&:hover": { borderColor: "#CC934A", bgcolor: "rgba(184, 132, 61, 0.1)" } }}
                >
                  {selectMode ? "Cancel Select" : "Select"}
                </Button>

                <Button 
                  variant="outlined" 
                  startIcon={<DownloadIcon />} 
                  onClick={() => setImportDialogOpen(true)} 
                  sx={{ borderRadius: 1.5, borderColor: palette.brass, color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600, "&:hover": { bgcolor: palette.brassSoft, borderColor: palette.brass } }}
                >
                  Import Events CSV
                </Button>

                <Button 
                  variant="outlined"
                  onClick={handleExportCSV}
                  startIcon={<FileDownloadIcon />}
                  sx={{ 
                      borderRadius: 1.5, 
                      borderColor: palette.brass, 
                      color: palette.surface, 
                      textTransform: "none", 
                      fontFamily: fontBody, 
                      fontWeight: 600, 
                      "&:hover": { borderColor: "#CC934A", bgcolor: "rgba(184, 132, 61, 0.1)" } 
                  }}
                >
                  Export CSV
                </Button>

                <Button 
                  variant="contained" 
                  startIcon={<EventIcon />} 
                  onClick={() => setShowForm(true)} 
                  sx={{ borderRadius: 1.5, bgcolor: palette.brass, color: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#CC934A", boxShadow: "none" } }}
                >
                  Create Event
                </Button>
              </Stack>

            </Stack>
          </CardContent>
        </Card>

        {/* Create/Edit Form Dialog */}
        <Dialog open={showForm} onClose={handleCloseForm} fullWidth maxWidth="md" PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: { xs: 3, md: 4 } }}>
            <Typography sx={{ ...sectionLabelSx, mb: 3, fontSize: 14 }}>{editingId ? "Update Event" : "Create Event"}</Typography>
            <Box component="form" onSubmit={handleSubmit}>
              
              <Grid container spacing={3}>
                
                <Grid item xs={12} sm={6}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Event Name *</Typography>
                  <TextField required fullWidth placeholder="e.g., Senior Dinner" name="event_name" value={formData.event_name} onChange={handleChange} error={!!errors.event_name} helperText={errors.event_name} sx={textFieldSx} />
                </Grid>
                
                <Grid item xs={12} sm={6}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Location *</Typography>
                  <TextField required fullWidth placeholder="e.g., Community Hall" name="location_place" value={formData.location_place} onChange={handleChange} error={!!errors.location_place} helperText={errors.location_place} sx={textFieldSx} />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Event Date *</Typography>
                  <TextField required fullWidth type="date" name="event_date" value={formData.event_date} onChange={handleChange} error={!!errors.event_date} helperText={errors.event_date} sx={textFieldSx} />
                </Grid>
                
                <Grid item xs={6} sm={4}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Start Time *</Typography>
                  <TextField required fullWidth type="time" name="start_time" value={formData.start_time} onChange={handleChange} error={!!errors.start_time} helperText={errors.start_time} sx={textFieldSx} />
                </Grid>
                
                <Grid item xs={6} sm={4}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>End Time *</Typography>
                  <TextField required fullWidth type="time" name="end_time" value={formData.end_time} onChange={handleChange} error={!!errors.end_time} helperText={errors.end_time} sx={textFieldSx} />
                </Grid>

                <Grid item xs={12} sm={6}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Status *</Typography>
                  <FormControl required fullWidth error={!!errors.event_status} sx={textFieldSx}>
                    <Select name="event_status" value={formData.event_status} onChange={handleChange} displayEmpty sx={{ borderRadius: 1.5 }}>
                      <MenuItem value="" disabled>Select Status</MenuItem>
                      <MenuItem value="Scheduled">Scheduled</MenuItem>
                      <MenuItem value="Completed">Completed</MenuItem>
                      <MenuItem value="Cancelled">Cancelled</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>

                <Grid item xs={12} sm={6}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Event Group</Typography>
                  <FormControl fullWidth sx={textFieldSx}>
                    <Select name="target_audience" value={formData.target_audience || "All"} onChange={handleChange} displayEmpty sx={{ borderRadius: 1.5 }}>
                      <MenuItem value="All">All</MenuItem>
                      <MenuItem value="Youth">Youth</MenuItem>
                      <MenuItem value="Staff">Staff</MenuItem>
                      <MenuItem value="Elders">Elders</MenuItem>
                      <MenuItem value="Volunteers">Volunteers</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                
                <Grid item xs={12}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Service Type(s)</Typography>
                  <FormControl fullWidth sx={textFieldSx}>
                    <Select 
                      multiple 
                      name="service_type" 
                      displayEmpty
                      value={formData.service_type || []} 
                      onChange={handleChange} 
                      sx={{ borderRadius: 1.5 }}
                      renderValue={(selected) => {
                        if (selected.length === 0) {
                          return <Typography sx={{ color: palette.inkSoft, fontFamily: fontBody }}>Select services...</Typography>;
                        }
                        return (
                          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                            {selected.map((value) => (
                              <Chip 
                                key={value} 
                                label={value} 
                                size="small" 
                                sx={{ bgcolor: palette.brassSoft, color: palette.brass, fontWeight: 600 }}
                              />
                            ))}
                          </Box>
                        );
                      }}
                    >
                      {SERVICE_TYPES.map((type) => (
                        <MenuItem key={type} value={type}>
                          <Checkbox 
                            checked={formData.service_type.indexOf(type) > -1} 
                            sx={{ color: palette.brass, '&.Mui-checked': { color: palette.brass } }}
                          />
                          <ListItemText primary={type} primaryTypographyProps={{ fontFamily: fontBody }} />
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>

                {/* ---> NEW RECURRING UI STARTS HERE <--- */}
                {!editingId && (
                  <Grid item xs={12}>
                    <FormControlLabel
                      control={
                        <Switch 
                          checked={isRecurring} 
                          onChange={(e) => setIsRecurring(e.target.checked)} 
                          sx={{ "& .MuiSwitch-switchBase.Mui-checked": { color: palette.brass }, "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": { backgroundColor: palette.brass } }}
                        />
                      }
                      label={<Typography sx={{ fontFamily: fontBody, fontWeight: 600, color: palette.ink }}>Repeat Weekly</Typography>}
                    />
                  </Grid>
                )}

                {isRecurring && !editingId && (
                  <>
                    <Grid item xs={12} sm={6}>
                      <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Repeat on Days *</Typography>
                      <ToggleButtonGroup
                        value={recurringDays}
                        onChange={(e, newDays) => setRecurringDays(newDays)}
                        aria-label="days of week"
                        size="small"
                        sx={{ flexWrap: 'wrap', '& .MuiToggleButton-root': { fontFamily: fontBody, fontWeight: 600, px: 1.5, borderColor: palette.rule, '&.Mui-selected': { bgcolor: palette.brassSoft, color: palette.brass } } }}
                      >
                        <ToggleButton value={0}>S</ToggleButton>
                        <ToggleButton value={1}>M</ToggleButton>
                        <ToggleButton value={2}>T</ToggleButton>
                        <ToggleButton value={3}>W</ToggleButton>
                        <ToggleButton value={4}>T</ToggleButton>
                        <ToggleButton value={5}>F</ToggleButton>
                        <ToggleButton value={6}>S</ToggleButton>
                      </ToggleButtonGroup>
                    </Grid>
                    
                    <Grid item xs={12} sm={6}>
                      <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Until Date *</Typography>
                      <TextField fullWidth type="date" value={recurrenceEndDate} onChange={(e) => setRecurrenceEndDate(e.target.value)} sx={textFieldSx} />
                    </Grid>
                  </>
                )}
                {/* ---> NEW RECURRING UI ENDS HERE <--- */}

              </Grid>

              <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 4 }}>
                <Button onClick={handleCloseForm} disabled={isSaving} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
                <Button type="submit" variant="contained" disabled={isSaving} sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
                  {isSaving ? "Saving..." : (editingId ? "Update Event" : "Save Event")}
                </Button>
              </Stack>
            </Box>
          </DialogContent>
        </Dialog>

        <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "flex-start", sm: "center" }} justifyContent="space-between" sx={{ mb: 2, gap: 2 }}>
          {/* Search, Filters & Select All */}
          <Stack direction="row" spacing={1.5} flexWrap="wrap" sx={{ width: { xs: "100%", sm: "auto" }, gap: { xs: 1.5, sm: 0 } }}>
            <TextField placeholder="Search events..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} sx={{ minWidth: 200, ...textFieldSx }} InputProps={{ startAdornment: (<InputAdornment position="start"><SearchIcon /></InputAdornment>) }} />
            <FormControl size="small" sx={{ minWidth: 120, ...textFieldSx }}>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} sx={{ borderRadius: 1.5, bgcolor: palette.surface, height: '100%' }}>
                <MenuItem value="All">All Status</MenuItem>
                <MenuItem value="Scheduled">Scheduled</MenuItem>
                <MenuItem value="Completed">Completed</MenuItem>
                <MenuItem value="Cancelled">Cancelled</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 160, ...textFieldSx }}>
              <Select value={serviceTypeFilter} onChange={(e) => setServiceTypeFilter(e.target.value)} sx={{ borderRadius: 1.5, bgcolor: palette.surface, height: '100%' }}>
                <MenuItem value="All">All Services</MenuItem>
                {SERVICE_TYPES.map((type) => (
                  <MenuItem key={type} value={type}>{type}</MenuItem>
                ))}
              </Select>
            </FormControl>

            {/* NEW: Select All button inline with filters */}
            {selectMode && (
              <Stack direction="row" alignItems="center" spacing={1} sx={{ pl: { sm: 1 } }}>
                <Button size="small" onClick={selectAllVisible} sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>
                  {filteredEvents.length > 0 && filteredEvents.every((e) => selectedIds.has(e.event_id)) ? "Deselect All" : "Select All"}
                </Button>
                <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>
                  {selectedIds.size} selected
                </Typography>
              </Stack>
            )}
          </Stack>
          
          {/* View Toggle */}
          <ToggleButtonGroup value={viewMode} exclusive onChange={(e, newMode) => { if (newMode !== null) setViewMode(newMode); }} sx={{ bgcolor: palette.surface, flexShrink: 0 }}>
            <ToggleButton value="list" sx={{ px: 2, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}><ViewListIcon sx={{ mr: 1, fontSize: 20 }} /> List</ToggleButton>
            <ToggleButton value="calendar" sx={{ px: 2, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}><CalendarMonthIcon sx={{ mr: 1, fontSize: 20 }} /> Calendar</ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        <Stack direction="row" spacing={1} sx={{ mb: 2, overflowX: "auto", pb: 0.5 }}>
          {["Any", "All", "Youth", "Elders", "Staff"].map((group) => {
            const isSelected = audienceFilter === group;
            const groupColor = group === "Any" ? palette.ink : audienceColor(group);
            return (
              <Chip key={group} label={group === "Any" ? "Show Everything" : group} onClick={() => setAudienceFilter(group)} sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 13, cursor: "pointer", transition: "all 0.2s", bgcolor: isSelected ? groupColor : "transparent", color: isSelected ? "#fff" : palette.inkSoft, border: "1px solid", borderColor: isSelected ? groupColor : palette.rule, "&:hover": { bgcolor: isSelected ? groupColor : groupColor + "1A", color: isSelected ? "#fff" : groupColor, borderColor: groupColor } }} />
            );
          })}
        </Stack>

        {/* BULK ACTION BAR */}
        {selectMode && selectedIds.size > 0 && (
          <Card sx={{ mb: 2, borderRadius: 2, bgcolor: palette.ink, boxShadow: "none" }}>
            <CardContent sx={{ py: 1.5, px: 2.5, "&:last-child": { pb: 1.5 } }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1.5}>
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, fontWeight: 600, color: "#fff" }}>
                  {selectedIds.size} {selectedIds.size === 1 ? "event" : "events"} selected
                </Typography>
                <Stack direction="row" spacing={1.5}>
                  <Button size="small" onClick={() => setSelectedIds(new Set())} sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>
                    Clear
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<DeleteIcon fontSize="small" />}
                    onClick={() => setBulkDeleteConfirmOpen(true)}
                    sx={{ bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}
                  >
                    Delete Selected
                  </Button>
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        )}

        {/* Main Content Area */}
        {isLoading ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", height: 400 }}>
            <CardContent sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%" }}>
              <CircularProgress sx={{ color: palette.brass, mb: 2 }} />
              <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14, fontWeight: 500 }}>
                Loading events...
              </Typography>
            </CardContent>
          </Card>
        ) : viewMode === "calendar" ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", height: 600 }}>
            <CardContent sx={{ p: 2, height: "100%" }}>
              <Calendar localizer={localizer} events={calendarEvents} startAccessor="start" endAccessor="end" date={currentDate} onNavigate={(newDate) => setCurrentDate(newDate)} view={calendarView} onView={(newView) => setCalendarView(newView)} style={{ height: "100%", fontFamily: fontBody }} onSelectEvent={(calEvent) => handleOpenDetails(calEvent.resource)} eventPropGetter={(event) => { const bgColor = event.resource.target_audience ? audienceColor(event.resource.target_audience) : palette.inkSoft; return { style: { backgroundColor: bgColor, border: "none", borderRadius: "4px", fontSize: "12px", fontWeight: 600, color: "#fff" } }; }} />
            </CardContent>
          </Card>
        ) : (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
            <CardContent sx={{ p: 3 }}>
              <Typography sx={{ ...sectionLabelSx, mb: 1.5 }}>Showing Events ({filteredEvents.length})</Typography>
              {filteredEvents.length === 0 ? (
                <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14 }}>No events found.</Typography>
              ) : (
                <Stack divider={<Divider sx={{ borderColor: palette.rule }} />}>
                  {filteredEvents.map((event) => {
                    const isSelected = selectedIds.has(event.event_id);
                    return (
                      <Stack 
                        key={event.event_id} 
                        direction="row" 
                        alignItems="center" 
                        justifyContent="space-between" 
                        flexWrap="wrap" 
                        gap={1.5} 
                        onClick={() => selectMode ? toggleSelected(event.event_id) : handleOpenDetails(event)} 
                        sx={{ 
                          py: 2, 
                          px: isSelected ? 1.5 : 0,
                          cursor: "pointer", 
                          bgcolor: isSelected ? palette.brassSoft + "80" : "transparent",
                          borderRadius: 1.5,
                          transition: "all 0.2s ease",
                          "&:hover .event-name": { color: palette.brass } 
                        }}
                      >
                        <Stack direction="row" alignItems="center" spacing={1.5}>
                          {selectMode && (
                            <Checkbox
                              checked={isSelected}
                              onChange={() => toggleSelected(event.event_id)}
                              sx={{ color: palette.inkSoft, "&.Mui-checked": { color: palette.brass }, p: 0 }}
                            />
                          )}
                          <Box>
                            <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" gap={1}>
                              <Typography className="event-name" sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 18, color: palette.ink, transition: "color 0.15s" }}>{event.event_name}</Typography>
                              
                              {event.event_status && <Chip label={event.event_status} size="small" sx={{ bgcolor: statusColor(event.event_status) + "1A", color: statusColor(event.event_status), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} />}
                              {event.target_audience && <Chip label={event.target_audience} size="small" sx={{ bgcolor: audienceColor(event.target_audience) + "1A", color: audienceColor(event.target_audience), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} />}
                              
                              {Array.isArray(event.service_type) && event.service_type.map((type) => (
                                <Chip key={type} label={type} size="small" sx={{ bgcolor: serviceTypeColor(type) + "1A", color: serviceTypeColor(type), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} />
                              ))}
                            </Stack>

                            <Stack direction="row" alignItems="center" spacing={2} sx={{ mt: 1 }}>
                              <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{new Date(event.event_date).toLocaleDateString()}</Typography>
                              <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{formatTime(event.start_time)}{event.end_time && ` – ${formatTime(event.end_time)}`}</Typography>
                              {event.location_place && (
                                <Stack direction="row" alignItems="center" spacing={0.5}>
                                  <PlaceIcon sx={{ fontSize: 15, color: palette.inkSoft }} />
                                  <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>{event.location_place}</Typography>
                                </Stack>
                              )}
                            </Stack>
                          </Box>
                        </Stack>
                        
                        {/* Only show action icons if NOT in select mode */}
                        {!selectMode && (
                          <Stack direction="row" spacing={0.5} onClick={(e) => e.stopPropagation()}>
                            <IconButton href={generateGoogleCalendarLink(event)} target="_blank" rel="noopener noreferrer" title="Add to Google Calendar" sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}>
                              <CalendarMonthIcon fontSize="small" />
                            </IconButton>
                            <IconButton onClick={() => handleEdit(event)} sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}>
                              <EditIcon fontSize="small" />
                            </IconButton>
                            <IconButton onClick={() => setDeleteTarget(event)} sx={{ color: palette.inkSoft, "&:hover": { color: "#B3423A", bgcolor: "#F5E3E1" } }}>
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                        )}
                      </Stack>
                    );
                  })}
                </Stack>
              )}
            </CardContent>
          </Card>
        )}

        {/* Main Content Area */}
        {isLoading ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", height: 400 }}>
            <CardContent sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%" }}>
              <CircularProgress sx={{ color: palette.brass, mb: 2 }} />
              <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14, fontWeight: 500 }}>
                Loading events...
              </Typography>
            </CardContent>
          </Card>
        ) : viewMode === "calendar" ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", height: 600 }}>
            <CardContent sx={{ p: 2, height: "100%" }}>
              <Calendar localizer={localizer} events={calendarEvents} startAccessor="start" endAccessor="end" date={currentDate} onNavigate={(newDate) => setCurrentDate(newDate)} view={calendarView} onView={(newView) => setCalendarView(newView)} style={{ height: "100%", fontFamily: fontBody }} onSelectEvent={(calEvent) => handleOpenDetails(calEvent.resource)} eventPropGetter={(event) => { const bgColor = event.resource.target_audience ? audienceColor(event.resource.target_audience) : palette.inkSoft; return { style: { backgroundColor: bgColor, border: "none", borderRadius: "4px", fontSize: "12px", fontWeight: 600, color: "#fff" } }; }} />
            </CardContent>
          </Card>
        ) : (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
            <CardContent sx={{ p: 3 }}>
              <Typography sx={{ ...sectionLabelSx, mb: 1.5 }}>Showing Events ({filteredEvents.length})</Typography>
              {filteredEvents.length === 0 ? (
                <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14 }}>No events found.</Typography>
              ) : (
                <Stack divider={<Divider sx={{ borderColor: palette.rule }} />}>
                  {filteredEvents.map((event) => (
                    <Stack key={event.event_id} direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1.5} onClick={() => handleOpenDetails(event)} sx={{ py: 2, cursor: "pointer", "&:hover .event-name": { color: palette.brass } }}>
                      <Box>
                        <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" gap={1}>
                          <Typography className="event-name" sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 18, color: palette.ink, transition: "color 0.15s" }}>{event.event_name}</Typography>
                          
                          {event.event_status && <Chip label={event.event_status} size="small" sx={{ bgcolor: statusColor(event.event_status) + "1A", color: statusColor(event.event_status), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} />}
                          {event.target_audience && <Chip label={event.target_audience} size="small" sx={{ bgcolor: audienceColor(event.target_audience) + "1A", color: audienceColor(event.target_audience), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} />}
                          
                          {Array.isArray(event.service_type) && event.service_type.map((type) => (
                            <Chip 
                              key={type}
                              label={type} 
                              size="small" 
                              sx={{ 
                                bgcolor: serviceTypeColor(type) + "1A", 
                                color: serviceTypeColor(type), 
                                fontFamily: fontBody, 
                                fontWeight: 600, 
                                fontSize: 12 
                              }} 
                            />
                          ))}
                        </Stack>

                        <Stack direction="row" alignItems="center" spacing={2} sx={{ mt: 1 }}>
                          <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{new Date(event.event_date).toLocaleDateString()}</Typography>
                          <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{formatTime(event.start_time)}{event.end_time && ` – ${formatTime(event.end_time)}`}</Typography>
                          {event.location_place && (
                            <Stack direction="row" alignItems="center" spacing={0.5}>
                              <PlaceIcon sx={{ fontSize: 15, color: palette.inkSoft }} />
                              <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>{event.location_place}</Typography>
                            </Stack>
                          )}
                        </Stack>
                      </Box>
                      
                      <Stack direction="row" spacing={0.5} onClick={(e) => e.stopPropagation()}>
                        <IconButton href={generateGoogleCalendarLink(event)} target="_blank" rel="noopener noreferrer" title="Add to Google Calendar" sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}>
                          <CalendarMonthIcon fontSize="small" />
                        </IconButton>
                        <IconButton onClick={() => handleEdit(event)} sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                        <IconButton onClick={() => setDeleteTarget(event)} sx={{ color: palette.inkSoft, "&:hover": { color: "#B3423A", bgcolor: "#F5E3E1" } }}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    </Stack>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        )}

        {/* Event Details Popup */}
        <Dialog open={Boolean(detailsEvent)} onClose={() => setDetailsEvent(null)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4, position: "relative" }}>
            <IconButton onClick={() => setDetailsEvent(null)} sx={{ position: "absolute", top: 12, right: 12, color: palette.inkSoft }}><CloseIcon fontSize="small" /></IconButton>
            
            {detailsEvent && (
              <>
                <Typography sx={{ ...sectionLabelSx, mb: 0.5 }}>Event Details</Typography>
                
                <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
                  <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 24, color: palette.ink }}>
                    {detailsEvent.event_name}
                  </Typography>
                  
                  {detailsEvent.target_audience && (
                    <Chip label={detailsEvent.target_audience} size="small" sx={{ bgcolor: audienceColor(detailsEvent.target_audience) + "1A", color: audienceColor(detailsEvent.target_audience), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} />
                  )}
                  
                  {Array.isArray(detailsEvent.service_type) && detailsEvent.service_type.map((type) => (
                    <Chip 
                      key={type}
                      label={type} 
                      size="small" 
                      sx={{ 
                        bgcolor: serviceTypeColor(type) + "1A", 
                        color: serviceTypeColor(type), 
                        fontFamily: fontBody, 
                        fontWeight: 600, 
                        fontSize: 12 
                      }} 
                    />
                  ))}
                </Stack>

                <Stack direction="row" alignItems="center" spacing={2} sx={{ mb: 2 }}>
                  <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{new Date(detailsEvent.event_date).toLocaleDateString()}</Typography>
                  <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{formatTime(detailsEvent.start_time)}{detailsEvent.end_time && ` – ${formatTime(detailsEvent.end_time)}`}</Typography>
                  {detailsEvent.location_place && (
                    <Stack direction="row" alignItems="center" spacing={0.5}>
                      <PlaceIcon sx={{ fontSize: 15, color: palette.inkSoft }} />
                      <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>{detailsEvent.location_place}</Typography>
                    </Stack>
                  )}
                </Stack>

                <Box sx={{ mb: 3 }}>
                  <Button variant="outlined" startIcon={<CalendarMonthIcon />} href={generateGoogleCalendarLink(detailsEvent)} target="_blank" rel="noopener noreferrer" sx={{ color: palette.ink, borderColor: palette.rule, textTransform: "none", fontFamily: fontBody, fontWeight: 600, borderRadius: 1.5, "&:hover": { bgcolor: palette.brassSoft, borderColor: palette.brass, color: palette.brass } }}>
                    Add to Google Calendar
                  </Button>
                </Box>

                <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 1 }}>Notes / Details</Typography>
                <TextField fullWidth multiline minRows={3} placeholder="Add notes about this event…" value={detailsDraft} onChange={(e) => setDetailsDraft(e.target.value)} sx={textFieldSx} />
                <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1, mb: 3 }}>
                  <Button size="small" variant="contained" disabled={isSavingDetails} onClick={handleSaveDetails} sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>{isSavingDetails ? "Saving…" : "Save Notes"}</Button>
                </Stack>
                <Divider sx={{ borderColor: palette.rule, mb: 2 }} />
                <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
                  <Stack direction="row" alignItems="center" spacing={1}><GroupsIcon sx={{ fontSize: 18, color: palette.inkSoft }} /><Typography sx={sectionLabelSx}>Attendance ({detailsAttendance.length})</Typography></Stack>
                  {detailsAttendance.length > 0 && <Button size="small" startIcon={<DownloadIcon />} onClick={handleDownloadCSV} sx={{ color: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, "&:hover": { bgcolor: palette.brassSoft, color: palette.brass } }}>Download</Button>}
                </Stack>
                {detailsAttendance.length === 0 ? (
                  <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14 }}>No one checked in yet.</Typography>
                ) : (
                  <Stack divider={<Divider sx={{ borderColor: palette.rule }} />} sx={{ maxHeight: 240, overflowY: "auto" }}>
                    {detailsAttendance.map((record) => (
                      <Stack key={record.attendance_id} direction="row" alignItems="center" justifyContent="space-between" sx={{ py: 1 }}>
                        <Stack direction="row" alignItems="center" spacing={1}>
                          <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.ink }}>{record.first_name} {record.last_name}</Typography>
                          {record.person_type && <Chip label={record.person_type} size="small" sx={{ bgcolor: personTypeColor(record.person_type) + "1A", color: personTypeColor(record.person_type), fontFamily: fontBody, fontWeight: 600, fontSize: 11, height: 20 }} />}
                        </Stack>
                        <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft }}>{new Date(record.check_in_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* EVENT CSV MIGRATION DIALOG */}
        <Dialog open={importDialogOpen} onClose={() => setImportDialogOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Migrate Events & Attendance</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, mb: 3 }}>
                Upload a CSV with columns <strong>Subject</strong> (event name), <strong>Activity Date</strong> (e.g. "2023-10-15 10:00"), <strong>Activity Status</strong>, <strong>Service Types</strong>, and <strong>Target Name</strong> (format: Last, First; Last, First). Unrecognized people will be automatically added to your database.
            </Typography>

            {importFeedback && (
              <Alert severity={importFeedback.type} sx={{ mb: 3, fontFamily: fontBody }}>
                {importFeedback.message}
              </Alert>
            )}

            <Stack direction="row" spacing={2} alignItems="center">
              <Button
                variant="contained"
                component="label"
                disabled={isImporting}
                sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}
              >
                {isImporting ? "Processing..." : "Select CSV File"}
                <input type="file" accept=".csv" hidden onChange={handleEventCSVUpload} />
              </Button>
              
              <Button onClick={() => setImportDialogOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>
                Close
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation */}
        <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete Event</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>Are you sure you want to delete <Box component="span" sx={{ fontWeight: 700 }}>{deleteTarget?.event_name}</Box>? This can't be undone.</Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button onClick={() => setDeleteTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button variant="contained" onClick={async () => { await handleDelete(deleteTarget.event_id); setDeleteTarget(null); }} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>Delete</Button>
            </Stack>
          </DialogContent>
        </Dialog>

        {/* Bulk Delete Confirmation Modal */}
        <Dialog open={bulkDeleteConfirmOpen} onClose={() => !isBulkDeleting && setBulkDeleteConfirmOpen(false)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete {selectedIds.size} {selectedIds.size === 1 ? "Event" : "Events"}</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to delete <Box component="span" sx={{ fontWeight: 700 }}>{selectedIds.size}</Box> {selectedIds.size === 1 ? "event" : "events"}? This will also remove the attendance history for these events and can't be undone.
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button disabled={isBulkDeleting} onClick={() => setBulkDeleteConfirmOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button disabled={isBulkDeleting} variant="contained" onClick={handleBulkDelete} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>
                {isBulkDeleting ? "Deleting..." : "Delete"}
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Snackbar 
          open={snackbar.open} 
          autoHideDuration={5000} 
          onClose={handleCloseSnackbar}
          anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        >
          <Alert 
            onClose={handleCloseSnackbar} 
            severity={snackbar.severity} 
            variant="filled"
            sx={{ width: "100%", fontFamily: fontBody, fontWeight: 600, borderRadius: 2 }}
          >
            {snackbar.message}
          </Alert>
        </Snackbar>

      </Box>
      
    </Box>
  );
}

export default Events;