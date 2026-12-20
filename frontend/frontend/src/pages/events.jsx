import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from "react-router-dom";
import { 
  getEvents, createEvent, deleteEvent, updateEvent, bulkDeleteEvents, 
  getDeletedEvents, restoreEvent, hardDeleteEvent, getFrequentEventNames, getFrequentEventLocations,
  getEventsByName, bulkUpdateEvents, bulkRestoreEvents, bulkHardDeleteEvents, createEventSeries
} from "../services/eventService";
import { getAttendanceByEvent, deleteAttendance, createAttendance, updateAttendance } from "../services/attendanceService";
import { searchPeople } from "../services/peopleService";
import { checkInPeople, describeCheckIn, checkInPeopleToEvents, describeBulkCheckIn } from "../services/checkInService";
import { clickableNameSx } from "../components/EditPersonDialog";
import { EditPersonByIdDialog } from "../components/PersonFormDialog"; // same form as the People page

import { eventMemory } from "../services/filterMemory";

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
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import RestoreIcon from "@mui/icons-material/Restore";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import TuneIcon from "@mui/icons-material/Tune";
import HowToRegIcon from "@mui/icons-material/HowToReg";

import Papa from "papaparse";
import api from "../services/api";

import {
  Box, Card, CardContent, Typography, Button, IconButton, TextField,
  Select, MenuItem, FormControl, InputLabel, Stack, Divider, Chip, Grid,
  Dialog, DialogContent, InputAdornment, ToggleButton, ToggleButtonGroup, Checkbox, ListItemText,
  FormControlLabel, Switch, Snackbar, Alert, CircularProgress, Pagination, Autocomplete,
} from "@mui/material";

import { Calendar, dateFnsLocalizer } from "react-big-calendar";
import format from "date-fns/format";
import parse from "date-fns/parse";
import startOfWeek from "date-fns/startOfWeek";
import getDay from "date-fns/getDay";
import enUS from "date-fns/locale/en-US";
import "react-big-calendar/lib/css/react-big-calendar.css";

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
  } catch (err) { return baseUrl; }
}

const handleExportCSV = async () => {
    try {
        const response = await api.get("/events/export/csv-data");
        const data = response.data;
        if (!data || data.length === 0) { alert("No event data available to export."); return; }
        const csvString = Papa.unparse(data);
        const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url; link.setAttribute("download", `events_export_${new Date().toISOString().split("T")[0]}.csv`);
        document.body.appendChild(link); link.click(); document.body.removeChild(link);
    } catch (error) { alert("Failed to export events. Please check the console."); }
};

const palette = { ink: "#1E2430", inkSoft: "#4A5164", paper: "#F6F4EF", surface: "#FFFFFF", brass: "#B8843D", brassSoft: "#EFE2CC", sage: "#5C7C5C", rule: "#E3DFD5" };
const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

const locales = { "en-US": enUS };
const localizer = dateFnsLocalizer({ format, parse, startOfWeek, getDay, locales });

const sectionLabelSx = { fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: palette.inkSoft };
const textFieldSx = { 
  "& .MuiInputBase-input": 
  { fontFamily: fontBody }, 
  "& .MuiInputLabel-root": 
  { fontFamily: fontBody }, 
  "& .MuiOutlinedInput-notchedOutline": 
  { borderColor: palette.rule }, 
  "& .MuiOutlinedInput-root": 
  { borderRadius: 1.5 }
};

const emptyFormData = { event_name: "", location_place: "", event_date: "", start_time: "", end_time: "", event_status: "", target_audience: ["All"], service_type: [], report_tags: ["MIDD"], details: "" };
const NOTES_PLACEHOLDER = "Anything staff should know: what to bring, who's leading, room changes, follow-ups…";
const AUDIENCES = ["All", "Youth", "Staff", "Elders", "Volunteers"];

// Event list sort options. "smart" is the default Upcoming / Past view.
const SORT_OPTIONS = [
  { value: "smart", label: "Upcoming / Past" },
  { value: "date_desc", label: "Date (newest first)" },
  { value: "date_asc", label: "Date (oldest first)" },
  { value: "name_asc", label: "Name (A–Z)" },
  { value: "name_desc", label: "Name (Z–A)" },
];

// Events can have several audiences. Always work with an array, even if older
// or cached data still has a single string like "Youth".
function toAudienceArray(value) {
  if (Array.isArray(value)) return value.length > 0 ? value : ["All"];
  if (typeof value === "string" && value.trim()) return [value];
  return ["All"];
}

// "All" can't be combined with specific groups:
// picking "All" clears the others; picking a group removes "All".
function applyAudienceSelection(prev, next, { allowEmpty = false } = {}) {
  const added = next.filter((a) => !prev.includes(a));
  if (added.includes("All")) return ["All"];
  const specific = next.filter((a) => a !== "All");
  if (specific.length > 0) return specific;
  return allowEmpty ? [] : ["All"];
}
// Report tags: which reports an event counts toward (one or more).
// "Exclude" = left out of reports, and can't be combined with other tags.
// Every Senior Villages event also counts for MIDD (not the other way around).
const REPORT_TAGS = [
  { value: "MIDD", label: "MIDD", color: "#3D6E8E" },
  { value: "Senior Villages", label: "Senior Villages", color: "#7A5C8F" },
  { value: "Caregiver", label: "Caregiver", color: "#2E7D7A" },
  { value: "Exclude", label: "Don't include in report", color: "#8A8F99" },
];
// Default: MIDD + Senior Villages for events with Elders in the audience, otherwise MIDD
function defaultReportTags(audience) {
  return toAudienceArray(audience).includes("Elders") ? ["MIDD", "Senior Villages"] : ["MIDD"];
}
// An event's tags as a clean array, in a fixed order
function toReportTags(value) {
  const list = Array.isArray(value) ? value : (typeof value === "string" && value ? [value] : []);
  return REPORT_TAGS.map((t) => t.value).filter((t) => list.includes(t));
}
// Picking "Exclude" clears the others; picking another tag removes "Exclude"
function applyReportTagSelection(prev, next, { allowEmpty = false } = {}) {
  const added = next.filter((t) => !prev.includes(t));
  if (added.includes("Exclude")) return ["Exclude"];
  const picked = next.filter((t) => t !== "Exclude");
  if (picked.includes("Senior Villages")) picked.push("MIDD"); // Senior Villages always includes MIDD
  const tags = toReportTags(picked);
  if (tags.length > 0) return tags;
  return allowEmpty ? [] : prev; // the form always keeps at least one tag
}
function reportTagColor(value) {
  return (REPORT_TAGS.find((t) => t.value === value) || {}).color || "#8A8F99";
}
function reportChipLabel(value) {
  return value === "Exclude" ? "Not in report" : value;
}
function ReportTagChips({ tags, fontBody }) {
  return toReportTags(tags).map((t) => (
    <Chip key={`rt-${t}`} label={reportChipLabel(t)} size="small" variant="outlined" sx={{ borderColor: reportTagColor(t), color: reportTagColor(t), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} />
  ));
}

// Exported so the People page can filter a person's events by the same list
export const SERVICE_TYPES = [ "Phone Call / Text Message", "Interpretation", "Transportation", "Survey", "Other Food Access", "In Home Support", "Health and Wellness", "Education and Personal Growth", "Cultural and Celebratory", "Service Connections", "Received Information", "Recreation and Socialization" ];

// ---------- Repeating events ----------
// Mirrors generateSeriesDates() in the backend events route, used here only to
// preview what will be created. The server is what actually creates the dates.
const SERIES_MAX_OCCURRENCES = 200;
const SERIES_MAX_DAYS = 731;
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function previewSeriesDates({ startDate, frequency, daysOfWeek, monthlyRule, ends, endDate, count }) {
  const DAY = 86400000;
  const parse = (s) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return null;
    const [y, m, d] = s.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCMonth() === m - 1 ? dt : null;
  };
  const add = (dt, n) => new Date(dt.getTime() + n * DAY);
  const ymd = (dt) => dt.toISOString().slice(0, 10);

  const start = parse(startDate);
  if (!start) return { error: "Pick the event date first." };
  const hardEnd = add(start, SERIES_MAX_DAYS);
  let end = hardEnd;
  let limit = SERIES_MAX_OCCURRENCES + 1;
  if (ends === "after") {
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1 || n > SERIES_MAX_OCCURRENCES) return { error: `Number of times must be between 1 and ${SERIES_MAX_OCCURRENCES}.` };
    limit = n;
  } else {
    end = parse(endDate);
    if (!end) return { error: "Pick an end date for the repeat." };
    if (end < start) return { error: "The repeat end date is before the event date." };
    if (end > hardEnd) return { error: "A repeating event can run for at most 2 years." };
  }

  const dates = [];
  if (frequency === "weekly" || frequency === "biweekly") {
    if (!daysOfWeek || daysOfWeek.length === 0) return { error: "Pick at least one day to repeat on." };
    const firstWeekStart = add(start, -start.getUTCDay());
    for (let d = start; d <= end && dates.length < limit; d = add(d, 1)) {
      const weekIndex = Math.floor((d - firstWeekStart) / (7 * DAY));
      if (frequency === "biweekly" && weekIndex % 2 !== 0) continue;
      if (daysOfWeek.includes(d.getUTCDay())) dates.push(ymd(d));
    }
  } else if (frequency === "monthly") {
    const dom = start.getUTCDate(), weekday = start.getUTCDay(), nth = Math.ceil(dom / 7);
    for (let i = 0; dates.length < limit; i++) {
      const ms = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
      if (ms > end) break;
      const y = ms.getUTCFullYear(), m = ms.getUTCMonth();
      let d;
      if (monthlyRule === "day_of_month") {
        d = new Date(Date.UTC(y, m, dom));
        if (d.getUTCMonth() !== m) continue;
      } else if (nth >= 5) {
        const last = new Date(Date.UTC(y, m + 1, 0));
        d = add(last, -((last.getUTCDay() - weekday + 7) % 7));
      } else {
        const first = new Date(Date.UTC(y, m, 1));
        d = add(first, ((weekday - first.getUTCDay() + 7) % 7) + (nth - 1) * 7);
      }
      if (d < start) continue;
      if (d > end) break;
      dates.push(ymd(d));
    }
  }
  if (dates.length > SERIES_MAX_OCCURRENCES) return { error: `That would create more than ${SERIES_MAX_OCCURRENCES} events. Pick an earlier end date.` };
  if (dates.length === 0) return { error: "No dates match these repeat settings." };
  return { dates };
}

// Labels for the two monthly options, based on the event date
function describeMonthlyOptions(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || "")) return { day_of_month: "Same date each month", nth_weekday: "Same weekday each month" };
  const day = parseInt(dateStr.slice(8), 10);
  const weekday = WEEKDAY_NAMES[new Date(`${dateStr}T00:00:00`).getDay()];
  const nth = Math.ceil(day / 7);
  const ordinal = ["first", "second", "third", "fourth"][nth - 1] || "last";
  return {
    day_of_month: `Monthly on day ${day}${day > 28 ? " (skips shorter months)" : ""}`,
    nth_weekday: `Monthly on the ${ordinal} ${weekday}`,
  };
}

