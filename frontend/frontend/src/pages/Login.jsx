import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { Box, Card, CardContent, Typography, TextField, Button, Stack } from "@mui/material";
import logo from "../assets/logo.png";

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

function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [twoFactorToken, setTwoFactorToken] = useState("");
  
  const [needs2FA, setNeeds2FA] = useState(false);
  const [userId, setUserId] = useState(null);

  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Handle initial email/password submit
    async function handleLogin(e) {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      const response = await api.post("/auth/login", { email: normalizedEmail, password });
      
      // Check if backend paused login for 2FA
      if (response.data.require2FA) {
        setNeeds2FA(true);
        setUserId(response.data.userId);
        setIsLoading(false);
        return;
      }
      
      localStorage.setItem("username", response.data?.username || "Staff");
      localStorage.setItem("role", response.data?.role || "staff");
      
      navigate("/");
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || "Invalid email or password.");
      setIsLoading(false);
    }
  }

  // Handle submitting the 6-digit 2FA code
   async function handleVerify2FA(e) {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const response = await api.post("/auth/verify-login-2fa", { userId, token: twoFactorToken });
      
      localStorage.setItem("username", response.data?.username || "Staff");
      localStorage.setItem("role", response.data?.role || "staff");
      
      navigate("/");
    } catch (err) {
      console.error(err);
      setError("Incorrect 2FA code. Please try again.");
      setTwoFactorToken(""); // clear the field so they can retype cleanly
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", p: 2 }}>
      <Box sx={{ maxWidth: 420, width: "100%" }}>
        
        {/* Header */}
        <Card sx={{ mb: 3, borderRadius: 3, bgcolor: palette.ink, color: "#fff", boxShadow: "none", position: "relative", overflow: "hidden" }}>
          <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
          <CardContent sx={{ py: 3, px: 3.5 }}>
            <Stack direction="row" alignItems="center" spacing={2}>
              <Box
                component="img"
                src={logo}
                alt="KCSKC Logo"
                sx={{
                  width: 56,
                  height: 56,
                  borderRadius: "50%",
                  bgcolor: "#fff",
                  p: 0.5,
                  flexShrink: 0,
                }}
              />
              <Box>
                <Typography sx={{ fontFamily: fontBody, fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>
                  KCSKC Staff Hub
                </Typography>
                <Typography sx={{ fontFamily: fontDisplay, fontSize: 24, fontWeight: 700, mt: 0.5 }}>
                  {needs2FA ? "Security Verification" : "Sign In"}
                </Typography>
              </Box>
            </Stack>
          </CardContent>
        </Card>

        {/* Login Form Card */}
        <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", bgcolor: palette.surface }}>
          <CardContent sx={{ p: 3.5 }}>
            {error && (
              <Box sx={{ mb: 2.5, p: 2, borderRadius: 2, bgcolor: "#FDECEC", border: "1px solid #E57373" }}>
                <Typography sx={{ fontFamily: fontBody, fontWeight: 600, color: "#C62828", fontSize: 13 }}>
                  ⚠️ {error}
                </Typography>
              </Box>
            )}

            {!needs2FA ? (
              // Standard Login Form
              <Box component="form" onSubmit={handleLogin}>
                <Stack spacing={2.5}>
                  <TextField
                    fullWidth
                    type="email"
                    label="Staff Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    sx={{ "& .MuiOutlinedInput-root": { borderRadius: 1.5 } }}
                  />

                  <TextField
                    fullWidth
                    type="password"
                    label="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    sx={{ "& .MuiOutlinedInput-root": { borderRadius: 1.5 } }}
                  />

                  <Button
                    type="submit"
                    variant="contained"
                    disabled={isLoading}
                    sx={{
                      mt: 1,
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
                    {isLoading ? "Signing in..." : "Sign In"}
                  </Button>
                </Stack>
              </Box>
            ) : (
              // 2FA Code Prompt Form
              <Box component="form" onSubmit={handleVerify2FA}>
                <Stack spacing={2.5}>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>
                    Open your authenticator app (Google Authenticator, Authy, etc.) and enter your 6-digit verification code.
                  </Typography>

                  <TextField
                    fullWidth
                    autoFocus
                    label="6-Digit Code"
                    value={twoFactorToken}
                    onChange={(e) => setTwoFactorToken(e.target.value)}
                    required
                    inputProps={{ maxLength: 6, style: { textAlign: "center", letterSpacing: "0.25em", fontSize: "1.2rem", fontWeight: 600 } }}
                    sx={{ "& .MuiOutlinedInput-root": { borderRadius: 1.5 } }}
                  />

                  <Button
                    type="submit"
                    variant="contained"
                    disabled={isLoading}
                    sx={{
                      mt: 1,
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
                    {isLoading ? "Verifying..." : "Verify & Enter"}
                  </Button>
                </Stack>
              </Box>
            )}

          </CardContent>
        </Card>

      </Box>
    </Box>
  );
}

export default Login;