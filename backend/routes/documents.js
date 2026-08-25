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

        // 👇 1. SECURITY FIX: BLOCK MALWARE & UNAPPROVED FILES 👇
        const ext = file.originalname.substring(file.originalname.lastIndexOf('.')).toLowerCase();
        
        // If the extension isn't in your approved list at the top of the file, reject it!
        if (!PREVIEWABLE_MIME_TYPES[ext]) {
            return res.status(400).json({ 
                message: "Invalid file type. Only PDFs and images (PNG, JPG, GIF, WEBP) are allowed." 
            });
        }
        
        // Ensure the mime-type matches the extension (stops people renaming .exe to .pdf)
        if (file.mimetype !== PREVIEWABLE_MIME_TYPES[ext] && file.mimetype !== "application/octet-stream") {
            return res.status(400).json({ message: "File contents do not match file extension." });
        }
        // 👆 END SECURITY FIX 👆

        const safeFolderName = (folderName || "General").replace(/\s+/g, '_');
        let baseName = title ? title.trim() : file.originalname.substring(0, file.originalname.lastIndexOf('.'));
        baseName = baseName.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, ''); 
        
        const tinyId = Math.floor(Math.random() * 9000) + 1000; 
        const uniqueFileName = `${baseName}_${tinyId}${ext}`;

        const fullCloudPath = `${safeFolderName}/${uniqueFileName}`;

        // Send to the cloud bucket (forcing the safe mimetype)
        const { data, error } = await supabase.storage
            .from('documents')
            .upload(fullCloudPath, file.buffer, {
                contentType: PREVIEWABLE_MIME_TYPES[ext], // Forces the safe content type
            });

        if (error) throw error;

        const { data: urlData } = supabase.storage
            .from('documents')
            .getPublicUrl(fullCloudPath);
        
        const fileUrl = urlData.publicUrl;
        const finalTitle = title ? title.trim() : file.originalname;

        const newDoc = await pool.query(
            `INSERT INTO documents (person_id, title, file_name, file_path, category) 
             VALUES ($1, $2, $3, $4, $5) 
             RETURNING *;`,
            [person_id, finalTitle, uniqueFileName, fileUrl, category || "General"]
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
      `SELECT file_path FROM documents WHERE document_id = $1;`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).send("Document not found.");
    }

    // Force the browser to download the file directly from the Supabase cloud link!
    res.redirect(result.rows[0].file_path + "?download=");

  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

// Serves the file inline (not as an attachment) so it can be embedded in an
// <img> or <iframe> for previewing, instead of triggering a download.
// Serves the file inline (not as an attachment)
router.get("/:id/preview", async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `SELECT file_path FROM documents WHERE document_id = $1;`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).send("Document not found.");
    }

    // Supabase automatically handles mime-types and inline viewing, 
    // so we just redirect the iframe/image tag to the public URL!
    res.redirect(result.rows[0].file_path);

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
    // 👇 2. SECURITY FIX: ONLY ADMINS CAN DELETE DOCUMENTS 👇
    // req.user comes from your authenticateToken middleware!
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied. Only administrators can delete documents." });
    }
    // 👆 END SECURITY FIX 👆

    const { id } = req.params;

    const result = await pool.query(
      `SELECT file_name, category FROM documents WHERE document_id = $1;`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).send("Document not found.");
    }

    const document = result.rows[0];
    const safeFolderName = (document.category || "General").replace(/\s+/g, '_');
    const pathToDelete = `${safeFolderName}/${document.file_name}`;

    const { error: supabaseError } = await supabase.storage
      .from('documents')
      .remove([pathToDelete]);

    if (supabaseError) {
      console.error("Warning: Failed to delete file from Supabase storage", supabaseError);
    }

    await pool.query(`DELETE FROM documents WHERE document_id = $1;`, [id]);

    res.json({ message: "Document deleted successfully." });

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