import { useEffect, useRef, useState } from "react";
import {
  Box, Button, Checkbox, CircularProgress, Dialog, DialogContent, FormControl,
  FormControlLabel, Grid, IconButton, InputAdornment, MenuItem, Select, Stack, TextField, Typography,
} from "@mui/material";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import CloseIcon from "@mui/icons-material/Close";

import api from "../services/api";
import { updatePerson } from "../services/peopleService";

// Shared "edit a person" dialog, used from the Attendance page and the Events popup.
//
// IMPORTANT: the backend's PUT /people/:id overwrites EVERY column. Attendance rows only
// carry a few fields (name, type, DOB), so this dialog always loads the person's full
// record first and saves the full record back — otherwise phone, address, etc. would be wiped.

const palette = {
  ink: "#1E2430", inkSoft: "#4A5164", paper: "#F6F4EF", surface: "#FFFFFF",
  brass: "#B8843D", brassSoft: "#EFE2CC", sage: "#5C7C5C", rule: "#E3DFD5",
};
const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";
const sectionLabelSx = { fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: palette.inkSoft };
const textFieldSx = { "& .MuiInputBase-input": { fontFamily: fontBody }, "& .MuiInputLabel-root": { fontFamily: fontBody }, "& .MuiOutlinedInput-notchedOutline": { borderColor: palette.rule }, "& .MuiOutlinedInput-root": { borderRadius: 1.5 } };
const smallLabelSx = { fontFamily: fontBody, fontSize: 12, fontWeight: 600, color: palette.inkSoft, mb: 0.5, ml: 0.5 };

const emptyForm = {
  first_name: "", last_name: "", email: "", phone_number: "",
  emergency_contact_name: "", emergency_contact_phone: "",
  health_concerns: "", person_type: "", date_of_birth: "",
  member_id: "", permission_slip: false, gender: "",
  address: "", city: "", zip_code: "", enrollment_date: "",
  preferred_language: "English",
};

const dateOnly = (v) => (v ? String(v).split("T")[0] : "");

function personToForm(p) {
  return {
    first_name: p.first_name || "", last_name: p.last_name || "",
    email: p.email || "", phone_number: p.phone_number || "",
    emergency_contact_name: p.emergency_contact_name || "", emergency_contact_phone: p.emergency_contact_phone || "",
    health_concerns: p.health_concerns || "", person_type: p.person_type || "",
    date_of_birth: dateOnly(p.date_of_birth), member_id: p.member_id ?? "",
    permission_slip: p.permission_slip === true || p.permission_slip === "true",
    gender: p.gender || "", address: p.address || "", city: p.city || "", zip_code: p.zip_code || "",
    enrollment_date: dateOnly(p.enrollment_date), preferred_language: p.preferred_language || "English",
  };
}

/**
 * Props:
 *  - personId:   the person_id to edit (dialog is open whenever this is set)
 *  - onClose():  close without saving
 *  - onSaved(updatedPerson): called after a successful save
 *  - setSnackbar: optional, the page's snackbar setter for success/error messages
 */
