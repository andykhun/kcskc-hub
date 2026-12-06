import { useEffect, useMemo, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { 
  getPeople, createPerson, updatePerson, deletePerson, 
  bulkImportPeople, bulkDeletePeople, getDeletedPeople, restorePerson, hardDeletePerson, bulkRestorePeople, bulkHardDeletePeople 
} from "../services/peopleService";
import { searchEventsForCheckIn } from "../services/eventService";
import { EventFormDialog } from "./events"; // the same Create Event form as the Events page
import { checkInPeople, describeCheckIn } from "../services/checkInService";
import { peopleMemory } from "../services/filterMemory";
import { FormControlLabel, Switch, Checkbox } from "@mui/material";
import { useSettings } from "../contexts/SettingsContext";
import api from "../services/api";
import Papa from "papaparse";

import QRCode from "react-qr-code";
import jsPDF from "jspdf";
import logo from "../assets/logo.png";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import QrCode2Icon from "@mui/icons-material/QrCode2";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/Delete";
import CloseIcon from "@mui/icons-material/Close";
import InputAdornment from "@mui/material/InputAdornment";
import SearchIcon from "@mui/icons-material/Search";
import DoneAllIcon from "@mui/icons-material/DoneAll";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import RestoreIcon from "@mui/icons-material/Restore";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import EventIcon from "@mui/icons-material/Event";
import PlaceIcon from "@mui/icons-material/Place";

import {
  Box, Card, CardContent, Typography, Button, IconButton, TextField,
  Select, MenuItem, FormControl, Stack, Divider, Dialog,
  DialogContent, Grid, Snackbar, Alert, Chip, CircularProgress,
  ToggleButton, ToggleButtonGroup, Pagination, Autocomplete
} from "@mui/material";

const palette = {
  ink: "#1E2430", inkSoft: "#4A5164", paper: "#F6F4EF", surface: "#FFFFFF",
  brass: "#B8843D", brassSoft: "#EFE2CC", sage: "#5C7C5C", rule: "#E3DFD5",
};

const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

const sectionLabelSx = { fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: palette.inkSoft };
const textFieldSx = { "& .MuiInputBase-input": { fontFamily: fontBody }, "& .MuiInputLabel-root": { fontFamily: fontBody }, "& .MuiOutlinedInput-notchedOutline": { borderColor: palette.rule }, "& .MuiOutlinedInput-root": { borderRadius: 1.5 } };

const emptyFormData = { 
  first_name: "", last_name: "", email: "", phone_number: "", 
  emergency_contact_name: "", emergency_contact_phone: "", 
  health_concerns: "", person_types: [], date_of_birth: "",
  member_id: "", permission_slip: false, gender: "", 
  address: "", city: "", zip_code: "", enrollment_date: "",
  preferred_language: "English"
};

const handleExportCSV = async () => {
    try {
        const response = await api.get("/people/export/csv-data");
        const data = response.data;
        const csvString = Papa.unparse(data);
        const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", `people_export_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } catch (error) {
        alert("Export failed. Check the console.");
    }
};

// ---------- Date helpers (same as Events page) ----------
function getLocalDateString() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}
function formatLocalDisplayDate(dbDateString) {
  if (!dbDateString) return "";
  const [year, month, day] = dbDateString.split("T")[0].split("-");
  return `${parseInt(month)}/${parseInt(day)}/${year}`;
}
function formatTime(timeStr) {
  return timeStr ? new Date(`1970-01-01T${timeStr}`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
}

function calculateAge(dateOfBirth) {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  if (today.getMonth() < dob.getMonth() || (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate())) age -= 1;
  return age;
}

// Helper: load any image URL as a base64 PNG data URL
async function loadImageAsDataUrl(src, size = 300) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = src;
  });

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, size, size);
  return canvas.toDataURL("image/png");
}

async function downloadQRCodeAsPDF(person) {
  const svgElement = document.getElementById("qr-code-svg");
  if (!svgElement) return;

  const svgData = new XMLSerializer().serializeToString(svgElement);
  const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  const img = new Image();
  await new Promise((resolve) => {
    img.onload = resolve;
    img.src = url;
  });

  const canvas = document.createElement("canvas");
  const size = 400;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, size, size);
  URL.revokeObjectURL(url);

  const qrPngDataUrl = canvas.toDataURL("image/png");

  const doc = new jsPDF({ unit: "pt", format: [252, 158], orientation: "landscape" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const margin = 16;
  
  // Slightly reduced QR size to give text more horizontal room
  const qrSize = 100; 
  const qrX = pageWidth - qrSize - margin; 
  const qrY = (pageHeight - qrSize) / 2;

  const logoSize = 40;
  try {
    const logoDataUrl = await loadImageAsDataUrl(logo, 200);
    doc.addImage(logoDataUrl, "PNG", margin, margin, logoSize, logoSize);
  } catch (err) {
    console.warn("Could not load logo for PDF, continuing without it.", err);
  }

  const textStartX = margin;
  const textMaxWidth = qrX - textStartX - 16; 
  
  let currentY = margin + logoSize + 22; 

  doc.setFontSize(14);
  doc.setTextColor(30);
  const nameText = `${person.first_name} ${person.last_name}`;
  
  const nameLines = doc.splitTextToSize(nameText, textMaxWidth);
  doc.text(nameLines, textStartX, currentY);
  
  currentY += (nameLines.length * 16) + 4;

  doc.setFontSize(10);
  doc.setTextColor(120);
  doc.text(`Member ID: ${person.member_id || "N/A"}`, textStartX, currentY, { maxWidth: textMaxWidth });
  currentY += 14;

  const typesText = getPersonTypes(person).join(" · ");
  if (typesText) {
    doc.setFontSize(9);
    doc.setTextColor(150);
    doc.text(typesText, textStartX, currentY, { maxWidth: textMaxWidth });
  }

  doc.addImage(qrPngDataUrl, "PNG", qrX, qrY, qrSize, qrSize);

  doc.save(`${person.first_name}_${person.last_name}_QR.pdf`);
}

// All person types, in display/group order. Keep in sync with PERSON_TYPES on the server.
const PERSON_TYPES = ["Staff", "Volunteer", "Caregiver Support", "Caregiver Pilot", "Youth", "Elder", "Attendee"];
const GROUP_ORDER = PERSON_TYPES;

// A person's types as an array (falls back to the old single person_type field).
function getPersonTypes(person) {
  if (Array.isArray(person?.person_types) && person.person_types.length > 0) return person.person_types;
  return person?.person_type ? [person.person_type] : [];
}

function personTypeColor(personType) {
  if (personType === "Staff") return palette.ink;
  if (personType === "Volunteer") return palette.sage;
  if (personType === "Caregiver Support") return "#A0522D";
  if (personType === "Caregiver Pilot") return "#2E7D7A";
  if (personType === "Youth") return palette.brass;
  if (personType === "Elder") return "#7A5C8F";
  if (personType === "Attendee") return "#3D6E8E";
  return palette.inkSoft;
}

function DetailRow({ label, value, emphasize }) {
  return (
    <Box sx={{ mb: 2 }}>
      <Typography sx={{ ...sectionLabelSx, fontSize: 11 }}>{label}</Typography>
      <Typography sx={{ fontFamily: emphasize ? fontMono : fontBody, fontSize: 14, color: value ? palette.ink : palette.inkSoft, fontStyle: value ? "normal" : "italic", mt: 0.25, whiteSpace: "pre-wrap" }}>
        {value || "Not on file"}
      </Typography>
    </Box>
  );
}

function parseCSV(text) {
  const rows = []; let row = []; let field = ""; let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]; const next = text[i + 1];
    if (inQuotes) {
      if (char === '"' && next === '"') { field += '"'; i++; } else if (char === '"') { inQuotes = false; } else { field += char; }
    } else {
      if (char === '"') { inQuotes = true; } else if (char === ",") { row.push(field); field = ""; } else if (char === "\r") {} else if (char === "\n") { row.push(field); rows.push(row); row = []; field = ""; } else { field += char; }
    }
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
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
  useEffect(() => {
    const timer = setTimeout(() => { setSearchTerm(localSearch); }, 250); 
    return () => clearTimeout(timer);
  }, [localSearch, setSearchTerm]);

  return (
    <TextField fullWidth placeholder="Search by name..." value={localSearch} onChange={(e) => setLocalSearch(e.target.value)} sx={sx} InputProps={{ startAdornment: (<InputAdornment position="start"><SearchIcon /></InputAdornment>) }} />
  );
}

