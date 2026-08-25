const express = require('express');
const router = express.Router();
const multer = require('multer');
const { createClient } = require('@supabase/supabase-js');

// 1. Initialize Supabase using your secure .env keys
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

// 2. Configure Multer (The Catcher's Mitt)
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

// Approved file types for security
const PREVIEWABLE_MIME_TYPES = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

// 3. The actual Upload Route
router.post("/", upload.single("document"), async (res, req) => {
    try {
        const file = req.file;
        const requestedFolder = req.body.folderName || "General";
        
        if (!file) {
            return res.status(400).json({ message: "Please upload a file." });
        }

        // 👇 SECURITY FIX: BLOCK MALWARE & UNAPPROVED FILES 👇
        const ext = file.originalname.substring(file.originalname.lastIndexOf('.')).toLowerCase();
        
        if (!PREVIEWABLE_MIME_TYPES[ext]) {
            return res.status(400).json({ 
                message: "Invalid file type. Only PDFs and images (PNG, JPG, GIF, WEBP) are allowed." 
            });
        }
        
        if (file.mimetype !== PREVIEWABLE_MIME_TYPES[ext] && file.mimetype !== "application/octet-stream") {
            return res.status(400).json({ message: "File contents do not match file extension." });
        }
        // 👆 END SECURITY FIX 👆

        const safeFolderName = requestedFolder.replace(/\s+/g, '_');
        const uniqueFileName = `${Date.now()}_${file.originalname.replace(/\s+/g, '_')}`;
        const fullCloudPath = `${safeFolderName}/${uniqueFileName}`;

        // Send to Supabase with forced safe contentType
        const { data, error } = await supabase.storage
            .from('documents')
            .upload(fullCloudPath, file.buffer, {
                contentType: PREVIEWABLE_MIME_TYPES[ext],
            });

        if (error) throw error;

        const { data: publicUrlData } = supabase.storage
            .from('documents')
            .getPublicUrl(fullCloudPath);

        res.status(200).json({ 
            message: "File uploaded successfully!",
            fileUrl: publicUrlData.publicUrl 
        });

    } catch (error) {
        console.error("Upload Error:", error);
        res.status(500).json({ message: "Failed to upload file to the cloud." });
    }
});

module.exports = router;