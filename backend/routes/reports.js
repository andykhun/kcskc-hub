const express = require("express");
const router = express.Router();
const pool = require("../db");

// ==========================================
// Who counts toward each report
// ==========================================
// Every report only includes people who attended at least one *qualifying* event
// in the selected time frame. The time frame is checked against the EVENT's date
// (not the check-in timestamp), so check-ins entered after the fact still land in
// the right period. Deleted events and people in the Trash never count.
//
//   MIDD CORE Data:   events tagged MIDD (every Senior Villages event is also MIDD)
//   Senior Villages:  events tagged Senior Villages, OR any event (not tagged
//                     "Exclude") attended by someone who was 55+ on the event date.
//                     People with no date of birth only qualify through the tag.
//   Caregiver:        events tagged Caregiver
//
// These criteria strings are fixed SQL (no user input goes into them).
const CRITERIA = {
  midd: `'MIDD' = ANY(e.report_tags)`,
  seniorVillages: `(
    'Senior Villages' = ANY(e.report_tags)
    OR (
      p.date_of_birth IS NOT NULL
      AND p.date_of_birth <= (e.event_date::date - INTERVAL '55 years')
      AND NOT ('Exclude' = ANY(COALESCE(e.report_tags, '{}'::text[])))
    )
  )`,
  caregiver: `'Caregiver' = ANY(e.report_tags)`,
};

// One row per qualifying check-in. $1 = start date, $2 = end date (inclusive).
function qualifyingAttendance(criteria) {
  return `
    WITH qualifying AS (
      SELECT a.person_id, a.attendance_id, a.additional_services, e.service_type
      FROM attendance a
      JOIN events e ON e.event_id = a.event_id
      JOIN people p ON p.person_id = a.person_id
      WHERE e.deleted_at IS NULL
        AND p.deleted_at IS NULL
        AND e.event_date::date BETWEEN $1::date AND $2::date
        AND ${criteria}
    )`;
}

// Oldest enrollment first; people with no enrollment date at the end
const ORDER_BY_ENROLLMENT = `ORDER BY p.enrollment_date ASC NULLS LAST, p.last_name ASC, p.first_name ASC`;

// Reads and checks ?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD. Sends a 400 and returns null if bad.
function readDateRange(req, res) {
  const { startDate, endDate } = req.query;
  const valid = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
  if (!valid(startDate) || !valid(endDate)) {
    res.status(400).json({ message: "Dates required." });
    return null;
  }
  if (startDate > endDate) {
    res.status(400).json({ message: "Start date must be on or before end date." });
    return null;
  }
  return [startDate, endDate];
}

// Midd Core Data
router.get("/midd-export", async (req, res) => {
    try {
        const dates = readDateRange(req, res);
        if (!dates) return;

        const result = await pool.query(`
            ${qualifyingAttendance(CRITERIA.midd)}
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
                COUNT(q.attendance_id)::int AS "Sessions Attended",  -- MIDD sessions in the time frame
                '' AS "Comfortable Discussing Wellness",
                '' AS "Sense of Belonging",
                '' AS "Exit Date",
                '' AS "Exit Reason",
                '' AS "Exit Reason Detail"
            FROM people p
            JOIN qualifying q ON q.person_id = p.person_id
            GROUP BY p.person_id
            ${ORDER_BY_ENROLLMENT};
        `, dates);

        res.json(result.rows);
    } catch (err) {
        console.error("MIDD Report error:", err);
        res.status(500).json({ message: "Report generation failed" });
    }
});

// Senior Villages
router.get("/senior-villages-export", async (req, res) => {
    try {
        const dates = readDateRange(req, res);
        if (!dates) return;

        const result = await pool.query(`
            ${qualifyingAttendance(CRITERIA.seniorVillages)}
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

                -- SERVICE CATEGORIES: counted over qualifying check-ins only.
                -- Checks BOTH the event's service types AND the person's add-on services.
                COUNT(CASE WHEN q.service_type::text ILIKE '%Survey%' OR q.additional_services::text ILIKE '%Survey%' THEN 1 END)::int AS "Survey",
                COUNT(CASE WHEN q.service_type::text ILIKE '%Other Food Access%' OR q.additional_services::text ILIKE '%Other Food Access%' THEN 1 END)::int AS "Other Food Access",
                COUNT(CASE WHEN q.service_type::text ILIKE '%Health and Wellness%' OR q.additional_services::text ILIKE '%Health and Wellness%' THEN 1 END)::int AS "Health and Wellness",
                COUNT(CASE WHEN q.service_type::text ILIKE '%Education and Personal Growth%' OR q.additional_services::text ILIKE '%Education and Personal Growth%' THEN 1 END)::int AS "Education and Personal Growth",
                COUNT(CASE WHEN q.service_type::text ILIKE '%Recreation and Socialization%' OR q.additional_services::text ILIKE '%Recreation and Socialization%' THEN 1 END)::int AS "Recreation and Socialization",
                COUNT(CASE WHEN q.service_type::text ILIKE '%Cultural and Celebratory%' OR q.additional_services::text ILIKE '%Cultural and Celebratory%' THEN 1 END)::int AS "Cultural and Celebratory",
                COUNT(CASE WHEN q.service_type::text ILIKE '%Service Connections%' OR q.additional_services::text ILIKE '%Service Connections%' THEN 1 END)::int AS "Service Connections",
                -- The app's service type is "In Home Support"; also match the older "In-Home Support(s)" spelling
                COUNT(CASE WHEN q.service_type::text ~* 'In[- ]Home Support' OR q.additional_services::text ~* 'In[- ]Home Support' THEN 1 END)::int AS "In-Home Supports",
                '' AS "In-Home Supports Detail",
                COUNT(CASE WHEN q.service_type::text ILIKE '%Transportation%' OR q.additional_services::text ILIKE '%Transportation%' THEN 1 END)::int AS "Transportation",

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
            JOIN qualifying q ON q.person_id = p.person_id
            GROUP BY p.person_id
            ${ORDER_BY_ENROLLMENT};
        `, dates);

        res.json(result.rows);
    } catch (err) {
        console.error("Senior Villages Report error:", err);
        res.status(500).json({ message: "Report generation failed" });
    }
});

// Caregiver Support
router.get("/caregiver-support-export", async (req, res) => {
    try {
        const dates = readDateRange(req, res);
        if (!dates) return;

        const result = await pool.query(`
            ${qualifyingAttendance(CRITERIA.caregiver)}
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

                -- CAREGIVER SERVICES: "Yes" when they attended a Caregiver event in the time frame
                CASE WHEN COUNT(q.attendance_id) > 0 THEN 'Yes' ELSE '' END AS "Respite Received",
                CASE WHEN COUNT(q.attendance_id) > 0 THEN 'Yes' ELSE '' END AS "Stress Relief",
                '' AS "Referral Made",  -- Left completely blank for manual entry
                CASE WHEN COUNT(q.attendance_id) > 0 THEN 'Yes' ELSE '' END AS "Connection Made",

                -- Exit Data
                '' AS "Exit Date",
                '' AS "Exit Reason"

            FROM people p
            JOIN qualifying q ON q.person_id = p.person_id
            GROUP BY p.person_id
            ${ORDER_BY_ENROLLMENT};
        `, dates);

        res.json(result.rows);
    } catch (err) {
        console.error("Caregiver Support Report error:", err);
        res.status(500).json({ message: "Report generation failed" });
    }
});

module.exports = router;