export default function People() {
  const navigate = useNavigate();
  const [people, setPeople] = useState([]);
  const [deletedPeople, setDeletedPeople] = useState([]); 
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState(peopleMemory.viewMode); 
  
  const [selectedPerson, setSelectedPerson] = useState(null); 
  const [detailsPerson, setDetailsPerson] = useState(null); 
  const [showForm, setShowForm] = useState(false);
  const [editingPerson, setEditingPerson] = useState(null);
  
  const [personTypeFilter, setPersonTypeFilter] = useState(peopleMemory.personTypeFilter);
  const [deleteTarget, setDeleteTarget] = useState(null); 
  const [searchTerm, setSearchTerm] = useState(peopleMemory.searchTerm);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [bulkPrintOpen, setBulkPrintOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const [bulkRestoreConfirmOpen, setBulkRestoreConfirmOpen] = useState(false);
  const [isBulkRestoring, setIsBulkRestoring] = useState(false);
  const [bulkHardDeleteConfirmOpen, setBulkHardDeleteConfirmOpen] = useState(false);
  const [isBulkHardDeleting, setIsBulkHardDeleting] = useState(false);

  const [hardDeleteTarget, setHardDeleteTarget] = useState(null);

  // People being checked in to an event (one from a row, or several from Select mode)
  const [checkInTargets, setCheckInTargets] = useState([]);
  // Bumped after a check-in so an open details dialog reloads its event counts
  const [countsRefreshKey, setCountsRefreshKey] = useState(0);
  // People a brand-new event is being created for (opens the Create Event form)
  const [newEventFor, setNewEventFor] = useState([]);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  async function handleHardDelete(id) {
    try {
        await hardDeletePerson(id);
        await loadDeletedPeople();
        setSnackbar({ open: true, message: "Person permanently deleted.", severity: "success" });
    } catch (error) {
        setSnackbar({ open: true, message: "Failed to permanently delete person.", severity: "error" });
    }
  }

  useEffect(() => {
    peopleMemory.viewMode = viewMode;
    peopleMemory.personTypeFilter = personTypeFilter;
    peopleMemory.searchTerm = searchTerm;
  }, [viewMode, personTypeFilter, searchTerm]);

  useEffect(() => { 
    if (viewMode === "active") {
      loadPeople(); 
    } else {
      loadDeletedPeople(); 
    }
  }, [page, searchTerm, personTypeFilter, viewMode]);

  // Automatically jump back to Page 1 if they type a new search or change filters
  useEffect(() => {
    setPage(1);
  }, [searchTerm, personTypeFilter, viewMode]);

  async function loadPeople() {
  setIsLoading(true);
  try { 
    const result = await getPeople(page, 50, searchTerm, personTypeFilter); 
    
    setPeople(Array.isArray(result.data) ? result.data : []); 
    setTotalPages(result.totalPages || 1); 
  } 
  catch (error) { 
    console.error(error); 
    setPeople([]); 
  } 
  finally { setIsLoading(false); }
}

  async function loadDeletedPeople() {
    try { setDeletedPeople(await getDeletedPeople()); } 
    catch (error) { console.error("Failed to load trash", error); }
  }

  const displayedDataset = viewMode === "active" ? people : deletedPeople;

  const filteredPeople = useMemo(() => {

    if (!Array.isArray(displayedDataset)) return [];

    return displayedDataset.filter((person) => {
      const fullName = `${person.first_name} ${person.last_name}`.toLowerCase();
      return fullName.includes(searchTerm.toLowerCase());
    });
  }, [displayedDataset, searchTerm]);

  const peopleToPrint = useMemo(
    () => people.filter((p) => selectedIds.has(p.person_id)),
    [people, selectedIds]
  );

  function toggleSelectMode() { setSelectMode((prev) => !prev); setSelectedIds(new Set()); }
  function toggleSelected(personId) { setSelectedIds((prev) => { const next = new Set(prev); if (next.has(personId)) next.delete(personId); else next.add(personId); return next; }); }
  function selectAllVisible() { setSelectedIds((prev) => { const allVisibleIds = filteredPeople.map((p) => p.person_id); return allVisibleIds.every((id) => prev.has(id)) && allVisibleIds.length > 0 ? new Set() : new Set(allVisibleIds); }); }

  async function handleBulkDelete() {
    if (selectedIds.size === 0) return;
    setIsBulkDeleting(true);
    try {
      await bulkDeletePeople(Array.from(selectedIds));
      await loadPeople();
      await loadDeletedPeople();
      setSelectedIds(new Set());
      setSelectMode(false);
      setSnackbar({ open: true, message: "People moved to trash.", severity: "success" });
    } catch (error) { setSnackbar({ open: true, message: "Failed to delete selected people.", severity: "error" }); } 
    finally { setIsBulkDeleting(false); setBulkDeleteConfirmOpen(false); }
  }

  async function handleBulkRestore() {
    if (selectedIds.size === 0) return;
    setIsBulkRestoring(true);
    try {
      await bulkRestorePeople(Array.from(selectedIds));
      await loadPeople();
      await loadDeletedPeople();
      setSelectedIds(new Set());
      setSelectMode(false);
      setSnackbar({ open: true, message: "People restored successfully.", severity: "success" });
    } catch (error) { setSnackbar({ open: true, message: "Failed to restore people.", severity: "error" }); } 
    finally { setIsBulkRestoring(false); setBulkRestoreConfirmOpen(false); }
  }

  async function handleBulkHardDelete() {
    if (selectedIds.size === 0) return;
    setIsBulkHardDeleting(true);
    try {
      await bulkHardDeletePeople(Array.from(selectedIds));
      await loadDeletedPeople();
      setSelectedIds(new Set());
      setSelectMode(false);
      setSnackbar({ open: true, message: "People permanently deleted.", severity: "success" });
    } catch (error) { setSnackbar({ open: true, message: "Failed to permanently delete people.", severity: "error" }); } 
    finally { setIsBulkHardDeleting(false); setBulkHardDeleteConfirmOpen(false); }
  }

  async function handleDelete(id) {
    try {
      await deletePerson(id);
      await loadPeople();
      await loadDeletedPeople();
      setSnackbar({ open: true, message: "Person moved to trash.", severity: "success" });
    } catch (error) { console.error(error); }
  }

  async function handleRestore(id) {
    try {
      await restorePerson(id);
      await loadPeople();
      await loadDeletedPeople();
      setSnackbar({ open: true, message: "Person restored successfully!", severity: "success" });
    } catch (error) {
      setSnackbar({ open: true, message: "Failed to restore person.", severity: "error" });
    }
  }

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 } }}>
      <Box sx={{ maxWidth: 1000, mx: "auto" }}>
        
        {/* Header */}
        <Card sx={{ mb: 3, borderRadius: 3, bgcolor: palette.ink, color: "#fff", boxShadow: "none", position: "relative", overflow: "hidden" }}>
          <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
          <CardContent sx={{ py: { xs: 3, md: 4 }, px: { xs: 3, md: 4 } }}>
            <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "flex-start", sm: "center" }} justifyContent="space-between" gap={3}>
              <Box>
                <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>KCSKCData</Typography>
                <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 26, md: 32 }, fontWeight: 700, mt: 1 }}>People</Typography>
              </Box>
              
              <Stack direction="row" gap={2} alignItems="center" sx={{ width: { xs: "100%", sm: "auto" }, flexWrap: "wrap"}}>
                {/* Select button is now outside the active condition */}
                <Button variant="outlined" onClick={toggleSelectMode} startIcon={<DoneAllIcon />} sx={{ borderRadius: 1.5, borderColor: selectMode ? palette.brass : "rgba(255,255,255,0.4)", color: palette.surface, textTransform: "none", fontFamily: fontBody, fontWeight: 600, bgcolor: selectMode ? "rgba(184, 132, 61, 0.2)" : "transparent", "&:hover": { borderColor: "#CC934A", bgcolor: "rgba(184, 132, 61, 0.1)" } }}>
                  {selectMode ? "Cancel Select" : "Select"}
                </Button>

                {viewMode === "active" && (
                  <>
                    <Button variant="outlined" onClick={handleExportCSV} startIcon={<FileDownloadIcon />} sx={{ borderRadius: 1.5, borderColor: palette.brass, color: palette.surface, textTransform: "none", fontFamily: fontBody, fontWeight: 600, "&:hover": { borderColor: "#CC934A", bgcolor: "rgba(184, 132, 61, 0.1)" } }}>
                      Export CSV
                    </Button>
                    <Button component="label" variant="outlined" sx={{ borderRadius: 1.5, borderColor: palette.brass, color: palette.surface, textTransform: "none", fontFamily: fontBody, fontWeight: 600, "&:hover": { borderColor: "#CC934A", bgcolor: "rgba(184, 132, 61, 0.1)" } }}>
                      Bulk Import CSV
                      <input type="file" accept=".csv" hidden onChange={async (e) => {
                          const file = e.target.files[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = async (event) => {
                            try {
                              const rows = Papa.parse(event.target.result, { header: true, skipEmptyLines: true }).data;
                              const result = await bulkImportPeople(rows);
                              alert(`Import complete! Added: ${result.added}, Skipped: ${result.skipped}`);
                              loadPeople(); 
                            } catch (err) { alert("Failed to import CSV."); }
                          };
                          reader.readAsText(file);
                        }} 
                      />
                    </Button>
                    <Button variant="contained" startIcon={<PersonAddIcon />} onClick={() => { setEditingPerson(null); setShowForm(true); }} sx={{ borderRadius: 1.5, bgcolor: palette.brass, color: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#CC934A", boxShadow: "none" } }}>
                      Add Person
                    </Button>
                  </>
                )}
              </Stack>
            </Stack>
          </CardContent>
        </Card>

        <PersonFormDialog 
          open={showForm} onClose={() => { setShowForm(false); setEditingPerson(null); }}
          onSuccess={() => { setShowForm(false); setEditingPerson(null); loadPeople(); }}
          editingPerson={editingPerson} setSnackbar={setSnackbar} palette={palette} fontBody={fontBody} fontDisplay={fontDisplay} sectionLabelSx={sectionLabelSx} textFieldSx={textFieldSx}
        />

        <PersonDetailsDialog detailsPerson={detailsPerson} onClose={() => setDetailsPerson(null)} onCheckIn={(person) => setCheckInTargets([person])} refreshKey={countsRefreshKey} palette={palette} fontBody={fontBody} fontDisplay={fontDisplay} fontMono={fontMono} sectionLabelSx={sectionLabelSx} />

        <CheckInToEventDialog
          people={checkInTargets}
          onClose={() => setCheckInTargets([])}
          onDone={() => {
            const wasBulk = checkInTargets.length > 1;
            setCheckInTargets([]);
            setCountsRefreshKey((k) => k + 1);
            if (wasBulk) { setSelectedIds(new Set()); setSelectMode(false); }
          }}
          onCreateNew={(targets) => { setCheckInTargets([]); setNewEventFor(targets); }}
          setSnackbar={setSnackbar}
        />

        {/* Same form as Events > Create Event, with these people prefilled in "Check People In" */}
        <EventFormDialog
          open={newEventFor.length > 0}
          onClose={() => setNewEventFor([])}
          onSuccess={() => {
            const wasBulk = newEventFor.length > 1;
            setNewEventFor([]);
            setCountsRefreshKey((k) => k + 1);
            if (wasBulk) { setSelectedIds(new Set()); setSelectMode(false); }
          }}
          initialValues={newEventFor.length > 0 ? newEventDefaultsFor(newEventFor) : undefined}
          initialAttendees={newEventFor}
          setSnackbar={setSnackbar}
        />

        <DebouncedSearchInput searchTerm={searchTerm} setSearchTerm={setSearchTerm} sx={{ mb: 3, ...textFieldSx }} />
        
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 3, width: "100%", flexWrap: "wrap", rowGap: 1.5 }} gap={2}>
        <Stack direction="row" alignItems="center" spacing={2} sx={{ flexWrap: "wrap", rowGap: 1.5, minWidth: 0, flex: "1 1 auto" }}>
          <Typography sx={sectionLabelSx}>Show</Typography>
          <FormControl size="small" sx={{ minWidth: 160, ...textFieldSx }}>
            <Select value={personTypeFilter} onChange={(e) => setPersonTypeFilter(e.target.value)} sx={{ borderRadius: 1.5, bgcolor: palette.surface }}>
              <MenuItem value="All">All</MenuItem>
              {PERSON_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
            </Select>
          </FormControl>

          <ToggleButtonGroup value={viewMode} exclusive onChange={(e, newMode) => { if (newMode !== null) setViewMode(newMode); setSelectMode(false); }} sx={{ bgcolor: palette.surface, flexShrink: 0 }}>
            <ToggleButton value="active" sx={{ px: 2, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Active People</ToggleButton>
            <ToggleButton value="trash" sx={{ px: 2, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Trash</ToggleButton>
          </ToggleButtonGroup>

          {selectMode && (
            <>
              <Button size="small" onClick={selectAllVisible} sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>
                {filteredPeople.length > 0 && filteredPeople.every((p) => selectedIds.has(p.person_id)) ? "Deselect All" : "Select All"}
              </Button>
              <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>{selectedIds.size} selected</Typography>
            </>
          )}
        </Stack>
        <Chip label={`${viewMode === 'active' ? 'Total' : 'Deleted'} People: ${displayedDataset.length}`} sx={{ bgcolor: "rgba(184, 132, 61, 0.1)", color: palette.brass, fontFamily: fontBody, fontWeight: 600, fontSize: 14, borderRadius: 1.5, px: 1, flexShrink: 0 }} />
      </Stack>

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
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, fontWeight: 600, color: "#fff" }}>{selectedIds.size} {selectedIds.size === 1 ? "person" : "people"} selected</Typography>
                <Stack direction="row" spacing={1.5}>
                  <Button size="small" onClick={() => setSelectedIds(new Set())} sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Clear</Button>
                      {viewMode === "active" && (
                      <Button
                        size="small"
                        variant="contained"
                        startIcon={<QrCode2Icon fontSize="small" />}
                        onClick={() => {
                          if (selectedIds.size > 100) {
                            setSnackbar({ open: true, message: "Please select 100 or fewer people to print at once.", severity: "warning" });
                            return;
                          }
                          setBulkPrintOpen(true);
                        }}
                        sx={{ bgcolor: palette.brass, color: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#CC934A", boxShadow: "none" } }}
                      >
                        Print {selectedIds.size} Badge{selectedIds.size === 1 ? "" : "s"}
                      </Button>
                    )}

                    {viewMode === "active" && (
                      <Button
                        size="small"
                        variant="contained"
                        startIcon={<HowToRegIcon fontSize="small" />}
                        // Same rule as badge printing: only people loaded on this page
                        onClick={() => setCheckInTargets(peopleToPrint)}
                        disabled={peopleToPrint.length === 0}
                        sx={{ bgcolor: palette.sage, color: "#fff", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#4A634A", boxShadow: "none" } }}
                      >
                        Check In
                      </Button>
                    )}

                    {/* This ternary dynamically swaps the buttons based on the viewMode */}
                    {viewMode === "active" ? (
                    <Button size="small" variant="contained" startIcon={<DeleteIcon fontSize="small" />} onClick={() => setBulkDeleteConfirmOpen(true)} sx={{ bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>Move to Trash</Button>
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
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
            <CardContent sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", py: 8 }}><CircularProgress sx={{ color: palette.brass, mb: 2 }} /><Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14, fontWeight: 500 }}>Loading people...</Typography></CardContent>
          </Card>
        ) : displayedDataset.length === 0 ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
            <CardContent sx={{ p: 3 }}><Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14 }}>{viewMode === "active" ? "No one added yet." : "Trash is empty."}</Typography></CardContent>
          </Card>
        ) : (
          (() => {
            const groups = {};
            for (const type of GROUP_ORDER) groups[type] = [];
            groups.Other = [];
            // A person with several types appears under each of their groups
            for (const person of filteredPeople) {
              const buckets = getPersonTypes(person).filter((t) => GROUP_ORDER.includes(t));
              if (buckets.length === 0) groups.Other.push(person);
              else buckets.forEach((t) => groups[t].push(person));
            }
            const orderedGroupNames = (personTypeFilter === "All" ? [...GROUP_ORDER, "Other"] : [personTypeFilter]).filter(name => groups[name].length > 0);
            if (orderedGroupNames.length === 0) return (<Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}><CardContent sx={{ p: 3 }}><Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14 }}>No one in this category yet.</Typography></CardContent></Card>);
            
            return (
              <Stack spacing={2.5}>
                {orderedGroupNames.map((groupName) => (
                  <Card key={groupName} variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", opacity: viewMode === "trash" ? 0.7 : 1 }}>
                    <CardContent sx={{ p: 3 }}>
                      <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 1.5 }}>
                        <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: personTypeColor(groupName === "Other" ? null : groupName) }} />
                        <Typography sx={sectionLabelSx}>{groupName} ({groups[groupName].length})</Typography>
                      </Stack>
                      <Stack divider={<Divider sx={{ borderColor: palette.rule }} />}>
                        {groups[groupName].map((person) => {
                          const age = calculateAge(person.date_of_birth);
                          const isSelected = selectedIds.has(person.person_id);
                          return (
                            <Stack key={person.person_id} direction="row" alignItems="center" justifyContent="space-between" gap={1.5} sx={{ py: 2, bgcolor: isSelected ? palette.brassSoft + "80" : "transparent", borderRadius: 1, flexWrap: "wrap"}}>
                              <Stack direction="row" alignItems="center" spacing={1}>
                                {selectMode && <Checkbox checked={isSelected} onChange={() => toggleSelected(person.person_id)} onClick={(e) => e.stopPropagation()} sx={{ color: palette.inkSoft, "&.Mui-checked": { color: palette.brass } }} />}
                                <Box onClick={() => viewMode === "active" ? (selectMode ? toggleSelected(person.person_id) : setDetailsPerson(person)) : null} sx={{ cursor: viewMode === "active" ? "pointer" : "default", "&:hover .person-name": { color: viewMode === "active" ? palette.brass : palette.ink } }}>
                                  <Typography className="person-name" sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 18, color: palette.ink, transition: "color 0.15s" }}>{person.first_name} {person.last_name}</Typography>
                                  <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft, mt: 0.5 }}>{age !== null ? `Age ${age}` : "Date of birth not on file"}</Typography>
                                  {getPersonTypes(person).length > 1 && (
                                    <Stack direction="row" gap={0.5} sx={{ mt: 0.75, flexWrap: "wrap" }}>
                                      {getPersonTypes(person).map((t) => (
                                        <Chip key={t} label={t} size="small" sx={{ height: 20, fontFamily: fontBody, fontSize: 11, fontWeight: 600, color: "#fff", bgcolor: personTypeColor(t) }} />
                                      ))}
                                    </Stack>
                                  )}
                                </Box>
                              </Stack>
                              
                              {viewMode === "active" && !selectMode && (
                                <Stack direction="row" spacing={0.5}>
                                  <IconButton title="Check in to an event" onClick={() => setCheckInTargets([person])} sx={{ color: palette.inkSoft, "&:hover": { color: palette.sage, bgcolor: palette.sage + "1A" } }}><HowToRegIcon fontSize="small" /></IconButton>
                                  <IconButton onClick={() => setSelectedPerson(person)} sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}><QrCode2Icon fontSize="small" /></IconButton>
                                  <IconButton onClick={() => { setEditingPerson(person); setShowForm(true); }} sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}><EditIcon fontSize="small" /></IconButton>
                                  <IconButton onClick={() => setDeleteTarget(person)} sx={{ color: palette.inkSoft, "&:hover": { color: "#B3423A", bgcolor: "#F5E3E1" } }}><DeleteIcon fontSize="small" /></IconButton>
                                </Stack>
                              )}
                              
                              {viewMode === "trash" && (
                                <Stack direction="row" spacing={1}>
                                    <Button size="small" startIcon={<RestoreIcon />} onClick={() => handleRestore(person.person_id)} sx={{ textTransform: "none", color: palette.brass, fontWeight: 600, bgcolor: palette.brassSoft + "50", "&:hover": { bgcolor: palette.brassSoft } }}>
                                    Restore
                                    </Button>
                                    <IconButton size="small" onClick={() => setHardDeleteTarget(person)} sx={{ color: palette.inkSoft, "&:hover": { color: "#B3423A", bgcolor: "#F5E3E1" } }}>
                                    <DeleteIcon fontSize="small" />
                                    </IconButton>
                                </Stack>
                              )}
                            </Stack>
                          );
                        })}
                      </Stack>
                    </CardContent>
                  </Card>
                ))}
              </Stack>
            );
          })()
        )}

        {totalPages > 1 && (
          <Stack alignItems="center" sx={{ mt: 4, mb: 2 }}>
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

        <Dialog open={Boolean(selectedPerson)} onClose={() => setSelectedPerson(null)} PaperProps={{ sx: { borderRadius: 3, maxWidth: 'fit-content' } }}>
          <style>{`
            @media print {
              @page { size: 3.5in 2.2in landscape; margin: 0; }
              body { 
                -webkit-print-color-adjust: exact !important; 
                print-color-adjust: exact !important; 
              }
              body > :not(.MuiDialog-root) { display: none !important; }
              
              .MuiDialog-root, .MuiDialog-container {
                position: static !important; display: block !important; transform: none !important; height: auto !important; overflow: visible !important;
              }
              .MuiBackdrop-root { display: none !important; }
              
              .MuiDialog-paper {
                box-shadow: none !important; margin: 0 !important; padding: 0 !important; max-width: none !important; border: none !important; border-radius: 0 !important;
              }
              .MuiDialogContent-root {
                padding: 0 !important; 
              }
              
              .print-badge-container {
                border: none !important; /* Removes the visual outline when actually printing */
              }
              
              .no-print { display: none !important; }
            }
          `}</style>
          
          <DialogContent sx={{ p: { xs: 2, sm: 4 }, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
            <IconButton className="no-print" onClick={() => setSelectedPerson(null)} sx={{ position: "absolute", top: 8, right: 8, color: palette.inkSoft, zIndex: 10 }}>
              <CloseIcon fontSize="small" />
            </IconButton>
            
            {selectedPerson && (
              <Box className="print-badge-container" sx={{ 
                position: 'relative',
                width: '252pt',  
                height: '158pt', 
                bgcolor: '#ffffff',
                border: '1px solid #E3DFD5',
                overflow: 'hidden',
                boxSizing: 'border-box'
              }}>
                
                <Box component="img" src={logo} alt="Organization Logo" sx={{ position: 'absolute', left: '16pt', top: '16pt', width: '40pt', height: '40pt', objectFit: 'contain' }} />
                
                <Box sx={{ position: 'absolute', left: '16pt', top: '78pt', width: '104pt', display: 'flex', flexDirection: 'column', gap: '4pt' }}>
                  <Typography sx={{ 
                    fontFamily: fontDisplay, 
                    fontWeight: 700, 
                    fontSize: '14pt', 
                    color: '#1E1E1E', 
                    lineHeight: 1.15,
                    wordWrap: 'break-word'
                  }}>
                    {selectedPerson.first_name} {selectedPerson.last_name}
                  </Typography>
                  
                  <Typography sx={{ fontFamily: fontBody, fontSize: '10pt', color: '#787878', lineHeight: 1 }}>
                    Member ID: {selectedPerson.member_id || "N/A"}
                  </Typography>
                  
                  {getPersonTypes(selectedPerson).length > 0 && (
                    <Typography sx={{ fontFamily: fontBody, fontSize: '9pt', color: '#969696', lineHeight: 1 }}>
                      {getPersonTypes(selectedPerson).join(" · ")}
                    </Typography>
                  )}
                </Box>

                <Box sx={{ position: 'absolute', right: '16pt', top: '29pt', width: '100pt', height: '100pt' }}>
                  <QRCode id="qr-code-svg" value={selectedPerson.qr_token || "NO_TOKEN_FOUND"} size={256} style={{ width: '100%', height: '100%' }} />
                </Box>
                
              </Box>
            )}

            <Stack className="no-print" direction="row" spacing={1.5} justifyContent="center" sx={{ mt: 4 }}>
              <Button variant="contained" onClick={() => window.print()} sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass } }}>
                Print Badge
              </Button>
              <Button variant="outlined" onClick={() => downloadQRCodeAsPDF(selectedPerson)} sx={{ borderRadius: 1.5, borderColor: palette.brass, color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600, "&:hover": { bgcolor: palette.brassSoft, borderColor: palette.brass } }}>
                Download PDF
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Dialog open={bulkPrintOpen} onClose={() => setBulkPrintOpen(false)} fullScreen>
          <style>{`
            @media print {
              @page { size: letter portrait; margin: 0.25in; }
              body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
              body > :not(.MuiDialog-root) { display: none !important; }
              .MuiDialog-root, .MuiDialog-container { position: static !important; display: block !important; transform: none !important; height: auto !important; overflow: visible !important; }
              .MuiBackdrop-root { display: none !important; }
              .MuiDialog-paper { box-shadow: none !important; margin: 0 !important; padding: 0 !important; max-width: none !important; border: none !important; border-radius: 0 !important; }
              .MuiDialogContent-root { padding: 0 !important; }
              .badge-grid { display: grid !important; grid-template-columns: repeat(2, 252pt); gap: 12pt; justify-content: center; }
              .badge-page { border: none !important; break-inside: avoid; }
              .no-print { display: none !important; }
            }
          `}</style>
          <DialogContent sx={{ p: 3 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" className="no-print" sx={{ mb: 3 }}>
              <Box>
                <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 20 }}>
                  Print {peopleToPrint.length} Badge{peopleToPrint.length === 1 ? "" : "s"}
                </Typography>
                {peopleToPrint.length < selectedIds.size && (
                  <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: "#B3423A", mt: 0.5 }}>
                    {selectedIds.size - peopleToPrint.length} selected {selectedIds.size - peopleToPrint.length === 1 ? "person is" : "people are"} on another page and won't be included.
                  </Typography>
                )}
              </Box>
              <Stack direction="row" spacing={1.5}>
                <Button variant="contained" onClick={() => window.print()} sx={{ bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass } }}>
                  Print All
                </Button>
                <IconButton onClick={() => setBulkPrintOpen(false)} sx={{ color: palette.inkSoft }}><CloseIcon /></IconButton>
              </Stack>
            </Stack>

            <Box className="badge-grid">
              {peopleToPrint.map((person) => (
                <Box
                  key={person.person_id}
                  className="print-badge-container badge-page"
                  sx={{
                    position: 'relative', width: '252pt', height: '158pt', bgcolor: '#ffffff',
                    border: '1px solid #E3DFD5', overflow: 'hidden', boxSizing: 'border-box', mb: 2
                  }}
                >
                  <Box component="img" src={logo} alt="Organization Logo" sx={{ position: 'absolute', left: '16pt', top: '16pt', width: '40pt', height: '40pt', objectFit: 'contain' }} />
                  <Box sx={{ position: 'absolute', left: '16pt', top: '78pt', width: '104pt', display: 'flex', flexDirection: 'column', gap: '4pt' }}>
                    <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: '14pt', color: '#1E1E1E', lineHeight: 1.15, wordWrap: 'break-word' }}>
                      {person.first_name} {person.last_name}
                    </Typography>
                    <Typography sx={{ fontFamily: fontBody, fontSize: '10pt', color: '#787878', lineHeight: 1 }}>
                      Member ID: {person.member_id || "N/A"}
                    </Typography>
                    {getPersonTypes(person).length > 0 && (
                      <Typography sx={{ fontFamily: fontBody, fontSize: '9pt', color: '#969696', lineHeight: 1 }}>
                        {getPersonTypes(person).join(" · ")}
                      </Typography>
                    )}
                  </Box>
                  <Box sx={{ position: 'absolute', right: '16pt', top: '29pt', width: '100pt', height: '100pt' }}>
                    <QRCode id={`qr-code-svg-bulk-${person.person_id}`} value={person.qr_token || "NO_TOKEN_FOUND"} size={256} style={{ width: '100%', height: '100%' }} />
                  </Box>
                </Box>
              ))}
            </Box>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete Person</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>Are you sure you want to delete <Box component="span" sx={{ fontWeight: 700 }}>{deleteTarget?.first_name} {deleteTarget?.last_name}</Box>? They will be moved to the Trash.</Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button onClick={() => setDeleteTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button variant="contained" onClick={async () => { await handleDelete(deleteTarget.person_id); setDeleteTarget(null); }} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none" }}>Move to Trash</Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Dialog open={bulkDeleteConfirmOpen} onClose={() => !isBulkDeleting && setBulkDeleteConfirmOpen(false)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete {selectedIds.size} {selectedIds.size === 1 ? "Person" : "People"}</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>Are you sure you want to delete <Box component="span" sx={{ fontWeight: 700 }}>{selectedIds.size}</Box> {selectedIds.size === 1 ? "person" : "people"}? They will be moved to the Trash.</Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button disabled={isBulkDeleting} onClick={() => setBulkDeleteConfirmOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button disabled={isBulkDeleting} variant="contained" onClick={handleBulkDelete} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none" }}>{isBulkDeleting ? "Moving..." : "Move to Trash"}</Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(hardDeleteTarget)} onClose={() => setHardDeleteTarget(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1, color: "#B3423A" }}>Permanent Delete</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to <strong>permanently delete</strong> {hardDeleteTarget?.first_name} {hardDeleteTarget?.last_name}? This will wipe their attendance history entirely and <strong>cannot be undone</strong>.
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button onClick={() => setHardDeleteTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button variant="contained" onClick={async () => { await handleHardDelete(hardDeleteTarget.person_id); setHardDeleteTarget(null); }} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none" }}>Delete Permanently</Button>
            </Stack>
          </DialogContent>
        </Dialog>

        <Dialog open={bulkRestoreConfirmOpen} onClose={() => !isBulkRestoring && setBulkRestoreConfirmOpen(false)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1, color: palette.sage }}>Restore {selectedIds.size} {selectedIds.size === 1 ? "Person" : "People"}</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to restore <Box component="span" sx={{ fontWeight: 700 }}>{selectedIds.size}</Box> {selectedIds.size === 1 ? "person" : "people"} to the active list?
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
            <Typography sx={{ ...sectionLabelSx, mb: 1, color: "#B3423A" }}>Permanent Delete {selectedIds.size} {selectedIds.size === 1 ? "Person" : "People"}</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to <strong>permanently delete</strong> <Box component="span" sx={{ fontWeight: 700 }}>{selectedIds.size}</Box> {selectedIds.size === 1 ? "person" : "people"}? This cannot be undone.
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button disabled={isBulkHardDeleting} onClick={() => setBulkHardDeleteConfirmOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button disabled={isBulkHardDeleting} variant="contained" onClick={handleBulkHardDelete} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C" } }}>
                {isBulkHardDeleting ? "Deleting..." : "Delete Permanently"}
              </Button>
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

function PersonDetailsDialog({ detailsPerson, onClose, onExport, onCheckIn, refreshKey, palette, fontBody, fontDisplay, fontMono, sectionLabelSx }) {
  const [eventCounts, setEventCounts] = useState([]);
  const [loadingCounts, setLoadingCounts] = useState(false);

  useEffect(() => {
    if (!detailsPerson) { setEventCounts([]); return; }
    let cancelled = false;
    setLoadingCounts(true);
    api.get(`/people/${detailsPerson.person_id}/event-counts`)
      .then(({ data }) => { if (!cancelled) setEventCounts(Array.isArray(data) ? data : []); })
      .catch((err) => { console.error(err); if (!cancelled) setEventCounts([]); })
      .finally(() => { if (!cancelled) setLoadingCounts(false); });
    return () => { cancelled = true; };
  }, [detailsPerson, refreshKey]);

  const totalEvents = eventCounts.reduce((sum, e) => sum + e.count, 0);

  return (
    <Dialog open={Boolean(detailsPerson)} onClose={onClose} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogContent sx={{ p: 4, position: "relative" }}>
        <IconButton onClick={onClose} sx={{ position: "absolute", top: 12, right: 12, color: palette.inkSoft }}><CloseIcon fontSize="small" /></IconButton>
        {detailsPerson && (
          <>
            <Typography sx={{ ...sectionLabelSx, mb: 0.5 }}>Person Details</Typography>
            <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 22, color: palette.ink, mb: onCheckIn ? 1.5 : 3 }}>{detailsPerson.first_name} {detailsPerson.last_name}</Typography>
            {onCheckIn && (
              <Button
                size="small"
                variant="outlined"
                startIcon={<HowToRegIcon fontSize="small" />}
                onClick={() => onCheckIn(detailsPerson)}
                sx={{ mb: 3, borderRadius: 1.5, textTransform: "none", fontFamily: fontBody, fontWeight: 600, borderColor: palette.rule, color: palette.ink, "&:hover": { borderColor: palette.brass, bgcolor: palette.brassSoft } }}
              >
                Check In to Event
              </Button>
            )}
            <DetailRow label="Enrollment Date" value={detailsPerson.enrollment_date ? detailsPerson.enrollment_date.split("T")[0] : "Not set"} emphasize={false} />
            <DetailRow label="Total Events Attended" value={loadingCounts ? "Loading..." : String(totalEvents)} emphasize />
              {eventCounts.length > 0 && (
                <Box sx={{ mb: 2, ml: 1.5, pl: 1.5, borderLeft: `2px solid ${palette.rule}` }}>
                  {eventCounts.map((e) => (
                    <Stack key={e.event_name} direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ py: 0.5 }}>
                      <Box>
                        <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.ink }}>{e.event_name}</Typography>
                        <Typography sx={{ fontFamily: fontMono, fontSize: 11, color: palette.inkSoft }}>
                          Last: {e.last_attended ? String(e.last_attended).split("T")[0] : "—"}
                        </Typography>
                      </Box>
                      <Typography sx={{ fontFamily: fontMono, fontSize: 13, fontWeight: 700, color: palette.ink }}>{e.count}</Typography>
                    </Stack>
                  ))}
                </Box>
              )}
            <DetailRow label="Person Type" value={getPersonTypes(detailsPerson).join(", ")} emphasize={false} />
            <DetailRow label="Member ID" value={detailsPerson.member_id} emphasize={false} />
            <DetailRow label="Date of Birth" value={detailsPerson.date_of_birth ? detailsPerson.date_of_birth.split("T")[0] : ""} emphasize />
            <DetailRow label="Gender" value={detailsPerson.gender} emphasize={false} />
            <DetailRow label="Address" value={[detailsPerson.address, detailsPerson.city, detailsPerson.zip_code].filter(Boolean).join(", ")} emphasize={false} />
            {getPersonTypes(detailsPerson).includes("Youth") && (<DetailRow label="Permission Slip" value={detailsPerson.permission_slip ? "Yes — On File" : "No — Missing"} emphasize />)}
            <DetailRow label="Email" value={detailsPerson.email} emphasize={false} />
            <DetailRow label="Phone" value={detailsPerson.phone_number} emphasize />
            <Divider sx={{ borderColor: palette.rule, my: 2 }} />
            <DetailRow label="Emergency Contact Name" value={detailsPerson.emergency_contact_name} emphasize={false} />
            <DetailRow label="Emergency Contact Phone" value={detailsPerson.emergency_contact_phone} emphasize />
            <Divider sx={{ borderColor: palette.rule, my: 2 }} />
            <DetailRow label="Preferred Language" value={detailsPerson.preferred_language || "English"} emphasize={false} />
            <DetailRow label="Other" value={detailsPerson.health_concerns} emphasize={false} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Person type -> event audience, used to prefill a new event made for these people
