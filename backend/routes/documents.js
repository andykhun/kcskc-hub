const express = require("express");
const router = express.Router();
const pool = require("../db");
const { createClient } = require('@supabase/supabase-js');

const multer = require("multer");
const path = require("path");
const fs = require("fs");

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });



// Basic extension -> MIME type map for inline preview. Anything not listed
// here just won't be embeddable in the frontend (it'll fall back to a
// "preview not available, please download" message).
const PREVIEWABLE_MIME_TYPES = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

router.get("/", async (req, res) => {
  try {
    const { search = "", category = "", person_id } = req.query;

    let queryText = `
      SELECT d.*, p.first_name, p.last_name
      FROM documents d
      LEFT JOIN people p ON d.person_id = p.person_id
      WHERE
        ($1 = '' OR (
          d.title ILIKE '%' || $1 || '%' OR
          d.file_name ILIKE '%' || $1 || '%'
        ))
      AND
        ($2 = '' OR d.category = $2)
    `;
    
    const queryParams = [search, category];

    // If we passed a specific person_id (e.g. from the People page), filter by it!
    if (person_id) {
      queryParams.push(person_id);
      queryText += ` AND d.person_id = $3`;
    }

    queryText += ` ORDER BY d.uploaded_at DESC;`;

    const result = await pool.query(queryText, queryParams);
    res.json(result.rows);

  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

router.post("/", upload.single("document"), async (req, res) => {
    try {
        const file = req.file;
        const { person_id, folderName, category, title } = req.body;

        if (!file) {
            return res.status(400).json({ message: "No document provided." });
        }

        // --- NEW CLEAN FILENAME LOGIC ---
        const safeFolderName = (folderName || "General").replace(/\s+/g, '_');
        
        // 1. Grab the file extension (e.g., ".pdf" or ".jpg")
        const ext = file.originalname.substring(file.originalname.lastIndexOf('.'));
        
        // 2. Use your custom title, or the original filename if you left it blank
        let baseName = title ? title.trim() : file.originalname.substring(0, file.originalname.lastIndexOf('.'));
        
        // 3. Make it cloud-safe by swapping spaces for underscores
        baseName = baseName.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, ''); 
        
        // 4. Add a tiny 4-digit random number to prevent overwrite crashes
        const tinyId = Math.floor(Math.random() * 9000) + 1000; 
        
        // Result: "Medical_Release_Form_4829.pdf"
        const uniqueFileName = `${baseName}_${tinyId}${ext}`;
        // ---------------------------------

        const fullCloudPath = `${safeFolderName}/${uniqueFileName}`;

        // Send to the cloud bucket
        const { data, error } = await supabase.storage
            .from('documents')
            .upload(fullCloudPath, file.buffer, {
                contentType: file.mimetype,
            });

        if (error) throw error;

        // Ask Supabase for the permanent URL
        const { data: urlData } = supabase.storage
            .from('documents')
            .getPublicUrl(fullCloudPath);
        
        const fileUrl = urlData.publicUrl;

        // Decide the final title for the React Frontend (Keep the beautiful spaces!)
        const finalTitle = title ? title.trim() : file.originalname;

        const newDoc = await pool.query(
            `INSERT INTO documents (person_id, title, file_name, file_path, category) 
             VALUES ($1, $2, $3, $4, $5) 
             RETURNING *;`,
            [
              person_id,               // $1
              finalTitle,              // $2 (The beautiful title for React)
              uniqueFileName,          // $3 (The clean filename for Supabase)
              fileUrl,                 // $4 
              category || "General"    // $5
            ]
        );

        res.status(201).json(newDoc.rows[0]);

    } catch (error) {
        console.error("Document upload error:", error);
        res.status(500).json({ message: "Failed to upload document to the cloud." });
    }
});

router.get("/:id/download", async (req, res) => {
  try {

    const { id } = req.params;

    const result = await pool.query(
      `
      SELECT file_name, file_path
      FROM documents
      WHERE document_id = $1;
      `,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).send("Document not found.");
    }

    const document = result.rows[0];

    const fullPath = path.join(
        __dirname,
        "..",
        document.file_path
    );

    res.download(fullPath, document.file_name);

  } catch (error) {

    console.error(error);
    res.status(500).send("Database error");

  }
});

// Serves the file inline (not as an attachment) so it can be embedded in an
// <img> or <iframe> for previewing, instead of triggering a download.
router.get("/:id/preview", async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `
      SELECT file_name, file_path
      FROM documents
      WHERE document_id = $1;
      `,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).send("Document not found.");
    }

    const document = result.rows[0];
    const fullPath = path.join(__dirname, "..", document.file_path);

    if (!fs.existsSync(fullPath)) {
      return res.status(404).send("File not found on disk.");
    }

    const ext = path.extname(document.file_name).toLowerCase();
    const mimeType = PREVIEWABLE_MIME_TYPES[ext];

    if (!mimeType) {
      return res.status(415).send("Preview not supported for this file type.");
    }

    res.setHeader("Content-Type", mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${document.file_name}"`);
    fs.createReadStream(fullPath).pipe(res);

  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

router.get("/:id", async (req, res) => {
  try {

    const { id } = req.params;

    const result = await pool.query(
      `
      SELECT *
      FROM documents
      WHERE document_id = $1;
      `,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).send("Document not found.");
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

router.delete("/:id", async (req, res) => {

  try {

    const { id } = req.params;

    const result = await pool.query(
      `
      SELECT file_path
      FROM documents
      WHERE document_id = $1;
      `,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).send("Document not found.");
    }

    const document = result.rows[0];

    const fullPath = path.join(__dirname, "..", document.file_path);

    if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
    }

    await pool.query(
      `
      DELETE FROM documents
      WHERE document_id = $1;
      `,
      [id]
    );

    res.json({
      message: "Document deleted successfully."
    });

  } catch (error) {

    console.error(error);
    res.status(500).send("Database error");

  }

});

// Update a document's title and category
router.put("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const { title, category } = req.body;

        if (!title) {
            return res.status(400).json({ message: "Document title is required." });
        }

        const result = await pool.query(
            `
            UPDATE documents
            SET
                title = $1, 
                category = $2
            WHERE document_id = $3
            RETURNING *;
            `,
            [
                title, 
                category || null, 
                id
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Document not found." });
        }

        res.json(result.rows[0]);

    } catch (error) {
        console.error("Error updating document:", error);
        res.status(500).send("Database error");
    }
});

module.exports = router;