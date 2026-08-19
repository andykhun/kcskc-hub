import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { Box, Card, CardContent, Typography, TextField, Button, Stack } from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";

const palette = {
  ink: "#1E2430",
  inkSoft: "#4A5164",
  paper: "#F6F4EF",
  surface: "#FFFFFF",
  brass: "#B8843D",
  brassSoft: "#EFE2CC",
  sage: "#5C7C5C",
  rule: "#E3DFD5",
};

const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";

function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      // Calls your new backend route!
      const response = await api.post("/auth/login", { email, password });
      
      // FIX: Tell the frontend bouncer we are officially logged in!
      // If your backend sends back a username, use response.data.username, otherwise just use "Staff"
      localStorage.setItem("username", response.data?.username || "Staff");
      localStorage.setItem("role", response.data?.role || "staff");
      
      // On success, redirect to the dashboard
      navigate("/");
    } catch (err) {
      console.error(err);
      setError("Invalid email or password.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", p: 2 }}>
      <Box sx={{ maxWidth: 420, width: "100%" }}>
        
        {/* Header Branding Card */}
        <Card sx={{ mb: 3, borderRadius: 3, bgcolor: palette.ink, color: "#fff", boxShadow: "none", position: "relative", overflow: "hidden" }}>
          <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
          <CardContent sx={{ py: 3, px: 3.5 }}>
            <Typography sx={{ fontFamily: fontBody, fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>
              Staff Archive Portal
            </Typography>
            <Typography sx={{ fontFamily: fontDisplay, fontSize: 24, fontWeight: 700, mt: 0.5 }}>
              Sign In
            </Typography>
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
          </CardContent>
        </Card>

      </Box>
    </Box>
  );
}

export default Login;