// (the form then picks report tags from it, e.g. Elders -> Senior Villages).
const AUDIENCE_FOR_TYPE = { Elder: "Elders", Youth: "Youth", Staff: "Staff", Volunteer: "Volunteers" };
function audienceForPeople(people) {
  const groups = [];
  for (const p of people) {
    for (const t of getPersonTypes(p)) {
      const g = AUDIENCE_FOR_TYPE[t];
      if (g && !groups.includes(g)) groups.push(g);
    }
  }
  return groups.length > 0 ? groups : ["All"];
}

// Prefill for a new event made from the People page: today, now (rounded down to
// the quarter hour) until an hour later, Scheduled, and an audience from the people.
function newEventDefaultsFor(people) {
  const now = new Date();
  const start = Math.floor((now.getHours() * 60 + now.getMinutes()) / 15) * 15;
  const end = Math.min(start + 60, 23 * 60 + 59);
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return {
    event_date: getLocalDateString(),
    start_time: fmt(start),
    end_time: fmt(end),
    event_status: "Scheduled",
    target_audience: audienceForPeople(people),
  };
}

// Check one or more people in to an existing event, without leaving the People page.
// With nothing typed it lists today's events; typing searches past and today's events.
// "Create a new event" hands off to the same Create Event form the Events page uses.
function CheckInToEventDialog({ people, onClose, onDone, onCreateNew, setSnackbar }) {
  const open = people.length > 0;
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) { setQuery(""); setSelectedEvent(null); }
  }, [open]);

  // Debounced server-side event search
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      const today = getLocalDateString();
      const q = query.trim();
      try {
        const results = await searchEventsForCheckIn(
          q,
          q ? { endDate: today, sort: "desc" }                  // most recent first, nothing in the future
            : { startDate: today, endDate: today, sort: "asc" } // default: today's events
        );
        if (!cancelled) setOptions(results.filter((e) => e.event_status !== "Cancelled"));
      } catch (error) {
        console.error("Event search failed:", error);
        if (!cancelled) setOptions([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, open]);

  async function handleCheckIn() {
    if (!selectedEvent) return;
    setIsSaving(true);
    try {
      const summary = await checkInPeople(people, selectedEvent.event_id);
      const { message, severity } = describeCheckIn(summary, selectedEvent.event_name);
      setSnackbar({ open: true, message, severity });
      // Stay open only if every check-in failed, so they can try again
      if (summary.checkedIn.length + summary.alreadyIn.length > 0) onDone();
    } finally {
      setIsSaving(false);
    }
  }

  const who = people.length === 1
    ? `${people[0].first_name} ${people[0].last_name}`
    : `${people.length} people`;

  return (
    <Dialog open={open} onClose={() => !isSaving && onClose()} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogContent sx={{ p: 4, position: "relative" }}>
        <IconButton onClick={onClose} disabled={isSaving} sx={{ position: "absolute", top: 12, right: 12, color: palette.inkSoft }}><CloseIcon fontSize="small" /></IconButton>
        <Typography sx={{ ...sectionLabelSx, mb: 0.5 }}>Check In</Typography>
        <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 22, color: palette.ink, mb: 2.5 }}>{who}</Typography>

        <Typography sx={{ fontFamily: fontBody, fontSize: 13, fontWeight: 600, color: palette.inkSoft, mb: 0.75, ml: 0.5 }}>Event</Typography>
        <Autocomplete
          fullWidth
          options={options}
          value={selectedEvent}
          onChange={(e, ev) => setSelectedEvent(ev)}
          inputValue={query}
          onInputChange={(e, value, reason) => { if (reason !== "reset") setQuery(value); }}
          filterOptions={(x) => x} // the server already filtered
          loading={isSearching}
          getOptionLabel={(ev) => ev?.event_name || ""}
          isOptionEqualToValue={(a, b) => a.event_id === b.event_id}
          noOptionsText={query.trim() ? "No matching events." : "No events today. Type to search past events."}
          renderOption={(props, ev) => (
            <Box component="li" {...props} key={ev.event_id} sx={{ display: "block !important" }}>
              <Typography sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 14, color: palette.ink }}>{ev.event_name}</Typography>
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 0.25, flexWrap: "wrap" }}>
                <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft }}>
                  {formatLocalDisplayDate(ev.event_date)}{ev.start_time ? ` · ${formatTime(ev.start_time)}` : ""}
                </Typography>
                {ev.location_place && (
                  <Stack direction="row" alignItems="center" spacing={0.25}>
                    <PlaceIcon sx={{ fontSize: 13, color: palette.inkSoft }} />
                    <Typography sx={{ fontFamily: fontBody, fontSize: 12, color: palette.inkSoft }}>{ev.location_place}</Typography>
                  </Stack>
                )}
              </Stack>
            </Box>
          )}
          renderInput={(params) => (
            <TextField
              {...params}
              autoFocus
              placeholder="Today's events, or type to search…"
              sx={textFieldSx}
              {...withEndAdornment(params, isSearching ? <CircularProgress size={18} sx={{ color: palette.brass }} /> : null)}
            />
          )}
        />

        <Button
          size="small"
          startIcon={<EventIcon fontSize="small" />}
          disabled={isSaving}
          onClick={() => onCreateNew(people)}
          sx={{ mt: 1.5, color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}
        >
          Create a new event for {people.length === 1 ? "them" : "these people"} instead
        </Button>

        {people.length > 1 && (
          <Box sx={{ mt: 2, display: "flex", flexWrap: "wrap", gap: 0.5, maxHeight: 120, overflowY: "auto" }}>
            {people.map((p) => (
              <Chip key={p.person_id} label={`${p.first_name} ${p.last_name}`} size="small" sx={{ fontFamily: fontBody, fontWeight: 600, bgcolor: palette.brassSoft, color: palette.ink }} />
            ))}
          </Box>
        )}

        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 4 }}>
          <Button disabled={isSaving} onClick={onClose} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!selectedEvent || isSaving}
            onClick={handleCheckIn}
            startIcon={<HowToRegIcon fontSize="small" />}
            sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}
          >
            {isSaving ? "Checking in…" : people.length === 1 ? "Check In" : `Check In ${people.length}`}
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

