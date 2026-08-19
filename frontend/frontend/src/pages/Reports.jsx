import { useState } from "react";
import { Box, Card, CardContent, Typography, Button, TextField, Stack, CircularProgress, Grid } from "@mui/material";
import DownloadIcon from "@mui/icons-material/Download";
import AssessmentIcon from "@mui/icons-material/Assessment";
import ElderlyIcon from "@mui/icons-material/Elderly"; // Added a new icon for the Senior report
import VolunteerActivismIcon from "@mui/icons-material/VolunteerActivism";
import api from "../services/api";

const palette = {
  ink: "#1E2430", inkSoft: "#4A5164", paper: "#F6F4EF", surface: "#FFFFFF",
  brass: "#B8843D", rule: "#E3DFD5",
};

const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";

const sectionLabelSx = { fontFamily: fontBody, fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: palette.inkSoft };
const textFieldSx = { "& .MuiInputBase-input": { fontFamily: fontBody }, "& .MuiOutlinedInput-notchedOutline": { borderColor: palette.rule }, "& .MuiOutlinedInput-root": { borderRadius: 1.5 } };

function Reports() {
  const [downloading, setDownloading] = useState(null); // Track which report is downloading
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Universal download function to keep code clean
  const handleDownload = async (endpoint, filename, reportId) => {
    if (!startDate || !endDate) return alert("Please select a date range.");
    
    setDownloading(reportId);
    try {
      const response = await api.get(`${endpoint}?startDate=${startDate}&endDate=${endDate}`);
      const data = response.data;

      if (!data || data.length === 0) {
        alert("No data found for this date range.");
        setDownloading(null);
        return;
      }

      const headers = Object.keys(data[0]);
      const csvRows = [
        headers.join(","), 
        ...data.map(row => headers.map(header => `"${row[header] || ""}"`).join(","))
      ];
      const csvContent = csvRows.join("\n");

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `${filename}_${startDate}_to_${endDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

    } catch (error) {
      console.error(error);
      alert("Failed to generate report.");
    } finally {
      setDownloading(null);
    }
  };

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 } }}>
      <Box sx={{ maxWidth: 1000, mx: "auto" }}>
        
        <Card sx={{ mb: 4, borderRadius: 3, bgcolor: palette.ink, color: "#fff", boxShadow: "none", position: "relative", overflow: "hidden" }}>
          <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
          <CardContent sx={{ py: 4, px: 4 }}>
            <Box>
              <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>
                Staff Archive Portal
              </Typography>
              <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 26, md: 32 }, fontWeight: 700, mt: 1 }}>
                Data & Reporting
              </Typography>
            </Box>
          </CardContent>
        </Card>

        {/* Global Date Filters */}
        <Card variant="outlined" sx={{ mb: 4, borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
          <CardContent sx={{ p: 3 }}>
             <Typography sx={{ ...sectionLabelSx, mb: 2, fontSize: 13 }}>Global Report Date Range</Typography>
             <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <Box sx={{ width: "100%" }}>
                  <Typography sx={{ ...sectionLabelSx, mb: 0.5 }}>Start Date</Typography>
                  <TextField fullWidth type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} size="small" sx={textFieldSx} />
                </Box>
                <Box sx={{ width: "100%" }}>
                  <Typography sx={{ ...sectionLabelSx, mb: 0.5 }}>End Date</Typography>
                  <TextField fullWidth type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} size="small" sx={textFieldSx} />
                </Box>
             </Stack>
          </CardContent>
        </Card>

        <Grid container spacing={3}>
          
          {/* Report 1: MIDD CORE Data */}
          <Grid item xs={12} md={6}>
            <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", height: "100%", display: "flex", flexDirection: "column" }}>
              <CardContent sx={{ p: 3, flexGrow: 1, display: "flex", flexDirection: "column" }}>
                <AssessmentIcon sx={{ color: palette.brass, fontSize: 32, mb: 2 }} />
                <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 20, color: palette.ink, mb: 1 }}>
                  MIDD CORE Data
                </Typography>
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, mb: 3, flexGrow: 1 }}>
                  Generates the exact spreadsheet format required for MIDD compliance, calculating total sessions attended.
                </Typography>
                <Button 
                  fullWidth variant="contained" 
                  disabled={Boolean(downloading) || !startDate || !endDate}
                  onClick={() => handleDownload("/reports/midd-export", "MIDD_CORE_Data", "midd")}
                  startIcon={downloading === "midd" ? <CircularProgress size={20} color="inherit" /> : <DownloadIcon />} 
                  sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}
                >
                  {downloading === "midd" ? "Generating..." : "Download CSV"}
                </Button>
              </CardContent>
            </Card>
          </Grid>

          {/* Report 2: Senior Villages */}
          <Grid item xs={12} md={6}>
            <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", height: "100%", display: "flex", flexDirection: "column" }}>
              <CardContent sx={{ p: 3, flexGrow: 1, display: "flex", flexDirection: "column" }}>
                <ElderlyIcon sx={{ color: palette.brass, fontSize: 32, mb: 2 }} />
                <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 20, color: palette.ink, mb: 1 }}>
                  Senior Villages
                </Typography>
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, mb: 3, flexGrow: 1 }}>
                  Extracts participant demographics and attendance metrics formatted for the HS 5 Senior Villages report.
                </Typography>
                <Button 
                  fullWidth variant="contained" 
                  disabled={Boolean(downloading) || !startDate || !endDate}
                  onClick={() => handleDownload("/reports/senior-villages-export", "Senior_Villages_Data", "senior")}
                  startIcon={downloading === "senior" ? <CircularProgress size={20} color="inherit" /> : <DownloadIcon />} 
                  sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}
                >
                  {downloading === "senior" ? "Generating..." : "Download CSV"}
                </Button>
              </CardContent>
            </Card>
          </Grid>

          {/* Report 3: Caregiver Support */}
          <Grid item xs={12} md={6}>
            <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", height: "100%", display: "flex", flexDirection: "column" }}>
              <CardContent sx={{ p: 3, flexGrow: 1, display: "flex", flexDirection: "column" }}>
                <VolunteerActivismIcon sx={{ color: palette.brass, fontSize: 32, mb: 2 }} />
                <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 20, color: palette.ink, mb: 1 }}>
                  Caregiver Support
                </Typography>
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, mb: 3, flexGrow: 1 }}>
                  Tracks respites, stress relief interactions, referrals, and connections for the caregiver support grant.
                </Typography>
                <Button 
                  fullWidth variant="contained" 
                  disabled={Boolean(downloading) || !startDate || !endDate}
                  onClick={() => handleDownload("/reports/caregiver-support-export", "Caregiver_Support_Data", "caregiver")}
                  startIcon={downloading === "caregiver" ? <CircularProgress size={20} color="inherit" /> : <DownloadIcon />} 
                  sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}
                >
                  {downloading === "caregiver" ? "Generating..." : "Download CSV"}
                </Button>
              </CardContent>
            </Card>
          </Grid>

        </Grid>
      </Box>
    </Box>
  );
}

export default Reports;