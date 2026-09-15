import { useState, useEffect } from "react";
import {
  getMyAccount, updateMyAccount, changeMyPassword,
  generateMy2FA, verifyMy2FASetup, disableMy2FA
} from "../services/accountService";
import {
  Box, Card, CardContent, Typography, TextField, Button, Stack, Chip,
  Divider, Dialog, DialogTitle, DialogContent, DialogActions
} from "@mui/material";
import SecurityIcon from "@mui/icons-material/Security";

const palette = {
  ink: "#1E2430", inkSoft: "#4A5164", paper: "#F6F4EF", surface: "#FFFFFF",
  brass: "#B8843D", brassSoft: "#EFE2CC", rule: "#E3DFD5",
};
const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";

function Account() {
  const [account, setAccount] = useState(null);

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [profileFeedback, setProfileFeedback] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState("");
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  const [twoFADialogOpen, setTwoFADialogOpen] = useState(false);
  const [qrCodeUrl, setQrCodeUrl] = useState("");
  const [twoFAToken, setTwoFAToken] = useState("");
  const [twoFAFeedback, setTwoFAFeedback] = useState("");
  const [isGenerating2FA, setIsGenerating2FA] = useState(false);
  const [isVerifying2FA, setIsVerifying2FA] = useState(false);
  const [twoFASuccess, setTwoFASuccess] = useState(false);

  const [disable2FADialogOpen, setDisable2FADialogOpen] = useState(false);

  useEffect(() => {
    loadAccount();
  }, []);

  async function loadAccount() {
    try {
      const data = await getMyAccount();
      setAccount(data);
      setUsername(data.username);
      setEmail(data.email);
    } catch (err) {
      console.error("Failed to load account", err);
    }
  }

    async function handleSaveProfile(e) {
    e.preventDefault();
    setProfileFeedback("");
    setIsSavingProfile(true);
    try {
      const updated = await updateMyAccount(username, email);
      setAccount(updated);
      setProfileFeedback("✅ Profile updated.");
      setIsEditingProfile(false);
    } catch (err) {
      setProfileFeedback(err.response?.data?.error || "❌ Failed to update profile.");
    } finally {
      setIsSavingProfile(false);
    }
  }

  function handleCancelEditProfile() {
    setUsername(account.username);
    setEmail(account.email);
    setProfileFeedback("");
    setIsEditingProfile(false);
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPasswordFeedback("");
    setIsSavingPassword(true);
    try {
      await changeMyPassword(currentPassword, newPassword);
      setPasswordFeedback("✅ Password changed successfully.");
      setCurrentPassword("");
      setNewPassword("");
    } catch (err) {
      setPasswordFeedback(err.response?.data?.error || "❌ Failed to change password.");
    } finally {
      setIsSavingPassword(false);
    }
  }

  async function handleOpen2FASetup() {
    setTwoFADialogOpen(true);
    setQrCodeUrl("");
    setTwoFAFeedback("");
    setTwoFAToken("");
    setTwoFASuccess(false);
    setIsGenerating2FA(true);
    try {
      const data = await generateMy2FA();
      setQrCodeUrl(data.qrCodeUrl);
    } catch (err) {
      setTwoFAFeedback(err.response?.data?.error || "Failed to start 2FA setup.");
    } finally {
      setIsGenerating2FA(false);
    }
  }

  async function handleVerify2FASetup() {
    setIsVerifying2FA(true);
    setTwoFAFeedback("");
    try {
      await verifyMy2FASetup(twoFAToken);
      setTwoFASuccess(true);
      await loadAccount();
      setTimeout(() => {
        setTwoFADialogOpen(false);
        setTwoFASuccess(false);
        setTwoFAToken("");
      }, 1500);
    } catch (err) {
      setTwoFAFeedback(err.response?.data?.error || "Invalid code. Please try again.");
    } finally {
      setIsVerifying2FA(false);
    }
  }

  async function handleDisable2FA() {
    try {
      await disableMy2FA();
      await loadAccount();
      setDisable2FADialogOpen(false);
    } catch (err) {
      console.error("Failed to disable 2FA", err);
      alert("Failed to disable 2FA.");
    }
  }

  const textFieldSx = {
    "& .MuiInputBase-input": { fontFamily: fontBody },
    "& .MuiInputLabel-root": { fontFamily: fontBody },
    "& .MuiOutlinedInput-root": { borderRadius: 1.5 },
  };

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 } }}>
      <Box sx={{ maxWidth: 700, mx: "auto" }}>

        <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 26, md: 32 }, fontWeight: 700, color: palette.ink, mb: 3 }}>
          My Account
        </Typography>

                {/* Profile */}
        <Card variant="outlined" sx={{ mb: 3, borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
          <CardContent sx={{ p: 3 }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
              <Typography sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 16, color: palette.ink }}>
                Profile
              </Typography>
              {!isEditingProfile && (
                <Button
                  size="small"
                  onClick={() => setIsEditingProfile(true)}
                  sx={{ textTransform: "none", fontFamily: fontBody, fontWeight: 600, color: palette.brass }}
                >
                  Edit
                </Button>
              )}
            </Stack>

            {profileFeedback && (
              <Typography sx={{ mb: 2, fontFamily: fontBody, fontWeight: 600, color: profileFeedback.startsWith("✅") ? "#2E7D32" : "#C62828" }}>
                {profileFeedback}
              </Typography>
            )}

            {!isEditingProfile ? (
              // Display mode: show current values as read-only
              <Stack spacing={2}>
                <Box>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: palette.inkSoft }}>
                    Full Name
                  </Typography>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mt: 0.25 }}>
                    {account?.username}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: palette.inkSoft }}>
                    Email
                  </Typography>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mt: 0.25 }}>
                    {account?.email}
                  </Typography>
                </Box>
                {account && (
                  <Chip
                    label={account.role === "admin" ? "Admin" : "Staff"}
                    size="small"
                    sx={{ alignSelf: "flex-start", bgcolor: palette.brassSoft, color: palette.brass, fontWeight: 600 }}
                  />
                )}
              </Stack>
            ) : (
              // Edit mode: show editable fields
              <Box component="form" onSubmit={handleSaveProfile}>
                <Stack spacing={2}>
                  <TextField label="Full Name" value={username} onChange={(e) => setUsername(e.target.value)} required sx={textFieldSx} />
                  <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required sx={textFieldSx} />
                  <Stack direction="row" spacing={1.5}>
                    <Button type="submit" variant="contained" disabled={isSavingProfile} sx={{ bgcolor: palette.ink, textTransform: "none", fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass } }}>
                      {isSavingProfile ? "Saving..." : "Save Profile"}
                    </Button>
                    <Button onClick={handleCancelEditProfile} disabled={isSavingProfile} sx={{ color: palette.inkSoft, textTransform: "none", fontWeight: 600 }}>
                      Cancel
                    </Button>
                  </Stack>
                </Stack>
              </Box>
            )}
          </CardContent>
        </Card>

        {/* Password */}
        <Card variant="outlined" sx={{ mb: 3, borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
          <CardContent sx={{ p: 3 }}>
            <Typography sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 16, mb: 2, color: palette.ink }}>
              Change Password
            </Typography>
            {passwordFeedback && (
              <Typography sx={{ mb: 2, fontFamily: fontBody, fontWeight: 600, color: passwordFeedback.startsWith("✅") ? "#2E7D32" : "#C62828" }}>
                {passwordFeedback}
              </Typography>
            )}
            <Box component="form" onSubmit={handleChangePassword}>
              <Stack spacing={2}>
                <TextField label="Current Password" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required sx={textFieldSx} />
                <TextField label="New Password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required sx={textFieldSx} />
                <Button type="submit" variant="contained" disabled={isSavingPassword} sx={{ alignSelf: "flex-start", bgcolor: palette.ink, textTransform: "none", fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass } }}>
                  {isSavingPassword ? "Saving..." : "Change Password"}
                </Button>
              </Stack>
            </Box>
          </CardContent>
        </Card>

        {/* 2FA */}
        <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
          <CardContent sx={{ p: 3 }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
              <Typography sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 16, color: palette.ink }}>
                Two-Factor Authentication
              </Typography>
              <Chip
                icon={<SecurityIcon sx={{ fontSize: 16 }} />}
                label={account?.is_2fa_enabled ? "Enabled" : "Disabled"}
                size="small"
                sx={{
                  fontWeight: 600,
                  bgcolor: account?.is_2fa_enabled ? "#E8F5E9" : palette.rule,
                  color: account?.is_2fa_enabled ? "#2E7D32" : palette.inkSoft,
                }}
              />
            </Stack>
            <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, mb: 2 }}>
              {account?.is_2fa_enabled
                ? "Two-factor authentication is currently protecting your account."
                : "Add an extra layer of security by requiring a 6-digit code at login."}
            </Typography>
            {account?.is_2fa_enabled ? (
              <Button
                variant="outlined"
                onClick={() => setDisable2FADialogOpen(true)}
                sx={{ borderRadius: 1.5, borderColor: "#B3423A", color: "#B3423A", textTransform: "none", fontWeight: 600, "&:hover": { bgcolor: "#F5E3E1", borderColor: "#B3423A" } }}
              >
                Disable 2FA
              </Button>
            ) : (
              <Button
                variant="contained"
                onClick={handleOpen2FASetup}
                sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass } }}
              >
                Enable 2FA
              </Button>
            )}
          </CardContent>
        </Card>

        {/* 2FA Setup Dialog */}
        <Dialog open={twoFADialogOpen} onClose={() => setTwoFADialogOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogTitle sx={{ fontFamily: fontBody, fontWeight: 700, color: palette.ink }}>
            Set Up Two-Factor Authentication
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
                    <Typography sx={{ fontWeight: 700 }}>✅ 2FA successfully enabled!</Typography>
                  </Box>
                ) : (
                  <Stack spacing={2} sx={{ mt: 2, width: "100%", maxWidth: 300 }}>
                    <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft, textAlign: "center" }}>
                      Enter the 6-digit code to confirm setup.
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
            <Button onClick={() => setTwoFADialogOpen(false)} sx={{ color: palette.inkSoft, fontWeight: 600, textTransform: "none" }}>Close</Button>
          </DialogActions>
        </Dialog>

        {/* Disable 2FA Confirmation */}
        <Dialog open={disable2FADialogOpen} onClose={() => setDisable2FADialogOpen(false)} PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
              Are you sure you want to disable two-factor authentication? Your account will only be protected by your password.
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button onClick={() => setDisable2FADialogOpen(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontWeight: 600 }}>Cancel</Button>
              <Button variant="contained" onClick={handleDisable2FA} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C" } }}>
                Disable 2FA
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>

      </Box>
    </Box>
  );
}

export default Account;