function PersonFormDialog({ open, onClose, onSuccess, editingPerson, setSnackbar, palette, fontBody, fontDisplay, sectionLabelSx, textFieldSx }) {
  const [formData, setFormData] = useState(emptyFormData);
  const [errors, setErrors] = useState({});
  const dobRef = useRef(null);

  useEffect(() => {
    if (open) {
      if (editingPerson) {
        setFormData({
          first_name: editingPerson.first_name || "", last_name: editingPerson.last_name || "", email: editingPerson.email || "", phone_number: editingPerson.phone_number || "",
          emergency_contact_name: editingPerson.emergency_contact_name || "", emergency_contact_phone: editingPerson.emergency_contact_phone || "", health_concerns: editingPerson.health_concerns || "",
          person_types: getPersonTypes(editingPerson), member_id: editingPerson.member_id || "", date_of_birth: editingPerson.date_of_birth ? editingPerson.date_of_birth.split("T")[0] : "",
          permission_slip: editingPerson.permission_slip || false, gender: editingPerson.gender || "", address: editingPerson.address || "", city: editingPerson.city || "", zip_code: editingPerson.zip_code || "",
          enrollment_date: editingPerson.enrollment_date ? editingPerson.enrollment_date.split("T")[0] : "",
          preferred_language: editingPerson.preferred_language || "English",
        });
      } else {
        setFormData(emptyFormData);
      }
      setErrors({});
    }
  }, [open, editingPerson]);

  function handleChange(e) {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const newErrors = {};
    
    const finalData = { ...formData };
    if (!finalData.enrollment_date) finalData.enrollment_date = null;
    if (!finalData.date_of_birth) finalData.date_of_birth = null;
    // Keep a consistent order; the first one is stored as the primary person_type
    finalData.person_types = PERSON_TYPES.filter((t) => formData.person_types.includes(t));

    try {
      if (editingPerson) {
        await updatePerson(editingPerson.person_id, finalData);
      } else {
        await createPerson({ ...finalData, qr_token: "QR-" + crypto.randomUUID() });
      }
      onSuccess();
      setSnackbar({ open: true, message: editingPerson ? "Person updated!" : "Person added!", severity: "success" });
    } catch (err) {
      if (err.response && err.response.status === 409) {
          setSnackbar({ open: true, message: "This person already exists.", severity: "error" });
      } else {
          setSnackbar({ open: true, message: "Failed to save person.", severity: "error" });
      }
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogContent sx={{ p: { xs: 3, md: 5 } }}>
        <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 24, color: palette.ink, mb: 4 }}>
          {editingPerson ? "Update Person Details" : "Register New Person"}
        </Typography>
        <Box component="form" onSubmit={handleSubmit}>
          
          <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Basic Information</Typography>
          <Grid container spacing={2} sx={{ mb: 4 }}>
            <Grid size={{ xs: 12, sm: 6 }}><FastTextField fullWidth label="First Name " name="first_name" value={formData.first_name} onChange={handleChange} error={Boolean(errors.first_name)} sx={textFieldSx} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><FastTextField fullWidth label="Last Name " name="last_name" value={formData.last_name} onChange={handleChange} error={Boolean(errors.last_name)} sx={textFieldSx} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><FastTextField fullWidth label="Email" type="email" name="email" value={formData.email} onChange={handleChange} sx={textFieldSx} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><FastTextField fullWidth label="Phone" type="tel" name="phone_number" value={formData.phone_number} onChange={handleChange} sx={textFieldSx} /></Grid>
            
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography sx={{ 
                fontFamily: 
                fontBody, 
                fontSize: 12, 
                fontWeight: 600, 
                color: palette.inkSoft, 
                mb: 0.5, 
                ml: 0.5 }}>
              Date of Birth
            </Typography>
            <TextField 
            fullWidth type="date" 
            name="date_of_birth" 
            inputRef={dobRef}
            value={formData.date_of_birth} 
            onChange={handleChange} 
            sx={textFieldSx}
            InputLabelProps={{ shrink: true }} // Ensures the label doesn't overlap the typed text
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton 
                    edge="end" 
                    onClick={() => {
                      // Safely forces the mobile calendar wheel to pop up
                      if (dobRef.current && dobRef.current.showPicker) {
                        dobRef.current.showPicker();
                      }
                    }}
                  >
                    <CalendarMonthIcon sx={{ color: palette.inkSoft }} />
                  </IconButton>
                </InputAdornment>
              )
            }} 
            />
          </Grid>
            
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth sx={textFieldSx}>
                <Select name="gender" value={formData.gender} onChange={handleChange} displayEmpty>
                  <MenuItem value="" disabled>Select Gender</MenuItem>
                  <MenuItem value="Male">Male</MenuItem>
                  <MenuItem value="Female">Female</MenuItem>
                  <MenuItem value="Non-Binary">Non-Binary</MenuItem>
                  <MenuItem value="Other">Other</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth error={Boolean(errors.person_types)} sx={textFieldSx}>
                <Select
                  multiple
                  name="person_types"
                  value={formData.person_types}
                  onChange={(e) => {
                    const value = e.target.value;
                    handleChange({ target: { name: "person_types", value: typeof value === "string" ? value.split(",") : value } });
                  }}
                  displayEmpty
                  renderValue={(selected) =>
                    selected.length === 0 ? (
                      <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft }}>Select Person Type(s)</Typography>
                    ) : (
                      <Stack direction="row" gap={0.5} sx={{ flexWrap: "wrap" }}>
                        {PERSON_TYPES.filter((t) => selected.includes(t)).map((t) => (
                          <Chip key={t} label={t} size="small" sx={{ fontFamily: fontBody, fontWeight: 600, color: "#fff", bgcolor: personTypeColor(t) }} />
                        ))}
                      </Stack>
                    )
                  }
                >
                  {PERSON_TYPES.map((t) => (
                    <MenuItem key={t} value={t}>
                      <Checkbox size="small" checked={formData.person_types.includes(t)} sx={{ "&.Mui-checked": { color: palette.brass } }} />
                      {t}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Address & Contact</Typography>
          <Grid container spacing={2} sx={{ mb: 4 }}>
            <Grid size={{ xs: 12, sm: 12 }}><FastTextField fullWidth label="Street Address" name="address" value={formData.address} onChange={handleChange} sx={textFieldSx} /></Grid>
            <Grid size={{ xs: 12, sm: 8 }}><FastTextField fullWidth label="City" name="city" value={formData.city} onChange={handleChange} sx={textFieldSx} /></Grid>
            <Grid size={{ xs: 12, sm: 4 }}><FastTextField fullWidth label="Zip Code" name="zip_code" value={formData.zip_code} onChange={handleChange} sx={textFieldSx} /></Grid>
          </Grid>

          <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Emergency & Health</Typography>
          <Grid container spacing={2} sx={{ mb: 4 }}>
            <Grid size={{ xs: 12, sm: 6 }}><FastTextField fullWidth label="Emergency Contact Name" name="emergency_contact_name" value={formData.emergency_contact_name} onChange={handleChange} sx={textFieldSx} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><FastTextField fullWidth label="Emergency Contact Phone" name="emergency_contact_phone" value={formData.emergency_contact_phone} onChange={handleChange} sx={textFieldSx} /></Grid>
            <Grid size={12}><FastTextField fullWidth multiline rows={2} label="Notes" name="health_concerns" value={formData.health_concerns} onChange={handleChange} sx={textFieldSx} /></Grid>
          </Grid>

          <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Organization Details</Typography>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}><FastTextField fullWidth label="Member ID" name="member_id" value={formData.member_id} onChange={handleChange} sx={textFieldSx} /></Grid>
            
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, color: palette.inkSoft, mb: 0.5, ml: 0.5 }}>
                Enrollment Date
              </Typography>
              <TextField fullWidth type="date" name="enrollment_date" value={formData.enrollment_date} onChange={handleChange} sx={textFieldSx} />
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, color: palette.inkSoft, mb: 0.5, ml: 0.5 }}>
                Preferred Language
              </Typography>
              <FormControl fullWidth sx={textFieldSx}>
                <Select name="preferred_language" value={formData.preferred_language} onChange={handleChange}>
                  <MenuItem value="English">English</MenuItem>
                  <MenuItem value="Khmer">Khmer (ភាសាខ្មែរ)</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            
            {formData.person_types.includes("Youth") && (
              <Grid size={12}>
                <FormControlLabel 
                  control={<Checkbox checked={formData.permission_slip} onChange={handleChange} name="permission_slip" sx={{ color: palette.brass, "&.Mui-checked": { color: palette.brass } }} />} 
                  label={<Typography sx={{ fontFamily: fontBody, fontWeight: 600, color: palette.ink }}>Permission Slip on File</Typography>} 
                />
              </Grid>
            )}
          </Grid>

          <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 5 }}>
            <Button onClick={onClose} sx={{ color: palette.inkSoft, textTransform: "none", fontWeight: 600 }}>Cancel</Button>
            <Button type="submit" variant="contained" sx={{ bgcolor: palette.ink, textTransform: "none", fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
              {editingPerson ? "Update Person" : "Save Person"}
            </Button>
          </Stack>
          
        </Box>
      </DialogContent>
    </Dialog>
  );
}