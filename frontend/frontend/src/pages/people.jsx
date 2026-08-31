import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getPeople, createPerson, updatePerson, deletePerson, bulkImportPeople, bulkDeletePeople } from "../services/peopleService";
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

import {
  Box, Card, CardContent, Typography, Button, IconButton, TextField,
  Select, MenuItem, FormControl, InputLabel, Stack, Divider, Dialog,
  DialogContent, Grid, Snackbar, Alert, Chip, CircularProgress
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
  address: "", city: "", zip_code: "",
  enrollment_date: "" // <-- ADD THIS
};

const handleExportCSV = async () => {
    try {
        // 1. Get the formatted data from your new route
        const response = await api.get("/people/export/csv-data");
        const data = response.data;

        // 2. Convert the JSON back into a CSV string using PapaParse
        const csvString = Papa.unparse(data);

        // 3. Create a fake link to trigger the browser download
        const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", `people_export_${new Date().toISOString().split('T')[0]}.csv`);
        
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

    } catch (error) {
        console.error("Failed to export CSV", error);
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

// ============================================================
// NEW: Quote-aware CSV parser (handles commas inside quoted
// fields, e.g. "Adair, Traci", and escaped "" quotes).
// This replaces the old `line.split(",")` approach, which broke
// on any field containing a comma and shifted every column after
// it, causing first/last name mixups and missing email/phone/etc.
// ============================================================
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"'; // escaped quote inside a quoted field
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ",") {
        row.push(field);
        field = "";
      } else if (char === "\r") {
        // ignore, \n handles the line break
      } else if (char === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += char;
      }
    }
  }
  // push the final field/row if the file doesn't end with a newline
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function People() {
  const navigate = useNavigate();
  const [people, setPeople] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedPerson, setSelectedPerson] = useState(null); 
  const [detailsPerson, setDetailsPerson] = useState(null); 
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState(emptyFormData);
  const [errors, setErrors] = useState({});
  const [personTypeFilter, setPersonTypeFilter] = useState("All");
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null); 
  const [searchTerm, setSearchTerm] = useState("");
  const [personDocuments, setPersonDocuments] = useState([]);
  const [deleteDocTarget, setDeleteDocTarget] = useState(null);

  // ---- Multi-select delete state ----
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const handleCloseSnackbar = (event, reason) => {
    if (reason === "clickaway") return;
    setSnackbar({ ...snackbar, open: false });
  };

  async function confirmDeleteDocument() {
    if (!deleteDocTarget) return;
    
    try {
      await deleteDocument(deleteDocTarget.document_id);
      
      // Refresh the document list depending on which modal is currently open
      if (detailsPerson) {
        setPersonDocuments(await getDocuments("", "", detailsPerson.person_id));
      } else if (editingId) {
        setPersonDocuments(await getDocuments("", "", editingId));
      }
      
      setSnackbar({ open: true, message: "Document deleted successfully.", severity: "success" });
    } catch (error) {
      console.error(error);
      setSnackbar({ open: true, message: "Failed to delete document.", severity: "error" });
    } finally {
      setDeleteDocTarget(null); // Close the confirmation modal
    }
  }

  // Form Document Staging State
  const [selectedFile, setSelectedFile] = useState(null);
  const [formDocumentTitle, setFormDocumentTitle] = useState("");

  // Details Dialog Document Staging State
  const [detailsFile, setDetailsFile] = useState(null);
  const [detailsDocumentTitle, setDetailsDocumentTitle] = useState("");
  const [isUploadingDetails, setIsUploadingDetails] = useState(false);

  useEffect(() => {
    async function loadPersonDocs() {
      if (detailsPerson) {
        const docs = await getDocuments("", "", detailsPerson.person_id);
        setPersonDocuments(docs);
      } else if (editingId) {
        const docs = await getDocuments("", "", editingId);
        setPersonDocuments(docs);
      } else {
        setPersonDocuments([]);
      }
    }
    loadPersonDocs();
  }, [detailsPerson, editingId]);

  function handleChange(e) {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setErrors((prev) => ({ ...prev, [e.target.name]: "" }));
  }

  const filteredPeople = people.filter((person) => {
    const fullName = `${person.first_name} ${person.last_name}`.toLowerCase();
    return fullName.includes(searchTerm.toLowerCase());
  });

  // ---- Multi-select delete helpers ----
  function toggleSelectMode() {
    setSelectMode((prev) => !prev);
    setSelectedIds(new Set()); // always start fresh when toggling
  }

  function toggleSelected(personId) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) {
        next.delete(personId);
      } else {
        next.add(personId);
      }
      return next;
    });
  }

  function selectAllVisible() {
    setSelectedIds((prev) => {
      const allVisibleIds = filteredPeople.map((p) => p.person_id);
      const allAlreadySelected = allVisibleIds.every((id) => prev.has(id)) && allVisibleIds.length > 0;
      // If everything currently visible is already selected, clear it (acts as a toggle).
      // Otherwise, select everything currently visible.
      return allAlreadySelected ? new Set() : new Set(allVisibleIds);
    });
  }

  async function handleBulkDelete() {
    if (selectedIds.size === 0) return;
    setIsBulkDeleting(true);
    const idsToDelete = Array.from(selectedIds);
    try {
      const result = await bulkDeletePeople(idsToDelete);
      await loadPeople();
      setSelectedIds(new Set());
      setSelectMode(false);
      const deletedCount = result?.deletedCount ?? idsToDelete.length;
      setSnackbar({ open: true, message: `Deleted ${deletedCount} ${deletedCount === 1 ? "person" : "people"}.`, severity: "success" });
    } catch (error) {
      console.error(error);
      setSnackbar({ open: true, message: "Failed to delete selected people.", severity: "error" });
    } finally {
      setIsBulkDeleting(false);
      setBulkDeleteConfirmOpen(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const newErrors = {};

    if (!formData.first_name.trim()) newErrors.first_name = "First name is required";
    if (!formData.last_name.trim()) newErrors.last_name = "Last name is required";
    if (!formData.email.trim()) newErrors.email = "Email is required";
    if (!formData.person_type) newErrors.person_type = "Person type is required";
    if (!formData.date_of_birth) newErrors.date_of_birth = "Date of birth is required";

    if (Object.keys(newErrors).length > 0) {
        setErrors(newErrors);
        return;
    }
    setErrors({});

    const finalData = { ...formData };
    if (!finalData.enrollment_date) {
      finalData.enrollment_date = null; 
    }

    try {
      if (editingId) {
        await updatePerson(editingId, formData);
        if (selectedFile) {
          const docData = new FormData();
          docData.append("document", selectedFile);
          docData.append("person_id", editingId);
          docData.append("title", formDocumentTitle || selectedFile.name); 
          docData.append("folderName", `${formData.first_name}_${formData.last_name}`); 
          docData.append("category", `${formData.first_name} ${formData.last_name}`);
          await uploadDocument(docData);
        }
      } else {
        const generatedToken = "QR-" + crypto.randomUUID();
        // FIX: We changed sanitizedData to finalData here!
        const personToCreate = { ...finalData, qr_token: generatedToken };
        const addedPerson = await createPerson(personToCreate);

        if (selectedFile && addedPerson && addedPerson.person_id) {
          const docData = new FormData();
          docData.append("document", selectedFile);
          docData.append("person_id", addedPerson.person_id);
          docData.append("title", formDocumentTitle || selectedFile.name); 
          docData.append("folderName", `${addedPerson.first_name}_${addedPerson.last_name}`); 
          docData.append("category", `${addedPerson.first_name} ${addedPerson.last_name}`);
          await uploadDocument(docData);
        }
      }
      await loadPeople();
      setFormData(emptyFormData);
      setEditingId(null);
      setSelectedFile(null); 
      setFormDocumentTitle("");
      setShowForm(false);
    } catch (err) {
      console.error(err);
    }
  }

  async function handleDelete(id) {
    try {
      await deletePerson(id);
      await loadPeople();
    } catch (error) { console.error(error); }
  }

  async function loadPeople() {
    setIsLoading(true);
    try {
      const data = await getPeople();
      setPeople(data);
    } catch (error) {
      console.error("Failed to load people:", error);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => { loadPeople(); }, []);

  function handleEdit(person) {
    setEditingId(person.person_id);
    setFormData({
      first_name: person.first_name, last_name: person.last_name, email: person.email || "",
      phone_number: person.phone_number || "", emergency_contact_name: person.emergency_contact_name || "",
      emergency_contact_phone: person.emergency_contact_phone || "", health_concerns: person.health_concerns || "",
      person_type: person.person_type, member_id: person.member_id || "",
      date_of_birth: person.date_of_birth ? person.date_of_birth.split("T")[0] : "",
      permission_slip: person.permission_slip || false, gender: person.gender || "", 
      
      address: person.address || "", 
      city: person.city || "", 
      enrollment_date: person.enrollment_date ? person.enrollment_date.split("T")[0] : "",
      zip_code: person.zip_code || ""
    });
    setShowForm(true);
  }

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 } }}>
      <Box sx={{ maxWidth: 1000, mx: "auto" }}>
        
        {/* Header */}
        <Card sx={{ mb: 3, borderRadius: 3, bgcolor: palette.ink, color: "#fff", boxShadow: "none", position: "relative", overflow: "hidden" }}>
          <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
          <CardContent sx={{ py: 4, px: 4 }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={2}>
              <Box>
                <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>Staff Archive Portal</Typography>
                <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 26, md: 32 }, fontWeight: 700, mt: 1 }}>People</Typography>
              </Box>
              
              {/* ---> ADDED: A Stack to hold both buttons side-by-side <--- */}
              <Stack direction="row" spacing={2} alignItems="center">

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
                  onClick={handleExportCSV}
                  startIcon={<FileDownloadIcon />}
                  sx={{ borderRadius: 1.5, borderColor: palette.brass, color: palette.surface, textTransform: "none", fontFamily: fontBody, fontWeight: 600, "&:hover": { borderColor: "#CC934A", bgcolor: "rgba(184, 132, 61, 0.1)" } }}
                >
                  Export CSV
                </Button>

                <Button 
                  component="label" 
                  variant="outlined" 
                  sx={{ borderRadius: 1.5, borderColor: palette.brass, color: palette.surface, textTransform: "none", fontFamily: fontBody, fontWeight: 600, "&:hover": { borderColor: "#CC934A", bgcolor: "rgba(184, 132, 61, 0.1)" } }}
                >
                  Bulk Import CSV
                  <input 
                    type="file" 
                    accept=".csv" 
                    hidden 
                    onChange={async (e) => {
                      const file = e.target.files[0];
                      if (!file) return;

                      const reader = new FileReader();
                      reader.onload = async (event) => {
                        const text = event.target.result;

                        // NEW: quote-aware parsing instead of text.split("\n") + split(",")
                        const parsedRows = parseCSV(text);
                        if (parsedRows.length < 2) return; // no data rows to import

                        // Strip a possible UTF-8 BOM from the first header cell
                        const headers = parsedRows[0].map((h) => h.replace(/^\uFEFF/, "").trim());

                        const peopleList = [];
                        for (let i = 1; i < parsedRows.length; i++) {
                          const rowValues = parsedRows[i];

                          // skip fully blank rows
                          if (rowValues.length < 2 || rowValues.every((v) => !v || !v.trim())) continue;

                          // NEW: build a full object keyed by header name (e.g. "Participant Name",
                          // "First Name", "Email", "Phone", "Street Address", ...) instead of only
                          // reading 4 hardcoded column indexes. The backend already knows how to
                          // read these header names (it lowercases them on its side).
                          const rowObj = {};
                          headers.forEach((header, idx) => {
                            rowObj[header] = rowValues[idx] !== undefined ? rowValues[idx].trim() : "";
                          });

                          // This import is specifically for the Elders program —
                          // keep this line if that's still true, remove it otherwise.
                          rowObj["person_type"] = "Elder";

                          peopleList.push(rowObj);
                        }

                        try {
                          const result = await bulkImportPeople(peopleList);
                          alert(`Import complete! Added: ${result.added}, Skipped (Duplicates): ${result.skipped}`);
                          window.location.reload(); 
                        } catch (err) {
                          alert("Failed to import CSV.");
                        }
                      };
                      reader.readAsText(file);
                    }} 
                  />
                </Button>

                <Button variant="contained" startIcon={<PersonAddIcon />} onClick={() => setShowForm(true)} sx={{ borderRadius: 1.5, bgcolor: palette.brass, color: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#CC934A", boxShadow: "none" } }}>
                  Add Person
                </Button>
                
              </Stack>
            </Stack>
          </CardContent>
        </Card>

        {/* Main Form Dialog */}
        <Dialog open={showForm} onClose={() => { setShowForm(false); setEditingId(null); setFormData(emptyFormData); setErrors({}); setSelectedFile(null); setFormDocumentTitle(""); }} fullWidth maxWidth="md" PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: { xs: 3, md: 5 } }}>
            <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 24, color: palette.ink, mb: 4 }}>
              {editingId ? "Update Person" : "Create Person"}
            </Typography>
            
            <Box component="form" onSubmit={handleSubmit}>
              <Grid container spacing={3}>
                
                <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth placeholder="First Name" name="first_name" value={formData.first_name} onChange={handleChange} error={Boolean(errors.first_name)} helperText={errors.first_name} sx={textFieldSx} /></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth placeholder="Last Name" name="last_name" value={formData.last_name} onChange={handleChange} error={Boolean(errors.last_name)} helperText={errors.last_name} sx={textFieldSx} /></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth type="email" placeholder="Email Address" name="email" value={formData.email} onChange={handleChange} error={Boolean(errors.email)} helperText={errors.email} sx={textFieldSx} /></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth type="tel" placeholder="Phone Number" name="phone_number" value={formData.phone_number} onChange={handleChange} sx={textFieldSx} /></Grid>
                
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Date of Birth</Typography>
                  <TextField fullWidth type="date" name="date_of_birth" value={formData.date_of_birth} onChange={handleChange} error={Boolean(errors.date_of_birth)} helperText={errors.date_of_birth} sx={textFieldSx} />
                </Grid>

                {/* ADD THIS NEW BLOCK RIGHT HERE */}
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Enrollment Date (Optional)</Typography>
                  <TextField fullWidth type="date" name="enrollment_date" value={formData.enrollment_date} onChange={handleChange} sx={textFieldSx} />
                </Grid>
                {/* ----------------------------- */}
                
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Gender</Typography>
                  <FormControl fullWidth sx={textFieldSx}>
                    <Select name="gender" value={formData.gender} onChange={handleChange} displayEmpty>
                      <MenuItem value="" disabled>Select Gender</MenuItem>
                      <MenuItem value="Male">Male</MenuItem><MenuItem value="Female">Female</MenuItem><MenuItem value="Non-binary">Non-binary</MenuItem><MenuItem value="Prefer not to say">Prefer not to say</MenuItem><MenuItem value="Other">Other</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                
                <Grid size={{ xs: 12 }} sx={{ mt: 2 }}>
                  <Divider sx={{ borderColor: palette.rule, mb: 2 }} />
                  <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Address</Typography>
                </Grid>
                
                <Grid size={{ xs: 12 }}><TextField fullWidth placeholder="Street Address" name="address" value={formData.address} onChange={handleChange} sx={textFieldSx} /></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth placeholder="City" name="city" value={formData.city} onChange={handleChange} sx={textFieldSx} /></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth placeholder="Zip Code" name="zip_code" value={formData.zip_code} onChange={handleChange} sx={textFieldSx} /></Grid>
                
                <Grid size={{ xs: 12 }} sx={{ mt: 2 }}>
                  <Divider sx={{ borderColor: palette.rule, mb: 2 }} />
                  <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Role & Permissions</Typography>
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <FormControl fullWidth error={Boolean(errors.person_type)} sx={textFieldSx}>
                    <Select name="person_type" value={formData.person_type} onChange={handleChange} displayEmpty>
                      <MenuItem value="" disabled>Select Person Type</MenuItem>
                      <MenuItem value="Volunteer">Volunteer</MenuItem><MenuItem value="Staff">Staff</MenuItem><MenuItem value="Youth">Youth</MenuItem><MenuItem value="Elder">Elder</MenuItem><MenuItem value="Attendee">Attendee</MenuItem>
                    </Select>
                    <Typography sx={{ color: "#d32f2f", fontSize: 12, mt: 0.5, ml: 2 }}>{errors.person_type}</Typography>
                  </FormControl>
                </Grid>
                
                <Grid size={{ xs: 12, sm: 6 }} sx={{ display: "flex", alignItems: "center" }}>
                  {formData.person_type === "Youth" && (
                    <FormControlLabel control={<Switch checked={formData.permission_slip || false} onChange={(e) => setFormData({ ...formData, permission_slip: e.target.checked })} sx={{ "& .MuiSwitch-switchBase.Mui-checked": { color: palette.brass }, "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": { backgroundColor: palette.brass } }} />} label={<Typography sx={{ fontFamily: fontBody, fontWeight: 500, color: palette.ink }}>Permission Slip on File</Typography>} sx={{ ml: 1 }} />
                  )}
                </Grid>

                <Grid size={{ xs: 12 }} sx={{ mt: 2 }}>
                  <Divider sx={{ borderColor: palette.rule, mb: 2 }} />
                  <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Emergency Contact & Details</Typography>
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth placeholder="Emergency Contact Name" name="emergency_contact_name" value={formData.emergency_contact_name} onChange={handleChange} sx={textFieldSx} /></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth type="tel" placeholder="Emergency Contact Phone" name="emergency_contact_phone" value={formData.emergency_contact_phone} onChange={handleChange} sx={textFieldSx} /></Grid>
                <Grid size={{ xs: 12 }}><TextField fullWidth multiline minRows={2} placeholder="Other" name="health_concerns" value={formData.health_concerns} onChange={handleChange} sx={textFieldSx} /></Grid>

                <Grid size={{ xs: 12 }} sx={{ mt: 2 }}>
                  <Divider sx={{ borderColor: palette.rule, mb: 2 }} />
                  <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Attachments</Typography>
                </Grid>

                {editingId && personDocuments.length > 0 && (
                  <Grid size={{ xs: 12 }}>
                    <Stack spacing={1} sx={{ mb: 2 }}>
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
                  </Grid>
                )}

                <Grid size={{ xs: 12 }}>
                  {!selectedFile ? (
                    <Button component="label" variant="outlined" sx={{ color: palette.ink, borderColor: palette.rule, textTransform: "none", fontFamily: fontBody, fontWeight: 600, borderRadius: 1.5, width: "100%", py: 1.5, borderStyle: "dashed", "&:hover": { bgcolor: palette.rule + "40" } }}>
                      + Select a Document to Upload
                      <input type="file" hidden onChange={(e) => { 
                        if (e.target.files[0]) {
                          setSelectedFile(e.target.files[0]); 
                          setFormDocumentTitle(e.target.files[0].name); 
                        } 
                      }} />
                    </Button>
                  ) : (
                    <Box sx={{ p: 2, border: `1px solid ${palette.rule}`, borderRadius: 1.5, bgcolor: palette.surface }}>
                      <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft, mb: 1.5 }}>
                        Ready to attach: <strong>{selectedFile.name}</strong>
                      </Typography>
                      <TextField fullWidth size="small" placeholder="Document Title" value={formDocumentTitle} onChange={(e) => setFormDocumentTitle(e.target.value)} sx={textFieldSx} />
                      <Button size="small" onClick={() => { setSelectedFile(null); setFormDocumentTitle(""); }} sx={{ color: "#B3423A", mt: 1.5, textTransform: "none", fontWeight: 600 }}>Remove File</Button>
                    </Box>
                  )}
                </Grid>
              </Grid>

              <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 5 }}>
                <Button onClick={() => { setShowForm(false); setEditingId(null); setFormData(emptyFormData); setErrors({}); setSelectedFile(null); }} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600, px: 3 }}>Cancel</Button>
                <Button type="submit" variant="contained" sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, px: 4, py: 1, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
                  {editingId ? "Update Person" : "Create Person"}
                </Button>
              </Stack>
            </Box>
          </DialogContent>
        </Dialog>

        {/* Search & Filter */}
        <TextField fullWidth placeholder="Search by name..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} sx={{ mb: 3, ...textFieldSx }} InputProps={{ startAdornment: (<InputAdornment position="start"><SearchIcon /></InputAdornment>) }} />
        
        {/* Filter & Counter Row */}
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 3, width: "100%" }} flexWrap="wrap" gap={4}>
          
          {/* Left Side: Filters & Selection */}
          <Stack direction="row" alignItems="center" spacing={2} flexWrap="wrap">
            <Typography sx={sectionLabelSx}>Show</Typography>
            <FormControl size="small" sx={{ minWidth: 160, ...textFieldSx }}>
              <Select value={personTypeFilter} onChange={(e) => setPersonTypeFilter(e.target.value)} sx={{ borderRadius: 1.5, bgcolor: palette.surface }}>
                <MenuItem value="All">All</MenuItem>
                <MenuItem value="Staff">Staff</MenuItem>
                <MenuItem value="Volunteer">Volunteer</MenuItem>
                <MenuItem value="Youth">Youth</MenuItem>
                <MenuItem value="Elder">Elder</MenuItem>
                <MenuItem value="Attendee">Attendee</MenuItem>
              </Select>
            </FormControl>

            {selectMode && (
              <>
                <Button size="small" onClick={selectAllVisible} sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>
                  {filteredPeople.length > 0 && filteredPeople.every((p) => selectedIds.has(p.person_id)) ? "Deselect All" : "Select All"}
                </Button>
                <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>
                  {selectedIds.size} selected
                </Typography>
              </>
            )}
          </Stack>

          {/* Right Side: Total People Counter */}
          <Chip 
            label={`Total People: ${people.length}`} 
            sx={{ 
              bgcolor: "rgba(184, 132, 61, 0.1)", 
              color: palette.brass, 
              fontFamily: fontBody, 
              fontWeight: 600, 
              fontSize: 14,
              borderRadius: 1.5,
              px: 1,
              ml: "auto" // Forces it to the far right
            }} 
          />
        </Stack>

        {/* Bulk action bar */}
        {selectMode && selectedIds.size > 0 && (
          <Card sx={{ mb: 2, borderRadius: 2, bgcolor: palette.ink, boxShadow: "none" }}>
            <CardContent sx={{ py: 1.5, px: 2.5, "&:last-child": { pb: 1.5 } }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1.5}>
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, fontWeight: 600, color: "#fff" }}>
                  {selectedIds.size} {selectedIds.size === 1 ? "person" : "people"} selected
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

        {/* People List */}
        {isLoading ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
            <CardContent sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", py: 8 }}>
              <CircularProgress sx={{ color: palette.brass, mb: 2 }} />
              <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14, fontWeight: 500 }}>
                Loading people...
              </Typography>
            </CardContent>
          </Card>
        ) : people.length === 0 ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
            <CardContent sx={{ p: 3 }}><Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14 }}>No one added yet.</Typography></CardContent>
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
                  <Card key={groupName} variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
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
                                {selectMode && (
                                  <Checkbox
                                    checked={isSelected}
                                    onChange={() => toggleSelected(person.person_id)}
                                    sx={{ color: palette.inkSoft, "&.Mui-checked": { color: palette.brass } }}
                                  />
                                )}
                                <Box
                                  onClick={() => selectMode ? toggleSelected(person.person_id) : setDetailsPerson(person)}
                                  sx={{ cursor: "pointer", "&:hover .person-name": { color: palette.brass } }}
                                >
                                  <Typography className="person-name" sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 18, color: palette.ink, transition: "color 0.15s" }}>{person.first_name} {person.last_name}</Typography>
                                  <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft, mt: 0.5 }}>{age !== null ? `Age ${age}` : "Date of birth not on file"}</Typography>
                                </Box>
                              </Stack>
                              {!selectMode && (
                                <Stack direction="row" spacing={0.5}>
                                  <IconButton onClick={() => setSelectedPerson(person)} sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}><QrCode2Icon fontSize="small" /></IconButton>
                                  <IconButton onClick={() => handleEdit(person)} sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}><EditIcon fontSize="small" /></IconButton>
                                  <IconButton onClick={() => setDeleteTarget(person)} sx={{ color: palette.inkSoft, "&:hover": { color: "#B3423A", bgcolor: "#F5E3E1" } }}><DeleteIcon fontSize="small" /></IconButton>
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

        {/* Details Dialog */}
        <Dialog open={Boolean(detailsPerson)} onClose={() => { setDetailsPerson(null); setDetailsFile(null); setDetailsDocumentTitle(""); }} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4, position: "relative" }}>
            <IconButton onClick={() => { setDetailsPerson(null); setDetailsFile(null); setDetailsDocumentTitle(""); }} sx={{ position: "absolute", top: 12, right: 12, color: palette.inkSoft }}><CloseIcon fontSize="small" /></IconButton>
            {detailsPerson && (
              <>
                <Typography sx={{ ...sectionLabelSx, mb: 0.5 }}>Person Details</Typography>
                <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 22, color: palette.ink, mb: 3 }}>{detailsPerson.first_name} {detailsPerson.last_name}</Typography>
                <DetailRow label="Enrollment Date" value={detailsPerson.enrollment_date ? detailsPerson.enrollment_date.split("T")[0] : "Not set"} />
                <DetailRow label="Total Events Attended" value={detailsPerson.attendance_count || "0"} emphasize />
                <DetailRow label="Member ID" value={detailsPerson.member_id} />
                <DetailRow label="Gender" value={detailsPerson.gender} />
                
                <DetailRow 
                  label="Address" 
                  value={[detailsPerson.address, detailsPerson.city, detailsPerson.zip_code].filter(Boolean).join(", ")} 
                />
                
                {detailsPerson.person_type === "Youth" && (<DetailRow label="Permission Slip" value={detailsPerson.permission_slip ? "Yes — On File" : "No — Missing"} emphasize />)}
                <DetailRow label="Email" value={detailsPerson.email} />
                <DetailRow label="Phone" value={detailsPerson.phone_number} emphasize />
                <Divider sx={{ borderColor: palette.rule, my: 2 }} />
                <DetailRow label="Emergency Contact Name" value={detailsPerson.emergency_contact_name} />
                <DetailRow label="Emergency Contact Phone" value={detailsPerson.emergency_contact_phone} emphasize />
                <Divider sx={{ borderColor: palette.rule, my: 2 }} />
                <DetailRow label="Other" value={detailsPerson.health_concerns} />
              </>
            )}

            <Divider sx={{ borderColor: palette.rule, my: 2 }} />

            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
              <Typography sx={sectionLabelSx}>Attached Documents</Typography>
              {!detailsFile && (
                <Button component="label" size="small" sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600, bgcolor: palette.rule + "40", borderRadius: 1.5, "&:hover": { bgcolor: palette.rule } }}>
                  + Upload File
                  <input type="file" hidden onChange={(e) => { 
                    if (e.target.files[0]) {
                      setDetailsFile(e.target.files[0]);
                      setDetailsDocumentTitle(e.target.files[0].name);
                    }
                    e.target.value = ""; 
                  }} />
                </Button>
              )}
            </Stack>

            {detailsFile && (
              <Box sx={{ p: 2, mb: 2, border: `1px solid ${palette.rule}`, borderRadius: 1.5, bgcolor: palette.surface }}>
                <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft, mb: 1.5 }}>
                  Ready to attach: <strong>{detailsFile.name}</strong>
                </Typography>
                <TextField fullWidth size="small" placeholder="Document Title" value={detailsDocumentTitle} onChange={(e) => setDetailsDocumentTitle(e.target.value)} sx={{ mb: 2, ...textFieldSx }} />
                <Stack direction="row" spacing={1} justifyContent="flex-end">
                  <Button size="small" onClick={() => { setDetailsFile(null); setDetailsDocumentTitle(""); }} sx={{ color: palette.inkSoft, textTransform: "none" }}>Cancel</Button>
                  <Button variant="contained" size="small" disabled={isUploadingDetails} sx={{ bgcolor: palette.ink, boxShadow: "none", textTransform: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}
                    onClick={async () => {
                      if (!detailsPerson || !detailsFile) return;
                      setIsUploadingDetails(true);
                      try {
                        const docData = new FormData();
                        docData.append("document", detailsFile); 
                        docData.append("person_id", detailsPerson.person_id);
                        docData.append("title", detailsDocumentTitle || detailsFile.name); 
                        docData.append("folderName", `${detailsPerson.first_name}_${detailsPerson.last_name}`); 
                        docData.append("category", `${detailsPerson.first_name} ${detailsPerson.last_name}`);
                        
                        await uploadDocument(docData);
                        setPersonDocuments(await getDocuments("", "", detailsPerson.person_id));
                        setDetailsFile(null);
                        setDetailsDocumentTitle("");
                      } catch (error) {
                        alert("Upload failed. Please try again.");
                      } finally {
                        setIsUploadingDetails(false);
                      }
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
                    <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", pr: 2 }}>
                      {doc.title || doc.file_name} 
                    </Typography>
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

        {/* QR / Badge Modal */}
        <Dialog open={Boolean(selectedPerson)} onClose={() => setSelectedPerson(null)} PaperProps={{ sx: { borderRadius: 3, minWidth: 320 } }}>
          <style>
            {`
              @media print {
                body > :not(.MuiDialog-root) { display: none !important; }
                .MuiDialog-paper { box-shadow: none !important; margin: 0 !important; padding: 20px !important; max-width: 100% !important; overflow: visible !important; }
                .no-print { display: none !important; }
              }
            `}
          </style>
          <DialogContent sx={{ p: 4, textAlign: "center", position: "relative" }}>
            <IconButton className="no-print" onClick={() => setSelectedPerson(null)} sx={{ position: "absolute", top: 12, right: 12, color: palette.inkSoft }}><CloseIcon fontSize="small" /></IconButton>
            {selectedPerson && (
              <Box sx={{ width: '100%', pt: 2 }}>
                <Box component="img" src={logo} alt="Organization Logo" sx={{ width: 80, height: 80, borderRadius: "50%", mb: 2 }} />
                <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 24, color: palette.ink }}>{selectedPerson.first_name} {selectedPerson.last_name}</Typography>
                <Typography sx={{ ...sectionLabelSx, fontSize: 13, mt: 0.5, mb: 3 }}>Member ID: {selectedPerson.member_id || "N/A"}</Typography>
                <Box sx={{ display: "inline-block", p: 2, bgcolor: "#fff", border: `2px solid ${palette.rule}`, borderRadius: 2 }}>
                  <QRCode value={selectedPerson.qr_token || "NO_TOKEN_FOUND"} size={160} />
                </Box>
              </Box>
            )}
            <Button className="no-print" variant="contained" onClick={() => window.print()} sx={{ mt: 4, borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
              Print Badge
            </Button>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Modal */}
        <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete Person</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to delete <Box component="span" sx={{ fontWeight: 700 }}>{deleteTarget?.first_name} {deleteTarget?.last_name}</Box>? This will also remove their attendance history and can't be undone.
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button onClick={() => setDeleteTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button variant="contained" onClick={async () => { await handleDelete(deleteTarget.person_id); setDeleteTarget(null); }} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>
                Delete
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

        {/* Bulk Delete Confirmation Modal */}
        <Dialog open={bulkDeleteConfirmOpen} onClose={() => !isBulkDeleting && setBulkDeleteConfirmOpen(false)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete {selectedIds.size} {selectedIds.size === 1 ? "Person" : "People"}</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to delete <Box component="span" sx={{ fontWeight: 700 }}>{selectedIds.size}</Box> {selectedIds.size === 1 ? "person" : "people"}? This will also remove their attendance history and can't be undone.
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button disabled={isBulkDeleting} onClick={() => setBulkDeleteConfirmOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button disabled={isBulkDeleting} variant="contained" onClick={handleBulkDelete} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>
                {isBulkDeleting ? "Deleting..." : "Delete"}
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

        {/* Document Delete Confirmation Modal */}
        <Dialog open={Boolean(deleteDocTarget)} onClose={() => setDeleteDocTarget(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete Document</Typography>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to delete <Box component="span" sx={{ fontWeight: 700 }}>{deleteDocTarget?.title || deleteDocTarget?.file_name}</Box>? This can't be undone.
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button onClick={() => setDeleteDocTarget(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button variant="contained" onClick={confirmDeleteDocument} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>
                Delete
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

        {/* Sleek System Notification */}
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

export default People;