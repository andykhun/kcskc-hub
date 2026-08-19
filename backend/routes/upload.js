const express = require('express');
const router = express.Router();
const multer = require('multer');
const { createClient } = require('@supabase/supabase-js');

// 1. Initialize Supabase using your secure .env keys
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

// 2. Configure Multer (The Catcher's Mitt)
// We use memoryStorage so the file stays in RAM and goes straight to the cloud 
// without clogging up your local hard drive.
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

// 3. The actual Upload Route
router.post("/", upload.single("document"), async (req, res) => {
    try {
        const file = req.file;
        
        // 1. Catch the folder name from React (Default to 'General' if they forget to send one)
        const requestedFolder = req.body.folderName || "General";
        
        if (!file) {
            return res.status(400).json({ message: "Please upload a file." });
        }

        // 2. Clean up the folder name (e.g., changes "John Doe" to "John_Doe")
        const safeFolderName = requestedFolder.replace(/\s+/g, '_');

        // 3. Clean up the file name
        const uniqueFileName = `${Date.now()}_${file.originalname.replace(/\s+/g, '_')}`;

        // 4. THE MAGIC: Combine them into a file path!
        // This tells Supabase: "Put this in the safeFolderName. If the folder doesn't exist, create it."
        const fullCloudPath = `${safeFolderName}/${uniqueFileName}`;

        // 5. Send it to Supabase using the new full path
        const { data, error } = await supabase.storage
            .from('documents')
            .upload(fullCloudPath, file.buffer, {
                contentType: file.mimetype,
            });

        if (error) throw error;

        // 6. Ask Supabase for the URL using that exact same path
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