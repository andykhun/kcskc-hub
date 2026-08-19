import { useState, useEffect } from "react";
import { uploadDocument, getDocuments, downloadDocument, deleteDocument } from "../services/documentService";
import { 
  Box, Card, CardContent, Typography, Button, Stack, 
  CircularProgress, TextField, Autocomplete, InputAdornment, Divider,
  Dialog, DialogContent // <-- ADDED IMPORTS
} from "@mui/material";
import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import InsertDriveFileIcon from "@mui/icons-material/InsertDriveFile";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorIcon from "@mui/icons-material/Error";
import SearchIcon from "@mui/icons-material/Search";

// Theme Tokens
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

const sectionLabelSx = { 
  fontFamily: fontBody, fontSize: 12, fontWeight: 600, 
  letterSpacing: "0.08em", textTransform: "uppercase", color: palette.inkSoft 
};

const textFieldSx = {
  "& .MuiInputBase-input": { fontFamily: fontBody },
  "& .MuiInputLabel-root": { fontFamily: fontBody },
  "& .MuiOutlinedInput-notchedOutline": { borderColor: palette.rule },
  "& .MuiOutlinedInput-root": { borderRadius: 1.5, bgcolor: palette.surface },
};

function Documents() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [documentTitle, setDocumentTitle] = useState("");
  const [folderName, setFolderName] = useState("");
  
  // Library State
  const [documents, setDocuments] = useState([]);
  const [existingFolders, setExistingFolders] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");

  // Upload Status State
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState(null); 
  const [feedbackMsg, setFeedbackMsg] = useState("");

  // --- NEW: Document Deletion State ---
  const [docToDelete, setDocToDelete] = useState(null);

  // Fetch all documents and filter for the Library
  async function loadLibrary() {
    try {
      const allDocs = await getDocuments(); 
      if (Array.isArray(allDocs)) {
          // FILTER: Only keep documents that DO NOT have a person_id (General Docs)
          const generalDocs = allDocs.filter(doc => !doc.person_id);
          setDocuments(generalDocs);

          // Extract unique categories for the dropdown
          const categories = generalDocs.map(doc => doc.category).filter(Boolean);
          setExistingFolders([...new Set(categories)]);
      }
    } catch (error) {
      console.error("Failed to load library", error);
    }
  }

  // Run on initial load
  useEffect(() => {
    loadLibrary();
  }, []);

  function handleFileChange(event) {
    const file = event.target.files[0];
    if (file) {
      setSelectedFile(file);
      setDocumentTitle(file.name); 
      setUploadStatus(null);
      setFeedbackMsg("");
    }
  }

  async function handleUpload() {
    if (!selectedFile) return;

    setIsUploading(true);
    setUploadStatus(null);
    setFeedbackMsg("");

    try {
      const formData = new FormData();
      formData.append("document", selectedFile);
      formData.append("title", documentTitle || selectedFile.name);
      
      const finalFolder = folderName.trim() || "General";
      formData.append("folderName", finalFolder);
      formData.append("category", finalFolder); 

      await uploadDocument(formData);

      setUploadStatus("success");
      setFeedbackMsg(`Successfully uploaded to the "${finalFolder}" folder!`);
      
      // Instantly refresh the library below to show the new file!
      await loadLibrary();

      setSelectedFile(null); 
      setDocumentTitle("");
      setFolderName("");

    } catch (error) {
      console.error(error);
      setUploadStatus("error");
      setFeedbackMsg("Failed to upload the file. Please try again.");
    } finally {
      setIsUploading(false);
    }
  }

  // --- NEW: Handle the actual deletion after confirmation ---
  async function executeDelete() {
    if (!docToDelete) return;
    try {
      await deleteDocument(docToDelete.document_id);
      await loadLibrary(); // Refresh the list
      setDocToDelete(null); // Close the modal
    } catch (error) {
      console.error("Failed to delete document", error);
      alert("Failed to delete document.");
    }
  }

  // Search & Grouping Logic
  const filteredDocs = documents.filter(doc => {
    const searchString = (doc.title || doc.file_name).toLowerCase();
    return searchString.includes(searchTerm.toLowerCase());
  });

  const groupedDocs = {};
  filteredDocs.forEach(doc => {
    const cat = doc.category || "General";
    if (!groupedDocs[cat]) groupedDocs[cat] = [];
    groupedDocs[cat].push(doc);
  });
  
  // Sort folders alphabetically
  const sortedFolders = Object.keys(groupedDocs).sort();

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 } }}>
      <Box sx={{ maxWidth: 800, mx: "auto" }}>
        
        {/* Header */}
        <Card sx={{ mb: 4, borderRadius: 3, bgcolor: palette.ink, color: "#fff", boxShadow: "none", position: "relative", overflow: "hidden" }}>
          <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
          <CardContent sx={{ py: 4, px: 4 }}>
            <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>
              Staff Archive Portal
            </Typography>
            <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 26, md: 32 }, fontWeight: 700, mt: 1 }}>
              Document Library
            </Typography>
          </CardContent>
        </Card>

        {/* --- UPLOAD SECTION --- */}
        <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none", mb: 4 }}>
          <CardContent sx={{ p: { xs: 3, md: 4 }, textAlign: "center" }}>
            
            {!selectedFile ? (
              <Box>
                <CloudUploadIcon sx={{ fontSize: 48, color: palette.inkSoft, mb: 2 }} />
                <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 20, color: palette.ink, mb: 1 }}>
                  Upload a General Document
                </Typography>
                <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, mb: 4 }}>
                  Add handbooks, policies, or schedules for the entire staff.
                </Typography>

                <Button
                  variant="outlined"
                  component="label"
                  startIcon={<InsertDriveFileIcon />}
                  sx={{
                    color: palette.ink, borderColor: palette.rule, textTransform: "none",
                    fontFamily: fontBody, fontWeight: 600, px: 4, py: 1.5, borderRadius: 1.5,
                    borderStyle: "dashed", "&:hover": { bgcolor: palette.rule + "40" }
                  }}
                >
                  Browse Files...
                  <input type="file" hidden onChange={handleFileChange} />
                </Button>
              </Box>
            ) : (
              <Box sx={{ textAlign: "left" }}>
                <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 20, color: palette.ink, mb: 3, textAlign: "center" }}>
                  Prepare Document
                </Typography>

                <Stack spacing={3}>
                  <Box sx={{ p: 2, border: `1px solid ${palette.rule}`, borderRadius: 1.5, bgcolor: palette.surface }}>
                    <Typography sx={{ fontFamily: fontBody, fontSize: 13, color: palette.inkSoft }}>
                      Selected File: <strong>{selectedFile.name}</strong>
                    </Typography>
                  </Box>

                  <TextField
                    fullWidth
                    label="Document Title"
                    value={documentTitle}
                    onChange={(e) => setDocumentTitle(e.target.value)}
                    sx={textFieldSx}
                  />

                  <Autocomplete
                    freeSolo
                    options={existingFolders}
                    value={folderName}
                    onChange={(event, newValue) => setFolderName(newValue || "")}
                    onInputChange={(event, newInputValue) => setFolderName(newInputValue)}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label="Folder Name (Select or Create New)"
                        helperText="Group this document with others by giving it a folder name."
                        sx={textFieldSx}
                      />
                    )}
                  />

                  <Stack direction="row" spacing={2} justifyContent="flex-end" sx={{ mt: 2 }}>
                    <Button 
                      onClick={() => { setSelectedFile(null); setDocumentTitle(""); setFolderName(""); }}
                      sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="contained"
                      onClick={handleUpload}
                      disabled={isUploading}
                      sx={{
                        bgcolor: palette.ink, color: "#fff", textTransform: "none", fontFamily: fontBody,
                        fontWeight: 600, px: 4, py: 1.5, borderRadius: 1.5, boxShadow: "none",
                        "&:hover": { bgcolor: palette.brass, boxShadow: "none" }
                      }}
                    >
                      {isUploading ? <CircularProgress size={24} color="inherit" /> : "Upload to Cloud"}
                    </Button>
                  </Stack>
                </Stack>
              </Box>
            )}

            {uploadStatus && (
              <Box sx={{ mt: 3, p: 2, borderRadius: 2, bgcolor: uploadStatus === "success" ? "#E8F5E9" : "#FDECEC", textAlign: "left" }}>
                <Stack direction="row" alignItems="center" spacing={1.5}>
                  {uploadStatus === "success" ? <CheckCircleIcon sx={{ color: "#2E7D32" }} /> : <ErrorIcon sx={{ color: "#C62828" }} />}
                  <Typography sx={{ fontFamily: fontBody, fontWeight: 600, color: uploadStatus === "success" ? "#2E7D32" : "#C62828" }}>
                    {feedbackMsg}
                  </Typography>
                </Stack>
              </Box>
            )}

          </CardContent>
        </Card>

        {/* --- LIBRARY SECTION --- */}
        <Typography sx={{ fontFamily: fontDisplay, fontSize: 24, fontWeight: 700, color: palette.ink, mb: 2 }}>
          Browse Library
        </Typography>

        <TextField 
          fullWidth 
          placeholder="Search documents by title..." 
          value={searchTerm} 
          onChange={(e) => setSearchTerm(e.target.value)} 
          sx={{ mb: 4, ...textFieldSx }} 
          InputProps={{ startAdornment: (<InputAdornment position="start"><SearchIcon /></InputAdornment>) }} 
        />

        {sortedFolders.length === 0 ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
            <CardContent sx={{ p: 4, textAlign: "center" }}>
              <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 15 }}>
                {searchTerm ? "No documents matched your search." : "Your document library is empty. Upload a file above to get started!"}
              </Typography>
            </CardContent>
          </Card>
        ) : (
          <Stack spacing={3}>
            {sortedFolders.map((folder) => (
              <Card key={folder} variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
                <CardContent sx={{ p: 3 }}>
                  
                  {/* Folder Title */}
                  <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 2 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: palette.brass }} />
                    <Typography sx={sectionLabelSx}>{folder}</Typography>
                  </Stack>

                  {/* Documents in this Folder */}
                  <Stack spacing={1}>
                    {groupedDocs[folder].map((doc) => (
                      <Stack 
                        key={doc.document_id} 
                        direction="row" 
                        justifyContent="space-between" 
                        alignItems="center" 
                        sx={{ 
                          p: 2, 
                          border: `1px solid ${palette.rule}`, 
                          borderRadius: 1.5,
                          transition: "0.2s",
                          "&:hover": { bgcolor: palette.surface, borderColor: palette.brass }
                        }}
                      >
                        <Box sx={{ overflow: "hidden", pr: 2 }}>
                          <Typography sx={{ fontFamily: fontBody, fontSize: 15, fontWeight: 500, color: palette.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {doc.title || doc.file_name}
                          </Typography>
                          <Typography sx={{ fontFamily: fontBody, fontSize: 12, color: palette.inkSoft, mt: 0.5 }}>
                            Added {new Date(doc.uploaded_at).toLocaleDateString()}
                          </Typography>
                        </Box>
                        
                        <Stack direction="row" spacing={1}>
                          <Button 
                            size="small" 
                            onClick={() => downloadDocument(doc.document_id)}
                            sx={{ color: palette.ink, minWidth: "auto", textTransform: "none", fontWeight: 600, bgcolor: palette.rule + "40", "&:hover": { bgcolor: palette.rule } }}
                          >
                            Download
                          </Button>
                          <Button 
                            size="small" 
                            onClick={() => setDocToDelete(doc)} // <-- UPDATED CLICK HANDLER
                            sx={{ color: "#B3423A", minWidth: "auto", textTransform: "none", fontWeight: 600, "&:hover": { bgcolor: "#F5E3E1" } }}
                          >
                            Delete
                          </Button>
                        </Stack>
                      </Stack>
                    ))}
                  </Stack>

                </CardContent>
              </Card>
            ))}
          </Stack>
        )}

      </Box>

      {/* --- NEW: Delete Document Confirmation Modal --- */}
      <Dialog open={Boolean(docToDelete)} onClose={() => setDocToDelete(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogContent sx={{ p: 4 }}>
          <Typography sx={{ ...sectionLabelSx, mb: 1 }}>Delete Document</Typography>
          <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
            Are you sure you want to delete <Box component="span" sx={{ fontWeight: 700 }}>{docToDelete?.title || docToDelete?.file_name}</Box>? This cannot be undone.
          </Typography>
          <Stack direction="row" spacing={1.5} justifyContent="flex-end">
            <Button onClick={() => setDocToDelete(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
            <Button variant="contained" onClick={executeDelete} sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C", boxShadow: "none" } }}>
              Delete
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>

    </Box>
  );
}

export default Documents;