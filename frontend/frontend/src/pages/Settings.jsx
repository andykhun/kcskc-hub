import React from 'react';
import { Box, Card, CardContent, Typography, Stack, Switch, FormControlLabel, ToggleButton, ToggleButtonGroup } from "@mui/material";
import { useSettings } from "../contexts/SettingsContext";

// Fonts
const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";

function Settings() {
const { palette } = useSettings();
  const { isDarkMode, setIsDarkMode, textSize, setTextSize, palette } = useSettings();

  const sectionLabelSx = { fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: palette.inkSoft };

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 }, transition: "background 0.3s ease" }}>
      <Box sx={{ maxWidth: 600, mx: "auto" }}>
        
        {/* Header */}
        <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 26, md: 32 }, fontWeight: 700, color: palette.ink, mb: 4 }}>
          Accessibility & Settings
        </Typography>

        {/* Display Settings Card */}
        <Card sx={{ borderRadius: 3, bgcolor: palette.surface, borderColor: palette.rule, border: "1px solid", boxShadow: "none", mb: 3 }}>
          <CardContent sx={{ p: 4 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 3 }}>Display Preferences</Typography>
            
            <Stack spacing={4}>
              
              {/* Dark Mode Toggle */}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Box>
                  <Typography sx={{ fontFamily: fontBody, fontWeight: 600, color: palette.ink, fontSize: "1.1em" }}>High Contrast Dark Mode</Typography>
                  <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: "0.9em", mt: 0.5 }}>Reduces glare for outdoor daytime use.</Typography>
                </Box>
                <Switch 
                  checked={isDarkMode} 
                  onChange={(e) => setIsDarkMode(e.target.checked)} 
                  sx={{ "& .MuiSwitch-switchBase.Mui-checked": { color: palette.brass }, "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": { backgroundColor: palette.brass } }}
                />
              </Box>

              {/* Text Scaling Toggle */}
              <Box>
                <Typography sx={{ fontFamily: fontBody, fontWeight: 600, color: palette.ink, fontSize: "1.1em", mb: 0.5 }}>Text Size Scaling</Typography>
                <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: "0.9em", mb: 2 }}>Increases text size globally across the app.</Typography>
                
                <ToggleButtonGroup 
                  value={textSize} 
                  exclusive 
                  onChange={(e, newSize) => { if (newSize !== null) setTextSize(newSize); }} 
                  fullWidth
                  sx={{ 
                    '& .MuiToggleButton-root': { fontFamily: fontBody, fontWeight: 600, borderColor: palette.rule, color: palette.inkSoft, py: 1.5 },
                    '& .Mui-selected': { bgcolor: palette.brassSoft + " !important", color: palette.brass + " !important" } 
                  }}
                >
                  <ToggleButton value="standard">Standard</ToggleButton>
                  <ToggleButton value="large">Large</ToggleButton>
                  <ToggleButton value="xlarge">Extra Large</ToggleButton>
                </ToggleButtonGroup>
              </Box>

            </Stack>
          </CardContent>
        </Card>

      </Box>
    </Box>
  );
}

export default Settings;