export function serviceTypeColor(type) { const colors = { "Phone Call / Text Message": "#4A90E2", "Interpretation": "#9B59B6", "Transportation": "#E67E22", "Survey": palette.inkSoft, "Other Food Access": "#E74C3C", "In Home Support": palette.sage, "Health and Wellness": "#27AE60", "Education and Personal Growth": palette.brass, "Cultural and Celebratory": "#F1C40F", "Service Connections": "#34495E", "Received Information": "#95A5A6", "Recreation and Socialization": "#16A085"}; return colors[type] || palette.inkSoft; }
function statusColor(status) { return status === "Cancelled" ? "#B3423A" : status === "Completed" ? palette.inkSoft : palette.sage; }
function personTypeColor(type) { const colors = { "Staff": palette.ink, "Volunteer": palette.sage, "Youth": palette.brass, "Elder": "#7A5C8F" }; return colors[type] || palette.inkSoft; }
function audienceColor(audience) { const colors = { "Youth": palette.brass, "Staff": palette.ink, "Elders": "#7A5C8F", "Volunteers": palette.sage, "All": "#4A90E2" }; return colors[audience] || palette.inkSoft; }
function formatTime(timeStr) { return timeStr ? new Date(`1970-01-01T${timeStr}`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : ""; }

function formatLocalDisplayDate(dbDateString) {
  if (!dbDateString) return "";
  const [year, month, day] = dbDateString.split("T")[0].split("-");
  return `${parseInt(month)}/${parseInt(day)}/${year}`;
}

function getLocalDateString() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// ---------- Date range / quarter helpers ----------
// Q1 = Jan–Mar, Q2 = Apr–Jun, Q3 = Jul–Sep, Q4 = Oct–Dec
const QUARTERS = [
  { value: 1, label: "Q1", months: "Jan – Mar" },
  { value: 2, label: "Q2", months: "Apr – Jun" },
  { value: 3, label: "Q3", months: "Jul – Sep" },
  { value: 4, label: "Q4", months: "Oct – Dec" },
];

function getQuarterRange(year, quarter) {
  const pad = (n) => String(n).padStart(2, "0");
  const firstMonth = (quarter - 1) * 3 + 1;           // 1, 4, 7, 10
  const lastMonth = firstMonth + 2;                    // 3, 6, 9, 12
  const lastDay = new Date(year, lastMonth, 0).getDate(); // day 0 of next month = last day of this one
  return { start: `${year}-${pad(firstMonth)}-01`, end: `${year}-${pad(lastMonth)}-${pad(lastDay)}` };
}

function getCurrentQuarter() { return Math.floor(new Date().getMonth() / 3) + 1; }

function getYearOptions() {
  const thisYear = new Date().getFullYear();
  return Array.from({ length: 11 }, (_, i) => thisYear + 1 - i); // next year back 10 years
}

// Adds something (e.g. a spinner) before an Autocomplete's own end icons.
// MUI v7 passes input props as params.slotProps.input; older versions use params.InputProps.
function withEndAdornment(params, extra) {
  if (params.slotProps?.input) {
    const input = params.slotProps.input;
    return { slotProps: { ...params.slotProps, input: { ...input, endAdornment: <>{extra}{input.endAdornment}</> } } };
  }
  const input = params.InputProps || {};
  return { InputProps: { ...input, endAdornment: <>{extra}{input.endAdornment}</> } };
}

function DebouncedSearchInput({ searchTerm, setSearchTerm, sx }) {
  const [localSearch, setLocalSearch] = useState(searchTerm);
  useEffect(() => { const timer = setTimeout(() => { setSearchTerm(localSearch); }, 250); return () => clearTimeout(timer); }, [localSearch, setSearchTerm]);
  return <TextField fullWidth placeholder="Search events..." value={localSearch} onChange={(e) => setLocalSearch(e.target.value)} sx={sx} InputProps={{ startAdornment: (<InputAdornment position="start"><SearchIcon /></InputAdornment>) }} />;
}

function Events() {
  const navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [deletedEvents, setDeletedEvents] = useState([]); 
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState(eventMemory.viewMode);
  const [displayMode, setDisplayMode] = useState("list"); 
  
  const [showForm, setShowForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [detailsEvent, setDetailsEvent] = useState(null);
  
  const [statusFilter, setStatusFilter] = useState(eventMemory.statusFilter);
  const [audienceFilter, setAudienceFilter] = useState(eventMemory.audienceFilter);
  const [serviceTypeFilter, setServiceTypeFilter] = useState(eventMemory.serviceTypeFilter);
  const [searchTerm, setSearchTerm] = useState(eventMemory.searchTerm);
  
  const [deleteTarget, setDeleteTarget] = useState(null); 
  const [hardDeleteTarget, setHardDeleteTarget] = useState(null); 
  const [currentDate, setCurrentDate] = useState(new Date()); 
  const [calendarView, setCalendarView] = useState("month");

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  const [bulkRestoreConfirmOpen, setBulkRestoreConfirmOpen] = useState(false);
  const [isBulkRestoring, setIsBulkRestoring] = useState(false);
  const [bulkHardDeleteConfirmOpen, setBulkHardDeleteConfirmOpen] = useState(false);
  const [isBulkHardDeleting, setIsBulkHardDeleting] = useState(false);

  const [todayOnly, setTodayOnly] = useState(false);

  // Advanced search: date range or quarter
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [dateMode, setDateMode] = useState(eventMemory.dateMode ?? "range"); // "range" | "quarter"
  const [startDate, setStartDate] = useState(eventMemory.startDate ?? "");
  const [endDate, setEndDate] = useState(eventMemory.endDate ?? "");
  const [quarter, setQuarter] = useState(eventMemory.quarter ?? null);       // 1–4 or null
  const [quarterYear, setQuarterYear] = useState(eventMemory.quarterYear ?? new Date().getFullYear());

  const dateRangeInvalid = dateMode === "range" && startDate && endDate && startDate > endDate;

  // The single date range that is actually applied (both modes end up here)
  const activeRange = useMemo(() => {
    if (dateMode === "quarter") {
      return quarter ? getQuarterRange(quarterYear, quarter) : { start: "", end: "" };
    }
    if (dateRangeInvalid) return { start: "", end: "" };
    return { start: startDate, end: endDate };
  }, [dateMode, quarter, quarterYear, startDate, endDate, dateRangeInvalid]);

  const hasDateFilter = Boolean(activeRange.start || activeRange.end);

  const dateFilterLabel = useMemo(() => {
    if (!hasDateFilter) return "";
    if (dateMode === "quarter") return `Q${quarter} ${quarterYear} (${formatLocalDisplayDate(activeRange.start)} – ${formatLocalDisplayDate(activeRange.end)})`;
    if (activeRange.start && activeRange.end) return `${formatLocalDisplayDate(activeRange.start)} – ${formatLocalDisplayDate(activeRange.end)}`;
    if (activeRange.start) return `From ${formatLocalDisplayDate(activeRange.start)}`;
    return `Until ${formatLocalDisplayDate(activeRange.end)}`;
  }, [hasDateFilter, dateMode, quarter, quarterYear, activeRange]);

  // Upcoming / Past split for the list view.
  // Upcoming = today onward, soonest first. Past = today backward, most recent first.
  // An Advanced date filter overrides this (the chosen range is shown oldest first).
  const [timeView, setTimeView] = useState(eventMemory.timeView ?? "upcoming");
  // Sort options. "smart" (default) = the Upcoming / Past split.
  const [sortBy, setSortBy] = useState(eventMemory.sortBy ?? "smart");
  const splitByTime = viewMode === "active" && displayMode === "list" && !hasDateFilter && sortBy === "smart";
  const today = getLocalDateString();
  // Calendar view (no Advanced date filter): load the month being viewed,
  // plus a week either side so weeks that cross a month boundary are filled in.
  const isCalendarView = viewMode === "active" && displayMode === "calendar";
  const calendarMonthKey = `${currentDate.getFullYear()}-${currentDate.getMonth()}`;
  const calendarRange = useMemo(() => {
    const toStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const first = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1 - 7);
    const last = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0 + 7);
    return { start: toStr(first), end: toStr(last) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendarMonthKey]);

  const queryRange = useMemo(() => {
    if (isCalendarView && !hasDateFilter) return calendarRange;
    if (!splitByTime) return activeRange;
    return timeView === "upcoming" ? { start: today, end: "" } : { start: "", end: today };
  }, [isCalendarView, hasDateFilter, calendarRange, splitByTime, timeView, activeRange, today]);
  // Sort sent to the server: "asc" | "desc" (by date) | "name_asc" | "name_desc"
  const sortDir =
    sortBy === "date_desc" ? "desc" :
    sortBy === "date_asc" ? "asc" :
    sortBy === "name_asc" ? "name_asc" :
    sortBy === "name_desc" ? "name_desc" :
    (splitByTime && timeView === "past" ? "desc" : "asc");

  function clearDateFilter() {
    setStartDate(""); setEndDate(""); setQuarter(null);
  }

  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "error" });

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);   
  const [bulkEditDialogOpen, setBulkEditDialogOpen] = useState(false);
  const [bulkEditData, setBulkEditData] = useState({ event_status: "", target_audience: [], service_type: [], start_time: "", end_time: "", report_tags: [], details: "", details_mode: "append" });
  const [isBulkEditing, setIsBulkEditing] = useState(false);

  const bulkStartTimeRef = useRef(null);
  const bulkEndTimeRef = useRef(null);

  useEffect(() => { 
  if (viewMode === "active") {
    loadEvents(); 
  } else {
    loadDeletedEvents();
  }
}, [page, searchTerm, statusFilter, audienceFilter, serviceTypeFilter, viewMode, queryRange.start, queryRange.end, sortDir]);

useEffect(() => {
    eventMemory.viewMode = viewMode;
    eventMemory.statusFilter = statusFilter;
    eventMemory.audienceFilter = audienceFilter;
    eventMemory.serviceTypeFilter = serviceTypeFilter;
    eventMemory.searchTerm = searchTerm;
    eventMemory.dateMode = dateMode;
    eventMemory.startDate = startDate;
    eventMemory.endDate = endDate;
    eventMemory.quarter = quarter;
    eventMemory.quarterYear = quarterYear;
    eventMemory.timeView = timeView;
    eventMemory.sortBy = sortBy;
  }, [viewMode, statusFilter, audienceFilter, serviceTypeFilter, searchTerm, dateMode, startDate, endDate, quarter, quarterYear, timeView, sortBy]);

// Reset to Page 1 when any filter changes
useEffect(() => {
  setPage(1);
}, [searchTerm, statusFilter, audienceFilter, serviceTypeFilter, viewMode, queryRange.start, queryRange.end, sortDir]);

