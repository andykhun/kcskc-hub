const express = require("express");
const router = express.Router();
const pool = require("../db");

// ==========================================
// REPORT 1: MIDD CORE Data
// ==========================================
router.get("/midd-export", async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        if (!startDate || !endDate) return res.status(400).json({ message: "Dates required." });

        const result = await pool.query(`
            SELECT 
                p.member_id AS "Agency Client ID",
                p.first_name AS "Client First Name",
                p.last_name AS "Client Last Name",
                TO_CHAR(p.date_of_birth, 'MM/DD/YYYY') AS "Date of Birth",
                'No' AS "American Indian/Alaska Native",
                'Yes' AS "Asian/Asian-American",
                'No' AS "Black/African-American/African",
                'No' AS "Middle Eastern/North African",
                'No' AS "Native Hawaiian/Pacific Islander",
                'No' AS "White",
                'No' AS "Race Unknown",
                'No' AS "Race Not Listed",
                'No' AS "Race Prefer Not to Say",
                '' AS "Race Detail",
                'No' AS "Hispanic",
                p.gender AS "Gender Identity",
                '' AS "Gender Detail",
                'No' AS "Experiencing Homelessness", 
                p.zip_code AS "Zip Code",
                p.city AS "City",
                '' AS "Preferred Language",
                '' AS "Language Detail",
                '' AS "Disability",
                '' AS "Disability Detail",
                TO_CHAR(p.enrollment_date, 'MM/DD/YYYY') AS "Enrollment Date",
                COUNT(a.attendance_id)::int AS "Sessions Attended",
                '' AS "Comfortable Discussing Wellness",
                '' AS "Sense of Belonging",
                '' AS "Exit Date",
                '' AS "Exit Reason",
                '' AS "Exit Reason Detail"
            FROM people p
            LEFT JOIN attendance a 
                ON p.person_id = a.person_id 
                AND a.check_in_time >= $1::timestamp 
                AND a.check_in_time <= $2::timestamp
            GROUP BY p.person_id
            ORDER BY p.last_name ASC;
        `, [startDate, `${endDate} 23:59:59`]); 

        res.json(result.rows);
    } catch (err) {
        console.error("MIDD Report error:", err);
        res.status(500).json({ message: "Report generation failed" });
    }
});

// ==========================================
// REPORT 2: HS 5 - Senior Villages
// ==========================================
router.get("/senior-villages-export", async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        if (!startDate || !endDate) return res.status(400).json({ message: "Dates required." });

        const result = await pool.query(`
            SELECT 
                p.member_id AS "Agency Client ID",
                p.first_name AS "Client First Name",
                p.last_name AS "Client Last Name",
                TO_CHAR(p.date_of_birth, 'MM/DD/YYYY') AS "Date of Birth",
                
                -- Race & Ethnicity (Defaulting to 'No')
                'No' AS "American Indian/Alaska Native",
                'Yes' AS "Asian/Asian-American",
                'No' AS "Black/African-American/African",
                'No' AS "Hispanic/Latino",
                'No' AS "Middle Eastern/North African",
                'No' AS "Native Hawaiian/Pacific Islander",
                'No' AS "White",
                'No' AS "Race Not Listed",
                '' AS "Race Detail",
                'No' AS "Race Prefer Not to Say",
                'No' AS "Race Unknown",
                
                -- Demographics
                p.gender AS "Gender Identity",
                '' AS "Gender Detail",
                '' AS "Transgender",
                '' AS "Sexual Orientation",
                '' AS "Sexual Orientation Detail",
                '' AS "Disability",
                '' AS "Disability Detail",
                
                -- Location & Language
                p.zip_code AS "Zip Code",
                p.city AS "City",
                '' AS "Preferred Language",
                '' AS "Language Detail",
                
                -- Socioeconomic & Military
                '' AS "Household Income Status",
                '' AS "Military Service",
                '' AS "Military Family Status",
                
                -- Program Timeline
                TO_CHAR(p.enrollment_date, 'MM/DD/YYYY') AS "Enrollment Date",
                '' AS "Exit Date",
                '' AS "Exit Reason",
                
              -- DYNAMIC SERVICE CATEGORIES: Checks BOTH the event baseline AND the individual attendance add-ons
                COUNT(CASE WHEN e.service_type::text ILIKE '%Survey%' OR a.additional_services::text ILIKE '%Survey%' THEN 1 END)::int AS "Survey",
                COUNT(CASE WHEN e.service_type::text ILIKE '%Other Food Access%' OR a.additional_services::text ILIKE '%Other Food Access%' THEN 1 END)::int AS "Other Food Access",
                COUNT(CASE WHEN e.service_type::text ILIKE '%Health and Wellness%' OR a.additional_services::text ILIKE '%Health and Wellness%' THEN 1 END)::int AS "Health and Wellness",
                COUNT(CASE WHEN e.service_type::text ILIKE '%Education and Personal Growth%' OR a.additional_services::text ILIKE '%Education and Personal Growth%' THEN 1 END)::int AS "Education and Personal Growth",
                COUNT(CASE WHEN e.service_type::text ILIKE '%Recreation and Socialization%' OR a.additional_services::text ILIKE '%Recreation and Socialization%' THEN 1 END)::int AS "Recreation and Socialization",
                COUNT(CASE WHEN e.service_type::text ILIKE '%Cultural and Celebratory%' OR a.additional_services::text ILIKE '%Cultural and Celebratory%' THEN 1 END)::int AS "Cultural and Celebratory",
                COUNT(CASE WHEN e.service_type::text ILIKE '%Service Connections%' OR a.additional_services::text ILIKE '%Service Connections%' THEN 1 END)::int AS "Service Connections",
                COUNT(CASE WHEN e.service_type::text ILIKE '%In-Home Supports%' OR a.additional_services::text ILIKE '%In-Home Supports%' THEN 1 END)::int AS "In-Home Supports",
                '' AS "In-Home Supports Detail",
                COUNT(CASE WHEN e.service_type::text ILIKE '%Transportation%' OR a.additional_services::text ILIKE '%Transportation%' THEN 1 END)::int AS "Transportation",
                
                -- Survey Responses
                '' AS "Survey Resource - Apply",
                '' AS "Survey Resource - Health Care",
                '' AS "Survey Resource - Basic Needs",
                '' AS "Survey Resource - Transportation Medical",
                '' AS "Survey Resource - Transportation Other",
                '' AS "Survey Resource - Social",
                '' AS "Survey Resource - Health Program",
                '' AS "Survey Resource - Training",
                '' AS "Survey Resource - None",
                '' AS "Survey - Improved Independent Living",
                '' AS "Survey - Community Connectedness"

            FROM people p
            -- Step 1: Find their check-ins within the date range
            LEFT JOIN attendance a 
                ON p.person_id = a.person_id 
                AND a.check_in_time >= $1::timestamp 
                AND a.check_in_time <= $2::timestamp
            -- Step 2: Link those check-ins to the events table to see what category the event was
            LEFT JOIN events e
                ON a.event_id = e.event_id
            GROUP BY p.person_id
            ORDER BY p.last_name ASC;
        `, [startDate, `${endDate} 23:59:59`]); 

        res.json(result.rows);
    } catch (err) {
        console.error("Senior Villages Report error:", err);
        res.status(500).json({ message: "Report generation failed" });
    }
});

