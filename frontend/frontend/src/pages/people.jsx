import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { 
  getPeople, createPerson, updatePerson, deletePerson, 
  bulkImportPeople, bulkDeletePeople, getDeletedPeople, restorePerson, hardDeletePerson 
} from "../services/peopleService";
import { FormControlLabel, Switch, Checkbox } from "@mui/material";
import { uploadDocument, getDocuments, downloadDocument, deleteDocument } from "../services/documentService";

import api from "../services/api";
import Papa from "papaparse";

import QRCode from "react-qr-code";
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

import {
  Box, Card, CardContent, Typography, Button, IconButton, TextField,
  Select, MenuItem, FormControl, Stack, Divider, Dialog,
  DialogContent, Grid, Snackbar, Alert, Chip, CircularProgress,
  ToggleButton, ToggleButtonGroup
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
  health_concerns: "", person_type: "", date_of_birth: "", 
  member_id: "", permission_slip: false, gender: "", 
  address: "", city: "", zip_code: "", enrollment_date: ""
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

function calculateAge(dateOfBirth) {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  if (today.getMonth() < dob.getMonth() || (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate())) age -= 1;
  return age;
}

const GROUP_ORDER = ["Staff", "Volunteer", "Youth", "Elder", "Attendee"];
function personTypeColor(personType) {
  if (personType === "Staff") return palette.ink;
  if (personType === "Volunteer") return palette.sage;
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
  const [deletedPeople, setDeletedPeople] = useState([]); // NEW: Store trash
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState("active"); // NEW: Toggle between active and trash
  
  const [selectedPerson, setSelectedPerson] = useState(null); 
  const [detailsPerson, setDetailsPerson] = useState(null); 
  const [showForm, setShowForm] = useState(false);
  const [editingPerson, setEditingPerson] = useState(null);
  
  const [personTypeFilter, setPersonTypeFilter] = useState("All");
  const [deleteTarget, setDeleteTarget] = useState(null); 
  const [searchTerm, setSearchTerm] = useState("");

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const [hardDeleteTarget, setHardDeleteTarget] = useState(null); 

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
    loadPeople(); 
    loadDeletedPeople();
  }, []);

  async function loadPeople() {
    setIsLoading(true);
    try { setPeople(await getPeople()); } 
    catch (error) { console.error(error); } 
    finally { setIsLoading(false); }
  }

  async function loadDeletedPeople() {
    try { setDeletedPeople(await getDeletedPeople()); } 
    catch (error) { console.error("Failed to load trash", error); }
  }

  const displayedDataset = viewMode === "active" ? people : deletedPeople;

  const filteredPeople = useMemo(() => {
    return displayedDataset.filter((person) => {
      const fullName = `${person.first_name} ${person.last_name}`.toLowerCase();
      return fullName.includes(searchTerm.toLowerCase());
    });
  }, [displayedDataset, searchTerm]);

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
                <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>Staff Archive Portal</Typography>
                <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 26, md: 32 }, fontWeight: 700, mt: 1 }}>People</Typography>
              </Box>
              
              <Stack direction="row" gap={2} alignItems="center" flexWrap="wrap" sx={{ width: { xs: "100%", sm: "auto" } }}>
                {viewMode === "active" && (
                  <>
                    <Button variant="outlined" onClick={toggleSelectMode} startIcon={<DoneAllIcon />} sx={{ borderRadius: 1.5, borderColor: selectMode ? palette.brass : "rgba(255,255,255,0.4)", color: palette.surface, textTransform: "none", fontFamily: fontBody, fontWeight: 600, bgcolor: selectMode ? "rgba(184, 132, 61, 0.2)" : "transparent", "&:hover": { borderColor: "#CC934A", bgcolor: "rgba(184, 132, 61, 0.1)" } }}>
                      {selectMode ? "Cancel Select" : "Select"}
                    </Button>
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
                              const result = await bulkImportPeople(parseCSV(event.target.result));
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

        {/* Create/Edit Form Component */}
        <PersonFormDialog 
          open={showForm} onClose={() => { setShowForm(false); setEditingPerson(null); }}
          onSuccess={() => { setShowForm(false); setEditingPerson(null); loadPeople(); }}
          editingPerson={editingPerson} setSnackbar={setSnackbar} palette={palette} fontBody={fontBody} fontDisplay={fontDisplay} sectionLabelSx={sectionLabelSx} textFieldSx={textFieldSx}
        />

        {/* Details Dialog Component */}
        <PersonDetailsDialog detailsPerson={detailsPerson} onClose={() => setDetailsPerson(null)} setSnackbar={setSnackbar} palette={palette} fontBody={fontBody} fontDisplay={fontDisplay} fontMono={fontMono} sectionLabelSx={sectionLabelSx} textFieldSx={textFieldSx} />

        <DebouncedSearchInput searchTerm={searchTerm} setSearchTerm={setSearchTerm} sx={{ mb: 3, ...textFieldSx }} />
        
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 3, width: "100%" }} flexWrap="wrap" gap={4}>
          <Stack direction="row" alignItems="center" spacing={2} flexWrap="wrap">
            <Typography sx={sectionLabelSx}>Show</Typography>
            <FormControl size="small" sx={{ minWidth: 160, ...textFieldSx }}>
              <Select value={personTypeFilter} onChange={(e) => setPersonTypeFilter(e.target.value)} sx={{ borderRadius: 1.5, bgcolor: palette.surface }}>
                <MenuItem value="All">All</MenuItem><MenuItem value="Staff">Staff</MenuItem><MenuItem value="Volunteer">Volunteer</MenuItem><MenuItem value="Youth">Youth</MenuItem><MenuItem value="Elder">Elder</MenuItem><MenuItem value="Attendee">Attendee</MenuItem>
              </Select>
            </FormControl>

            <ToggleButtonGroup value={viewMode} exclusive onChange={(e, newMode) => { if (newMode !== null) setViewMode(newMode); setSelectMode(false); }} sx={{ bgcolor: palette.surface }}>
              <ToggleButton value="active" sx={{ px: 2, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Active People</ToggleButton>
              <ToggleButton value="trash" sx={{ px: 2, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Trash</ToggleButton>
            </ToggleButtonGroup>

            {selectMode && viewMode === "active" && (
              <>
                <Button size="small" onClick={selectAllVisible} sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>
                  {filteredPeople.length > 0 && filteredPeople.every((p) => selectedIds.has(p.person_id)) ? "Deselect All" : "Select All"}
                </Button>
                <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>{selectedIds.size} selected</Typography>
              </>
            )}
          </Stack>
          <Chip label={`${viewMode === 'active' ? 'Total' : 'Deleted'} People: ${displayedDataset.length}`} sx={{ bgcolor: "rgba(184, 132, 61, 0.1)", color: palette.brass, fontFamily: fontBody, fontWeight: 600, fontSize: 14, borderRadius: 1.5, px: 1, ml: "auto" }} />
        </Stack>

        {selectMode && selectedIds.size > 0 && viewMode === "active" && (
          <Card sx={{ mb: 2, borderRadius: 2, bgcolor: palette.ink, boxShadow: "none" }}>
            <CardContent sx={{ py: 1.5, px: 2.5, "&:last-child": { pb: 1.5 } }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1.5}>
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, fontWeight: 600, color: "#fff" }}>{selectedIds.size} {selectedIds.size === 1 ? "person" : "people"} selected</Typography>
                <Stack direction="row" spacing={1.5}>
                  <Button size="small" onClick={() => setSelectedIds(new Set())} sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Clear</Button>
                  <Button size="small" variant="contained" startIcon={<DeleteIcon fontSize="small" />} onClick={() => setBulkDeleteConfirmOpen(true)} sx={{ bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>Move to Trash</Button>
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
            for (const person of filteredPeople) { const bucket = GROUP_ORDER.includes(person.person_type) ? person.person_type : "Other"; groups[bucket].push(person); }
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
                            <Stack key={person.person_id} direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1.5} sx={{ py: 2, bgcolor: isSelected ? palette.brassSoft + "80" : "transparent", borderRadius: 1 }}>
                              <Stack direction="row" alignItems="center" spacing={1}>
                                {selectMode && viewMode === "active" && <Checkbox checked={isSelected} onChange={() => toggleSelected(person.person_id)} onClick={(e) => e.stopPropagation()} sx={{ color: palette.inkSoft, "&.Mui-checked": { color: palette.brass } }} />}
                                <Box onClick={() => viewMode === "active" ? (selectMode ? toggleSelected(person.person_id) : setDetailsPerson(person)) : null} sx={{ cursor: viewMode === "active" ? "pointer" : "default", "&:hover .person-name": { color: viewMode === "active" ? palette.brass : palette.ink } }}>
                                  <Typography className="person-name" sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 18, color: palette.ink, transition: "color 0.15s" }}>{person.first_name} {person.last_name}</Typography>
                                  <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft, mt: 0.5 }}>{age !== null ? `Age ${age}` : "Date of birth not on file"}</Typography>
                                </Box>
                              </Stack>
                              
                              {viewMode === "active" && !selectMode && (
                                <Stack direction="row" spacing={0.5}>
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

        <Dialog open={Boolean(selectedPerson)} onClose={() => setSelectedPerson(null)} PaperProps={{ sx: { borderRadius: 3, minWidth: 320 } }}>
          <style>{`@media print { body > :not(.MuiDialog-root) { display: none !important; } .MuiDialog-paper { box-shadow: none !important; margin: 0 !important; padding: 20px !important; max-width: 100% !important; overflow: visible !important; } .no-print { display: none !important; } }`}</style>
          <DialogContent sx={{ p: 4, textAlign: "center", position: "relative" }}>
            <IconButton className="no-print" onClick={() => setSelectedPerson(null)} sx={{ position: "absolute", top: 12, right: 12, color: palette.inkSoft }}><CloseIcon fontSize="small" /></IconButton>
            {selectedPerson && (
              <Box sx={{ width: '100%', pt: 2 }}>
                <Box component="img" src={logo} alt="Organization Logo" sx={{ width: 80, height: 80, borderRadius: "50%", mb: 2 }} />
                <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 24, color: palette.ink }}>{selectedPerson.first_name} {selectedPerson.last_name}</Typography>
                <Typography sx={{ ...sectionLabelSx, fontSize: 13, mt: 0.5, mb: 3 }}>Member ID: {selectedPerson.member_id || "N/A"}</Typography>
                <Box sx={{ display: "inline-block", p: 2, bgcolor: "#fff", border: `2px solid ${palette.rule}`, borderRadius: 2 }}><QRCode value={selectedPerson.qr_token || "NO_TOKEN_FOUND"} size={160} /></Box>
              </Box>
            )}
            <Button className="no-print" variant="contained" onClick={() => window.print()} sx={{ mt: 4, borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none" }}>Print Badge</Button>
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
              Are you sure you want to <strong>permanently delete</strong> {hardDeleteTarget?.first_name} {hardDeleteTarget?.last_name}? This will wipe their documents and attendance history entirely and <strong>cannot be undone</strong>.
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button onClick={() => setHardDeleteTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button variant="contained" onClick={async () => { await handleHardDelete(hardDeleteTarget.person_id); setHardDeleteTarget(null); }} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none" }}>Delete Permanently</Button>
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

// ------------------------------------------
// ISOLATED DETAILS DIALOG
// ------------------------------------------
function PersonDetailsDialog({ detailsPerson, onClose, setSnackbar, palette, fontBody, fontDisplay, fontMono, sectionLabelSx, textFieldSx }) {
  const [personDocuments, setPersonDocuments] = useState([]);
  const [detailsFile, setDetailsFile] = useState(null);
  const [detailsDocumentTitle, setDetailsDocumentTitle] = useState("");
  const [isUploadingDetails, setIsUploadingDetails] = useState(false);
  const [deleteDocTarget, setDeleteDocTarget] = useState(null);

  useEffect(() => {
    if (detailsPerson) { getDocuments("", "", detailsPerson.person_id).then(setPersonDocuments).catch(console.error); } 
    else { setPersonDocuments([]); setDetailsFile(null); setDetailsDocumentTitle(""); }
  }, [detailsPerson]);

  async function confirmDeleteDocument() {
    if (!deleteDocTarget) return;
    try {
      await deleteDocument(deleteDocTarget.document_id);
      setPersonDocuments(await getDocuments("", "", detailsPerson.person_id));
      setSnackbar({ open: true, message: "Document deleted.", severity: "success" });
    } catch (error) { setSnackbar({ open: true, message: "Failed to delete document.", severity: "error" }); } 
    finally { setDeleteDocTarget(null); }
  }

  return (
    <>
    <Dialog open={Boolean(detailsPerson)} onClose={onClose} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogContent sx={{ p: 4, position: "relative" }}>
        <IconButton onClick={onClose} sx={{ position: "absolute", top: 12, right: 12, color: palette.inkSoft }}><CloseIcon fontSize="small" /></IconButton>
        {detailsPerson && (
          <>
            <Typography sx={{ ...sectionLabelSx, mb: 0.5 }}>Person Details</Typography>
            <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 22, color: palette.ink, mb: 3 }}>{detailsPerson.first_name} {detailsPerson.last_name}</Typography>
            <DetailRow label="Enrollment Date" value={detailsPerson.enrollment_date ? detailsPerson.enrollment_date.split("T")[0] : "Not set"} emphasize={false} />
            <DetailRow label="Total Events Attended" value={detailsPerson.attendance_count || "0"} emphasize />
            <DetailRow label="Member ID" value={detailsPerson.member_id} emphasize={false} />
            <DetailRow label="Gender" value={detailsPerson.gender} emphasize={false} />
            <DetailRow label="Address" value={[detailsPerson.address, detailsPerson.city, detailsPerson.zip_code].filter(Boolean).join(", ")} emphasize={false} />
            {detailsPerson.person_type === "Youth" && (<DetailRow label="Permission Slip" value={detailsPerson.permission_slip ? "Yes — On File" : "No — Missing"} emphasize />)}
            <DetailRow label="Email" value={detailsPerson.email} emphasize={false} />
            <DetailRow label="Phone" value={detailsPerson.phone_number} emphasize />
            <Divider sx={{ borderColor: palette.rule, my: 2 }} />
            <DetailRow label="Emergency Contact Name" value={detailsPerson.emergency_contact_name} emphasize={false} />
            <DetailRow label="Emergency Contact Phone" value={detailsPerson.emergency_contact_phone} emphasize />
            <Divider sx={{ borderColor: palette.rule, my: 2 }} />
            <DetailRow label="Other" value={detailsPerson.health_concerns} emphasize={false} />
          </>
        )}

        <Divider sx={{ borderColor: palette.rule, my: 2 }} />

        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
          <Typography sx={sectionLabelSx}>Attached Documents</Typography>
          {!detailsFile && (
            <Button component="label" size="small" sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600, bgcolor: palette.rule + "40", borderRadius: 1.5, "&:hover": { bgcolor: palette.rule } }}>
              + Upload File
              <input type="file" hidden onChange={(e) => { if (e.target.files[0]) { setDetailsFile(e.target.files[0]); setDetailsDocumentTitle(e.target.files[0].name); } e.target.value = ""; }} />
            </Button>
          )}
        </Stack>

        {detailsFile && (
          <Box sx={{ p: 2, mb: 2, border: `1px solid ${palette.rule}`, borderRadius: 1.5, bgcolor: palette.surface }}>
            <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft, mb: 1.5 }}>Ready to attach: <strong>{detailsFile.name}</strong></Typography>
            <TextField fullWidth size="small" placeholder="Document Title" value={detailsDocumentTitle} onChange={(e) => setDetailsDocumentTitle(e.target.value)} sx={{ mb: 2, ...textFieldSx }} />
            <Stack direction="row" spacing={1} justifyContent="flex-end">
              <Button size="small" onClick={() => { setDetailsFile(null); setDetailsDocumentTitle(""); }} sx={{ color: palette.inkSoft, textTransform: "none" }}>Cancel</Button>
              <Button variant="contained" size="small" disabled={isUploadingDetails} sx={{ bgcolor: palette.ink, boxShadow: "none", textTransform: "none" }}
                onClick={async () => {
                  if (!detailsPerson || !detailsFile) return;
                  setIsUploadingDetails(true);
                  try {
                    const docData = new FormData();
                    docData.append("document", detailsFile); docData.append("person_id", detailsPerson.person_id);
                    docData.append("title", detailsDocumentTitle || detailsFile.name); docData.append("folderName", `${detailsPerson.first_name}_${detailsPerson.last_name}`); docData.append("category", `${detailsPerson.first_name} ${detailsPerson.last_name}`);
                    await uploadDocument(docData);
                    setPersonDocuments(await getDocuments("", "", detailsPerson.person_id));
                    setDetailsFile(null); setDetailsDocumentTitle("");
                  } catch (error) { alert("Upload failed."); } 
                  finally { setIsUploadingDetails(false); }
                }}
              >
                {isUploadingDetails ? "Uploading..." : "Save Document"}
              </Button>
            </Stack>
          </Box>
        )}

        {!detailsFile && personDocuments.length === 0 ? (
          <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, fontStyle: "italic" }}>No documents attached.</Typography>
        ) : (
          <Stack spacing={1}>
            {personDocuments.map((doc) => (
              <Stack key={doc.document_id} direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1.5, border: `1px solid ${palette.rule}`, borderRadius: 1.5 }}>
                <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", pr: 2 }}>{doc.title || doc.file_name}</Typography>
                <Stack direction="row" spacing={1}>
                  <Button size="small" onClick={() => downloadDocument(doc.document_id)} sx={{ color: palette.brass, minWidth: "auto", textTransform: "none", fontWeight: 600 }}>Download</Button>
                  <Button size="small" onClick={() => setDeleteDocTarget(doc)} sx={{ color: "#B3423A", minWidth: "auto", textTransform: "none", fontWeight: 600 }}>Delete</Button>
                </Stack>
              </Stack>
            ))}
          </Stack>
        )}
      </DialogContent>
    </Dialog>
    
    <Dialog open={Boolean(deleteDocTarget)} onClose={() => setDeleteDocTarget(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogContent sx={{ p: 4 }}>
        <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete Document</Typography>
        <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>Are you sure you want to delete <Box component="span" sx={{ fontWeight: 700 }}>{deleteDocTarget?.title || deleteDocTarget?.file_name}</Box>? This can't be undone.</Typography>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end">
          <Button onClick={() => setDeleteDocTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
          <Button variant="contained" onClick={confirmDeleteDocument} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none" }}>Delete</Button>
        </Stack>
      </DialogContent>
    </Dialog>
    </>
  );
}

function FastTextField({ value, onChange, name, ...props }) {
  const [localValue, setLocalValue] = useState(value || "");

  useEffect(() => {
    setLocalValue(value || "");
  }, [value]);

  return (
    <TextField
      {...props}
      name={name}
      value={localValue}
      onChange={(e) => setLocalValue(e.target.value)}
      onBlur={(e) => onChange({ target: { name, value: localValue } })}
    />
  );
}

// ------------------------------------------
// ISOLATED PERSON FORM COMPONENT
// ------------------------------------------
function PersonFormDialog({ open, onClose, onSuccess, editingPerson, setSnackbar, palette, fontBody, fontDisplay, sectionLabelSx, textFieldSx }) {
  const [formData, setFormData] = useState(emptyFormData);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (open) {
      if (editingPerson) {
        setFormData({
          first_name: editingPerson.first_name || "", last_name: editingPerson.last_name || "", email: editingPerson.email || "", phone_number: editingPerson.phone_number || "",
          emergency_contact_name: editingPerson.emergency_contact_name || "", emergency_contact_phone: editingPerson.emergency_contact_phone || "", health_concerns: editingPerson.health_concerns || "",
          person_type: editingPerson.person_type || "", member_id: editingPerson.member_id || "", date_of_birth: editingPerson.date_of_birth ? editingPerson.date_of_birth.split("T")[0] : "",
          permission_slip: editingPerson.permission_slip || false, gender: editingPerson.gender || "", address: editingPerson.address || "", city: editingPerson.city || "", zip_code: editingPerson.zip_code || "",
          enrollment_date: editingPerson.enrollment_date ? editingPerson.enrollment_date.split("T")[0] : "",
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
    if (!formData.first_name.trim()) newErrors.first_name = "Required";
    if (!formData.last_name.trim()) newErrors.last_name = "Required";
    if (!formData.person_type) newErrors.person_type = "Required";
    if (Object.keys(newErrors).length > 0) { setErrors(newErrors); return; }
    
    const finalData = { ...formData };
    if (!finalData.enrollment_date) finalData.enrollment_date = null;

    try {
      if (editingPerson) {
        await updatePerson(editingPerson.person_id, finalData);
      } else {
        await createPerson({ ...finalData, qr_token: "QR-" + crypto.randomUUID() });
      }
      onSuccess();
      setSnackbar({ open: true, message: editingPerson ? "Person updated!" : "Person added!", severity: "success" });
    } catch (err) {
      setSnackbar({ open: true, message: "Failed to save person.", severity: "error" });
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
            <Grid item xs={12} sm={6}><FastTextField fullWidth label="First Name *" name="first_name" value={formData.first_name} onChange={handleChange} error={Boolean(errors.first_name)} sx={textFieldSx} /></Grid>
            <Grid item xs={12} sm={6}><FastTextField fullWidth label="Last Name *" name="last_name" value={formData.last_name} onChange={handleChange} error={Boolean(errors.last_name)} sx={textFieldSx} /></Grid>
            <Grid item xs={12} sm={6}><FastTextField fullWidth label="Email" type="email" name="email" value={formData.email} onChange={handleChange} sx={textFieldSx} /></Grid>
            <Grid item xs={12} sm={6}><FastTextField fullWidth label="Phone" type="tel" name="phone_number" value={formData.phone_number} onChange={handleChange} sx={textFieldSx} /></Grid>
            
            <Grid item xs={12} sm={4}>
              <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, color: palette.inkSoft, mb: 0.5, ml: 0.5 }}>
              Date of Birth
            </Typography>
            <TextField fullWidth type="date" name="date_of_birth" value={formData.date_of_birth} onChange={handleChange} sx={textFieldSx} />
          </Grid>
            
            <Grid item xs={12} sm={4}>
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
            <Grid item xs={12} sm={4}>
              <FormControl fullWidth error={Boolean(errors.person_type)} sx={textFieldSx}>
                <Select name="person_type" value={formData.person_type} onChange={handleChange} displayEmpty>
                  <MenuItem value="" disabled>Select Person Type *</MenuItem>
                  <MenuItem value="Volunteer">Volunteer</MenuItem>
                  <MenuItem value="Staff">Staff</MenuItem>
                  <MenuItem value="Youth">Youth</MenuItem>
                  <MenuItem value="Elder">Elder</MenuItem>
                  <MenuItem value="Attendee">Attendee</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Address & Contact</Typography>
          <Grid container spacing={2} sx={{ mb: 4 }}>
            <Grid item xs={12} sm={12}><FastTextField fullWidth label="Street Address" name="address" value={formData.address} onChange={handleChange} sx={textFieldSx} /></Grid>
            <Grid item xs={12} sm={8}><FastTextField fullWidth label="City" name="city" value={formData.city} onChange={handleChange} sx={textFieldSx} /></Grid>
            <Grid item xs={12} sm={4}><FastTextField fullWidth label="Zip Code" name="zip_code" value={formData.zip_code} onChange={handleChange} sx={textFieldSx} /></Grid>
          </Grid>

          <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Emergency & Health</Typography>
          <Grid container spacing={2} sx={{ mb: 4 }}>
            <Grid item xs={12} sm={6}><FastTextField fullWidth label="Emergency Contact Name" name="emergency_contact_name" value={formData.emergency_contact_name} onChange={handleChange} sx={textFieldSx} /></Grid>
            <Grid item xs={12} sm={6}><FastTextField fullWidth label="Emergency Contact Phone" name="emergency_contact_phone" value={formData.emergency_contact_phone} onChange={handleChange} sx={textFieldSx} /></Grid>
            <Grid item xs={12}><FastTextField fullWidth multiline rows={2} label="Health Concerns / Allergies" name="health_concerns" value={formData.health_concerns} onChange={handleChange} sx={textFieldSx} /></Grid>
          </Grid>

          <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Organization Details</Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}><FastTextField fullWidth label="Member ID" name="member_id" value={formData.member_id} onChange={handleChange} sx={textFieldSx} /></Grid>
            
            <Grid item xs={12} sm={6}>
              <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, color: palette.inkSoft, mb: 0.5, ml: 0.5 }}>
                Enrollment Date
              </Typography>
              <TextField fullWidth type="date" name="enrollment_date" value={formData.enrollment_date} onChange={handleChange} sx={textFieldSx} />
            </Grid>
            
            {formData.person_type === "Youth" && (
              <Grid item xs={12}>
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