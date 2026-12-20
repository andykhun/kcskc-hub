import { useEffect, useRef, useState } from "react";
import { createPerson, updatePerson, getPerson } from "../services/peopleService";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import {
  Box, Button, Checkbox, Chip, Dialog, DialogContent, FormControl, FormControlLabel,
  Grid, IconButton, InputAdornment, MenuItem, Select, Stack, TextField, Typography,
} from "@mui/material";

// Shared Add / Edit Person form, so every place that edits a person shows the same
// fields (including multiple person types).

const palette = {
  ink: "#1E2430", inkSoft: "#4A5164", paper: "#F6F4EF", surface: "#FFFFFF",
  brass: "#B8843D", brassSoft: "#EFE2CC", sage: "#5C7C5C", rule: "#E3DFD5",
};
const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";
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

// Today as YYYY-MM-DD in the user's own timezone (toISOString would give UTC's date)
function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// All person types, in display/group order. Keep in sync with PERSON_TYPES on the server.
export const PERSON_TYPES = ["Staff", "Volunteer", "Caregiver Support", "Caregiver Pilot", "Youth", "Elder", "Attendee"];

// A person's types as an array (falls back to the old single person_type field).
export function getPersonTypes(person) {
  if (Array.isArray(person?.person_types) && person.person_types.length > 0) return person.person_types;
  return person?.person_type ? [person.person_type] : [];
}

export function personTypeColor(personType) {
  if (personType === "Staff") return palette.ink;
  if (personType === "Volunteer") return palette.sage;
  if (personType === "Caregiver Support") return "#A0522D";
  if (personType === "Caregiver Pilot") return "#2E7D7A";
  if (personType === "Youth") return palette.brass;
  if (personType === "Elder") return "#7A5C8F";
  if (personType === "Attendee") return "#3D6E8E";
  return palette.inkSoft;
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

// The Add / Edit Person form. Used by the People, Events and Attendance pages.
//  initialValues: fields to prefill when ADDING someone (e.g. { person_types: ["Youth"] })
//  title / submitLabel: optional wording for the add form (e.g. "Save & Check In")
export function PersonFormDialog({ open, onClose, onSuccess, editingPerson = null, setSnackbar, initialValues, title, submitLabel }) {
  const [formData, setFormData] = useState(emptyFormData);
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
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
        // New person: date joined starts as today (can still be changed)
        setFormData({ ...emptyFormData, enrollment_date: todayLocal(), ...(initialValues || {}) });
      }
      setErrors({});
    }
    // initialValues is only read when the form opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

    if (isSaving) return; // stop a double-click creating the person twice
    setIsSaving(true);
    try {
      const saved = editingPerson
        ? await updatePerson(editingPerson.person_id, finalData)
        : await createPerson({ ...finalData, qr_token: "QR-" + crypto.randomUUID() });
      onSuccess(saved);
      setSnackbar({ open: true, message: editingPerson ? "Person updated!" : "Person added!", severity: "success" });
    } catch (err) {
      if (err.response && err.response.status === 409) {
          setSnackbar({ open: true, message: "This person already exists.", severity: "error" });
      } else {
          setSnackbar({ open: true, message: "Failed to save person.", severity: "error" });
      }
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogContent sx={{ p: { xs: 3, md: 5 } }}>
        <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 24, color: palette.ink, mb: 4 }}>
          {editingPerson ? "Update Person Details" : (title || "Register New Person")}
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
            <Button type="submit" variant="contained" disabled={isSaving} sx={{ bgcolor: palette.ink, textTransform: "none", fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
              {isSaving ? "Saving..." : editingPerson ? "Update Person" : (submitLabel || "Save Person")}
            </Button>
          </Stack>
          
        </Box>
      </DialogContent>
    </Dialog>
  );
}

// Edit a person when you only have their ID (e.g. from an attendance record).
// Loads the person, then opens the same PersonFormDialog the People page uses.
// onSaved(updatedPerson) is called after a successful save.
export function EditPersonByIdDialog({ personId, onClose, onSaved, setSnackbar }) {
  const [person, setPerson] = useState(null);

  useEffect(() => {
    setPerson(null);
    if (personId == null) return;
    let cancelled = false;
    getPerson(personId)
      .then((p) => { if (!cancelled) setPerson(p); })
      .catch((error) => {
        console.error("Failed to load person:", error);
        if (cancelled) return;
        setSnackbar?.({ open: true, message: "Couldn't load this person.", severity: "error" });
        onClose();
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId]);

  return (
    <PersonFormDialog
      open={personId != null && person != null}
      editingPerson={person}
      onClose={onClose}
      onSuccess={(saved) => onSaved?.(saved)}
      setSnackbar={setSnackbar}
    />
  );
}