export default function EditPersonDialog({ personId, onClose, onSaved, setSnackbar }) {
  const [person, setPerson] = useState(null);       // full record from the server
  const [formData, setFormData] = useState(emptyForm);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [nameError, setNameError] = useState(false);
  const dobRef = useRef(null);

  const open = personId != null;

  useEffect(() => {
    if (!open) { setPerson(null); setFormData(emptyForm); setLoadError(""); setNameError(false); return; }
    let cancelled = false;
    setIsLoading(true); setLoadError("");
    api.get(`/people/${personId}`)
      .then(({ data }) => { if (!cancelled) { setPerson(data); setFormData(personToForm(data)); } })
      .catch((err) => {
        console.error("Failed to load person", err);
        if (!cancelled) setLoadError(err.response?.status === 404 ? "This person was not found (they may have been deleted)." : "Couldn't load this person's details.");
      })
      .finally(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, [personId, open]);

  function handleChange(e) {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
    if (name === "first_name" || name === "last_name") setNameError(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!person) return;
    if (!formData.first_name.trim() || !formData.last_name.trim()) { setNameError(true); return; }

    setIsSaving(true);
    try {
      // Start from the full saved record so fields not shown in this form (e.g. state) are kept.
      const payload = {
        ...person,
        ...formData,
        date_of_birth: formData.date_of_birth || null,
        enrollment_date: formData.enrollment_date || null,
      };
      const updated = await updatePerson(person.person_id, payload);
      setSnackbar?.({ open: true, message: "Person updated!", severity: "success" });
      onSaved?.(updated);
    } catch (err) {
      console.error("Failed to update person", err);
      setSnackbar?.({ open: true, message: "Failed to save person.", severity: "error" });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={() => !isSaving && onClose?.()} fullWidth maxWidth="md" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogContent sx={{ p: { xs: 3, md: 5 }, position: "relative" }}>
        <IconButton onClick={() => !isSaving && onClose?.()} sx={{ position: "absolute", top: 12, right: 12, color: palette.inkSoft }}><CloseIcon fontSize="small" /></IconButton>
        <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 24, color: palette.ink, mb: 4 }}>Update Person Details</Typography>

        {isLoading ? (
          <Stack alignItems="center" sx={{ py: 6 }}><CircularProgress sx={{ color: palette.brass }} /></Stack>
        ) : loadError ? (
          <Box>
            <Typography sx={{ fontFamily: fontBody, color: "#B3423A", mb: 3 }}>{loadError}</Typography>
            <Button onClick={onClose} sx={{ color: palette.inkSoft, textTransform: "none", fontWeight: 600 }}>Close</Button>
          </Box>
        ) : (
          <Box component="form" onSubmit={handleSubmit}>
            <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Basic Information</Typography>
            <Grid container spacing={2} sx={{ mb: 4 }}>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth label="First Name" name="first_name" value={formData.first_name} onChange={handleChange} error={nameError && !formData.first_name.trim()} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth label="Last Name" name="last_name" value={formData.last_name} onChange={handleChange} error={nameError && !formData.last_name.trim()} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth label="Email" type="email" name="email" value={formData.email} onChange={handleChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth label="Phone" type="tel" name="phone_number" value={formData.phone_number} onChange={handleChange} sx={textFieldSx} /></Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <Typography sx={smallLabelSx}>Date of Birth</Typography>
                <TextField
                  fullWidth type="date" name="date_of_birth" inputRef={dobRef}
                  value={formData.date_of_birth} onChange={handleChange} sx={textFieldSx}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton edge="end" onClick={() => dobRef.current?.showPicker?.()}><CalendarMonthIcon sx={{ color: palette.inkSoft }} /></IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Typography sx={smallLabelSx}>Gender</Typography>
                <FormControl fullWidth sx={textFieldSx}>
                  <Select name="gender" value={formData.gender} onChange={handleChange} displayEmpty>
                    <MenuItem value="" disabled>Select Gender</MenuItem>
                    <MenuItem value="Male">Male</MenuItem>
                    <MenuItem value="Female">Female</MenuItem>
                    <MenuItem value="Non-Binary">Non-Binary</MenuItem>
                    <MenuItem value="Other">Other</MenuItem>
                    {/* Keep any older value that isn't in the list so it isn't lost */}
                    {formData.gender && !["Male", "Female", "Non-Binary", "Other"].includes(formData.gender) && (
                      <MenuItem value={formData.gender}>{formData.gender}</MenuItem>
                    )}
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Typography sx={smallLabelSx}>Person Type</Typography>
                <FormControl fullWidth sx={textFieldSx}>
                  <Select name="person_type" value={formData.person_type} onChange={handleChange} displayEmpty>
                    <MenuItem value="" disabled>Select Person Type</MenuItem>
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
              <Grid size={{ xs: 12 }}><TextField fullWidth label="Street Address" name="address" value={formData.address} onChange={handleChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 8 }}><TextField fullWidth label="City" name="city" value={formData.city} onChange={handleChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth label="Zip Code" name="zip_code" value={formData.zip_code} onChange={handleChange} sx={textFieldSx} /></Grid>
            </Grid>

            <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Emergency & Health</Typography>
            <Grid container spacing={2} sx={{ mb: 4 }}>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth label="Emergency Contact Name" name="emergency_contact_name" value={formData.emergency_contact_name} onChange={handleChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth label="Emergency Contact Phone" name="emergency_contact_phone" value={formData.emergency_contact_phone} onChange={handleChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12 }}><TextField fullWidth multiline rows={2} label="Notes" name="health_concerns" value={formData.health_concerns} onChange={handleChange} sx={textFieldSx} /></Grid>
            </Grid>

            <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Organization Details</Typography>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography sx={smallLabelSx}>Member ID</Typography>
                <TextField fullWidth name="member_id" value={formData.member_id} onChange={handleChange} sx={textFieldSx} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography sx={smallLabelSx}>Enrollment Date</Typography>
                <TextField fullWidth type="date" name="enrollment_date" value={formData.enrollment_date} onChange={handleChange} sx={textFieldSx} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography sx={smallLabelSx}>Preferred Language</Typography>
                <FormControl fullWidth sx={textFieldSx}>
                  <Select name="preferred_language" value={formData.preferred_language} onChange={handleChange}>
                    <MenuItem value="English">English</MenuItem>
                    <MenuItem value="Khmer">Khmer (ភាសាខ្មែរ)</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              {formData.person_type === "Youth" && (
                <Grid size={{ xs: 12 }}>
                  <FormControlLabel
                    control={<Checkbox checked={formData.permission_slip} onChange={handleChange} name="permission_slip" sx={{ color: palette.brass, "&.Mui-checked": { color: palette.brass } }} />}
                    label={<Typography sx={{ fontFamily: fontBody, fontWeight: 600, color: palette.ink }}>Permission Slip on File</Typography>}
                  />
                </Grid>
              )}
            </Grid>

            {nameError && <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: "#B3423A", mt: 3 }}>First and last name are required.</Typography>}

            <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 5 }}>
              <Button onClick={onClose} disabled={isSaving} sx={{ color: palette.inkSoft, textTransform: "none", fontWeight: 600 }}>Cancel</Button>
              <Button type="submit" variant="contained" disabled={isSaving || !person} sx={{ bgcolor: palette.ink, textTransform: "none", fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
                {isSaving ? "Saving..." : "Update Person"}
              </Button>
            </Stack>
          </Box>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Shared style for a clickable name (subtle until hovered)
export const clickableNameSx = {
  cursor: "pointer",
  transition: "color 0.15s",
  "&:hover": { color: palette.brass, textDecoration: "underline", textUnderlineOffset: "3px" },
};