import { useState } from "react";
import { Box, Card, CardContent, Typography, TextField, Button, Stack, Alert } from "@mui/material";
import LockIcon from "@mui/icons-material/Lock";
import api from "../services/api";

const palette = {
  ink: "#1E2430",
  inkSoft: "#4A5164",
  paper: "#F6F4EF",
  surface: "#FFFFFF",
  brass: "#B8843D",
  rule: "#E3DFD5",
};

const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";

function Enable2FA() {
  const [qrCodeUrl, setQrCodeUrl] = useState("");
  const [token, setToken] = useState("");
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Step 1: Request QR code and secret from the backend
  async function handleStartSetup() {
    setError("");
    setIsLoading(true);
    try {
      const response = await api.post("/2fa/generate");
      setQrCodeUrl(response.data.qrCodeUrl);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || "Failed to generate 2FA setup.");
    } finally {
      setIsLoading(false);
    }
  }

  // Step 2: Verify the first code to lock 2FA in permanently
  async function handleVerifySetup(e) {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      await api.post("/2fa/verify-setup", { token });
      setSuccess(true);
      setQrCodeUrl(""); // Hide QR code after successful setup
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || "Invalid verification code.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 } }}>
      <Box sx={{ maxWidth: 600, mx: "auto" }}>
        
        {/* Header Card */}
        <Card sx={{ mb: 4, borderRadius: 3, bgcolor: palette.ink, color: "#fff", boxShadow: "none", position: "relative", overflow: "hidden" }}>
          <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
          <CardContent sx={{ py: 3.5, px: 4 }}>
            <Typography sx={{ fontFamily: fontBody, fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>
              Account Security
            </Typography>
            <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 24, md: 28 }, fontWeight: 700, mt: 0.5 }}>
              Two-Factor Authentication (2FA)
            </Typography>
          </CardContent>
        </Card>

        {/* Main Content Card */}
        <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", bgcolor: palette.surface }}>
          <CardContent sx={{ p: 4 }}>
            
            {success ? (
              <Box sx={{ textAlign: "center", py: 3 }}>
                <LockIcon sx={{ fontSize: 48, color: palette.brass, mb: 2 }} />
                <Typography sx={{ fontFamily: fontDisplay, fontSize: 20, fontWeight: 700, color: palette.ink, mb: 1 }}>
                  2FA is Successfully Enabled
                </Typography>
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft }}>
                  Your account is now fully secured with an authenticator app. You will be asked for a 6-digit code each time you sign in.
                </Typography>
              </Box>
            ) : (
              <Stack spacing={3}>
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, lineHeight: 1.6 }}>
                  Enhance your account security by requiring a 6-digit verification code from an authenticator app (such as Google Authenticator, Authy, or Bitwarden) during sign-in.
                </Typography>

                {error && (
                  <Box sx={{ p: 2, borderRadius: 2, bgcolor: "#FDECEC", border: "1px solid #E57373" }}>
                    <Typography sx={{ fontFamily: fontBody, fontWeight: 600, color: "#C62828", fontSize: 13 }}>
                      ⚠️ {error}
                    </Typography>
                  </Box>
                )}

                {!qrCodeUrl ? (
                  <Button
                    variant="contained"
                    disabled={isLoading}
                    onClick={handleStartSetup}
                    sx={{
                      py: 1.5,
                      borderRadius: 1.5,
                      bgcolor: palette.ink,
                      textTransform: "none",
                      fontFamily: fontBody,
                      fontWeight: 600,
                      boxShadow: "none",
                      "&:hover": { bgcolor: palette.brass, boxShadow: "none" },
                    }}
                  >
                    {isLoading ? "Preparing Setup..." : "Set Up Authenticator App"}
                  </Button>
                ) : (
                  <Box component="form" onSubmit={handleVerifySetup}>
                    <Stack spacing={3} alignItems="center">
                      <Typography sx={{ fontFamily: fontBody, fontSize: 14, fontWeight: 600, color: palette.ink, textAlign: "left", width: "100%" }}>
                        Step 1: Scan this QR code with your authenticator app
                      </Typography>
                      
                      <Box sx={{ p: 2, bgcolor: "#fff", border: `1px solid ${palette.rule}`, borderRadius: 2 }}>
                        <Box component="img" src={qrCodeUrl} alt="2FA QR Code" sx={{ width: 180, height: 180, display: "block" }} />
                      </Box>

                      <Typography sx={{ fontFamily: fontBody, fontSize: 14, fontWeight: 600, color: palette.ink, textAlign: "left", width: "100%" }}>
                        Step 2: Enter the 6-digit code from your app to confirm
                      </Typography>

                      <TextField
                        fullWidth
                        placeholder="123456"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        required
                        inputProps={{ maxLength: 6, style: { textAlign: "center", letterSpacing: "0.25em", fontSize: "1.2rem", fontWeight: 600 } }}
                        sx={{ "& .MuiOutlinedInput-root": { borderRadius: 1.5 } }}
                      />

                      <Button
                        type="submit"
                        variant="contained"
                        disabled={isLoading}
                        fullWidth
                        sx={{
                          py: 1.5,
                          borderRadius: 1.5,
                          bgcolor: palette.ink,
                          textTransform: "none",
                          fontFamily: fontBody,
                          fontWeight: 600,
                          boxShadow: "none",
                          "&:hover": { bgcolor: palette.brass, boxShadow: "none" },
                        }}
                      >
                        {isLoading ? "Verifying..." : "Verify and Enable 2FA"}
                      </Button>
                    </Stack>
                  </Box>
                )}
              </Stack>
            )}

          </CardContent>
        </Card>

      </Box>
    </Box>
  );
}

export default Enable2FA;