// ==========================================
// REPORT 3: Caregiver Support
// ==========================================
router.get("/caregiver-support-export", async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        if (!startDate || !endDate) return res.status(400).json({ message: "Dates required." });

        const result = await pool.query(`
            SELECT 
                p.member_id AS "Agency Client ID",
                p.first_name AS "Client First Name",
                p.last_name AS "Client Last Name",
                TO_CHAR(p.date_of_birth, 'MM/DD/YYYY') AS "Date of Birth",
                
                -- Race & Ethnicity (Defaulting to 'No')
                'No' AS "American Indian/Alaska Native",
                'Yes' AS "Asian/Asian-American",
                'No' AS "Black/African-American/African",
                'No' AS "Hispanic/Latino",
                'No' AS "Middle Eastern/North African",
                'No' AS "Native Hawaiian/Pacific Islander",
                'No' AS "White",
                'No' AS "Race Not Listed",
                '' AS "Race Detail",
                'No' AS "Race Prefer Not to Say",
                'No' AS "Race Unknown",
                
                -- Demographics
                p.gender AS "Gender Identity",
                '' AS "Gender Detail",
                '' AS "Transgender",
                '' AS "Sexual Orientation",
                '' AS "Sexual Orientation Detail",
                '' AS "Disability",
                '' AS "Disability Detail",
                'No' AS "Experiencing Homelessness",
                
                -- Location & Language
                p.zip_code AS "Zip Code",
                p.city AS "City",
                '' AS "Preferred Language",
                '' AS "Language Detail",
                
                -- Socioeconomic & Military
                '' AS "Military Service",
                '' AS "Military Family Status",
                
                -- Program Timeline
                TO_CHAR(p.enrollment_date, 'MM/DD/YYYY') AS "Enrollment Date",
                
                -- CAREGIVER SERVICES: Auto-fills "Yes" if they attended at least once during the dates
                CASE WHEN COUNT(a.attendance_id) > 0 THEN 'Yes' ELSE '' END AS "Respite Received",
                CASE WHEN COUNT(a.attendance_id) > 0 THEN 'Yes' ELSE '' END AS "Stress Relief",
                '' AS "Referral Made",  -- Left completely blank for manual entry
                CASE WHEN COUNT(a.attendance_id) > 0 THEN 'Yes' ELSE '' END AS "Connection Made",

                -- Exit Data
                '' AS "Exit Date",
                '' AS "Exit Reason"

            FROM people p
            LEFT JOIN attendance a 
                ON p.person_id = a.person_id 
                AND a.check_in_time >= $1::timestamp 
                AND a.check_in_time <= $2::timestamp
            GROUP BY p.person_id
            ORDER BY p.last_name ASC;
        `, [startDate, `${endDate} 23:59:59`]); 

        res.json(result.rows);
    } catch (err) {
        console.error("Caregiver Support Report error:", err);
        res.status(500).json({ message: "Report generation failed" });
    }
});

module.exports = router;