// Jump the calendar to the start of the chosen range
useEffect(() => {
  if (activeRange.start) setCurrentDate(new Date(`${activeRange.start}T00:00:00`));
}, [activeRange.start]);

  async function loadEvents() {
  setIsLoading(true);
  try {
      const result = await getEvents(isCalendarView ? 1 : page, isCalendarView ? 1000 : 50, searchTerm, statusFilter, audienceFilter, serviceTypeFilter, queryRange.start, queryRange.end, sortDir);
      setEvents(Array.isArray(result.data) ? result.data : []); 
      setTotalPages(result.totalPages || 1); 
  } 
  catch (error) { 
      console.error(error); 
      setEvents([]); // Fallback to empty array on network failure
  } 
  finally { setIsLoading(false); }
}

  async function loadDeletedEvents() {
    try { setDeletedEvents(await getDeletedEvents()); } catch (error) { console.error(error); }
  }

  const displayedDataset = viewMode === "active" ? events : deletedEvents;

  // Remember every event loaded so far, so a selection survives changing pages
  // (Edit Selected and Check In People act on all selected events, not just this page)
  const eventCacheRef = useRef(new Map());
  useEffect(() => { for (const e of events) eventCacheRef.current.set(e.event_id, e); }, [events]);
  const selectedEvents = Array.from(selectedIds).map((id) => eventCacheRef.current.get(id)).filter(Boolean);
  const [bulkCheckInOpen, setBulkCheckInOpen] = useState(false);

  const filteredEvents = useMemo(() => {

  if (!Array.isArray(displayedDataset)) return [];

  const matches = displayedDataset.filter((event) => {
    const matchesStatus = statusFilter === "All" || event.event_status === statusFilter;
    const matchesSearch = event.event_name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesAudience = audienceFilter === "Any" || toAudienceArray(event.target_audience).includes(audienceFilter);
    const matchesService = serviceTypeFilter === "All" || (Array.isArray(event.service_type) && event.service_type.includes(serviceTypeFilter));
    const eventDay = event.event_date.split("T")[0];
    const matchesToday = !todayOnly || eventDay === getLocalDateString();
    // YYYY-MM-DD strings compare correctly as plain strings
    const range = viewMode === "active" ? queryRange : activeRange;
    const matchesStart = !range.start || eventDay >= range.start;
    const matchesEnd = !range.end || eventDay <= range.end;
    return matchesStatus && matchesSearch && matchesAudience && matchesService && matchesToday && matchesStart && matchesEnd;
  });

  // Order by date + start time (Trash keeps the server's order)
  if (viewMode !== "active") return matches;
  const dateKey = (e) => `${e.event_date.split("T")[0]}T${e.start_time || "00:00"}`;
  const byDate = (a, b) => dateKey(a).localeCompare(dateKey(b));
  const byName = (a, b) => (a.event_name || "").localeCompare(b.event_name || "", undefined, { sensitivity: "base" }) || byDate(a, b);
  if (sortDir === "name_asc") return matches.sort(byName);
  if (sortDir === "name_desc") return matches.sort((a, b) => byName(b, a));
  return matches.sort((a, b) => sortDir === "desc" ? byDate(b, a) : byDate(a, b));
}, [displayedDataset, statusFilter, searchTerm, audienceFilter, serviceTypeFilter, todayOnly, activeRange, queryRange, sortDir, viewMode]);

  const calendarEvents = useMemo(() => {
    return filteredEvents.map((event) => {
      const dateString = event.event_date.split("T")[0];
      const startDate = new Date(`${dateString}T${event.start_time}`);
      const endDate = event.end_time ? new Date(`${dateString}T${event.end_time}`) : startDate;
      return { title: event.event_name, start: startDate, end: endDate, resource: event };
    });
  }, [filteredEvents]);

  function toggleSelectMode() { setSelectMode((prev) => !prev); setSelectedIds(new Set()); if (displayMode === "calendar") setDisplayMode("list"); }
  function toggleSelected(eventId) { setSelectedIds((prev) => { const next = new Set(prev); if (next.has(eventId)) next.delete(eventId); else next.add(eventId); return next; }); }
  function selectAllVisible() { setSelectedIds((prev) => { const allVisibleIds = filteredEvents.map((e) => e.event_id); return allVisibleIds.every((id) => prev.has(id)) && allVisibleIds.length > 0 ? new Set() : new Set(allVisibleIds); }); }

  async function handleBulkDelete() {
    if (selectedIds.size === 0) return;
    setIsBulkDeleting(true);
    try {
      await bulkDeleteEvents(Array.from(selectedIds));
      await loadEvents();
      await loadDeletedEvents();
      setSelectedIds(new Set());
      setSelectMode(false);
      setSnackbar({ open: true, message: "Events moved to trash.", severity: "success" });
    } catch (error) { setSnackbar({ open: true, message: "Failed to delete events.", severity: "error" }); } 
    finally { setIsBulkDeleting(false); setBulkDeleteConfirmOpen(false); }
  }

  async function handleBulkEditSubmit() {
    setIsBulkEditing(true);
    try {
      // 1. Figure out which fields were actually changed
      const payload = {};
      if (bulkEditData.event_status) payload.event_status = bulkEditData.event_status;
      if (bulkEditData.target_audience.length > 0) payload.target_audience = bulkEditData.target_audience;
      if (bulkEditData.start_time) payload.start_time = bulkEditData.start_time;
      if (bulkEditData.end_time) payload.end_time = bulkEditData.end_time;
      if (bulkEditData.service_type.length > 0) payload.service_type = bulkEditData.service_type;
      if (bulkEditData.report_tags.length > 0) payload.report_tags = bulkEditData.report_tags;
      const newNotes = bulkEditData.details.trim();

      if (Object.keys(payload).length === 0 && !newNotes) {
        setBulkEditDialogOpen(false);
        setIsBulkEditing(false);
        return; // Nothing to change
      }

      // 2. Get the full data for the selected events
      const eventsToUpdate = selectedEvents;

      // 3. Send a complete update for each event individually so the backend doesn't crash
      const updatePromises = eventsToUpdate.map(event => {
        // Merge the existing event data with the new fields you just typed in
        const mergedData = {
          ...event,
          event_date: event.event_date.split("T")[0],
          start_time: event.start_time ? event.start_time.slice(0, 5) : "",
          end_time: event.end_time ? event.end_time.slice(0, 5) : "",
          ...payload // This overwrites the old fields with your new changes
        };
        // Notes: either added below each event's existing notes, or replacing them
        if (newNotes) {
          mergedData.details = bulkEditData.details_mode === "replace"
            ? newNotes
            : [event.details, newNotes].filter((t) => t && t.trim()).join("\n\n");
        }
        return updateEvent(event.event_id, mergedData);
      });

      // Fire them all off to the database at the exact same time
      await Promise.all(updatePromises);
      await loadEvents();
      
      // Reset UI after success
      setSelectedIds(new Set());
      setSelectMode(false);
      setBulkEditDialogOpen(false);
      setBulkEditData({ event_status: "", target_audience: [], service_type: [], start_time: "", end_time: "", report_tags: [], details: "", details_mode: "append" });
      
      setSnackbar({ open: true, message: `Successfully updated ${selectedIds.size} events.`, severity: "success" });
    } catch (error) {
      console.error(error);
      setSnackbar({ open: true, message: "Failed to update events.", severity: "error" });
    } finally {
      setIsBulkEditing(false);
    }
  }

  async function handleBulkRestore() {
    if (selectedIds.size === 0) return;
    setIsBulkRestoring(true);
    try {
      await bulkRestoreEvents(Array.from(selectedIds));
      await loadEvents();
      await loadDeletedEvents();
      setSelectedIds(new Set());
      setSelectMode(false);
      setSnackbar({ open: true, message: "Events restored successfully.", severity: "success" });
    } catch (error) { 
      setSnackbar({ open: true, message: "Failed to restore events.", severity: "error" }); 
    } finally { 
      setIsBulkRestoring(false); 
      setBulkRestoreConfirmOpen(false); 
    }
  }

  async function handleBulkHardDelete() {
    if (selectedIds.size === 0) return;
    setIsBulkHardDeleting(true);
    try {
      await bulkHardDeleteEvents(Array.from(selectedIds));
      await loadDeletedEvents();
      setSelectedIds(new Set());
      setSelectMode(false);
      setSnackbar({ open: true, message: "Events permanently deleted.", severity: "success" });
    } catch (error) { 
      setSnackbar({ open: true, message: "Failed to delete events.", severity: "error" }); 
    } finally { 
      setIsBulkHardDeleting(false); 
      setBulkHardDeleteConfirmOpen(false); 
    }
  }

  function handleEventCSVUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    setIsImporting(true); setImportFeedback(null);
    Papa.parse(file, {
      header: true, skipEmptyLines: true,
      complete: async (results) => {
        try {
          const response = await api.post("/events/bulk", { eventsList: results.data });
          setImportFeedback({ type: "success", message: `Added ${response.data.eventsAdded} new events.` });
          loadEvents(); 
        } catch (err) { setImportFeedback({ type: "error", message: "Failed to import events CSV." }); } 
        finally { setIsImporting(false); }
      },
      error: () => { setImportFeedback({ type: "error", message: "Error parsing CSV." }); setIsImporting(false); }
    });
  }

  async function handleDelete(id) {
    try { await deleteEvent(id); await loadEvents(); await loadDeletedEvents(); setSnackbar({ open: true, message: "Event moved to trash.", severity: "success" }); } 
    catch (error) { console.error(error); }
  }

  async function handleRestore(id) {
    try { await restoreEvent(id); await loadEvents(); await loadDeletedEvents(); setSnackbar({ open: true, message: "Event restored!", severity: "success" }); } 
    catch (error) { setSnackbar({ open: true, message: "Failed to restore event.", severity: "error" }); }
  }

  async function handleHardDelete(id) {
    try { await hardDeleteEvent(id); await loadDeletedEvents(); setSnackbar({ open: true, message: "Event permanently deleted.", severity: "success" }); } 
    catch (error) { setSnackbar({ open: true, message: "Failed to permanently delete event.", severity: "error" }); }
  }

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 } }}>
      <Box sx={{ maxWidth: 900, mx: "auto" }}>
        
        <Card sx={{ mb: 3, borderRadius: 3, bgcolor: palette.ink, color: "#fff", boxShadow: "none", position: "relative", overflow: "hidden" }}>
          <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
          <CardContent sx={{ py: { xs: 3, md: 4 }, px: { xs: 3, md: 4 } }}>
            <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "flex-start", sm: "center" }} justifyContent="space-between" gap={3}>
              <Box>
                <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>KCSKCData</Typography>
                <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 26, md: 32 }, fontWeight: 700, mt: 1 }}>Events</Typography>
              </Box>

              <Stack direction="row" gap={2} alignItems="center" sx={{ width: { xs: "100%", sm: "auto" }, flexWrap: "wrap" }}>
                {/* Select Button is now available in both Active and Trash views */}
                <Button variant="outlined" onClick={toggleSelectMode} startIcon={<DoneAllIcon />} sx={{ borderRadius: 1.5, borderColor: selectMode ? palette.brass : "rgba(255,255,255,0.4)", color: palette.surface, textTransform: "none", fontFamily: fontBody, fontWeight: 600, bgcolor: selectMode ? "rgba(184, 132, 61, 0.2)" : "transparent", "&:hover": { borderColor: "#CC934A", bgcolor: "rgba(184, 132, 61, 0.1)" } }}>
                  {selectMode ? "Cancel Select" : "Select"}
                </Button>

                {viewMode === "active" && (
                  <>
                    <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => setImportDialogOpen(true)} sx={{ borderRadius: 1.5, borderColor: palette.brass, color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600, "&:hover": { bgcolor: palette.brassSoft, borderColor: palette.brass } }}>
                      Import Events CSV
                    </Button>
                    <Button variant="outlined" onClick={handleExportCSV} startIcon={<FileDownloadIcon />} sx={{ borderRadius: 1.5, borderColor: palette.brass, color: palette.surface, textTransform: "none", fontFamily: fontBody, fontWeight: 600, "&:hover": { borderColor: "#CC934A", bgcolor: "rgba(184, 132, 61, 0.1)" } }}>
                      Export CSV
                    </Button>
                    <Button variant="contained" startIcon={<EventIcon />} onClick={() => { setEditingEvent(null); setShowForm(true); }} sx={{ borderRadius: 1.5, bgcolor: palette.brass, color: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#CC934A", boxShadow: "none" } }}>
                      Create Event
                    </Button>
                  </>
                )}
              </Stack>
            </Stack>
          </CardContent>
        </Card>

        <BulkCheckInDialog
          open={bulkCheckInOpen}
          events={selectedEvents}
          onClose={() => setBulkCheckInOpen(false)}
          onDone={() => { setBulkCheckInOpen(false); setSelectedIds(new Set()); setSelectMode(false); }}
          setSnackbar={setSnackbar}
        />
        <EventFormDialog open={showForm} onClose={() => { setShowForm(false); setEditingEvent(null); }} onSuccess={() => { setShowForm(false); setEditingEvent(null); loadEvents(); }} editingEvent={editingEvent} setSnackbar={setSnackbar} />
        <EventDetailsDialog
          detailsEvent={detailsEvent}
          onClose={() => setDetailsEvent(null)}
          onSuccess={() => { setDetailsEvent(null); loadEvents(); }}
          onEdit={(ev) => { setDetailsEvent(null); setEditingEvent(ev); setShowForm(true); }}
          onOpenAttendance={(ev) => navigate("/attendance", { state: { preselectedEventId: ev.event_id } })}
          palette={palette} fontBody={fontBody} fontDisplay={fontDisplay} fontMono={fontMono} sectionLabelSx={sectionLabelSx} textFieldSx={textFieldSx} setSnackbar={setSnackbar} />

        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 2, mb: 2 }}>
          
          {/* Search & Filters Container */}
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2, flexGrow: 1 }}>
            <Box sx={{ flexGrow: 1, minWidth: { xs: "100%", sm: 220 } }}>
              <DebouncedSearchInput searchTerm={searchTerm} setSearchTerm={setSearchTerm} sx={{ width: "100%", ...textFieldSx }} />
            </Box>
            <FormControl size="small" sx={{ minWidth: 150, ...textFieldSx }}>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} sx={{ borderRadius: 1.5, bgcolor: palette.surface, height: 40 }}>
                <MenuItem value="All">All Status</MenuItem><MenuItem value="Scheduled">Scheduled</MenuItem><MenuItem value="Completed">Completed</MenuItem><MenuItem value="Cancelled">Cancelled</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 180, ...textFieldSx }}>
              <Select value={serviceTypeFilter} onChange={(e) => setServiceTypeFilter(e.target.value)} sx={{ borderRadius: 1.5, bgcolor: palette.surface, height: 40 }}>
                <MenuItem value="All">All Services</MenuItem>
                {SERVICE_TYPES.map((type) => ( <MenuItem key={type} value={type}>{type}</MenuItem> ))}
              </Select>
            </FormControl>
            {viewMode === "active" && displayMode === "list" && (
              <FormControl size="small" sx={{ minWidth: 190, ...textFieldSx }}>
                <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)} renderValue={(v) => `Sort: ${SORT_OPTIONS.find((o) => o.value === v)?.label}`} sx={{ borderRadius: 1.5, bgcolor: palette.surface, height: 40 }}>
                  {SORT_OPTIONS.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
                </Select>
              </FormControl>
            )}
            <Button
              variant="outlined"
              startIcon={<TuneIcon />}
              onClick={() => setShowAdvanced((prev) => !prev)}
              sx={{
                height: 40, borderRadius: 1.5, textTransform: "none", fontFamily: fontBody, fontWeight: 600,
                borderColor: showAdvanced || hasDateFilter ? palette.brass : palette.rule,
                color: showAdvanced || hasDateFilter ? palette.brass : palette.inkSoft,
                bgcolor: showAdvanced ? palette.brassSoft : palette.surface,
                "&:hover": { borderColor: palette.brass, bgcolor: palette.brassSoft },
              }}
            >
              Advanced{hasDateFilter ? " •" : ""}
            </Button>
          </Box>

          {/* Toggle Buttons Container */}
          <Box sx={{ display: "flex", gap: 1, flexShrink: 0 }}>
            <ToggleButtonGroup value={viewMode} exclusive onChange={(e, newMode) => { if (newMode !== null) { setViewMode(newMode); setSelectMode(false); if (newMode === 'trash') setDisplayMode('list'); } }} sx={{ bgcolor: palette.surface }}>
              <ToggleButton value="active" sx={{ px: 2, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Active Events</ToggleButton>
              <ToggleButton value="trash" sx={{ px: 2, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Trash</ToggleButton>
            </ToggleButtonGroup>

            {viewMode === "active" && (
              <ToggleButtonGroup value={displayMode} exclusive onChange={(e, newMode) => { if (newMode !== null) setDisplayMode(newMode); }} sx={{ bgcolor: palette.surface }}>
                <ToggleButton value="list" sx={{ px: 1.5 }}><ViewListIcon fontSize="small" /></ToggleButton>
                <ToggleButton value="calendar" sx={{ px: 1.5 }}><CalendarMonthIcon fontSize="small" /></ToggleButton>
              </ToggleButtonGroup>
            )}
          </Box>
        </Box>

        {/* Advanced Search: Date Range / Quarter */}
        {showAdvanced && (
          <Card variant="outlined" sx={{ mb: 2, borderRadius: 2, borderColor: palette.rule, boxShadow: "none" }}>
            <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1.5} sx={{ mb: 2 }}>
                <Typography sx={sectionLabelSx}>Filter by Date</Typography>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={dateMode}
                  onChange={(e, newMode) => { if (newMode !== null) setDateMode(newMode); }}
                  sx={{ "& .MuiToggleButton-root": { textTransform: "none", fontFamily: fontBody, fontWeight: 600, px: 2, "&.Mui-selected": { bgcolor: palette.brassSoft, color: palette.brass } } }}
                >
                  <ToggleButton value="range">Date Range</ToggleButton>
                  <ToggleButton value="quarter">Quarter</ToggleButton>
                </ToggleButtonGroup>
              </Stack>

              {dateMode === "range" ? (
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>From</Typography>
                    <TextField fullWidth size="small" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} sx={textFieldSx} />
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>To</Typography>
                    <TextField
                      fullWidth size="small" type="date" value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      error={Boolean(dateRangeInvalid)}
                      helperText={dateRangeInvalid ? "End date is before start date" : " "}
                      inputProps={{ min: startDate || undefined }}
                      sx={textFieldSx}
                    />
                  </Box>
                </Stack>
              ) : (
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ xs: "stretch", sm: "flex-end" }}>
                  <Box sx={{ minWidth: 120 }}>
                    <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>Year</Typography>
                    <FormControl fullWidth size="small" sx={textFieldSx}>
                      <Select value={quarterYear} onChange={(e) => setQuarterYear(e.target.value)} sx={{ bgcolor: palette.surface }}>
                        {getYearOptions().map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
                      </Select>
                    </FormControl>
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>Quarter</Typography>
                    <ToggleButtonGroup
                      exclusive
                      fullWidth
                      value={quarter}
                      onChange={(e, q) => setQuarter(q)} // clicking the selected quarter again clears it
                      sx={{ "& .MuiToggleButton-root": { textTransform: "none", fontFamily: fontBody, py: 0.75, flexDirection: "column", lineHeight: 1.2, borderColor: palette.rule, "&.Mui-selected": { bgcolor: palette.brassSoft, color: palette.brass } } }}
                    >
                      {QUARTERS.map((q) => (
                        <ToggleButton key={q.value} value={q.value}>
                          <Box component="span" sx={{ fontWeight: 700, fontSize: 14 }}>{q.label}</Box>
                          <Box component="span" sx={{ fontSize: 11, opacity: 0.8 }}>{q.months}</Box>
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </Box>
                  <Button
                    size="small"
                    onClick={() => { setQuarterYear(new Date().getFullYear()); setQuarter(getCurrentQuarter()); }}
                    sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600, whiteSpace: "nowrap", height: 40 }}
                  >
                    This Quarter
                  </Button>
                </Stack>
              )}

              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 2 }}>
                <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft }}>
                  {hasDateFilter ? `Showing: ${dateFilterLabel}` : "No date filter applied"}
                </Typography>
                <Button size="small" disabled={!hasDateFilter && !startDate && !endDate} onClick={clearDateFilter} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>
                  Clear dates
                </Button>
              </Stack>
            </CardContent>
          </Card>
        )}

        {/* Collapsed summary so you can see/clear the date filter without reopening the panel */}
        {!showAdvanced && hasDateFilter && (
          <Box sx={{ mb: 2 }}>
            <Chip
              label={dateFilterLabel}
              onDelete={clearDateFilter}
              onClick={() => setShowAdvanced(true)}
              icon={<CalendarMonthIcon sx={{ fontSize: 16 }} />}
              sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 13, bgcolor: palette.brassSoft, color: palette.ink, "& .MuiChip-icon": { color: palette.brass } }}
            />
          </Box>
        )}

        {/* Audience Filters Container */}
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 2, mb: 2 }}>
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, pb: 0.5 }}>
              {viewMode === "active" && displayMode === "list" && sortBy === "smart" && (
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={timeView}
                  disabled={hasDateFilter}
                  title={hasDateFilter ? "Clear the Advanced date filter to use Upcoming / Past" : undefined}
                  onChange={(e, next) => { if (next !== null) setTimeView(next); }}
                  sx={{ bgcolor: palette.surface, mr: 0.5, "& .MuiToggleButton-root": { textTransform: "none", fontFamily: fontBody, fontWeight: 600, fontSize: 13, px: 1.75, py: 0.4, borderColor: palette.rule, "&.Mui-selected": { bgcolor: palette.brassSoft, color: palette.brass } } }}
                >
                  <ToggleButton value="upcoming">Upcoming</ToggleButton>
                  <ToggleButton value="past">Past</ToggleButton>
                </ToggleButtonGroup>
              )}
              <Chip
                label="Today"
                onClick={() => setTodayOnly((prev) => !prev)}
                sx={{
                  fontFamily: fontBody, fontWeight: 600, fontSize: 13, cursor: "pointer", transition: "all 0.2s",
                  bgcolor: todayOnly ? palette.brass : "transparent",
                  color: todayOnly ? "#fff" : palette.inkSoft,
                  border: "1px solid",
                  borderColor: todayOnly ? palette.brass : palette.rule,
                  "&:hover": { bgcolor: todayOnly ? palette.brass : palette.brassSoft, borderColor: palette.brass }
                }}
              />
              {["Any", "All", "Youth", "Elders", "Staff"].map((group) => {
              const isSelected = audienceFilter === group;
              const groupColor = group === "Any" ? palette.ink : audienceColor(group);
              return ( <Chip key={group} label={group === "Any" ? "Show Everything" : group} onClick={() => setAudienceFilter(group)} sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 13, cursor: "pointer", transition: "all 0.2s", bgcolor: isSelected ? groupColor : "transparent", color: isSelected ? "#fff" : palette.inkSoft, border: "1px solid", borderColor: isSelected ? groupColor : palette.rule, "&:hover": { bgcolor: isSelected ? groupColor : groupColor + "1A", color: isSelected ? "#fff" : groupColor, borderColor: groupColor } }} /> );
            })}
          </Box>
          {selectMode && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, pl: { sm: 1 } }}>
              <Button size="small" onClick={selectAllVisible} sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>
                {filteredEvents.length > 0 && filteredEvents.every((e) => selectedIds.has(e.event_id)) ? "Deselect All" : "Select All"}
              </Button>
              <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>{selectedIds.size} selected</Typography>
            </Box>
          )}
        </Box>

        {selectMode && selectedIds.size > 0 && (
          <Card sx={{ 
            mb: 2, 
            borderRadius: 2, 
            bgcolor: palette.ink, 
            position: "sticky", 
            top: 16, 
            zIndex: 1100, 
            boxShadow: "0px 12px 24px rgba(0,0,0,0.3)"
            }}>
            <CardContent sx={{ py: 1.5, px: 2.5, "&:last-child": { pb: 1.5 } }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1.5}>
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, fontWeight: 600, color: "#fff" }}>{selectedIds.size} {selectedIds.size === 1 ? "event" : "events"} selected</Typography>
                <Stack direction="row" spacing={1.5}>
                  <Button size="small" onClick={() => setSelectedIds(new Set())} sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Clear</Button>
                  
                  {viewMode === "active" ? (
                    <>
                      <Button size="small" variant="contained" startIcon={<HowToRegIcon fontSize="small" />} onClick={() => setBulkCheckInOpen(true)} sx={{ bgcolor: palette.sage, color: "#fff", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#4A634A", boxShadow: "none" } }}>
                        Check In People
                      </Button>
                      <Button size="small" variant="contained" startIcon={<EditIcon fontSize="small" />} onClick={() => setBulkEditDialogOpen(true)} sx={{ bgcolor: palette.surface, color: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.rule, boxShadow: "none" } }}>
                        Edit Selected
                      </Button>
                      <Button size="small" variant="contained" startIcon={<DeleteIcon fontSize="small" />} onClick={() => setBulkDeleteConfirmOpen(true)} sx={{ bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>
                        Move to Trash
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button size="small" variant="contained" startIcon={<RestoreIcon fontSize="small" />} onClick={() => setBulkRestoreConfirmOpen(true)} sx={{ bgcolor: palette.sage, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#4A634A", boxShadow: "none" } }}>Restore</Button>
                      <Button size="small" variant="contained" startIcon={<DeleteIcon fontSize="small" />} onClick={() => setBulkHardDeleteConfirmOpen(true)} sx={{ bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>Delete Permanently</Button>
                    </>
                  )}
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        )}

        {isLoading ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", height: 400 }}>
            <CardContent sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%" }}><CircularProgress sx={{ color: palette.brass, mb: 2 }} /><Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14, fontWeight: 500 }}>Loading events...</Typography></CardContent>
          </Card>
        ) : displayMode === "calendar" && viewMode === "active" ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", height: 600 }}>
            <CardContent sx={{ p: 2, height: "100%" }}>
              <Calendar localizer={localizer} events={calendarEvents} startAccessor="start" endAccessor="end" date={currentDate} onNavigate={(newDate) => setCurrentDate(newDate)} view={calendarView} onView={(newView) => setCalendarView(newView)} style={{ height: "100%", fontFamily: fontBody }} onSelectEvent={(calEvent) => setDetailsEvent(calEvent.resource)} eventPropGetter={(event) => { const bgColor = audienceColor(toAudienceArray(event.resource.target_audience)[0]); return { style: { backgroundColor: bgColor, border: "none", borderRadius: "4px", fontSize: "12px", fontWeight: 600, color: "#fff" } }; }} />
            </CardContent>
          </Card>
        ) : (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
            <CardContent sx={{ p: 3 }}>
              <Typography sx={{ ...sectionLabelSx, mb: 1.5 }}>{splitByTime ? (timeView === "upcoming" ? "Upcoming Events" : "Past Events") : "Showing Events"} ({filteredEvents.length})</Typography>
              {filteredEvents.length === 0 ? (
                <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14 }}>{viewMode !== "active" ? "Trash is empty." : splitByTime ? (timeView === "upcoming" ? "No upcoming events." : "No past events.") : "No events found."}</Typography>
              ) : (
                <Stack divider={<Divider sx={{ borderColor: palette.rule }} />}>
                  {filteredEvents.map((event) => {
                    const isSelected = selectedIds.has(event.event_id);
                    return (
                      <Stack key={event.event_id} direction="row" alignItems="center" justifyContent="space-between" gap={1.5} onClick={() => selectMode ? toggleSelected(event.event_id) : (viewMode === "active" ? setDetailsEvent(event) : null)} sx={{ py: 2, px: isSelected ? 1.5 : 0, cursor: selectMode || viewMode === "active" ? "pointer" : "default", bgcolor: isSelected ? palette.brassSoft + "80" : "transparent", borderRadius: 1.5, transition: "all 0.2s ease", "&:hover .event-name": { color: selectMode || viewMode === "active" ? palette.brass : palette.ink }, flexWrap: "wrap"}}>
                      <Stack direction="row" alignItems="center" spacing={1.5} sx={{ minWidth: 0, flex: "1 1 auto" }}>
                      {selectMode && <Checkbox checked={isSelected} onChange={() => toggleSelected(event.event_id)} onClick={(e) => e.stopPropagation()} sx={{ color: palette.inkSoft, "&.Mui-checked": { color: palette.brass }, p: 0 }} />}
                        <Box sx={{ opacity: viewMode === "trash" ? 0.6 : 1, minWidth: 0, flex: 1 }}>
                            <Stack direction="row" alignItems="center" sx={{ flexWrap: "wrap", gap: 1, minWidth: 0 }}>
                              <Typography className="event-name" sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 18, color: palette.ink, transition: "color 0.15s" }}>{event.event_name}</Typography>
                              {event.event_status && <Chip label={event.event_status} size="small" sx={{ bgcolor: statusColor(event.event_status) + "1A", color: statusColor(event.event_status), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} />}
                              {toAudienceArray(event.target_audience).map((aud) => ( <Chip key={aud} label={aud} size="small" sx={{ bgcolor: audienceColor(aud) + "1A", color: audienceColor(aud), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} /> ))}
                              {Array.isArray(event.service_type) && event.service_type.map((type) => ( <Chip key={type} label={type} size="small" sx={{ bgcolor: serviceTypeColor(type) + "1A", color: serviceTypeColor(type), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} /> ))}
                              <ReportTagChips tags={event.report_tags} fontBody={fontBody} />
                            </Stack>
                            <Stack direction="row" alignItems="center" spacing={2} sx={{ mt: 1 }}>
                              <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{formatLocalDisplayDate(event.event_date)}</Typography>
                              <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{formatTime(event.start_time)}{event.end_time && ` – ${formatTime(event.end_time)}`}</Typography>
                              {event.location_place && ( <Stack direction="row" alignItems="center" spacing={0.5}><PlaceIcon sx={{ fontSize: 15, color: palette.inkSoft }} /><Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>{event.location_place}</Typography></Stack> )}
                            </Stack>
                          </Box>
                        </Stack>
                        
                        {viewMode === "active" && !selectMode && (
                          <Stack direction="row" spacing={0.5} onClick={(e) => e.stopPropagation()}>
                            <IconButton onClick={() => navigate("/attendance", { state: { preselectedEventId: event.event_id } })} title="Go to Attendance" sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}><GroupsIcon fontSize="small" /></IconButton>
                            <IconButton href={generateGoogleCalendarLink(event)} target="_blank" rel="noopener noreferrer" title="Add to Google Calendar" sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}><CalendarMonthIcon fontSize="small" /></IconButton>
                            <IconButton onClick={() => { setEditingEvent(event); setShowForm(true); }} sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}><EditIcon fontSize="small" /></IconButton>
                            <IconButton onClick={() => setDeleteTarget(event)} sx={{ color: palette.inkSoft, "&:hover": { color: "#B3423A", bgcolor: "#F5E3E1" } }}><DeleteIcon fontSize="small" /></IconButton>
                          </Stack>
                        )}
                        
                        {viewMode === "trash" && (
                          <Stack direction="row" spacing={1}>
                            <Button size="small" startIcon={<RestoreIcon />} onClick={() => handleRestore(event.event_id)} sx={{ textTransform: "none", color: palette.brass, fontWeight: 600, bgcolor: palette.brassSoft + "50", "&:hover": { bgcolor: palette.brassSoft } }}>Restore</Button>
                            <IconButton size="small" onClick={() => setHardDeleteTarget(event)} sx={{ color: palette.inkSoft, "&:hover": { color: "#B3423A", bgcolor: "#F5E3E1" } }}><DeleteIcon fontSize="small" /></IconButton>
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

        {totalPages > 1 && viewMode === "active" && displayMode === "list" && (
            <Stack alignItems="center" sx={{ mt: 4 }}>
                <Pagination 
                count={totalPages} 
                page={page} 
                onChange={(event, value) => setPage(value)} 
                sx={{
                    "& .MuiPaginationItem-root": { fontFamily: fontBody, fontWeight: 600 },
                    "& .Mui-selected": { bgcolor: palette.brass + " !important", color: palette.surface }
                }}
                />
            </Stack>
        )}

        <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete Event</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>Are you sure you want to delete <Box component="span" sx={{ fontWeight: 700 }}>{deleteTarget?.event_name}</Box>? It will be moved to the Trash.</Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button onClick={() => setDeleteTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button variant="contained" onClick={async () => { await handleDelete(deleteTarget.event_id); setDeleteTarget(null); }} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none" }}>Move to Trash</Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(hardDeleteTarget)} onClose={() => setHardDeleteTarget(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1, color: "#B3423A" }}>Permanent Delete</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>Are you sure you want to <strong>permanently delete</strong> {hardDeleteTarget?.event_name}? This will wipe its attendance history entirely and <strong>cannot be undone</strong>.</Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button onClick={() => setHardDeleteTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button variant="contained" onClick={async () => { await handleHardDelete(hardDeleteTarget.event_id); setHardDeleteTarget(null); }} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none" }}>Delete Permanently</Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Dialog open={bulkDeleteConfirmOpen} onClose={() => !isBulkDeleting && setBulkDeleteConfirmOpen(false)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete {selectedIds.size} {selectedIds.size === 1 ? "Event" : "Events"}</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to move <Box component="span" sx={{ fontWeight: 700 }}>{selectedIds.size}</Box> {selectedIds.size === 1 ? "event" : "events"} to the Trash?
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button disabled={isBulkDeleting} onClick={() => setBulkDeleteConfirmOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button disabled={isBulkDeleting} variant="contained" onClick={handleBulkDelete} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none" }}>
                {isBulkDeleting ? "Moving..." : "Move to Trash"}
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Dialog open={bulkRestoreConfirmOpen} onClose={() => !isBulkRestoring && setBulkRestoreConfirmOpen(false)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1, color: palette.sage }}>Restore {selectedIds.size} {selectedIds.size === 1 ? "Event" : "Events"}</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to restore <Box component="span" sx={{ fontWeight: 700 }}>{selectedIds.size}</Box> {selectedIds.size === 1 ? "event" : "events"} to the active list?
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button disabled={isBulkRestoring} onClick={() => setBulkRestoreConfirmOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button disabled={isBulkRestoring} variant="contained" onClick={handleBulkRestore} sx={{ borderRadius: 1.5, bgcolor: palette.sage, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#4A634A" } }}>
                {isBulkRestoring ? "Restoring..." : "Restore"}
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Dialog open={bulkHardDeleteConfirmOpen} onClose={() => !isBulkHardDeleting && setBulkHardDeleteConfirmOpen(false)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1, color: "#B3423A" }}>Permanent Delete {selectedIds.size} {selectedIds.size === 1 ? "Event" : "Events"}</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to <strong>permanently delete</strong> <Box component="span" sx={{ fontWeight: 700 }}>{selectedIds.size}</Box> {selectedIds.size === 1 ? "event" : "events"}? This cannot be undone.
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button disabled={isBulkHardDeleting} onClick={() => setBulkHardDeleteConfirmOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button disabled={isBulkHardDeleting} variant="contained" onClick={handleBulkHardDelete} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C" } }}>
                {isBulkHardDeleting ? "Deleting..." : "Delete Permanently"}
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Dialog open={bulkEditDialogOpen} onClose={() => !isBulkEditing && setBulkEditDialogOpen(false)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Bulk Edit {selectedIds.size} Events</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, mb: 3 }}>
              Leave a field blank if you do not want to change it. Any changes made here will overwrite the existing values for all <Box component="span" sx={{ fontWeight: 700 }}>{selectedIds.size}</Box> selected events.
            </Typography>

            <Stack spacing={3}>

              <Stack direction="row" spacing={2}>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>Start Time</Typography>
                  <TextField 
                    fullWidth type="time" inputRef={bulkStartTimeRef} 
                    value={bulkEditData.start_time} 
                    onChange={(e) => setBulkEditData({ ...bulkEditData, start_time: e.target.value })} 
                    sx={textFieldSx} 
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton edge="end" onClick={() => bulkStartTimeRef.current?.showPicker()}>
                            <AccessTimeIcon sx={{ color: palette.inkSoft }} />
                          </IconButton>
                        </InputAdornment>
                      )
                    }}
                  />
                </Box>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>End Time</Typography>
                  <TextField 
                    fullWidth type="time" inputRef={bulkEndTimeRef} 
                    value={bulkEditData.end_time} 
                    onChange={(e) => setBulkEditData({ ...bulkEditData, end_time: e.target.value })} 
                    sx={textFieldSx} 
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton edge="end" onClick={() => bulkEndTimeRef.current?.showPicker()}>
                            <AccessTimeIcon sx={{ color: palette.inkSoft }} />
                          </IconButton>
                        </InputAdornment>
                      )
                    }}
                  />
                </Box>
              </Stack>
              <Box>
                <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>Event Status</Typography>
                <FormControl fullWidth sx={textFieldSx}>
                  <Select value={bulkEditData.event_status} onChange={(e) => setBulkEditData({ ...bulkEditData, event_status: e.target.value })} displayEmpty>
                    <MenuItem value=""><em>-- No Change --</em></MenuItem>
                    <MenuItem value="Scheduled">Scheduled</MenuItem>
                    <MenuItem value="Completed">Completed</MenuItem>
                    <MenuItem value="Cancelled">Cancelled</MenuItem>
                  </Select>
                </FormControl>
              </Box>

              <Box>
                <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>Report Tags (Overwrites existing)</Typography>
                <FormControl fullWidth sx={textFieldSx}>
                  <Select
                    multiple
                    displayEmpty
                    value={bulkEditData.report_tags}
                    onChange={(e) => {
                      const next = typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value;
                      setBulkEditData((prev) => ({ ...prev, report_tags: applyReportTagSelection(prev.report_tags, next, { allowEmpty: true }) }));
                    }}
                    renderValue={(selected) => selected.length === 0
                      ? <em>-- No Change --</em>
                      : <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}><ReportTagChips tags={selected} fontBody={fontBody} /></Box>}
                  >
                    {REPORT_TAGS.map((t) => {
                      const lockedMidd = t.value === "MIDD" && bulkEditData.report_tags.includes("Senior Villages");
                      return (
                        <MenuItem key={t.value} value={t.value} disabled={lockedMidd}>
                          <Checkbox checked={bulkEditData.report_tags.includes(t.value)} sx={{ color: palette.brass }} />
                          <ListItemText primary={t.label} secondary={lockedMidd ? "Included with Senior Villages" : null} primaryTypographyProps={{ fontFamily: fontBody }} />
                        </MenuItem>
                      );
                    })}
                  </Select>
                </FormControl>
              </Box>

              <Box>
                <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>Target Audience (Overwrites existing)</Typography>
                <FormControl fullWidth sx={textFieldSx}>
                  <Select
                    multiple
                    displayEmpty
                    value={bulkEditData.target_audience}
                    onChange={(e) => {
                      const next = typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value;
                      setBulkEditData((prev) => ({ ...prev, target_audience: applyAudienceSelection(prev.target_audience, next, { allowEmpty: true }) }));
                    }}
                    renderValue={(selected) => {
                      if (selected.length === 0) return <em>-- No Change --</em>;
                      return <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>{selected.map((v) => <Chip key={v} label={v} size="small" sx={{ bgcolor: audienceColor(v) + "1A", color: audienceColor(v), fontWeight: 600 }} />)}</Box>;
                    }}
                  >
                    {AUDIENCES.map((aud) => (
                      <MenuItem key={aud} value={aud}>
                        <Checkbox checked={bulkEditData.target_audience.indexOf(aud) > -1} sx={{ color: palette.brass }} />
                        <ListItemText primary={aud} primaryTypographyProps={{ fontFamily: fontBody }} />
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>

              <Box>
                <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 0.75, flexWrap: "wrap", gap: 1 }}>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, ml: 0.5 }}>Notes / Details</Typography>
                  <ToggleButtonGroup
                    size="small" exclusive
                    value={bulkEditData.details_mode}
                    onChange={(e, mode) => { if (mode) setBulkEditData((prev) => ({ ...prev, details_mode: mode })); }}
                    sx={{ "& .MuiToggleButton-root": { textTransform: "none", fontFamily: fontBody, fontWeight: 600, fontSize: 12, px: 1.25, py: 0.25, borderColor: palette.rule, "&.Mui-selected": { bgcolor: palette.brassSoft, color: palette.brass } } }}
                  >
                    <ToggleButton value="append">Add to existing</ToggleButton>
                    <ToggleButton value="replace">Replace existing</ToggleButton>
                  </ToggleButtonGroup>
                </Stack>
                <TextField
                  fullWidth multiline minRows={2} maxRows={8}
                  value={bulkEditData.details}
                  onChange={(e) => setBulkEditData((prev) => ({ ...prev, details: e.target.value }))}
                  placeholder="Leave blank for no change"
                  helperText={bulkEditData.details.trim()
                    ? (bulkEditData.details_mode === "replace" ? "Each selected event's notes will be replaced with this." : "This will be added below each selected event's notes.")
                    : " "}
                  sx={textFieldSx}
                />
              </Box>

              <Box>
                <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>Service Types (Overwrites existing)</Typography>
                <FormControl fullWidth sx={textFieldSx}>
                  <Select
                    multiple
                    displayEmpty
                    value={bulkEditData.service_type}
                    onChange={(e) => setBulkEditData({ ...bulkEditData, service_type: typeof e.target.value === 'string' ? e.target.value.split(',') : e.target.value })}
                    renderValue={(selected) => {
                      if (selected.length === 0) return <em>-- No Change --</em>;
                      return <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>{selected.map((v) => <Chip key={v} label={v} size="small" sx={{ bgcolor: palette.brassSoft, color: palette.brass, fontWeight: 600 }} />)}</Box>;
                    }}
                  >
                    {SERVICE_TYPES.map((type) => (
                      <MenuItem key={type} value={type}>
                        <Checkbox checked={bulkEditData.service_type.indexOf(type) > -1} sx={{ color: palette.brass }} />
                        <ListItemText primary={type} primaryTypographyProps={{ fontFamily: fontBody }} />
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>
            </Stack>

            <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 4 }}>
              <Button disabled={isBulkEditing} onClick={() => setBulkEditDialogOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button disabled={isBulkEditing} variant="contained" onClick={handleBulkEditSubmit} sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass } }}>
                {isBulkEditing ? "Saving..." : "Apply Changes"}
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Dialog open={importDialogOpen} onClose={() => setImportDialogOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Migrate Events</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, mb: 3 }}>Upload a CSV with <strong>Subject</strong>, <strong>Activity Date</strong>, <strong>Activity Status</strong>, and <strong>Service Types</strong>. An optional <strong>Description</strong> (or <strong>Notes</strong>) column becomes each event's notes.</Typography>
            {importFeedback && <Alert severity={importFeedback.type} sx={{ mb: 3, fontFamily: fontBody }}>{importFeedback.message}</Alert>}
            <Stack direction="row" spacing={2} alignItems="center">
              <Button variant="contained" component="label" disabled={isImporting} sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
                {isImporting ? "Processing..." : "Select CSV File"} <input type="file" accept=".csv" hidden onChange={handleEventCSVUpload} />
              </Button>
              <Button onClick={() => setImportDialogOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Close</Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Snackbar open={snackbar.open} autoHideDuration={5000} onClose={() => setSnackbar({ ...snackbar, open: false })} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
          <Alert onClose={() => setSnackbar({ ...snackbar, open: false })} severity={snackbar.severity} variant="filled" sx={{ width: "100%", fontFamily: fontBody, fontWeight: 600, borderRadius: 2 }}>{snackbar.message}</Alert>
        </Snackbar>
      </Box>
    </Box>
  );
}

function EventDetailsDialog({ detailsEvent, onClose, onSuccess, onEdit, onOpenAttendance, palette, fontBody, fontDisplay, fontMono, sectionLabelSx, textFieldSx, setSnackbar }) {
  const [detailsDraft, setDetailsDraft] = useState("");
  const [detailsAttendance, setDetailsAttendance] = useState([]);
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [attendanceDeleteTarget, setAttendanceDeleteTarget] = useState(null);

  // Add-a-person search (check someone in without leaving this dialog)
  const [personQuery, setPersonQuery] = useState("");
  const [personResults, setPersonResults] = useState([]);
  const [isSearchingPeople, setIsSearchingPeople] = useState(false);
  const [addingPersonId, setAddingPersonId] = useState(null);

  // Per-check-in services editing
  const [servicesTarget, setServicesTarget] = useState(null);
  const [servicesDraft, setServicesDraft] = useState([]);
  const [isSavingServices, setIsSavingServices] = useState(false);

  // Edit a person's info by clicking their name
  const [editPersonId, setEditPersonId] = useState(null);

  // Check several people in at once
  const [bulkCheckInOpen, setBulkCheckInOpen] = useState(false);

  useEffect(() => {
    if (detailsEvent) {
      setDetailsDraft(detailsEvent.details || "");
      getAttendanceByEvent(detailsEvent.event_id).then(setDetailsAttendance).catch(() => setDetailsAttendance([]));
    } else { setDetailsDraft(""); setDetailsAttendance([]); }
    setPersonQuery(""); setPersonResults([]); setServicesTarget(null);
  }, [detailsEvent]);

  // Debounced server-side people search
  useEffect(() => {
    const query = personQuery.trim();
    if (!query) { setPersonResults([]); setIsSearchingPeople(false); return; }
    setIsSearchingPeople(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchPeople(query);
        setPersonResults(Array.isArray(results) ? results.slice(0, 6) : []);
      } catch (error) {
        console.error("Person search failed:", error);
        setPersonResults([]);
      } finally {
        setIsSearchingPeople(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [personQuery]);

  async function refreshAttendance() {
    if (!detailsEvent) return;
    try { setDetailsAttendance(await getAttendanceByEvent(detailsEvent.event_id)); } catch { /* keep current list */ }
  }

  function isAlreadyCheckedIn(person) {
    return detailsAttendance.some((r) =>
      (r.person_id != null && r.person_id === person.person_id) ||
      (r.person_id == null && r.first_name === person.first_name && r.last_name === person.last_name)
    );
  }

  async function handleAddPerson(person) {
    if (!detailsEvent) return;
    setAddingPersonId(person.person_id);
    try {
      await createAttendance(person.qr_token, detailsEvent.event_id);
      await refreshAttendance();
      setPersonQuery("");
      setSnackbar({ open: true, message: `${person.first_name} ${person.last_name} checked in.`, severity: "success" });
    } catch (error) {
      const msg = error.response?.status === 409 ? "Already checked in to this event." : "Failed to check in.";
      setSnackbar({ open: true, message: msg, severity: error.response?.status === 409 ? "warning" : "error" });
    } finally {
      setAddingPersonId(null);
    }
  }

  function openServicesEditor(record) {
    setServicesTarget(record);
    setServicesDraft(Array.isArray(record.additional_services) ? record.additional_services : []);
  }

  async function handleSaveServices() {
    if (!servicesTarget) return;
    setIsSavingServices(true);
    try {
      await updateAttendance(servicesTarget.attendance_id, servicesDraft);
      await refreshAttendance();
      setServicesTarget(null);
      setSnackbar({ open: true, message: "Services updated.", severity: "success" });
    } catch (error) {
      console.error("Failed to update services", error);
      setSnackbar({ open: true, message: "Failed to update services.", severity: "error" });
    } finally {
      setIsSavingServices(false);
    }
  }

  async function handleSaveDetails() {
    if (!detailsEvent) return;
    setIsSavingDetails(true);
    try {
      await updateEvent(detailsEvent.event_id, { ...detailsEvent, event_date: detailsEvent.event_date.split("T")[0], start_time: detailsEvent.start_time.slice(0, 5), end_time: detailsEvent.end_time ? detailsEvent.end_time.slice(0, 5) : "", target_audience: toAudienceArray(detailsEvent.target_audience), details: detailsDraft });
      onSuccess();
    } catch (error) { alert("Unable to save details."); } finally { setIsSavingDetails(false); }
  }

  function handleDownloadCSV() {
    if (detailsAttendance.length === 0) return;
    const csvContent = ["First Name,Last Name,Person Type,Check-In Time\n" + detailsAttendance.map(r => `"${r.first_name}","${r.last_name}","${r.person_type || "N/A"}","${new Date(r.check_in_time).toLocaleString()}"`).join("\n")];
    const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob(csvContent, { type: "text/csv;charset=utf-8;" }));
    link.setAttribute("download", `${detailsEvent.event_name}_Attendance.csv`); document.body.appendChild(link); link.click(); document.body.removeChild(link);
  }

  async function handleDeleteAttendance() {
    if (!attendanceDeleteTarget || !detailsEvent) return;
    try {
      await deleteAttendance(attendanceDeleteTarget.attendance_id);
      const refreshed = await getAttendanceByEvent(detailsEvent.event_id);
      setDetailsAttendance(refreshed);
      setSnackbar({ open: true, message: "Check-in removed.", severity: "success" });
    } catch (error) {
      console.error("Delete Error:", error);
      setSnackbar({ open: true, message: "Failed to remove check-in.", severity: "error" });
    } finally {
      setAttendanceDeleteTarget(null);
    }
}

  const actionButtonSx = { borderRadius: 1.5, textTransform: "none", fontFamily: fontBody, fontWeight: 600, borderColor: palette.rule, color: palette.ink, "&:hover": { borderColor: palette.brass, bgcolor: palette.brassSoft } };

  return (
    <Dialog open={Boolean(detailsEvent)} onClose={onClose} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogContent sx={{ p: 4, position: "relative" }}>
        <IconButton onClick={onClose} sx={{ position: "absolute", top: 12, right: 12, color: palette.inkSoft }}><CloseIcon fontSize="small" /></IconButton>
        {detailsEvent && (
          <>
            <Typography sx={{ ...sectionLabelSx, mb: 0.5 }}>Event Details</Typography>
            <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 24, color: palette.ink, mb: 1 }}>{detailsEvent.event_name}</Typography>
            <Stack direction="row" alignItems="center" spacing={2} sx={{ mb: 1.5, flexWrap: "wrap" }}>
              <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{formatLocalDisplayDate(detailsEvent.event_date)}</Typography>
              <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{formatTime(detailsEvent.start_time)}{detailsEvent.end_time && ` – ${formatTime(detailsEvent.end_time)}`}</Typography>
              {detailsEvent.location_place && (
                <Stack direction="row" alignItems="center" spacing={0.5}><PlaceIcon sx={{ fontSize: 15, color: palette.inkSoft }} /><Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>{detailsEvent.location_place}</Typography></Stack>
              )}
            </Stack>
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, mb: 2 }}>
              {detailsEvent.event_status && <Chip label={detailsEvent.event_status} size="small" sx={{ bgcolor: statusColor(detailsEvent.event_status) + "1A", color: statusColor(detailsEvent.event_status), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} />}
              {toAudienceArray(detailsEvent.target_audience).map((aud) => ( <Chip key={aud} label={aud} size="small" sx={{ bgcolor: audienceColor(aud) + "1A", color: audienceColor(aud), fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} /> ))}
              <ReportTagChips tags={detailsEvent.report_tags} fontBody={fontBody} />
            </Stack>

            {/* Quick actions */}
            <Stack direction="row" spacing={1} sx={{ mb: 3, flexWrap: "wrap", rowGap: 1 }}>
              <Button size="small" variant="outlined" startIcon={<EditIcon fontSize="small" />} onClick={() => onEdit && onEdit(detailsEvent)} sx={actionButtonSx}>Edit Event</Button>
              <Button size="small" variant="outlined" startIcon={<GroupsIcon fontSize="small" />} onClick={() => onOpenAttendance && onOpenAttendance(detailsEvent)} sx={actionButtonSx}>Open Check-In Page</Button>
            </Stack>

            <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 1 }}>Notes / Details</Typography>
            <TextField fullWidth multiline minRows={3} value={detailsDraft} onChange={(e) => setDetailsDraft(e.target.value)} sx={textFieldSx} />
            <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1, mb: 3 }}>
              <Button size="small" variant="contained" disabled={isSavingDetails} onClick={handleSaveDetails} sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none" }}>{isSavingDetails ? "Saving…" : "Save Notes"}</Button>
            </Stack>
            <Divider sx={{ borderColor: palette.rule, mb: 2 }} />
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
              <Stack direction="row" alignItems="center" spacing={1}><GroupsIcon sx={{ fontSize: 18, color: palette.inkSoft }} /><Typography sx={sectionLabelSx}>Attendance ({detailsAttendance.length})</Typography></Stack>
              <Stack direction="row" spacing={0.5}>
                <Button size="small" startIcon={<HowToRegIcon />} onClick={() => setBulkCheckInOpen(true)} sx={{ color: palette.sage, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Check in several</Button>
                {detailsAttendance.length > 0 && <Button size="small" startIcon={<DownloadIcon />} onClick={handleDownloadCSV} sx={{ color: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Download</Button>}
              </Stack>
            </Stack>

            {/* Add someone to this event */}
            <TextField
              fullWidth size="small"
              placeholder="Add someone — search by name or member ID…"
              value={personQuery}
              onChange={(e) => setPersonQuery(e.target.value)}
              sx={{ ...textFieldSx, mb: 1 }}
              InputProps={{
                startAdornment: (<InputAdornment position="start"><SearchIcon sx={{ color: palette.inkSoft, fontSize: 20 }} /></InputAdornment>),
                endAdornment: personQuery ? (<InputAdornment position="end"><IconButton size="small" onClick={() => setPersonQuery("")}><CloseIcon fontSize="small" /></IconButton></InputAdornment>) : null,
              }}
            />
            {personQuery.trim() !== "" && (
              <Stack spacing={0.25} sx={{ mb: 1.5, p: 0.5, borderRadius: 1.5, border: `1px solid ${palette.rule}` }}>
                {isSearchingPeople ? (
                  <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft, p: 1 }}>Searching…</Typography>
                ) : personResults.length === 0 ? (
                  <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft, p: 1 }}>No matches found.</Typography>
                ) : [
                  <Typography key="edit-tip" sx={{ fontFamily: fontBody, fontSize: 12, color: palette.inkSoft, fontStyle: "italic", px: 1, pt: 0.5 }}>
                    Tip: click a name to edit that person's info.
                  </Typography>,
                  ...personResults.map((person) => {
                  const checkedIn = isAlreadyCheckedIn(person);
                  return (
                    <Stack key={person.person_id} direction="row" alignItems="center" justifyContent="space-between" sx={{ py: 0.75, px: 1, borderRadius: 1, "&:hover": { bgcolor: palette.brassSoft } }}>
                      <Stack direction="row" alignItems="center" spacing={1}>
                        <Typography onClick={() => setEditPersonId(person.person_id)} title="Edit this person's info" sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 14, color: palette.ink, ...clickableNameSx }}>{person.first_name} {person.last_name}</Typography>
                        {person.member_id &&<Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft }}>ID {person.member_id}</Typography>}
                        {person.person_type && <Chip label={person.person_type} size="small" sx={{ bgcolor: personTypeColor(person.person_type) + "1A", color: personTypeColor(person.person_type), fontFamily: fontBody, fontWeight: 600, fontSize: 11, height: 20 }} />}
                      </Stack>
                      {checkedIn ? (
                        <Chip label="Checked In" size="small" sx={{ bgcolor: palette.sage + "1A", color: palette.sage, fontFamily: fontBody, fontWeight: 600, fontSize: 12 }} />
                      ) : (
                        <Button size="small" variant="contained" disabled={addingPersonId === person.person_id} onClick={() => handleAddPerson(person)} sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, fontSize: 12, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
                          {addingPersonId === person.person_id ? "Adding…" : "Check In"}
                        </Button>
                      )}
                    </Stack>
                  );
                })]}
              </Stack>
            )}

            {detailsAttendance.length > 0 && (
              <Typography sx={{ fontFamily: fontBody, fontSize: 12, color: palette.inkSoft, fontStyle: "italic", mb: 0.5 }}>
                Tip: click a person's name to edit their info.
              </Typography>
            )}
            <Stack divider={<Divider sx={{ borderColor: palette.rule }} />} sx={{ maxHeight: 280, overflowY: "auto" }}>
              {detailsAttendance.length === 0 && (
                <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft, py: 1 }}>No one checked in yet.</Typography>
              )}
              {detailsAttendance.map((r) => (
                <Stack key={r.attendance_id} direction="row" alignItems="center" justifyContent="space-between" sx={{ py: 1 }}>
                  <Box sx={{ minWidth: 0, pr: 1 }}>
                    <Typography
                      onClick={() => r.person_id != null && setEditPersonId(r.person_id)}
                      title={r.person_id != null ? "Edit this person's info" : undefined}
                      sx={{ fontFamily: fontBody, fontSize: 14, color: palette.ink, ...(r.person_id != null ? clickableNameSx : {}) }}
                    >
                      {r.first_name} {r.last_name}
                    </Typography>
                    {Array.isArray(r.additional_services) && r.additional_services.length > 0 && (
                      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
                        {r.additional_services.map((svc) => <Chip key={svc} label={svc} size="small" sx={{ bgcolor: palette.brassSoft, color: palette.brass, fontSize: 10, fontWeight: 600, height: 20 }} />)}
                      </Stack>
                    )}
                  </Box>
                  <Stack direction="row" alignItems="center" spacing={0.5} sx={{ flexShrink: 0 }}>
                    <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft }}>{new Date(r.check_in_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Typography>
                    <IconButton size="small" title="Edit services" onClick={() => openServicesEditor(r)} sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" title="Remove check-in" onClick={() => setAttendanceDeleteTarget(r)} sx={{ color: palette.inkSoft, "&:hover": { color: "#B3423A", bgcolor: "#F5E3E1" } }}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                </Stack>
              ))}
                        </Stack>
          </>
        )}
      </DialogContent>

      <BulkCheckInDialog
        open={bulkCheckInOpen}
        events={detailsEvent ? [detailsEvent] : []}
        alreadyInIds={new Set(detailsAttendance.map((r) => r.person_id).filter((id) => id != null))}
        onClose={() => setBulkCheckInOpen(false)}
        onDone={() => { setBulkCheckInOpen(false); refreshAttendance(); }}
        setSnackbar={setSnackbar}
      />

      <EditPersonByIdDialog
        personId={editPersonId}
        onClose={() => setEditPersonId(null)}
        onSaved={(updated) => {
          setEditPersonId(null);
          refreshAttendance(); // updated name shows in the attendance list
          // Also update the name in any open search results
          if (updated?.person_id != null) {
            setPersonResults((prev) => prev.map((p) => (p.person_id === updated.person_id ? { ...p, ...updated } : p)));
          }
        }}
        setSnackbar={setSnackbar}
      />

      {/* Edit services for one check-in */}
      <Dialog open={Boolean(servicesTarget)} onClose={() => !isSavingServices && setServicesTarget(null)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogContent sx={{ p: 4 }}>
          <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Individual Services</Typography>
          <Typography sx={{ fontFamily: fontDisplay, fontSize: 22, fontWeight: 700, color: palette.ink, mb: 3 }}>{servicesTarget?.first_name} {servicesTarget?.last_name}</Typography>
          <FormControl fullWidth sx={textFieldSx}>
            <Select
              multiple
              displayEmpty
              value={servicesDraft}
              onChange={(e) => setServicesDraft(typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value)}
              renderValue={(selected) => selected.length === 0
                ? <em>No services</em>
                : <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>{selected.map((v) => <Chip key={v} label={v} size="small" sx={{ bgcolor: palette.brassSoft, color: palette.brass, fontWeight: 600 }} />)}</Box>}
            >
              {SERVICE_TYPES.map((service) => (
                <MenuItem key={service} value={service}>
                  <Checkbox checked={servicesDraft.indexOf(service) > -1} sx={{ color: palette.brass, "&.Mui-checked": { color: palette.brass } }} />
                  <ListItemText primary={service} primaryTypographyProps={{ fontFamily: fontBody }} />
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 4 }}>
            <Button disabled={isSavingServices} onClick={() => setServicesTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
            <Button variant="contained" disabled={isSavingServices} onClick={handleSaveServices} sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
              {isSavingServices ? "Saving…" : "Save Services"}
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(attendanceDeleteTarget)} onClose={() => setAttendanceDeleteTarget(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogContent sx={{ p: 4 }}>
          <Typography sx={{ ...sectionLabelSx, mb: 1, color: "#B3423A" }}>Remove Check-in</Typography>
          <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
            Are you sure you want to remove the check-in for <Box component="span" sx={{ fontWeight: 700 }}>{attendanceDeleteTarget?.first_name} {attendanceDeleteTarget?.last_name}</Box>? This cannot be undone.
          </Typography>
          <Stack direction="row" spacing={1.5} justifyContent="flex-end">
            <Button onClick={() => setAttendanceDeleteTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
            <Button variant="contained" onClick={handleDeleteAttendance} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C" } }}>Remove Check-in</Button>
          </Stack>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}

// Check several people in at once: to one event (from its details dialog) or to
// every event picked in Select mode. Anyone already checked in is skipped.
//  events:       the events to check people in to (one or more)
//  alreadyInIds: optional Set of person_ids already checked in (single event only)
const BULK_MAX_EVENTS = 50;
const BULK_MAX_PEOPLE = 200;

function BulkCheckInDialog({ open, events, onClose, onDone, setSnackbar, alreadyInIds }) {
  const [people, setPeople] = useState([]);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [services, setServices] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) { setPeople([]); setQuery(""); setOptions([]); setServices([]); setError(""); }
  }, [open]);

  // Debounced people search (same as the "Check People In" field on the event form)
  useEffect(() => {
    const q = query.trim();
    if (!open || !q) { setOptions([]); setIsSearching(false); return; }
    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchPeople(q);
        if (!cancelled) setOptions(Array.isArray(results) ? results.slice(0, 10) : []);
      } catch (err) {
        console.error("Person search failed:", err);
        if (!cancelled) setOptions([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, open]);

  const single = events.length === 1;
  // A single event takes check-ins even if cancelled (as it always has); in bulk, cancelled ones are skipped
  const cancelledEvents = single ? [] : events.filter((e) => e.event_status === "Cancelled");
  const openEvents = single ? events : events.filter((e) => e.event_status !== "Cancelled");
  const today = getLocalDateString();
  const futureCount = openEvents.filter((e) => (e.event_date || "").split("T")[0] > today).length;
  const alreadyCount = alreadyInIds ? people.filter((p) => alreadyInIds.has(p.person_id)).length : 0;
  const tooMany = events.length > BULK_MAX_EVENTS || people.length > BULK_MAX_PEOPLE;
  const newCount = single ? people.length - alreadyCount : people.length * openEvents.length;

  async function handleSubmit() {
    if (people.length === 0) { setError("Pick at least one person."); return; }
    if (openEvents.length === 0) { setError("All the selected events are cancelled, so there's nothing to check in to."); return; }
    if (tooMany) { setError(`You can check in up to ${BULK_MAX_PEOPLE} people to ${BULK_MAX_EVENTS} events at a time.`); return; }
    setIsSaving(true);
    setError("");
    try {
      if (single) {
        const summary = await checkInPeople(people, events[0].event_id, services);
        const { message, severity } = describeCheckIn(summary, events[0].event_name);
        setSnackbar({ open: true, message, severity: severity === "info" ? "success" : severity });
        if (summary.checkedIn.length + summary.alreadyIn.length > 0) onDone();
        else setError("No one could be checked in. Please try again.");
      } else {
        const result = await checkInPeopleToEvents(people, events, services);
        setSnackbar({ open: true, ...describeBulkCheckIn(result) });
        onDone();
      }
    } catch (err) {
      setError(err.response?.data?.message || "Check-in failed. Nothing was saved.");
    } finally {
      setIsSaving(false);
    }
  }

  const labelSx = { fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 };
  const buttonLabel = isSaving
    ? "Checking in…"
    : single
      ? `Check In ${people.length || ""}`.trim()
      : `Check In ${people.length || ""} to ${openEvents.length} Events`.replace("  ", " ");

  return (
    <Dialog open={open} onClose={() => !isSaving && onClose()} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogContent sx={{ p: 4, position: "relative" }}>
        <IconButton onClick={onClose} disabled={isSaving} sx={{ position: "absolute", top: 12, right: 12, color: palette.inkSoft }}><CloseIcon fontSize="small" /></IconButton>
        <Typography sx={{ ...sectionLabelSx, mb: 0.5 }}>Check In People</Typography>
        <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 22, color: palette.ink, mb: 2.5 }}>
          {single ? events[0]?.event_name : `${events.length} events`}
        </Typography>

        {/* The events */}
        {!single && (
          <>
            <Typography sx={labelSx}>Events</Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mb: 2.5, maxHeight: 130, overflowY: "auto" }}>
              {events.map((ev) => {
                const isCancelled = ev.event_status === "Cancelled";
                return (
                  <Chip
                    key={ev.event_id}
                    size="small"
                    label={`${ev.event_name} · ${formatLocalDisplayDate(ev.event_date)}${isCancelled ? " · cancelled, skipped" : ""}`}
                    sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 12, bgcolor: isCancelled ? "#F5E3E1" : palette.brassSoft, color: isCancelled ? "#B3423A" : palette.ink, textDecoration: isCancelled ? "line-through" : "none" }}
                  />
                );
              })}
            </Box>
          </>
        )}
        {single && (
          <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft, mt: -1.5, mb: 2.5 }}>
            {formatLocalDisplayDate(events[0]?.event_date)}{events[0]?.start_time ? ` · ${formatTime(events[0].start_time)}` : ""}
          </Typography>
        )}

        {/* The people */}
        <Typography sx={labelSx}>People</Typography>
        <Autocomplete
          multiple
          fullWidth
          filterSelectedOptions
          options={options}
          value={people}
          onChange={(e, next) => { setPeople(next); setError(""); }}
          inputValue={query}
          onInputChange={(e, value, reason) => { if (reason === "input" || reason === "clear") setQuery(value); }}
          filterOptions={(x) => x} // the server already filtered
          loading={isSearching}
          getOptionLabel={(p) => `${p.first_name} ${p.last_name}`}
          isOptionEqualToValue={(a, b) => a.person_id === b.person_id}
          noOptionsText={query.trim() ? "No matches found." : "Type a name or member ID…"}
          renderOption={(props, p) => (
            <Box component="li" {...props} key={p.person_id} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 14, color: palette.ink }}>{p.first_name} {p.last_name}</Typography>
              {p.member_id && <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft }}>ID {p.member_id}</Typography>}
              {p.person_type && <Chip label={p.person_type} size="small" sx={{ bgcolor: personTypeColor(p.person_type) + "1A", color: personTypeColor(p.person_type), fontFamily: fontBody, fontWeight: 600, fontSize: 11, height: 20 }} />}
              {alreadyInIds?.has(p.person_id) && <Chip label="Already checked in" size="small" sx={{ bgcolor: palette.sage + "1A", color: palette.sage, fontFamily: fontBody, fontWeight: 600, fontSize: 11, height: 20 }} />}
            </Box>
          )}
          renderTags={(value, getTagProps) => value.map((p, i) => {
            const isIn = alreadyInIds?.has(p.person_id);
            return (
              <Chip {...getTagProps({ index: i })} key={p.person_id} label={`${p.first_name} ${p.last_name}${isIn ? " (already in)" : ""}`} size="small" sx={{ bgcolor: isIn ? palette.sage + "1A" : palette.brassSoft, color: isIn ? palette.sage : palette.ink, fontFamily: fontBody, fontWeight: 600 }} />
            );
          })}
          renderInput={(params) => (
            <TextField
              {...params}
              autoFocus
              placeholder={people.length === 0 ? "Search by name or member ID…" : "Add another…"}
              sx={textFieldSx}
              {...withEndAdornment(params, isSearching ? <CircularProgress size={18} sx={{ color: palette.brass }} /> : null)}
            />
          )}
        />

        {/* Services (optional) */}
        <Typography sx={{ ...labelSx, mt: 2.5 }}>Services they received (optional)</Typography>
        <FormControl fullWidth sx={textFieldSx}>
          <Select
            multiple
            displayEmpty
            value={services}
            onChange={(e) => setServices(typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value)}
            renderValue={(selected) => selected.length === 0
              ? <em style={{ color: palette.inkSoft }}>None</em>
              : <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>{selected.map((v) => <Chip key={v} label={v} size="small" sx={{ bgcolor: palette.brassSoft, color: palette.brass, fontWeight: 600 }} />)}</Box>}
          >
            {SERVICE_TYPES.map((s) => (
              <MenuItem key={s} value={s}>
                <Checkbox checked={services.includes(s)} sx={{ color: palette.brass, "&.Mui-checked": { color: palette.brass } }} />
                <ListItemText primary={s} primaryTypographyProps={{ fontFamily: fontBody }} />
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Typography sx={{ fontFamily: fontBody, fontSize: 12, color: palette.inkSoft, mt: 0.5, ml: 0.5 }}>
          Added to each new check-in. People already checked in keep the services they have.
        </Typography>

        {/* What will happen */}
        {people.length > 0 && (
          <Alert severity={tooMany ? "warning" : "info"} sx={{ mt: 2.5, fontFamily: fontBody }}>
            {tooMany
              ? `That's more than ${BULK_MAX_PEOPLE} people or ${BULK_MAX_EVENTS} events. Split it into smaller batches.`
              : single
                ? `${newCount} ${newCount === 1 ? "person" : "people"} will be checked in.${alreadyCount ? ` ${alreadyCount} already checked in will be skipped.` : ""}`
                : `${people.length} ${people.length === 1 ? "person" : "people"} × ${openEvents.length} ${openEvents.length === 1 ? "event" : "events"} = up to ${newCount} check-ins. Anyone already checked in to an event is skipped.`}
            {futureCount > 0 && !tooMany && ` ${single ? "This event hasn't" : `${futureCount} of these events haven't`} happened yet.`}
          </Alert>
        )}
        {error && <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: "#B3423A", mt: 1.5 }}>{error}</Typography>}

        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 4 }}>
          <Button disabled={isSaving} onClick={onClose} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
          <Button
            variant="contained"
            disabled={isSaving}
            onClick={handleSubmit}
            startIcon={<HowToRegIcon fontSize="small" />}
            sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}
          >
            {buttonLabel}
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}

