import { useState, useEffect } from "react";
import api from "../services/api";
import { 
  Box, Card, CardContent, Typography, TextField, Button, Stack, 
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper,
  Dialog, DialogTitle, DialogContent, DialogActions, Select, MenuItem, InputLabel, FormControl, Chip, IconButton,
  ToggleButton, ToggleButtonGroup
} from "@mui/material";
import KeyIcon from '@mui/icons-material/Key'; 
import DeleteIcon from '@mui/icons-material/Delete'; 
import EditIcon from '@mui/icons-material/Edit'; 
import SecurityIcon from '@mui/icons-material/Security'; 
import RestoreIcon from '@mui/icons-material/Restore';

const palette = {
  ink: "#1E2430",
  inkSoft: "#4A5164",
  paper: "#F6F4EF",
  surface: "#FFFFFF",
  brass: "#B8843D",
  brassSoft: "#EFE2CC",
  rule: "#E3DFD5",
};

const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";

function Users() {
  const [users, setUsers] = useState([]);
  const [deletedUsers, setDeletedUsers] = useState([]); // NEW: State for trash
  const [viewMode, setViewMode] = useState("active"); // NEW: Toggle between active/trash
  
  // Create User State
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("staff");
  
  // Feedback State
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Password Reset Dialog State
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetFeedback, setResetFeedback] = useState("");

  // Delete Dialog State
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState(null);

  // Edit Dialog State
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [userToEdit, setUserToEdit] = useState(null);
  const [editUsername, setEditUsername] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState("staff");
  const [editFeedback, setEditFeedback] = useState("");

  // --- 2FA Dialog State ---
  const [twoFADialogOpen, setTwoFADialogOpen] = useState(false);
  const [userFor2FA, setUserFor2FA] = useState(null);
  const [qrCodeUrl, setQrCodeUrl] = useState("");
  const [twoFAFeedback, setTwoFAFeedback] = useState("");
  const [isGenerating2FA, setIsGenerating2FA] = useState(false);
  
  // --- 2FA Verification State ---
  const [twoFAToken, setTwoFAToken] = useState("");
  const [isVerifying2FA, setIsVerifying2FA] = useState(false);
  const [twoFASuccess, setTwoFASuccess] = useState(false);

  useEffect(() => {
    loadUsers();
    loadDeletedUsers();
  }, []);

  async function loadUsers() {
    try {
      const response = await api.get("/users");
      setUsers(response.data);
    } catch (err) {
      console.error("Failed to load users", err);
    }
  }

  // NEW: Load soft-deleted users
  async function loadDeletedUsers() {
    try {
      const response = await api.get("/users/trash");
      setDeletedUsers(response.data);
    } catch (err) {
      console.error("Failed to load deleted users", err);
    }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setIsLoading(true);

    try {
      await api.post("/users", { username, email, password, role });
      
      setSuccess(`${role === 'admin' ? 'Admin' : 'Staff'} account created for ${username}!`);
      setUsername("");
      setEmail("");
      setPassword("");
      setRole("staff"); 
      loadUsers(); 
    } catch (err) {
      setError(err.response?.data?.message || "Failed to create user.");
    } finally {
      setIsLoading(false);
    }
  }

  // --- Password Reset Functions ---
  function openResetDialog(user) {
    setSelectedUser(user);
    setNewPassword("");
    setResetFeedback("");
    setResetDialogOpen(true);
  }

  async function handleResetPassword() {
    setResetFeedback("");
    try {
      await api.patch(`/users/${selectedUser.user_id}/password`, { newPassword });
      setResetFeedback("Password successfully changed! ✅");
      setTimeout(() => setResetDialogOpen(false), 1500);
    } catch (err) {
      setResetFeedback("❌ Failed to reset password.");
    }
  }

  // --- Generate 2FA Functions ---
  async function handleGenerate2FA(user) {
    setUserFor2FA(user);
    setQrCodeUrl("");
    setTwoFAFeedback("");
    setTwoFAToken("");
    setTwoFASuccess(false);
    setTwoFADialogOpen(true);
    setIsGenerating2FA(true);

    try {
      const response = await api.post(`/2fa/generate/${user.user_id}`);
      setQrCodeUrl(response.data.qrCodeUrl);
    } catch (err) {
      setTwoFAFeedback(err.response?.data?.error || "Failed to generate 2FA setup.");
    } finally {
      setIsGenerating2FA(false);
    }
  }

  async function handleVerify2FASetup() {
    setIsVerifying2FA(true);
    setTwoFAFeedback("");
    
    try {
      await api.post(`/2fa/verify-setup/${userFor2FA.user_id}`, { token: twoFAToken });
      setTwoFASuccess(true);
      setTimeout(() => {
        setTwoFADialogOpen(false);
        setTwoFASuccess(false);
        setTwoFAToken("");
      }, 2000);
    } catch (err) {
      setTwoFAFeedback(err.response?.data?.error || "Invalid code. Please try again.");
    } finally {
      setIsVerifying2FA(false);
    }
  }

  // --- Delete & Restore Functions ---
  function openDeleteDialog(user) {
    setUserToDelete(user);
    setDeleteDialogOpen(true);
  }

  async function handleDeleteUser() {
    try {
      await api.delete(`/users/${userToDelete.user_id}`);
      setDeleteDialogOpen(false);
      setUserToDelete(null);
      loadUsers(); 
      loadDeletedUsers(); // Refresh trash list
    } catch (err) {
      console.error("Failed to delete user", err);
      alert("Failed to delete user. They may have dependent records.");
    }
  }

  // NEW: Restore user from trash
  async function handleRestoreUser(user) {
    try {
      await api.put(`/users/restore/${user.user_id}`);
      loadUsers();
      loadDeletedUsers();
    } catch (err) {
      console.error("Failed to restore user", err);
      alert("Failed to restore user.");
    }
  }

  // --- Edit User Functions ---
  function openEditDialog(user) {
    setUserToEdit(user);
    setEditUsername(user.username);
    setEditEmail(user.email);
    setEditRole(user.role || "staff");
    setEditFeedback("");
    setEditDialogOpen(true);
  }

  async function handleEditUser() {
    setEditFeedback("");
    try {
      await api.put(`/users/${userToEdit.user_id}`, { 
        username: editUsername, 
        email: editEmail, 
        role: editRole 
      });
      setEditDialogOpen(false);
      setUserToEdit(null);
      loadUsers(); 
    } catch (err) {
      console.error("Failed to update user", err);
      setEditFeedback(err.response?.data?.message || "❌ Failed to update user details.");
    }
  }

  const displayedUsers = viewMode === "active" ? users : deletedUsers;

  return (
    <Box sx={{ p: 4, maxWidth: 1000, margin: "0 auto" }}>
      <Typography sx={{ fontFamily: fontDisplay, fontSize: 32, fontWeight: 700, mb: 4, color: palette.ink }}>
        Staff Management
      </Typography>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={4}>
        {/* LEFT SIDE: Add New Staff Form */}
        <Box sx={{ flex: 1 }}>
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, bgcolor: palette.surface }}>
            <CardContent sx={{ p: 3 }}>
              <Typography sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 18, mb: 2, color: palette.ink }}>
                Add New Staff Account
              </Typography>
              {error && <Box sx={{ mb: 2, p: 1.5, borderRadius: 1, bgcolor: "#FDECEC", color: "#C62828", fontSize: 14 }}>⚠️ {error}</Box>}
              {success && <Box sx={{ mb: 2, p: 1.5, borderRadius: 1, bgcolor: "#E8F5E9", color: "#2E7D32", fontSize: 14 }}>✅ {success}</Box>}

              <Box component="form" onSubmit={handleCreateUser}>
                <Stack spacing={2}>
                  <TextField label="Full Name / Username" value={username} onChange={(e) => setUsername(e.target.value)} required size="small" />
                  <TextField type="email" label="Staff Email" value={email} onChange={(e) => setEmail(e.target.value)} required size="small" />
                  <TextField type="text" label="Password" value={password} onChange={(e) => setPassword(e.target.value)} required size="small" />
                  
                  <FormControl size="small" fullWidth>
                    <InputLabel>Account Role</InputLabel>
                    <Select value={role} label="Account Role" onChange={(e) => setRole(e.target.value)}>
                      <MenuItem value="staff">Staff</MenuItem>
                      <MenuItem value="admin">Admin</MenuItem>
                    </Select>
                  </FormControl>

                  <Button type="submit" variant="contained" disabled={isLoading} sx={{ mt: 1, bgcolor: palette.ink, textTransform: "none", fontWeight: 600, "&:hover": { bgcolor: palette.brass } }}>
                    {isLoading ? "Creating..." : "Create Account"}
                  </Button>
                </Stack>
              </Box>
            </CardContent>
          </Card>
        </Box>

        {/* RIGHT SIDE: List of Current / Deleted Staff */}
        <Box sx={{ flex: 1.5 }}>
          
          {/* NEW: Toggle for Active vs Deleted */}
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
            <Typography sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 16, color: palette.inkSoft }}>
              {viewMode === "active" ? "Active Staff" : "Deleted Staff (Trash)"}
            </Typography>
            <ToggleButtonGroup 
              value={viewMode} 
              exclusive 
              onChange={(e, newMode) => { if (newMode !== null) setViewMode(newMode); }} 
              size="small"
              sx={{ bgcolor: palette.surface }}
            >
              <ToggleButton value="active" sx={{ textTransform: "none", fontFamily: fontBody, fontWeight: 600, px: 2 }}>Active</ToggleButton>
              <ToggleButton value="trash" sx={{ textTransform: "none", fontFamily: fontBody, fontWeight: 600, px: 2 }}>Trash</ToggleButton>
            </ToggleButtonGroup>
          </Stack>

          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule }}>
            <TableContainer component={Paper} elevation={0}>
              <Table>
                <TableHead sx={{ bgcolor: palette.paper }}>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 600, fontFamily: fontBody }}>Name</TableCell>
                    <TableCell sx={{ fontWeight: 600, fontFamily: fontBody }}>Email</TableCell>
                    <TableCell sx={{ fontWeight: 600, fontFamily: fontBody }}>Role</TableCell>
                    <TableCell sx={{ fontWeight: 600, fontFamily: fontBody, textAlign: "right" }}>Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {displayedUsers.map((user) => (
                    <TableRow key={user.user_id}>
                      <TableCell sx={{ fontFamily: fontBody, fontWeight: 500, color: viewMode === "trash" ? "#999" : "inherit" }}>
                        {user.username}
                      </TableCell>
                      
                      <TableCell sx={{ fontFamily: fontBody, color: viewMode === "trash" ? "#999" : "#666" }}>
                        {user.email}
                      </TableCell>
                      
                      <TableCell>
                        <Chip 
                          label={user.role === 'admin' ? 'Admin' : 'Staff'} 
                          size="small"
                          sx={{ 
                            fontWeight: 600,
                            bgcolor: viewMode === "trash" ? "#eee" : (user.role === 'admin' ? palette.brassSoft : palette.rule),
                            color: viewMode === "trash" ? "#999" : (user.role === 'admin' ? palette.brass : palette.inkSoft)
                          }} 
                        />
                      </TableCell>

                      <TableCell align="right">
                        {viewMode === "active" ? (
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                            <Button 
                              size="small" 
                              startIcon={<KeyIcon />} 
                              onClick={() => openResetDialog(user)} 
                              sx={{ textTransform: "none", color: palette.inkSoft, fontWeight: 600, minWidth: "auto", px: 1 }}
                            >
                              Reset
                            </Button>
                            
                            <IconButton 
                              size="small" 
                              title="Enable / Reset 2FA"
                              onClick={() => handleGenerate2FA(user)} 
                              sx={{ color: palette.inkSoft, "&:hover": { color: "#2E7D32", bgcolor: "#E8F5E9" } }}
                            >
                              <SecurityIcon fontSize="small" />
                            </IconButton>

                            <IconButton 
                              size="small" 
                              onClick={() => openEditDialog(user)} 
                              sx={{ color: palette.inkSoft, "&:hover": { color: palette.brass, bgcolor: palette.brassSoft } }}
                            >
                              <EditIcon fontSize="small" />
                            </IconButton>
                            <IconButton 
                              size="small" 
                              onClick={() => openDeleteDialog(user)} 
                              sx={{ color: palette.inkSoft, "&:hover": { color: "#B3423A", bgcolor: "#F5E3E1" } }}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                        ) : (
                          // ACTIONS FOR DELETED USERS
                          <Button 
                            size="small" 
                            startIcon={<RestoreIcon />} 
                            onClick={() => handleRestoreUser(user)} 
                            sx={{ textTransform: "none", color: palette.brass, fontWeight: 600, bgcolor: palette.brassSoft + "50", "&:hover": { bgcolor: palette.brassSoft } }}
                          >
                            Restore
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {displayedUsers.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} align="center" sx={{ py: 3, color: "#666" }}>
                        {viewMode === "active" ? "No staff members found." : "Trash is empty."}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Card>
        </Box>
      </Stack>

      {/* 2FA SETUP DIALOG */}
      <Dialog open={twoFADialogOpen} onClose={() => setTwoFADialogOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontFamily: fontBody, fontWeight: 700, color: palette.ink }}>
          2FA Setup for {userFor2FA?.username}
        </DialogTitle>
        <DialogContent>
          {twoFAFeedback && <Typography sx={{ mb: 2, color: "#C62828", fontWeight: 600, textAlign: "center" }}>{twoFAFeedback}</Typography>}
          
          {isGenerating2FA ? (
            <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, textAlign: "center", py: 3 }}>
              Generating secure QR Code...
            </Typography>
          ) : qrCodeUrl ? (
            <Stack spacing={2} alignItems="center" sx={{ mt: 1 }}>
              <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, textAlign: "center" }}>
                Scan this QR code with an authenticator app (Google Authenticator, Authy, etc.).
              </Typography>
              
              <Box sx={{ p: 2, bgcolor: "#fff", border: `1px solid ${palette.rule}`, borderRadius: 2 }}>
                <Box component="img" src={qrCodeUrl} alt="2FA QR Code" sx={{ width: 180, height: 180, display: "block" }} />
              </Box>
              
              {twoFASuccess ? (
                <Box sx={{ p: 2, mt: 2, bgcolor: "#E8F5E9", color: "#2E7D32", borderRadius: 2, width: "100%", textAlign: "center" }}>
                  <Typography sx={{ fontWeight: 700 }}>✅ 2FA successfully locked in!</Typography>
                </Box>
              ) : (
                <Stack spacing={2} sx={{ mt: 2, width: "100%", maxWidth: 300 }}>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft, textAlign: "center" }}>
                    To complete setup, enter the 6-digit code.
                  </Typography>
                  <TextField
                    placeholder="000000"
                    value={twoFAToken}
                    onChange={(e) => setTwoFAToken(e.target.value)}
                    inputProps={{ maxLength: 6, style: { textAlign: "center", letterSpacing: "0.25em", fontSize: "1.3rem", fontWeight: 700 } }}
                    size="small"
                  />
                  <Button 
                    variant="contained" 
                    onClick={handleVerify2FASetup} 
                    disabled={isVerifying2FA || twoFAToken.length !== 6}
                    sx={{ bgcolor: palette.ink, textTransform: "none", fontWeight: 600, "&:hover": { bgcolor: palette.brass } }}
                  >
                    {isVerifying2FA ? "Verifying..." : "Verify & Enable"}
                  </Button>
                </Stack>
              )}
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 0 }}>
          <Button onClick={() => setTwoFADialogOpen(false)} sx={{ color: palette.inkSoft, fontWeight: 600, textTransform: "none" }}>Cancel</Button>
        </DialogActions>
      </Dialog>

      {/* EDIT USER DIALOG */}
      <Dialog open={editDialogOpen} onClose={() => setEditDialogOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontFamily: fontBody, fontWeight: 700, color: palette.ink }}>
          Edit Staff Details
        </DialogTitle>
        <DialogContent>
          {editFeedback && <Typography sx={{ mb: 2, color: "red", fontWeight: 600 }}>{editFeedback}</Typography>}
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Full Name / Username" fullWidth value={editUsername} onChange={(e) => setEditUsername(e.target.value)} />
            <TextField label="Email Address" type="email" fullWidth value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
            <FormControl fullWidth>
              <InputLabel>Account Role</InputLabel>
              <Select value={editRole} label="Account Role" onChange={(e) => setEditRole(e.target.value)}>
                <MenuItem value="staff">Staff</MenuItem>
                <MenuItem value="admin">Admin</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 0 }}>
          <Button onClick={() => setEditDialogOpen(false)} sx={{ color: palette.inkSoft, fontWeight: 600, textTransform: "none" }}>Cancel</Button>
          <Button onClick={handleEditUser} variant="contained" sx={{ bgcolor: palette.ink, textTransform: "none", fontWeight: 600, "&:hover": { bgcolor: palette.brass }, boxShadow: "none" }}>Save Changes</Button>
        </DialogActions>
      </Dialog>

      {/* PASSWORD RESET DIALOG */}
      <Dialog open={resetDialogOpen} onClose={() => setResetDialogOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontFamily: fontBody, fontWeight: 700, color: palette.ink }}>
          Reset Password for {selectedUser?.username}
        </DialogTitle>
        <DialogContent>
          {resetFeedback && <Typography sx={{ mb: 2, color: resetFeedback.includes("✅") ? "green" : "red", fontWeight: 600 }}>{resetFeedback}</Typography>}
          <TextField autoFocus margin="dense" label="New Password" type="text" fullWidth variant="outlined" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 0 }}>
          <Button onClick={() => setResetDialogOpen(false)} sx={{ color: palette.inkSoft, fontWeight: 600, textTransform: "none" }}>Cancel</Button>
          <Button onClick={handleResetPassword} variant="contained" sx={{ bgcolor: palette.ink, textTransform: "none", fontWeight: 600, "&:hover": { bgcolor: palette.brass }, boxShadow: "none" }}>Save New Password</Button>
        </DialogActions>
      </Dialog>

      {/* DELETE CONFIRMATION DIALOG */}
      <Dialog open={deleteDialogOpen} onClose={() => setDeleteDialogOpen(false)} PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogContent sx={{ p: 4 }}>
          <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: palette.inkSoft, mb: 1 }}>
            Delete Staff Member
          </Typography>
          <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
            Are you sure you want to remove access for <Box component="span" sx={{ fontWeight: 700 }}>{userToDelete?.username}</Box>? They will no longer be able to log in.
          </Typography>
          <Stack direction="row" spacing={1.5} justifyContent="flex-end">
            <Button onClick={() => setDeleteDialogOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
            <Button variant="contained" onClick={handleDeleteUser} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>
              Delete
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>

    </Box>
  );
}

export default Users;