function FastTextField({ value, onChange, name, ...props }) {
  const [localValue, setLocalValue] = useState(value || "");

  useEffect(() => {
    setLocalValue(value || "");
  }, [value]);

  const flushValue = () => {
    if (localValue !== value) {
      onChange({ target: { name, value: localValue } });
    }
  };

  return (
    <TextField
      {...props}
      name={name}
      value={localValue}
      onChange={(e) => setLocalValue(e.target.value)}
      onBlur={(e) => {
        flushValue();
        if (props.onBlur) props.onBlur(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          flushValue();
        }
        if (props.onKeyDown) props.onKeyDown(e);
      }}
    />
  );
}

// Exported so every page (Events, People, Attendance) uses the exact same Create/Edit Event form.
//  onSuccess({ eventId }): eventId is the new event (or the first date of a new series),
//                          or the edited event; null if it couldn't be read.
//  initialValues:    fields to prefill when creating (e.g. { event_date, target_audience })
//  initialAttendees: people to prefill in "Check People In"
export function EventFormDialog({ open, onClose, onSuccess, editingEvent = null, setSnackbar, initialValues, initialAttendees }) {
  const [formData, setFormData] = useState(emptyFormData);
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  // Report tag follows the audience until someone picks one by hand
  const [reportTagTouched, setReportTagTouched] = useState(false);

  // Repeat settings (new events only)
  const [repeatFreq, setRepeatFreq] = useState("none"); // "none" | "weekly" | "biweekly" | "monthly"
  const [recurringDays, setRecurringDays] = useState([]);
  const [monthlyRule, setMonthlyRule] = useState("day_of_month");
  const [endsMode, setEndsMode] = useState("on"); // "on" a date | "after" N times
  const [recurrenceEndDate, setRecurrenceEndDate] = useState("");
  const [occurrenceCount, setOccurrenceCount] = useState(10);
  const [frequentNames, setFrequentNames] = useState([]);
  const [frequentLocations, setFrequentLocations] = useState([]);
  const [showScopeChoice, setShowScopeChoice] = useState(false);
  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const [relatedEvents, setRelatedEvents] = useState([]);
  const [selectedRelatedIds, setSelectedRelatedIds] = useState(new Set());
  const [isLoadingRelated, setIsLoadingRelated] = useState(false);
  // When editing several same-named events together, notes stay on this date unless ticked
  const [copyNotesToOthers, setCopyNotesToOthers] = useState(false);

  // People to check in as soon as the event is created (single events only)
  const [attendees, setAttendees] = useState([]);
  const [attendeeQuery, setAttendeeQuery] = useState("");
  const [attendeeOptions, setAttendeeOptions] = useState([]);
  const [isSearchingAttendees, setIsSearchingAttendees] = useState(false);

  const startTimeRef = useRef(null);
  const endTimeRef = useRef(null);

    useEffect(() => {
    if (open) {
      if (editingEvent) {
        setFormData({ ...editingEvent, event_date: editingEvent.event_date ? editingEvent.event_date.split("T")[0] : "", start_time: editingEvent.start_time ? editingEvent.start_time.slice(0, 5) : "", end_time: editingEvent.end_time ? editingEvent.end_time.slice(0, 5) : "", target_audience: toAudienceArray(editingEvent.target_audience), report_tags: toReportTags(editingEvent.report_tags).length > 0 ? toReportTags(editingEvent.report_tags) : defaultReportTags(editingEvent.target_audience), service_type: Array.isArray(editingEvent.service_type) ? editingEvent.service_type : typeof editingEvent.service_type === "string" ? [editingEvent.service_type] : [], details: editingEvent.details || "" });
        setRepeatFreq("none");
        setReportTagTouched(true); // keep the saved tag even if the audience changes
      } else {
        setReportTagTouched(false);
        const init = initialValues || {};
        const audience = toAudienceArray(init.target_audience ?? emptyFormData.target_audience);
        setFormData({ ...emptyFormData, ...init, target_audience: audience, report_tags: init.report_tags || defaultReportTags(audience), details: init.details || "" });
        setRepeatFreq("none"); setRecurringDays([]); setMonthlyRule("day_of_month");
        setEndsMode("on"); setRecurrenceEndDate(""); setOccurrenceCount(10);
      }
      setErrors({});
      setAttendees(!editingEvent && Array.isArray(initialAttendees) ? initialAttendees : []);
      setAttendeeQuery(""); setAttendeeOptions([]);

      // Load frequently-used event names and locations for autocomplete suggestions
      getFrequentEventNames().then(setFrequentNames).catch(() => setFrequentNames([]));
      getFrequentEventLocations().then(setFrequentLocations).catch(() => setFrequentLocations([]));
    }
    // initialValues/initialAttendees are only read when the form opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingEvent]);

  // Debounced people search for the "Check people in" field
  useEffect(() => {
    const query = attendeeQuery.trim();
    if (!open || !query) { setAttendeeOptions([]); setIsSearchingAttendees(false); return; }
    let cancelled = false;
    setIsSearchingAttendees(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchPeople(query);
        if (!cancelled) setAttendeeOptions(Array.isArray(results) ? results.slice(0, 10) : []);
      } catch (error) {
        console.error("Person search failed:", error);
        if (!cancelled) setAttendeeOptions([]);
      } finally {
        if (!cancelled) setIsSearchingAttendees(false);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [attendeeQuery, open]);

  function handleChange(e) {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: name === "service_type" && typeof value === 'string' ? value.split(',') : value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
  }

    async function handleSubmit(e) {
    e.preventDefault();
    const newErrors = {};
    if (!formData.event_name.trim()) newErrors.event_name = "Required";
    if (!formData.location_place.trim()) newErrors.location_place = "Required";
    if (!formData.event_date) newErrors.event_date = "Required";
    if (!formData.start_time) newErrors.start_time = "Required";
    if (!formData.end_time) newErrors.end_time = "Required";
    if (!formData.event_status) newErrors.event_status = "Required";
    if (Object.keys(newErrors).length > 0) { setErrors(newErrors); return; }

    // If editing an existing event, check whether other events share this name.
    // If so, let the user pick which ones (in addition to this one) to update together.
    if (editingEvent) {
      setIsLoadingRelated(true);
      try {
        const matches = await getEventsByName(editingEvent.event_name);
        const others = matches.filter((e) => e.event_id !== editingEvent.event_id);
        if (others.length === 0) {
          // No related events — just save this one directly, no picker needed
          await handleSaveSelected([editingEvent.event_id]);
        } else {
          setRelatedEvents(others);
          setSelectedRelatedIds(new Set()); // starts empty; "this event" is always included
          setCopyNotesToOthers(false);
          setShowScopeChoice(true);
        }
      } catch (err) {
        setSnackbar({ open: true, message: "Failed to check for related events.", severity: "error" });
      } finally {
        setIsLoadingRelated(false);
      }
      return;
    }

    setIsSaving(true);
    try {
      const checkIsCompleted = (d, t) => new Date() > new Date(`${d}T${t || "23:59:59"}`);
      if (repeatFreq !== "none") {
        if (seriesPreview.error) { setSnackbar({ open: true, message: seriesPreview.error, severity: "error" }); return; }
        const result = await createEventSeries({
          ...formData,
          recurrence: {
            frequency: repeatFreq,
            days_of_week: recurringDays,
            monthly_rule: monthlyRule,
            ends: endsMode,
            end_date: recurrenceEndDate,
            count: Number(occurrenceCount),
          },
        });
        // Check people in to the first occurrence only. The series is already
        // committed, so a failed check-in is reported but doesn't undo anything.
        let message = `Created ${result.eventsCreated} repeating events.`;
        let severity = "success";
        if (attendees.length > 0) {
          if (result.firstEventId == null) {
            message += " People couldn't be checked in. Open the first event to add them.";
            severity = "warning";
          } else {
            const summary = describeCheckIn(await checkInPeople(attendees, result.firstEventId));
            message += ` First event (${formatLocalDisplayDate(result.firstDate)}): ${summary.message}`;
            if (summary.severity === "warning" || summary.severity === "error") severity = summary.severity;
          }
        }
        onSuccess({ eventId: result.firstEventId ?? null }); setSnackbar({ open: true, message, severity });
        return;
      }
      const created = await createEvent({ ...formData, event_status: formData.event_status === "Cancelled" ? "Cancelled" : checkIsCompleted(formData.event_date, formData.end_time) ? "Completed" : formData.event_status });

      const newEventId = created?.event_id ?? created?.event?.event_id ?? null;

      // Check in anyone picked in the form. The event is already saved at this
      // point, so a failed check-in is reported but doesn't undo the event.
      if (attendees.length > 0) {
        if (newEventId == null) {
          onSuccess({ eventId: null });
          setSnackbar({ open: true, message: "Event saved, but people couldn't be checked in. Open the event to add them.", severity: "warning" });
          return;
        }
        const { message, severity } = describeCheckIn(await checkInPeople(attendees, newEventId));
        onSuccess({ eventId: newEventId });
        setSnackbar({ open: true, message: `Event saved. ${message}`, severity: severity === "info" ? "success" : severity });
        return;
      }

      onSuccess({ eventId: newEventId }); setSnackbar({ open: true, message: "Event saved successfully!", severity: "success" });
    } catch (err) { setSnackbar({ open: true, message: err.response?.data?.message || "Failed to save event.", severity: "error" }); } 
    finally { setIsSaving(false); }
  }

  // detailsEventIds: which of eventIds get the notes from this form (default: all of them)
    async function handleSaveSelected(eventIds, detailsEventIds = eventIds) {
    setShowScopeChoice(false);
    setIsBulkSaving(true);
    try {
      const result = await bulkUpdateEvents(eventIds, { ...formData, details_event_ids: detailsEventIds });
      onSuccess({ eventId: editingEvent?.event_id ?? null });
      setSnackbar({ open: true, message: eventIds.length === 1 ? "Event updated." : `Updated ${result.updatedCount} events.`, severity: "success" });
    } catch (err) {
      setSnackbar({ open: true, message: err.response?.data?.message || "Failed to update events.", severity: "error" });
    } finally {
      setIsBulkSaving(false);
    }
  }

  function toggleRelatedSelected(eventId) {
    setSelectedRelatedIds((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  }

  function handleConfirmScopeChoice() {
    const idsToUpdate = [editingEvent.event_id, ...Array.from(selectedRelatedIds)];
    handleSaveSelected(idsToUpdate, copyNotesToOthers ? idsToUpdate : [editingEvent.event_id]);
  }

  // Live preview of the dates a repeating event will create
  const seriesPreview = useMemo(() => {
    if (repeatFreq === "none" || editingEvent) return {};
    return previewSeriesDates({
      startDate: formData.event_date, frequency: repeatFreq, daysOfWeek: recurringDays,
      monthlyRule, ends: endsMode, endDate: recurrenceEndDate, count: occurrenceCount,
    });
  }, [repeatFreq, editingEvent, formData.event_date, recurringDays, monthlyRule, endsMode, recurrenceEndDate, occurrenceCount]);

  function handleRepeatChange(next) {
    setRepeatFreq(next);
    // Start weekly repeats on the event's own weekday
    if ((next === "weekly" || next === "biweekly") && recurringDays.length === 0 && formData.event_date) {
      setRecurringDays([new Date(`${formData.event_date}T00:00:00`).getDay()]);
    }
  }

  const monthlyLabels = describeMonthlyOptions(formData.event_date);

  const formLabelSx = { fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogContent sx={{ p: { xs: 3, md: 5 } }}>
        <Typography sx={{ ...sectionLabelSx, mb: 3, fontSize: 14 }}>{editingEvent ? "Update Event Details" : "Create New Event"}</Typography>
        <Box component="form" onSubmit={handleSubmit}>
          <Grid container spacing={3}>
            
            <Grid size={12}>
              <Typography sx={formLabelSx}>Event Name *</Typography>
              <Autocomplete
                freeSolo
                fullWidth
                options={frequentNames}
                value={formData.event_name}
                onInputChange={(e, newValue) => {
                  setFormData((prev) => ({ ...prev, event_name: newValue }));
                  if (errors.event_name) setErrors((prev) => ({ ...prev, event_name: "" }));
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    required
                    error={!!errors.event_name}
                    sx={textFieldSx}
                  />
                )}
              />
            </Grid>
            
            <Grid size={12}>
              <Typography sx={formLabelSx}>Location *</Typography>
              <Autocomplete
                freeSolo
                fullWidth
                options={frequentLocations}
                value={formData.location_place}
                onInputChange={(e, newValue) => {
                  setFormData((prev) => ({ ...prev, location_place: newValue }));
                  if (errors.location_place) setErrors((prev) => ({ ...prev, location_place: "" }));
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    required
                    error={!!errors.location_place}
                    sx={textFieldSx}
                  />
                )}
              />
            </Grid>
            
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography sx={formLabelSx}>Event Date *</Typography>
              <TextField required fullWidth type="date" name="event_date" value={formData.event_date} onChange={handleChange} error={!!errors.event_date} sx={textFieldSx} />
            </Grid>
            
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography sx={formLabelSx}>Start Time *</Typography>
              <TextField 
              required fullWidth type="time" 
              inputRef={startTimeRef}
              name="start_time" 
              value={formData.start_time} 
              onChange={handleChange} 
              error={!!errors.start_time} 
              sx={textFieldSx} 
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton 
                      edge="end" 
                      onClick={() => {
                        // This safely forces the mobile time wheel to pop up
                        if (startTimeRef.current && startTimeRef.current.showPicker) {
                          startTimeRef.current.showPicker();
                        }
                      }}
                    >
                      <AccessTimeIcon sx={{ color: palette.inkSoft }} />
                    </IconButton>
                  </InputAdornment>
                )
              }}
              />
            </Grid>
            
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography sx={formLabelSx}>End Time *</Typography>
              <TextField 
              required fullWidth type="time" 
              inputRef={endTimeRef}
              name="end_time" 
              value={formData.end_time} 
              onChange={handleChange} 
              error={!!errors.end_time} 
              sx={textFieldSx} 
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton 
                      edge="end" 
                      onClick={() => {
                        // This safely forces the mobile time wheel to pop up
                        if (endTimeRef.current && endTimeRef.current.showPicker) {
                          endTimeRef.current.showPicker();
                        }
                      }}
                    >
                      <AccessTimeIcon sx={{ color: palette.inkSoft }} />
                    </IconButton>
                  </InputAdornment>
                )
              }}
              />
            </Grid>
            
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography sx={formLabelSx}>Event Status *</Typography>
              <FormControl required fullWidth sx={textFieldSx}>
                <Select name="event_status" value={formData.event_status} onChange={handleChange} displayEmpty>
                  <MenuItem value="" disabled>Select Status</MenuItem>
                  <MenuItem value="Scheduled">Scheduled</MenuItem>
                  <MenuItem value="Completed">Completed</MenuItem>
                  <MenuItem value="Cancelled">Cancelled</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography sx={formLabelSx}>Target Audience</Typography>
              <FormControl fullWidth sx={textFieldSx}>
                <Select
                  multiple
                  name="target_audience"
                  value={toAudienceArray(formData.target_audience)}
                  onChange={(e) => {
                    const next = typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value;
                    setFormData((prev) => {
                      const target_audience = applyAudienceSelection(toAudienceArray(prev.target_audience), next);
                      return { ...prev, target_audience, report_tags: reportTagTouched ? prev.report_tags : defaultReportTags(target_audience) };
                    });
                  }}
                  renderValue={(sel) => <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>{sel.map((v) => <Chip key={v} label={v} size="small" sx={{ bgcolor: audienceColor(v) + "1A", color: audienceColor(v), fontWeight: 600 }} />)}</Box>}
                >
                  {AUDIENCES.map((aud) => (
                    <MenuItem key={aud} value={aud}>
                      <Checkbox checked={toAudienceArray(formData.target_audience).indexOf(aud) > -1} sx={{ color: palette.brass }} />
                      <ListItemText primary={aud} primaryTypographyProps={{ fontFamily: fontBody }} />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography sx={formLabelSx}>Report Tags *</Typography>
              <FormControl fullWidth sx={textFieldSx}>
                <Select
                  multiple
                  name="report_tags"
                  value={toReportTags(formData.report_tags)}
                  onChange={(e) => {
                    const next = typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value;
                    setReportTagTouched(true);
                    setFormData((prev) => ({ ...prev, report_tags: applyReportTagSelection(toReportTags(prev.report_tags), next) }));
                  }}
                  renderValue={(selected) => <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}><ReportTagChips tags={selected} fontBody={fontBody} /></Box>}
                >
                  {REPORT_TAGS.map((t) => {
                    const lockedMidd = t.value === "MIDD" && toReportTags(formData.report_tags).includes("Senior Villages");
                    return (
                      <MenuItem key={t.value} value={t.value} disabled={lockedMidd}>
                        <Checkbox checked={toReportTags(formData.report_tags).includes(t.value)} sx={{ color: palette.brass }} />
                        <ListItemText primary={t.label} secondary={lockedMidd ? "Included with Senior Villages" : null} primaryTypographyProps={{ fontFamily: fontBody }} />
                      </MenuItem>
                    );
                  })}
                </Select>
              </FormControl>
            </Grid>

            <Grid size={12}>
              <Typography sx={formLabelSx}>Service Types Provided</Typography>
              <FormControl fullWidth sx={textFieldSx}>
                <Select multiple name="service_type" value={formData.service_type || []} onChange={handleChange} renderValue={(sel) => <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>{sel.map((v) => <Chip key={v} label={v} size="small" sx={{ bgcolor: palette.brassSoft, color: palette.brass, fontWeight: 600 }} />)}</Box>}>
                  {SERVICE_TYPES.map((type) => (
                    <MenuItem key={type} value={type}>
                      <Checkbox checked={formData.service_type.indexOf(type) > -1} sx={{ color: palette.brass }} />
                      <ListItemText primary={type} primaryTypographyProps={{ fontFamily: fontBody }} />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            <Grid size={12}>
              <Typography sx={formLabelSx}>Notes / Details (optional)</Typography>
              <TextField
                fullWidth multiline minRows={3} maxRows={10}
                name="details"
                value={formData.details || ""}
                onChange={handleChange}
                placeholder={NOTES_PLACEHOLDER}
                helperText={!editingEvent && repeatFreq !== "none" ? "These notes are copied to every date in the series." : " "}
                sx={textFieldSx}
              />
            </Grid>

            {!editingEvent && (
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography sx={formLabelSx}>Repeat</Typography>
                <FormControl fullWidth sx={textFieldSx}>
                  <Select value={repeatFreq} onChange={(e) => handleRepeatChange(e.target.value)}>
                    <MenuItem value="none">Does not repeat</MenuItem>
                    <MenuItem value="weekly">Weekly</MenuItem>
                    <MenuItem value="biweekly">Every 2 weeks</MenuItem>
                    <MenuItem value="monthly">Monthly</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            )}

            {!editingEvent && (repeatFreq === "weekly" || repeatFreq === "biweekly") && (
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography sx={formLabelSx}>Repeat On</Typography>
                <ToggleButtonGroup value={recurringDays} onChange={(e, newDays) => setRecurringDays(newDays)} size="small" sx={{ flexWrap: 'wrap', '& .MuiToggleButton-root': { fontFamily: fontBody, fontWeight: 600, px: 2, py: 1, borderColor: palette.rule, '&.Mui-selected': { bgcolor: palette.brassSoft, color: palette.brass } } }}>
                  {["S", "M", "T", "W", "T", "F", "S"].map((label, i) => (
                    <ToggleButton key={i} value={i} title={WEEKDAY_NAMES[i]}>{label}</ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Grid>
            )}

            {!editingEvent && repeatFreq === "monthly" && (
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography sx={formLabelSx}>Repeat Each Month</Typography>
                <FormControl fullWidth sx={textFieldSx}>
                  <Select value={monthlyRule} onChange={(e) => setMonthlyRule(e.target.value)}>
                    <MenuItem value="day_of_month">{monthlyLabels.day_of_month}</MenuItem>
                    <MenuItem value="nth_weekday">{monthlyLabels.nth_weekday}</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            )}

            {!editingEvent && repeatFreq !== "none" && (
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography sx={formLabelSx}>Ends *</Typography>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <ToggleButtonGroup exclusive size="small" value={endsMode} onChange={(e, v) => { if (v) setEndsMode(v); }} sx={{ flexShrink: 0, '& .MuiToggleButton-root': { textTransform: "none", fontFamily: fontBody, fontWeight: 600, px: 1.5, borderColor: palette.rule, '&.Mui-selected': { bgcolor: palette.brassSoft, color: palette.brass } } }}>
                    <ToggleButton value="on">On date</ToggleButton>
                    <ToggleButton value="after">After</ToggleButton>
                  </ToggleButtonGroup>
                  {endsMode === "on" ? (
                    <TextField fullWidth size="small" type="date" value={recurrenceEndDate} onChange={(e) => setRecurrenceEndDate(e.target.value)} inputProps={{ min: formData.event_date || undefined }} sx={textFieldSx} />
                  ) : (
                    <TextField fullWidth size="small" type="number" value={occurrenceCount} onChange={(e) => setOccurrenceCount(e.target.value)} inputProps={{ min: 1, max: SERIES_MAX_OCCURRENCES }} InputProps={{ endAdornment: <InputAdornment position="end">times</InputAdornment> }} sx={textFieldSx} />
                  )}
                </Stack>
              </Grid>
            )}

            {!editingEvent && (
              <Grid size={12}>
                <Typography sx={formLabelSx}>Check People In (optional)</Typography>
                <Autocomplete
                  multiple
                  fullWidth
                  filterSelectedOptions
                  options={attendeeOptions}
                  value={attendees}
                  onChange={(e, next) => setAttendees(next)}
                  inputValue={attendeeQuery}
                  onInputChange={(e, value, reason) => { if (reason === "input" || reason === "clear") setAttendeeQuery(value); }}
                  filterOptions={(x) => x} // the server already filtered
                  loading={isSearchingAttendees}
                  getOptionLabel={(p) => `${p.first_name} ${p.last_name}`}
                  isOptionEqualToValue={(a, b) => a.person_id === b.person_id}
                  noOptionsText={attendeeQuery.trim() ? "No matches found." : "Type a name or member ID…"}
                  renderOption={(props, p) => (
                    <Box component="li" {...props} key={p.person_id} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                      <Typography sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 14, color: palette.ink }}>{p.first_name} {p.last_name}</Typography>
                      {p.member_id && <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft }}>ID {p.member_id}</Typography>}
                      {p.person_type && <Chip label={p.person_type} size="small" sx={{ bgcolor: personTypeColor(p.person_type) + "1A", color: personTypeColor(p.person_type), fontFamily: fontBody, fontWeight: 600, fontSize: 11, height: 20 }} />}
                    </Box>
                  )}
                  renderTags={(value, getTagProps) => value.map((p, i) => (
                    <Chip {...getTagProps({ index: i })} key={p.person_id} label={`${p.first_name} ${p.last_name}`} size="small" sx={{ bgcolor: palette.brassSoft, color: palette.ink, fontFamily: fontBody, fontWeight: 600 }} />
                  ))}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder={attendees.length === 0 ? "Search by name or member ID…" : ""}
                      helperText={repeatFreq === "none"
                        ? "They'll be checked in as soon as the event is saved."
                        : "They'll be checked in to the first date only."}
                      sx={textFieldSx}
                      {...withEndAdornment(params, isSearchingAttendees ? <CircularProgress size={18} sx={{ color: palette.brass }} /> : null)}
                    />
                  )}
                />
              </Grid>
            )}

            {!editingEvent && repeatFreq !== "none" && (
              <Grid size={12}>
                {seriesPreview.error ? (
                  <Alert severity="warning" sx={{ fontFamily: fontBody }}>{seriesPreview.error}</Alert>
                ) : seriesPreview.dates ? (
                  <Alert severity="info" sx={{ fontFamily: fontBody }}>
                    This will create <strong>{seriesPreview.dates.length}</strong> event{seriesPreview.dates.length === 1 ? "" : "s"}, from {formatLocalDisplayDate(seriesPreview.dates[0])} to {formatLocalDisplayDate(seriesPreview.dates[seriesPreview.dates.length - 1])}.
                  </Alert>
                ) : null}
              </Grid>
            )}
          </Grid>
          
                    <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 5 }}>
            <Button onClick={onClose} disabled={isSaving} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={isSaving} sx={{ borderRadius: 1.5, px: 3, py: 1, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
              {isSaving ? "Saving..." : editingEvent ? "Update Event" : attendees.length > 0 ? `Save & Check In ${attendees.length}` : "Save Event"}
            </Button>
          </Stack>
        </Box>
      </DialogContent>

            <Dialog open={showScopeChoice} onClose={() => !isBulkSaving && setShowScopeChoice(false)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogContent sx={{ p: 4 }}>
          <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Apply Changes To</Typography>
          <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 1 }}>
            Other events are also named <Box component="span" sx={{ fontWeight: 700 }}>{editingEvent?.event_name}</Box>. This occurrence will always be updated — choose any others to update at the same time.
          </Typography>

          <Box sx={{ mt: 2, mb: 1, p: 1.5, borderRadius: 1.5, bgcolor: palette.brassSoft }}>
            <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.ink }}>
              ✓ {formatLocalDisplayDate(editingEvent?.event_date)} (this event — always included)
            </Typography>
          </Box>

          <Stack divider={<Divider sx={{ borderColor: palette.rule }} />} sx={{ maxHeight: 280, overflowY: "auto", mb: 2 }}>
            {relatedEvents.map((event) => (
              <Stack key={event.event_id} direction="row" alignItems="center" spacing={1} sx={{ py: 1 }}>
                <Checkbox
                  checked={selectedRelatedIds.has(event.event_id)}
                  onChange={() => toggleRelatedSelected(event.event_id)}
                  sx={{ color: palette.inkSoft, "&.Mui-checked": { color: palette.brass } }}
                />
                <Box>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 14, fontWeight: 600, color: palette.ink }}>
                    {formatLocalDisplayDate(event.event_date)} {event.start_time ? `· ${formatTime(event.start_time)}` : ""}
                  </Typography>
                  {event.location_place && (
                    <Typography sx={{ fontFamily: fontBody, fontSize: 12, color: palette.inkSoft }}>
                      {event.location_place}
                    </Typography>
                  )}
                </Box>
              </Stack>
            ))}
          </Stack>

          {selectedRelatedIds.size > 0 && (
            <FormControlLabel
              sx={{ mb: 2, ml: 0 }}
              control={<Checkbox checked={copyNotesToOthers} onChange={(e) => setCopyNotesToOthers(e.target.checked)} sx={{ color: palette.inkSoft, "&.Mui-checked": { color: palette.brass } }} />}
              label={
                <Box>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 14, fontWeight: 600, color: palette.ink }}>Also copy the notes to the other events</Typography>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 12, color: palette.inkSoft }}>
                    {copyNotesToOthers ? "Their current notes will be replaced." : "Off: the other events keep their own notes."}
                  </Typography>
                </Box>
              }
            />
          )}

          <Stack direction="row" spacing={1.5} justifyContent="space-between" alignItems="center">
            <Button
              size="small"
              onClick={() => setSelectedRelatedIds(relatedEvents.every((e) => selectedRelatedIds.has(e.event_id)) ? new Set() : new Set(relatedEvents.map((e) => e.event_id)))}
              sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}
            >
              {relatedEvents.length > 0 && relatedEvents.every((e) => selectedRelatedIds.has(e.event_id)) ? "Deselect All" : "Select All"}
            </Button>
            <Stack direction="row" spacing={1.5}>
              <Button disabled={isBulkSaving} onClick={() => setShowScopeChoice(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button
                variant="contained"
                disabled={isBulkSaving}
                onClick={handleConfirmScopeChoice}
                sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}
              >
                {isBulkSaving ? "Saving..." : `Update ${1 + selectedRelatedIds.size} event${1 + selectedRelatedIds.size === 1 ? "" : "s"}`}
              </Button>
            </Stack>
          </Stack>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}

export default Events;