import React, { useEffect, useState, useRef, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";

import { useSettings } from "../contexts/SettingsContext";

import { Scanner } from "@yudiel/react-qr-scanner";
import { createEvent, getEvents, getFrequentEventNames, getFrequentEventLocations } from "../services/eventService";
import { getPeople, getPersonByQR, createPerson, searchPeople } from "../services/peopleService";

import { createAttendance, getAttendanceByEvent, updateAttendance, deleteAttendance} from "../services/attendanceService";

import { addScanToQueue, getQueueCount} from '../services/offlineStorage';
import { syncOfflineScans } from '../services/syncManager';
import api from '../services/api';
import EditPersonDialog, { clickableNameSx } from "../components/EditPersonDialog";

import QrCodeScannerIcon from "@mui/icons-material/QrCodeScanner";
import GroupsIcon from "@mui/icons-material/Groups";
import SearchIcon from "@mui/icons-material/Search";
import CloseIcon from "@mui/icons-material/Close";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import EditIcon from "@mui/icons-material/Edit"; 
import AddCircleOutlinedIcon from "@mui/icons-material/AddCircleOutlined"; 
import { FormControlLabel, Switch } from "@mui/material";
import AccessTimeIcon from "@mui/icons-material/AccessTime";

import DeleteIcon from "@mui/icons-material/Delete";


import {
  Box, Card, CardContent, Typography, Button, Select, MenuItem,
  FormControl, InputLabel, Avatar, Stack, Chip, TextField, InputAdornment,
  Dialog, DialogContent, IconButton, Grid, Divider, Checkbox, ListItemText, OutlinedInput,
  Snackbar, Alert, Autocomplete, CircularProgress, Fab
} from "@mui/material";

const palette = {
  ink: "#1E2430", inkSoft: "#4A5164", paper: "#F6F4EF", surface: "#FFFFFF",
  brass: "#B8843D", brassSoft: "#EFE2CC", sage: "#5C7C5C", rule: "#E3DFD5",
};

const fontDisplay = "'Source Serif 4', Georgia, serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

const sectionLabelSx = {
  fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.08em",
  textTransform: "uppercase", color: palette.inkSoft,
};

const textFieldSx = {
  "& .MuiInputBase-input": { fontFamily: fontBody },
  "& .MuiInputLabel-root": { fontFamily: fontBody },
  "& .MuiOutlinedInput-notchedOutline": { borderColor: palette.rule },
  "& .MuiOutlinedInput-root": { borderRadius: 1.5 },
};

const SENIOR_SERVICES_LIST = [
  "Phone Call / Text Message", "Interpretation", "Transportation", "Survey",
  "Other Food Access", "In Home Support", "Health and Wellness",
  "Education and Personal Growth", "Cultural and Celebratory", "Service Connections", "Received Information", "Recreation and Socialization"
];

const AUDIENCES = ["All", "Youth", "Staff", "Elders", "Volunteers"];

// Events can have several audiences. Always work with an array, even if older
// or cached data still has a single string like "Youth".
function toAudienceArray(value) {
  if (Array.isArray(value)) return value.length > 0 ? value : ["All"];
  if (typeof value === "string" && value.trim()) return [value];
  return ["All"];
}

// "All" can't be combined with specific groups:
// picking "All" clears the others; picking a group removes "All".
function applyAudienceSelection(prev, next) {
  const added = next.filter((a) => !prev.includes(a));
  if (added.includes("All")) return ["All"];
  const specific = next.filter((a) => a !== "All");
  return specific.length > 0 ? specific : ["All"];
}

function personTypeColor(personType) {
  if (personType === "Staff") return palette.ink;
  if (personType === "Volunteer") return palette.sage;
  if (personType === "Youth") return palette.brass;
  if (personType === "Elder") return "#7A5C8F";
  return palette.inkSoft; 
}

function calculateAge(dateOfBirth) {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const hasHadBirthdayThisYear = today.getMonth() > dob.getMonth() || (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate());
  if (!hasHadBirthdayThisYear) age -= 1;
  return age;
}

function PermissionSlipStatus({ dateOfBirth, permissionSlip }) {
  const age = calculateAge(dateOfBirth);
  if (age === null || age > 18) return null;
  const isApproved = permissionSlip === true || permissionSlip === "true";
  return (
    <Typography component="span" sx={{ fontSize: 18, color: isApproved ? palette.sage : "#B3423A" }}>
      {isApproved ? "✅" : "❌"}
    </Typography>
  );
}

function Attendance() {
  const navigate = useNavigate();
  const location = useLocation();

  const [events, setEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(() => {
  if (location.state?.preselectedEventId) return location.state.preselectedEventId;
    return sessionStorage.getItem("activeCheckInEvent") || "";
  });
  const [scannedPerson, setScannedPerson] = useState(null);
  const [scannerStarted, setScannerStarted] = useState(false);

    // 1. Create a reference to hold the active lock
  const wakeLockRef = useRef(null);

  // Persist the active event to sessionStorage independently of the wake lock
  useEffect(() => {
    if (selectedEvent) {
      sessionStorage.setItem("activeCheckInEvent", selectedEvent);
    } else {
      sessionStorage.removeItem("activeCheckInEvent");
    }
  }, [selectedEvent]);

  // 2. Automatically request and release the lock based on the scanner state
  useEffect(() => {
    const requestWakeLock = async () => {
      // Check if the browser actually supports the feature (Safari on older iOS might not)
      if ("wakeLock" in navigator) {
        try {
          wakeLockRef.current = await navigator.wakeLock.request("screen");
        } catch (err) {
          console.warn("Wake Lock error:", err);
        }
      }
    };

    const releaseWakeLock = async () => {
      if (wakeLockRef.current !== null) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    };

    if (scannerStarted) {
      requestWakeLock();

      // If the user minimizes the browser, the phone instantly drops the lock.
      // This listener turns it back on when they open the app again.
      const handleVisibilityChange = () => {
        if (document.visibilityState === "visible" && scannerStarted) {
          requestWakeLock();
        }
      };
      document.addEventListener("visibilitychange", handleVisibilityChange);

      // Cleanup: release lock when scanner closes or component unmounts
      return () => {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        releaseWakeLock();
      };
    } else {
      releaseWakeLock();
    }
  }, [scannerStarted]);

  const [attendance, setAttendance] = useState([]);
  
  const [scanLock, setScanLock] = useState(false); 

  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "error" });

  const handleCloseSnackbar = (event, reason) => {
    if (reason === "clickaway") return;
    setSnackbar({ ...snackbar, open: false });
  };

  const [people, setPeople] = useState([]);
  const [manualCheckInId, setManualCheckInId] = useState(null); 
  const [scanMessage, setScanMessage] = useState("");
  const [scanError, setScanError] = useState(false);
  const processingRef = useRef(false);
  const eventSearchRef = useRef(null);
  const [eventFilter, setEventFilter] = useState(location.state?.preselectedEventId ? "All" : "Scheduled");
  const [personSearch, setPersonSearch] = useState("");
  const [addPersonError, setAddPersonError] = useState("");
  const [audienceFilter, setAudienceFilter] = useState("Any");

  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [frequentEventNames, setFrequentEventNames] = useState([]);
  const [frequentEventLocations, setFrequentEventLocations] = useState([]);

  const [attendanceDeleteTarget, setAttendanceDeleteTarget] = useState(null);
  const [persistedEventData, setPersistedEventData] = useState(null);
  const [editPersonId, setEditPersonId] = useState(null); // person whose info is being edited

  const [todayOnly, setTodayOnly] = useState(false);

  const startTimeRef = useRef(null);
  const endTimeRef = useRef(null);

  useEffect(() => {
  if (!selectedEvent) {
    setPersistedEventData(null);
    return;
  }
  const alreadyLoaded = events.find(e => e.event_id === selectedEvent);
  if (alreadyLoaded) {
    setPersistedEventData(null); // no need for a separate copy, it's in the list
    return;
  }
  // Not in the currently-filtered list (e.g. it became Completed) — fetch it directly
  api.get(`/events/${selectedEvent}`)
    .then(res => setPersistedEventData(res.data))
    .catch(() => setPersistedEventData(null));
}, [selectedEvent, events]);

  useEffect(() => {
    if (showQuickCreate) {
      getFrequentEventNames().then(setFrequentEventNames).catch(() => setFrequentEventNames([]));
      getFrequentEventLocations().then(setFrequentEventLocations).catch(() => setFrequentEventLocations([]));
    }
  }, [showQuickCreate]);
  
  const getLocalDateString = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const [quickEventData, setQuickEventData] = useState({
    event_name: "", location_place: "TBD", event_date: getLocalDateString(), 
    start_time: "", end_time: "", event_type: "Practice", event_status: "Scheduled", target_audience: ["All"],
    service_type: []
  });

  const [showAddPerson, setShowAddPerson] = useState(false);
  const [newPersonData, setNewPersonData] = useState({
    first_name: "", last_name: "", email: "", phone_number: "", emergency_contact_name: "",
    emergency_contact_phone: "", health_concerns: "", person_type: "Youth", date_of_birth: "",
    member_id: "", permission_slip: false, gender: "", address: "", city: "", zip_code: "" 
  });

  const [selectedFile, setSelectedFile] = useState(null);
  const [editingRecord, setEditingRecord] = useState(null);
  const [selectedServices, setSelectedServices] = useState([]);

  const [pendingQueueCount, setPendingQueueCount] = useState(0);

  // Check the offline queue size periodically and when online status changes
  useEffect(() => {
    async function updateQueueCount() {
      try {
        const count = await getQueueCount();
        setPendingQueueCount(count);
      } catch (err) {
        console.error("Failed to fetch offline queue count:", err);
      }
    }

    updateQueueCount();
    
    // Check every 3 seconds so it updates immediately when you scan offline
    const interval = setInterval(updateQueueCount, 3000);
    return () => clearInterval(interval);
  }, []);

  // Safely format DB dates without triggering JavaScript timezone shifts
  function formatLocalDisplayDate(dbDateString) {
  if (!dbDateString) return "";

    const [year, month, day] = dbDateString.split("T")[0].split("-");
    // Format as M/D/YYYY
    return `${parseInt(month)}/${parseInt(day)}/${year}`;
  }

  function audienceColor(audience) {
    if (audience === "Youth") return palette.brass;       
    if (audience === "Staff") return palette.ink;         
    if (audience === "Elders") return "#7A5C8F";          
    if (audience === "Volunteers") return palette.sage;   
    if (audience === "All") return "#4A90E2";             
    return palette.inkSoft;                               
  }

  function handleNewPersonChange(e) {
    const { name, value, type, checked } = e.target;
    setNewPersonData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  async function handleQuickAddPerson() {
    setAddPersonError(""); 

    try {
      const { address, city, zip_code } = newPersonData;
      const generatedToken = "QR-" + crypto.randomUUID();
      const finalAddress = [address, city, zip_code].filter(Boolean).join(", ");

      const sanitizedData = {};
      for (const key in newPersonData) {
        if (key === 'member_id' || key === 'city' || key === 'zip_code') continue; 
        sanitizedData[key] = newPersonData[key] === "" ? null : newPersonData[key];
      }
      sanitizedData.address = finalAddress === "" ? null : finalAddress;

      const personToCreate = { ...sanitizedData, qr_token: generatedToken };
      const addedPerson = await createPerson(personToCreate);

      await createAttendance(addedPerson.qr_token, selectedEvent);
      
      setNewPersonData({
        first_name: "", last_name: "", email: "", phone_number: "", emergency_contact_name: "",
        emergency_contact_phone: "", health_concerns: "", person_type: "Youth", date_of_birth: "",
        member_id: "", permission_slip: false, gender: "", address: "", city: "", zip_code: "",
      });
      setShowAddPerson(false);
      setSelectedFile(null);
      await loadPeople();
      await loadAttendance(); 
    } catch (error) {
      console.error("Error creating and checking in person:", error);
      if (error.response?.status === 409) {
        setAddPersonError(error.response.data?.message || "This person already exists.");
      } else {
        setAddPersonError("Failed to save. Please try again.");
      }
  }
}

  async function handleDeleteAttendance() {
    if (!attendanceDeleteTarget) return;
    
    try {
      await deleteAttendance(attendanceDeleteTarget.attendance_id);
      
      await loadAttendance(); 
      
      setSnackbar({ open: true, message: "Check-in removed.", severity: "success" });
    } catch (error) {
      console.error("Delete Error:", error); 
      setSnackbar({ open: true, message: "Failed to remove check-in.", severity: "error" });
    } finally {
      setAttendanceDeleteTarget(null);
    }
  }

  async function handleQuickCreate(e) {
    e.preventDefault();
    if (!quickEventData.event_name) {
      alert("Please enter an event name.");
      return;
    }
    try {
      const eventPayload = { ...quickEventData };

      const checkIsCompleted = (eventDateStr, endTimeStr) => {
        const now = new Date();
        let timeToUse = endTimeStr ? endTimeStr : "23:59:59";
        if (timeToUse.split(":").length === 2) {
          timeToUse += ":00"; 
        }
        const eventEndDateTime = new Date(`${eventDateStr}T${timeToUse}`);
        return now > eventEndDateTime;
      };

      eventPayload.event_status = checkIsCompleted(eventPayload.event_date, eventPayload.end_time) 
          ? "Completed" 
          : "Scheduled";

      if (eventPayload.end_time === "") {
        eventPayload.end_time = null;
      }

      const newlyCreatedEvent = await createEvent(eventPayload);
      await loadEvents(); 
      
      setEventFilter("All"); 
      setAudienceFilter("Any");
      
      const newEventId = newlyCreatedEvent?.event_id || newlyCreatedEvent?.data?.event_id || newlyCreatedEvent?.rows?.[0]?.event_id;
      if (newEventId) {
          setSelectedEvent(newEventId); 
      }
      
      setQuickEventData({
        ...quickEventData, event_name: "", location_place: "TBD", end_time: "", target_audience: ["All"], service_type: []
      });
      setShowQuickCreate(false);
      
    } catch (err) {
      console.error("Save Error:", err);
      if (err.response && err.response.status === 409) {
        setSnackbar({ open: true, message: "This event already exists on this date!", severity: "warning" });
      } else {
        setSnackbar({ open: true, message: "Failed to create event. Check console.", severity: "error" });
      }
    }
  }

  const filteredEvents = Array.isArray(events)
? events
    .filter((e) => !todayOnly || e.event_date.split("T")[0] === getLocalDateString())
    .sort((a, b) => {
      // Scheduled: soonest upcoming first (ascending). All/Completed: most recent first (descending).
      const direction = eventFilter === "Scheduled" ? 1 : -1;
      const dateCompare = a.event_date.localeCompare(b.event_date) * direction;
      if (dateCompare !== 0) return dateCompare;
      // If same date, sort by start_time too for a fully predictable order
      return (a.start_time || "").localeCompare(b.start_time || "") * direction;
    })
: [];

  const selectedEventDetails = useMemo(
    () => filteredEvents.find((e) => e.event_id === selectedEvent) 
      || events.find((e) => e.event_id === selectedEvent) 
      || persistedEventData,
    [filteredEvents, events, selectedEvent, persistedEventData]
  );

    async function loadEvents() {
      setIsLoadingEvents(true);
      try {
        // Pass an empty string "" instead of eventSearch
        const data = await getEvents(1, 3000, "", eventFilter, audienceFilter);
        const fetchedEvents = data.data || data.events || data;
        setEvents(Array.isArray(fetchedEvents) ? fetchedEvents : []); 
      } catch (error) {
        console.error("Failed to load events", error);
        setEvents([]);
      } finally {
        setIsLoadingEvents(false);
      }
    }

  async function loadPeople() {
  try {
    const data = await getPeople();
    const fetchedPeople = data.data || data.people || data;
    setPeople(Array.isArray(fetchedPeople) ? fetchedPeople : []);
  } catch (error) {
    console.error("Failed to load people", error);
    setPeople([]);
  }
}

  async function loadAttendance() {
    if (!selectedEvent) {
      setAttendance([]);
      return;
    }
    setIsLoadingAttendance(true);
    try {
      const data = await getAttendanceByEvent(selectedEvent);
      setAttendance(data);
    } catch (error) {
      console.error("Failed to load attendance", error);
      setAttendance([]);
    } finally {
      setIsLoadingAttendance(false);
    }
  }

    useEffect(() => { loadAttendance(); }, [selectedEvent]);
    useEffect(() => { loadPeople(); }, []);

    useEffect(() => {
      const timer = setTimeout(() => {
        loadEvents();
      }, 300);
      return () => clearTimeout(timer);
    }, [eventFilter, audienceFilter]);
  useEffect(() => {
    if (location.state?.preselectedEventId) {
      // Silently wipe the router history clean in the background
      window.history.replaceState({}, '');
    }
  }, [location.state]);

  // Force the page to scroll to the top when it first loads
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // Trigger background sync on mount and whenever the internet reconnects
  useEffect(() => {
    async function triggerSync() {
      if (navigator.onLine) {
        await syncOfflineScans();
        await loadAttendance();
      }
    }

    triggerSync();

    // Listen for network reconnection (Airplane mode toggled OFF)
    const handleOnline = async () => {
      console.log("🌐 Internet restored: Syncing offline scans & resetting scanner...");
      await triggerSync();
      
      setSnackbar({
        open: true,
        message: "🌐 Reconnected! Synced offline scans.",
        severity: "success"
      });

      if (scannerStarted) {
        setScannerStarted(false);
        setTimeout(() => {
          setScannerStarted(true);
        }, 300); // 300ms pause lets the camera stream release and cleanly re-open
      }
    };

    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [scannerStarted, selectedEvent]);

  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [isLoadingAttendance, setIsLoadingAttendance] = useState(false);

  // Debounced server-side search so we search the WHOLE database,
  // not just whatever page of `people` happens to be loaded locally.
  useEffect(() => {
    const query = personSearch.trim();

    if (!query) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchPeople(query);
        setSearchResults(Array.isArray(results) ? results.slice(0, 8) : []);
      } catch (error) {
        console.error("Person search failed:", error);
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 300); // wait 300ms after typing stops before hitting the API

    return () => clearTimeout(timer);
  }, [personSearch]);

  async function handleManualCheckIn(person) {
    if (!selectedEvent) {
      alert("Please select an event first.");
      return;
    }
    setManualCheckInId(person.person_id);

    // 1. OPTIMISTIC UI: Create a temporary record instantly
    const tempId = `temp-${Date.now()}`;
    const optimisticRecord = {
      attendance_id: tempId,
      first_name: person.first_name,
      last_name: person.last_name,
      person_type: person.person_type,
      date_of_birth: person.date_of_birth,
      permission_slip: person.permission_slip,
      qr_token: person.qr_token,
      person_id: person.person_id,
      check_in_time: new Date().toISOString(),
      additional_services: []
    };

    // 2. Instantly update UI and clear the search bar so they can keep typing!
    setAttendance(prev => [optimisticRecord, ...prev]);
    setPersonSearch("");
    setScanMessage("✅ Checked in successfully");
    setScanError(false);
    setScannedPerson(person);
    
    setTimeout(() => { setScanMessage(""); }, 3000);
    setTimeout(() => { setScannedPerson(null); }, 3000);

    try {
      // 3. Fire real request in background
      await createAttendance(person.qr_token, selectedEvent);
      // 4. Quietly refresh to replace tempId with real database ID
      loadAttendance();
    } catch (error) {
      // 5. THE ROLLBACK: If it failed, silently remove the fake record and show error
      setAttendance(prev => prev.filter(record => record.attendance_id !== tempId));
      if (error.response?.status === 409) {
        setScanMessage("Already checked in.");
      } else {
        setScanMessage("Failed to check in.");
      }
      setScanError(true);
      setScannedPerson(null); // Hide the success popup
    } finally {
      setManualCheckInId(null);
    }
  }

  function handleOpenServices(record) {
    setEditingRecord(record);
    setSelectedServices(record.additional_services || []);
  }

  async function handleSaveServices() {
    if (!editingRecord) return;
    try {
      await updateAttendance(editingRecord.attendance_id, selectedServices);
      setEditingRecord(null);
      setSelectedServices([]);
      await loadAttendance(); 
    } catch (error) {
      console.error("Failed to update services", error);
      alert("Failed to update services. Check console.");
    }
  }

 const handleScan = async (detectedCodes) => {
    if (processingRef.current || !detectedCodes || detectedCodes.length === 0) return;
    
    const decodedText = detectedCodes[0].rawValue;
    if (!decodedText) return;
    
    processingRef.current = true;
    setScanLock(true);
    setScanError(false);  
    setScanMessage("");  

    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);

    // OPTIMISTIC UI: Try to find them in our local memory instantly
    const localPerson = people.find(p => p.qr_token === decodedText);
    const tempId = `temp-${Date.now()}`;

    if (localPerson) {
       const optimisticRecord = {
         ...localPerson,
         attendance_id: tempId,
         check_in_time: new Date().toISOString(),
         additional_services: []
       };
       // Instantly drop them in the list and pop up their badge!
       setAttendance(prev => [optimisticRecord, ...prev]);
       setScannedPerson(localPerson);
       setScanMessage("✅ Checked in successfully");
    }

    if (!navigator.onLine) {
      try {
        await addScanToQueue(decodedText, selectedEvent);
        if (!localPerson) setScanMessage("📶 Offline: Scan saved to phone");
      } catch (queueError) {
        if (localPerson) setAttendance(prev => prev.filter(r => r.attendance_id !== tempId)); // Rollback
        setScanMessage("❌ Failed to save scan offline");
        setScanError(true);
      } finally {
        setTimeout(() => { setScannedPerson(null); setScanMessage(""); }, 3000);
        setTimeout(() => { processingRef.current = false; setScanLock(false); }, 2000);
      }
      return;
    }

    // Online Mode
    try {
      await api.post('/attendance/scan', { qr_token: decodedText, event_id: selectedEvent });
      
      // If they were a brand new person synced from elsewhere and not in our local memory yet
      if (!localPerson) {
        const person = await getPersonByQR(decodedText);
        setScannedPerson(person);
        setScanMessage("✅ Checked in successfully");
      }
      
      setScanError(false);
      loadAttendance(); // Refresh to get real DB IDs
    } catch (error) {
      if (localPerson) setAttendance(prev => prev.filter(r => r.attendance_id !== tempId)); // Rollback
      
      if (error.response?.status === 409) {
        setScanMessage("⚠️ Already checked in");
      } else {
        setScanMessage("❌ Unable to check in");
      }
      setScanError(true);
      setScannedPerson(null);
    } finally {
      setTimeout(() => { setScannedPerson(null); setScanMessage(""); }, 3000);
      setTimeout(() => { processingRef.current = false; setScanLock(false); }, 2000); 
    }
  };

  const handleError = (error) => {
    console.error("Camera Error:", error);
    
    setTimeout(() => {
      setScannerStarted(false); 
      setScanError(true);
      setScanMessage(error?.message || "Camera access denied. Check browser permissions.");
    }, 100);
  };

  return (
    <Box sx={{ background: palette.paper, minHeight: "100vh", p: { xs: 2, md: 4 } }}>
      <Box sx={{ maxWidth: 900, mx: "auto" }}>
        
        <Card sx={{ mb: 3, borderRadius: 3, bgcolor: palette.ink, color: "#fff", boxShadow: "none", position: "relative", overflow: "hidden" }}>
          <Box sx={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", bgcolor: palette.brass }} />
          <CardContent sx={{ py: 4, px: 4 }}>
            <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: palette.brass }}>
              KCSKCData
            </Typography>
            <Typography sx={{ fontFamily: fontDisplay, fontSize: { xs: 26, md: 32 }, fontWeight: 700, mt: 1 }}>
              Attendance
            </Typography>
          </CardContent>
        </Card>


        {selectedEventDetails && (
          <Box
            sx={{
              position: "sticky",
              top: 0,
              zIndex: 20,
              mb: 2.5,
              borderRadius: 2,
              bgcolor: palette.ink,
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            }}
          >
            <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1.5} sx={{ py: 1.5, px: 2.5, flexWrap: "wrap" }}>
              <Stack direction="row" alignItems="center" spacing={1.5} sx={{ minWidth: 0 }}>
                <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: palette.brass, flexShrink: 0 }} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontFamily: fontBody, fontSize: 11, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: palette.brass }}>
                    Checking In To
                  </Typography>
                  <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
                    <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 17, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {selectedEventDetails.event_name}
                    </Typography>
                    <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
                      {formatLocalDisplayDate(selectedEventDetails.event_date)}
                    </Typography>
                    {toAudienceArray(selectedEventDetails.target_audience).map((aud) => (
                      <Chip
                        key={aud}
                        label={aud}
                        size="small"
                        sx={{ bgcolor: audienceColor(aud) + "33", color: "#fff", fontFamily: fontBody, fontWeight: 600, fontSize: 11, height: 20 }}
                      />
                    ))}
                  </Stack>
                </Box>
              </Stack>
              <Button
                size="small"
                onClick={() => {
                  setSelectedEvent("");
                  setTimeout(() => eventSearchRef.current?.focus(), 0);
                }}
                sx={{ color: palette.brass, textTransform: "none", fontFamily: fontBody, fontWeight: 600, flexShrink: 0 }}
              >
                Change Event
              </Button>
            </Stack>
          </Box>
        )}
        {pendingQueueCount > 0 && (
            <Card variant="outlined" sx={{ mb: 2.5, borderRadius: 3, bgcolor: "#FFF4E5", borderColor: "#FFB74D", boxShadow: "none" }}>
                <CardContent sx={{ py: 2, px: 3, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <Stack direction="row" alignItems="center" spacing={1.5}>
                    <Typography sx={{ fontSize: 20 }}>📶</Typography>
                    <Box>
                    <Typography sx={{ fontFamily: fontBody, fontWeight: 700, fontSize: 14, color: "#E65100" }}>
                        {pendingQueueCount} offline scan{pendingQueueCount === 1 ? "" : "s"} waiting to sync
                    </Typography>
                    <Typography sx={{ fontFamily: fontBody, fontSize: 12, color: "#EF6C00" }}>
                        {navigator.onLine ? "Syncing automatically..." : "Connect to internet to upload to database."}
                    </Typography>
                    </Box>
                </Stack>
                <Button 
                    size="small" 
                    variant="contained" 
                    onClick={async () => {
                    await syncOfflineScans();
                    const count = await getQueueCount();
                    setPendingQueueCount(count);
                    await loadAttendance();
                    }}
                    sx={{ bgcolor: "#E65100", textTransform: "none", fontFamily: fontBody, fontSize: 12, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#EF6C00", boxShadow: "none" } }}
                >
                    Sync Now
                </Button>
                </CardContent>
            </Card>
            )}

        <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
            {["All", "Scheduled", "Completed"].map((filter) => (
                <Chip key={filter} label={filter} clickable color={eventFilter === filter ? "primary" : "default"} onClick={() => { setEventFilter(filter); setSelectedEvent(""); }} sx={{ fontFamily: fontBody, fontWeight: 600 }} />
            ))}
            <Chip
              label="Today"
              clickable
              onClick={() => { setTodayOnly((prev) => !prev); setSelectedEvent(""); }}
              sx={{
                fontFamily: fontBody,
                fontWeight: 600,
                bgcolor: todayOnly ? palette.brass : "transparent",
                color: todayOnly ? "#fff" : palette.inkSoft,
                border: "1px solid",
                borderColor: todayOnly ? palette.brass : palette.rule,
                "&:hover": { bgcolor: todayOnly ? palette.brass : palette.brassSoft, borderColor: palette.brass }
              }}
            />
        </Stack>

        <Stack direction="row" useFlexGap spacing={1} sx={{ mb: 2.5, pb: 0.5, flexWrap: "wrap"}}>
          {["Any", "All", "Youth", "Elders", "Staff", "Volunteers"].map((group) => {
            const isSelected = audienceFilter === group;
            const groupColor = group === "Any" ? palette.ink : audienceColor(group);
            return (
              <Chip key={group} label={group === "Any" ? "Show Everything" : group} onClick={() => { setAudienceFilter(group); setSelectedEvent(""); }}
                sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 13, cursor: "pointer", transition: "all 0.2s", bgcolor: isSelected ? groupColor : "transparent", color: isSelected ? "#fff" : palette.inkSoft, border: "1px solid", borderColor: isSelected ? groupColor : palette.rule, "&:hover": { bgcolor: isSelected ? groupColor : groupColor + "1A", color: isSelected ? "#fff" : groupColor, borderColor: groupColor } }}
              />
            );
          })}
        </Stack>

        <Button variant="outlined" onClick={() => setShowQuickCreate(true)} sx={{ borderRadius: 1.5, borderColor: palette.rule, color: palette.ink, textTransform: "none", fontWeight: 600, height: 40 }}>
            + Quick Create Event
        </Button>

        <Card variant="outlined" sx={{ mb: 2.5, borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
          <CardContent sx={{ p: 3 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Select Event</Typography>
            <Autocomplete
              disablePortal
              fullWidth
              loading={isLoadingEvents}
              options={filteredEvents}
              getOptionLabel={(option) => `${option.event_name} — ${formatLocalDisplayDate(option.event_date)}`}
              isOptionEqualToValue={(option, value) => option.event_id === value.event_id}
              value={
                filteredEvents.find(e => e.event_id === selectedEvent) 
                || events.find(e => e.event_id === selectedEvent) 
                || persistedEventData 
                || null
              }
              onChange={(event, newValue) => {
                setSelectedEvent(newValue ? newValue.event_id : "");
              }}
                renderOption={(props, option) => (
                <li {...props} key={option.event_id}>
                  <Stack direction="row" alignItems="center" spacing={1.5}>
                    <Box>{option.event_name} — <Box component="span" sx={{ fontFamily: fontMono, ml: 0.5 }}>{formatLocalDisplayDate(option.event_date)}</Box></Box>
                    {toAudienceArray(option.target_audience).map((aud) => (
                      <Chip key={aud} label={aud} size="small" sx={{ bgcolor: audienceColor(aud) + "1A", color: audienceColor(aud), fontFamily: fontBody, fontWeight: 600, fontSize: 11, height: 20 }} />
                    ))}
                  </Stack>
                </li>
              )}
              renderInput={(params) => (
                <TextField 
                  {...params} 
                  inputRef={eventSearchRef}
                  label="Event"
                  placeholder="Type to search events..." 
                  sx={textFieldSx} 
                />
              )}
            />
          </CardContent>
        </Card>

        <Card variant="outlined" sx={{ mb: 2.5, borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
          <CardContent sx={{ p: 3 }}>
            <Stack direction="row" alignItems="flex-start" justifyContent="space-between">
              <Box>
                <Typography sx={sectionLabelSx}>Checked In</Typography>
                <Typography sx={{ fontFamily: fontMono, fontSize: 36, fontWeight: 600, color: palette.ink, mt: 0.5 }}>{String(attendance.length).padStart(2, "0")}</Typography>
              </Box>
              <Avatar variant="rounded" sx={{ bgcolor: palette.brass + "1A", color: palette.brass, width: 44, height: 44, borderRadius: 1.5 }}><GroupsIcon /></Avatar>
            </Stack>
          </CardContent>
        </Card>

        <Card variant="outlined" sx={{ mb: 2.5, borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
          <CardContent sx={{ p: 3 }}>
            <Typography sx={{ ...sectionLabelSx, mb: 2 }}>Manual Check-In</Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField 
                fullWidth 
                placeholder="Search by name or member ID…" 
                value={personSearch} 
                onChange={(e) => setPersonSearch(e.target.value)} 
                sx={textFieldSx} 
                InputProps={{ 
                  startAdornment: ( <InputAdornment position="start"><SearchIcon sx={{ color: palette.inkSoft, fontSize: 20 }} /></InputAdornment> ),
                  endAdornment: personSearch ? (
                    <InputAdornment position="end">
                      <IconButton size="small" onClick={() => { setPersonSearch(""); eventSearchRef.current?.focus(); }}>
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ) : null
                }} 
              />
              <Button variant="outlined" onClick={() => setShowAddPerson(true)} sx={{ textTransform: "none", fontFamily: fontBody, fontWeight: 600, borderRadius: 1.5, borderColor: palette.rule, color: palette.ink, height: 56, minWidth: { sm: 140 } }}>+ New Person</Button>
            </Stack>
            
              {personSearch.trim() !== "" && (
              <Stack sx={{ mt: 1.5 }} spacing={0.5}>
                {!isSearching && searchResults.length > 0 && (
                  <Typography sx={{ fontFamily: fontBody, fontSize: 12, color: palette.inkSoft, fontStyle: "italic", px: 1.5 }}>
                    Tip: click a name to edit that person's info.
                  </Typography>
                )}
                {isSearching ? (
                  <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, py: 1 }}>Searching…</Typography>
                ) : searchResults.length === 0 ? (
                  <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft, py: 1 }}>No matches found.</Typography>
                ) : (
                  searchResults.map((person) => {
                    // Check if this person is already in the live attendance list
                    // Check if this person is already in the live attendance list
                    const isAlreadyCheckedIn = attendance.some(
                      (record) => 
                        (record.qr_token && record.qr_token === person.qr_token) || 
                        (record.person_id && record.person_id === person.person_id) || 
                        (record.first_name === person.first_name && record.last_name === person.last_name)
                    );

                    return (
                      <Stack key={person.person_id} direction="row" alignItems="center" justifyContent="space-between" sx={{ py: 1, px: 1.5, borderRadius: 1.5, "&:hover": { bgcolor: palette.brassSoft } }}>
                        <Stack direction="row" alignItems="center" spacing={1.5}>
                          <Typography onClick={() => setEditPersonId(person.person_id)} title="Edit this person's info" sx={{ fontFamily: fontBody, fontWeight: 600, fontSize: 14, color: palette.ink, ...clickableNameSx }}>{person.first_name} {person.last_name}</Typography>
                          <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft }}>ID {person.member_id}</Typography>
                          {person.person_type && (
                            <Chip label={person.person_type} size="small" sx={{ bgcolor: personTypeColor(person.person_type) + "1A", color: personTypeColor(person.person_type), fontFamily: fontBody, fontWeight: 600, fontSize: 11, height: 20 }} />
                          )}
                        </Stack>
                        
                        {/* Conditionally render the badge or the button */}
                        {isAlreadyCheckedIn ? (
                          <Chip 
                            icon={<CheckCircleIcon sx={{ fontSize: "16px !important" }} />} 
                            label="Checked In" 
                            size="small" 
                            sx={{ bgcolor: palette.sage + "1A", color: palette.sage, fontFamily: fontBody, fontWeight: 600, fontSize: 12, height: 28, px: 0.5 }} 
                          />
                        ) : (
                          <Button size="small" variant="contained" disabled={manualCheckInId === person.person_id} onClick={() => handleManualCheckIn(person)} sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, fontSize: 13, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
                            {manualCheckInId === person.person_id ? "Checking in…" : "Check In"}
                          </Button>
                        )}
                      </Stack>
                    );
                  })
                )}
              </Stack>
            )}
          </CardContent>
        </Card>

        {/*Scanner UI*/}
          {!scannerStarted && (
            <Fab 
              variant="extended"
              color="primary"
              onClick={() => { 
                if (!selectedEvent) { alert("Please select an event first."); return; } 
                document.activeElement?.blur();
                setScannerStarted(true); 
              }}
              sx={{ 
                position: 'fixed', 
                bottom: { xs: 32, md: 48 }, 
                right: { xs: 24, md: 48 }, 
                zIndex: 1000,
                bgcolor: palette.ink, 
                color: '#fff',
                fontFamily: fontBody, 
                fontWeight: 600,
                boxShadow: "0px 8px 16px rgba(0,0,0,0.25)",
                "&:hover": { bgcolor: palette.brass }
              }}
            >
              <QrCodeScannerIcon sx={{ mr: 1 }} />
              Start Scanner
            </Fab>
          )}

            {/* Fullscreen Scanner Overlay */}
            <Dialog 
              fullScreen 
              open={scannerStarted} 
              onClose={() => { setScannerStarted(false); }}
              PaperProps={{ sx: { bgcolor: "#000" } }} // Forces a black background
            >
              <Box sx={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}>
                
                {/* Top Bar with Close Button */}
                {/* Top Bar with Close Button (Now with Safe Area Protection) */}
                <Box sx={{ 
                  position: "absolute", 
                  top: 0, left: 0, right: 0, 
                  px: 2, pb: 2, pt: "calc(env(safe-area-inset-top) + 16px)", 
                  display: "flex", justifyContent: "flex-end", zIndex: 20 
                }}>
                  <IconButton 
                    onClick={() => { setScannerStarted(false); }} 
                    sx={{ bgcolor: "rgba(255,255,255,0.2)", color: "#fff", "&:hover": { bgcolor: "rgba(255,255,255,0.4)" } }}
                  >
                    <CloseIcon />
                  </IconButton>
                </Box>

                {/* Loading Spinner */}
                <Box sx={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 0 }}>
                  <CircularProgress sx={{ color: palette.brass }} />
                </Box>

                {/* The Camera Feed */}
                <Box sx={{ position: "relative", zIndex: 1, height: "100%", display: "flex", alignItems: "center" }}>
                  <Scanner
                      components={{ audio: false, finder: false, torch: true }}
                      onScan={(detectedCodes) => {
                        if (detectedCodes && detectedCodes.length > 0) {
                            handleScan(detectedCodes);
                        }
                      }}
                      onError={(error) => {
                        console.error(error);
                        setScanMessage("Camera Error: " + (error?.message || "Scanner unavailable"));
                        setScanError(true);
                      }}
                      formats={["qr_code"]}
                      constraints={{ facingMode: "environment" }}
                  />
                </Box>

                {/* Custom Target Overlay (Corners, Laser, Success/Error) */}
                <Box sx={{
                  position: "absolute", inset: 0,
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                  boxShadow: "inset 0 0 0 5000px rgba(0,0,0,0.6)", // Darkens the areas outside the target box
                  zIndex: 10,
                  pointerEvents: "none" // Allows taps to pass through to the camera (like tapping to focus)
                }}>

                  {/* The Target Box */}
                  <Box sx={{
                    width: { xs: 220, sm: 280 }, 
                    height: { xs: 220, sm: 280 },
                    position: "relative",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    
                    {/* The 4 Corner Brackets */}
                    {['top-left', 'top-right', 'bottom-left', 'bottom-right'].map((corner) => (
                      <Box key={corner} sx={{
                        position: "absolute",
                        top: corner.includes('top') ? 0 : 'auto', bottom: corner.includes('bottom') ? 0 : 'auto',
                        left: corner.includes('left') ? 0 : 'auto', right: corner.includes('right') ? 0 : 'auto',
                        width: 40, height: 40,
                        borderTop: corner.includes('top') ? "4px solid" : "none",
                        borderBottom: corner.includes('bottom') ? "4px solid" : "none",
                        borderLeft: corner.includes('left') ? "4px solid" : "none",
                        borderRight: corner.includes('right') ? "4px solid" : "none",
                        borderColor: scanLock ? (scanError ? "#E57373" : palette.sage) : palette.brass,
                        borderTopLeftRadius: corner === 'top-left' ? 16 : 0,
                        borderTopRightRadius: corner === 'top-right' ? 16 : 0,
                        borderBottomLeftRadius: corner === 'bottom-left' ? 16 : 0,
                        borderBottomRightRadius: corner === 'bottom-right' ? 16 : 0,
                        transition: "border-color 0.3s ease",
                      }} />
                    ))}

                    {/* The sweeping laser line */}
                    {!scanLock && (
                      <Box sx={{
                        position: "absolute", left: 10, right: 10, height: "2px",
                        bgcolor: palette.brass, boxShadow: `0 0 10px ${palette.brass}, 0 0 20px ${palette.brass}`,
                        animation: "scanLine 2.5s infinite linear", borderRadius: 2
                      }} />
                    )}

                    {/* Shutter Flash overlay */}
                    {scanLock && !scanError && (
                      <Box sx={{ position: "fixed", inset: 0, pointerEvents: "none", animation: "shutterFlash 0.4s ease-out forwards", zIndex: 999 }} />
                    )}

                    {/* Success / Error Icons */}
                    {scanLock && !scanError && (
                      <Box sx={{ bgcolor: "rgba(92, 124, 92, 0.9)", borderRadius: "50%", p: 2, animation: "popIn 0.3s ease-out", zIndex: 2 }}>
                        <CheckCircleIcon sx={{ fontSize: 80, color: palette.paper }} />
                      </Box>
                    )}
                    {scanLock && scanError && (
                      <Box sx={{ bgcolor: "rgba(229, 115, 115, 0.9)", borderRadius: "50%", p: 2, animation: "popIn 0.3s ease-out", zIndex: 2 }}>
                        <WarningAmberIcon sx={{ fontSize: 80, color: palette.paper }} />
                      </Box>
                    )}
                  </Box>

                  {/* Feedback Message */}
                  {scanLock && scanMessage && (
                    <Typography sx={{ mt: 3, px: 2.5, py: 1, borderRadius: 2, bgcolor: scanError ? "rgba(229,115,115,0.95)" : "rgba(92,124,92,0.95)", color: "#fff", fontFamily: fontBody, fontWeight: 600, fontSize: 15, textAlign: "center", maxWidth: 280 }}>
                      {scanMessage}
                    </Typography>
                  )}
                  
                  {/* Instructional Text */}
                  {!scanLock && (
                    <Typography sx={{ fontFamily: fontBody, color: "rgba(255,255,255,0.7)", mt: 4, fontSize: 14, fontWeight: 500, letterSpacing: "0.05em" }}>
                      Align QR code within frame
                    </Typography>
                  )}
                </Box>
                <style>{`
                  @keyframes popIn { 0% { transform: scale(0.5); opacity: 0; } 70% { transform: scale(1.1); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
                  @keyframes scanLine { 0% { top: 0%; opacity: 0; } 10% { opacity: 1; } 90% { opacity: 1; } 100% { top: 100%; opacity: 0; } }
                  @keyframes shutterFlash { 0% { background-color: rgba(255,255,255,0.9); } 100% { background-color: rgba(255,255,255,0); } }
                `}</style>
              </Box>
            </Dialog>

            {scanMessage && !scannerStarted && (
              <Box sx={{ mt: 2, p: 2, borderRadius: 2, bgcolor: scanError ? "#FDECEC" : "#EDF7ED", border: `1px solid ${scanError ? "#E57373" : "#81C784"}` }}>
                <Typography sx={{ fontFamily: fontBody, fontWeight: 600, color: scanError ? "#C62828" : palette.sage }}>{scanMessage}</Typography>
              </Box>
            )}
        {scannedPerson && (
          <Card variant="outlined" sx={{ mb: 2.5, borderRadius: 3, borderColor: palette.sage, boxShadow: "none" }}>
            <CardContent sx={{ p: 3 }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between">
                <Typography sx={{ ...sectionLabelSx, color: palette.sage }}>✓ Checked In</Typography>
                <Typography sx={{ fontFamily: fontMono, fontSize: 13, color: palette.inkSoft }}>{new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Typography>
              </Stack>
              <Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 24, color: palette.ink, mt: 1.5 }}>{scannedPerson.first_name} {scannedPerson.last_name}</Typography>
              <Typography sx={{ fontFamily: fontBody, fontSize: 14, color: palette.inkSoft }}>{scannedPerson.person_type}</Typography>
            </CardContent>
          </Card>
        )}

        <Card variant="outlined" sx={{ borderRadius: 3, borderColor: palette.rule, boxShadow: "none" }}>
        <CardContent sx={{ p: 3 }}>
          <Typography sx={{ ...sectionLabelSx, mb: attendance.length > 0 ? 0.5 : 2 }}>Live Attendance</Typography>
          {attendance.length > 0 && (
            <Typography sx={{ fontFamily: fontBody, fontSize: 12, color: palette.inkSoft, fontStyle: "italic", mb: 1.5 }}>
              Tip: click a person's name to edit their info.
            </Typography>
          )}

          {isLoadingAttendance ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
              <CircularProgress sx={{ color: palette.brass }} size={28} />
            </Box>
          ) : attendance.length === 0 ? (
            <Typography sx={{ fontFamily: fontBody, color: palette.inkSoft, fontSize: 14 }}>No one checked in yet.</Typography>
          ) : (
              <Stack divider={<Divider sx={{ borderColor: palette.rule }} />} sx={{ mt: 1 }}>
                {attendance.map((record) => (
                  <Stack key={record.attendance_id} direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ py: 1.5 }}>
                    
                    {/* Left Side: Name, Badges & Tags */}
                    <Box sx={{ flex: 1, pr: 2 }}>
                      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.5, flexWrap: "wrap", rowGap: 0.5 }}>
                        <Typography
                          onClick={() => record.person_id != null && setEditPersonId(record.person_id)}
                          title={record.person_id != null ? "Edit this person's info" : undefined}
                          sx={{ fontFamily: fontBody, fontSize: 15, fontWeight: 600, color: palette.ink, ...(record.person_id != null ? clickableNameSx : {}) }}
                        >
                          {record.first_name} {record.last_name}
                        </Typography>
                        {record.person_type && (
                          <Chip label={record.person_type} size="small" sx={{ bgcolor: personTypeColor(record.person_type) + "1A", color: personTypeColor(record.person_type), fontFamily: fontBody, fontWeight: 600, fontSize: 11, height: 20 }} />
                        )}
                        <PermissionSlipStatus dateOfBirth={record.date_of_birth} permissionSlip={record.permission_slip} />
                      </Stack>
                      
                      <Stack direction="row" alignItems="center" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
                        {(record.additional_services || []).map(svc => (
                          <Chip key={svc} label={svc} size="small" sx={{ mb: 0.5, bgcolor: palette.brassSoft, color: palette.brass, fontSize: 10, fontWeight: 600 }} />
                        ))}
                        <IconButton size="small" onClick={() => handleOpenServices(record)} sx={{ color: palette.inkSoft, p: 0.25, '&:hover': { color: palette.brass, bgcolor: palette.brassSoft } }}>
                          {(record.additional_services && record.additional_services.length > 0) ? <EditIcon fontSize="small" /> : <AddCircleOutlinedIcon fontSize="small" />}
                        </IconButton>
                      </Stack>
                    </Box>

                    {/* Right Side: Time & Delete Button */}
                    <Stack alignItems="flex-end" justifyContent="space-between" sx={{ minWidth: 65, height: "100%" }}>
                      <Typography sx={{ fontFamily: fontMono, fontSize: 12, color: palette.inkSoft }}>
                        {new Date(record.check_in_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </Typography>
                      <IconButton onClick={() => setAttendanceDeleteTarget(record)} sx={{ color: palette.inkSoft, mt: 0.5, p: 0.5, "&:hover": { color: "#B3423A", bgcolor: "#F5E3E1" } }}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                    
                  </Stack>
                ))}
              </Stack>
            )}
          </CardContent>
        </Card>
        
        <Dialog open={Boolean(editingRecord)} onClose={() => setEditingRecord(null)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogContent sx={{ p: 4 }}>
            <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, textTransform: "uppercase", color: palette.inkSoft, mb: 1 }}>
              Individual Services
            </Typography>
            <Typography sx={{ fontFamily: fontDisplay, fontSize: 22, fontWeight: 700, color: palette.ink, mb: 3 }}>
              {editingRecord?.first_name} {editingRecord?.last_name}
            </Typography>

            <FormControl fullWidth sx={textFieldSx}>
              <InputLabel>Add Services</InputLabel>
              <Select
                multiple
                value={selectedServices}
                onChange={(e) => {
                  const { value } = e.target;
                  setSelectedServices(typeof value === 'string' ? value.split(',') : value);
                }}
                input={<OutlinedInput label="Add Services" />}
                renderValue={(selected) => (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                    {selected.map((value) => (
                      <Chip key={value} label={value} size="small" sx={{ bgcolor: palette.brassSoft, color: palette.brass, fontWeight: 600 }} />
                    ))}
                  </Box>
                )}
              >
                {SENIOR_SERVICES_LIST.map((service) => (
                  <MenuItem key={service} value={service}>
                    <Checkbox checked={selectedServices.indexOf(service) > -1} sx={{ color: palette.brass, '&.Mui-checked': { color: palette.brass } }} />
                    <ListItemText primary={service} primaryTypographyProps={{ fontFamily: fontBody }} />
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 4 }}>
              <Button onClick={() => setEditingRecord(null)} sx={{ color: palette.inkSoft, textTransform: "none", fontWeight: 600 }}>Cancel</Button>
              <Button variant="contained" onClick={handleSaveServices} sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>
                Save Tags
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>
     </Box>

      <Dialog open={showQuickCreate} onClose={() => setShowQuickCreate(false)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogContent sx={{ p: 4 }}>
          <Typography sx={{ fontFamily: fontBody, fontSize: 12, fontWeight: 600, textTransform: "uppercase", color: palette.inkSoft, mb: 3 }}>Quick Create Event</Typography>
          <Box component="form" onSubmit={handleQuickCreate}>
            <Stack spacing={3}>
            <Autocomplete
                freeSolo
                fullWidth
                options={frequentEventNames}
                value={quickEventData.event_name}
                onInputChange={(e, newValue) => setQuickEventData({ ...quickEventData, event_name: newValue })}
                renderInput={(params) => (
                  <TextField {...params} label="Event Name" placeholder="e.g., Last Minute Scrimmage" required />
                )}
              />
              <Autocomplete
                freeSolo
                fullWidth
                options={frequentEventLocations}
                value={quickEventData.location_place}
                onInputChange={(e, newValue) => setQuickEventData({ ...quickEventData, location_place: newValue })}
                renderInput={(params) => (
                  <TextField {...params} label="Location" placeholder="e.g., Field 1, Gym, TBD" required />
                )}
              />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Date *</Typography>
                  <TextField fullWidth type="date" value={quickEventData.event_date} onChange={(e) => setQuickEventData({ ...quickEventData, event_date: e.target.value })} sx={textFieldSx} required />
                </Box>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Start Time *</Typography>
                  <TextField 
                  fullWidth type="time" 
                  value={quickEventData.start_time} 
                  onChange={(e) => setQuickEventData({ ...quickEventData, start_time: e.target.value })} 
                  sx={textFieldSx} 
                  required 
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton 
                          edge="end" 
                          onClick={() => {
                            // This safely forces the mobile time wheel to pop up
                            if (startTimeRef.current && startTimeRef.current.showPicker) {
                              startTimeRef.current.showPicker();
                            }
                          }}
                        >
                          <AccessTimeIcon sx={{ color: palette.inkSoft }} />
                        </IconButton>
                      </InputAdornment>
                    )
                  }}
                  />
                </Box>
              </Stack>
              <Box>
                <Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>End Time</Typography>
                <TextField 
                fullWidth type="time" 
                value={quickEventData.end_time} 
                onChange={(e) => setQuickEventData({ ...quickEventData, end_time: e.target.value })} 
                sx={textFieldSx} 
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton 
                        edge="end" 
                        onClick={() => {
                          // This safely forces the mobile time wheel to pop up
                          if (startTimeRef.current && startTimeRef.current.showPicker) {
                            startTimeRef.current.showPicker();
                          }
                        }}
                      >
                        <AccessTimeIcon sx={{ color: palette.inkSoft }} />
                      </IconButton>
                    </InputAdornment>
                  )
                }}
                />
              </Box>
              <FormControl fullWidth sx={textFieldSx}>
                <InputLabel>Event Group</InputLabel>
                <Select
                  multiple
                  name="target_audience"
                  value={toAudienceArray(quickEventData.target_audience)}
                  onChange={(e) => {
                    const next = typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value;
                    setQuickEventData((prev) => ({ ...prev, target_audience: applyAudienceSelection(toAudienceArray(prev.target_audience), next) }));
                  }}
                  input={<OutlinedInput label="Event Group" />}
                  renderValue={(selected) => (
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                      {selected.map((v) => (
                        <Chip key={v} label={v} size="small" sx={{ bgcolor: audienceColor(v) + "1A", color: audienceColor(v), fontWeight: 600 }} />
                      ))}
                    </Box>
                  )}
                  sx={{ borderRadius: 1.5 }}
                >
                  {AUDIENCES.map((aud) => (
                    <MenuItem key={aud} value={aud}>
                      <Checkbox checked={toAudienceArray(quickEventData.target_audience).indexOf(aud) > -1} sx={{ color: palette.brass, '&.Mui-checked': { color: palette.brass } }} />
                      <ListItemText primary={aud} primaryTypographyProps={{ fontFamily: fontBody }} />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <FormControl fullWidth sx={textFieldSx}>
                <InputLabel>Service Types (Optional)</InputLabel>
                <Select
                  multiple
                  name="service_type"
                  value={quickEventData.service_type || []}
                  onChange={(e) => {
                    const { value } = e.target;
                    setQuickEventData({
                      ...quickEventData,
                      service_type: typeof value === 'string' ? value.split(',') : value
                    });
                  }}
                  input={<OutlinedInput label="Service Types (Optional)" />}
                  renderValue={(selected) => (
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                      {selected.map((value) => (
                        <Chip 
                          key={value} 
                          label={value} 
                          size="small" 
                          sx={{ bgcolor: palette.brassSoft, color: palette.brass, fontWeight: 600 }} 
                        />
                      ))}
                    </Box>
                  )}
                  sx={{ borderRadius: 1.5 }}
                >
                  {SENIOR_SERVICES_LIST.map((service) => (
                    <MenuItem key={service} value={service}>
                      <Checkbox 
                        checked={(quickEventData.service_type || []).indexOf(service) > -1} 
                        sx={{ color: palette.brass, '&.Mui-checked': { color: palette.brass } }} 
                      />
                      <ListItemText primary={service} primaryTypographyProps={{ fontFamily: fontBody }} />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 2 }}>
                <Button onClick={() => setShowQuickCreate(false)} sx={{ color: palette.inkSoft, textTransform: "none", fontWeight: 600 }}>Cancel</Button>
                <Button type="submit" variant="contained" sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>Create & Select</Button>
              </Stack>
            </Stack>
          </Box>
        </DialogContent>
      </Dialog>

      <EditPersonDialog
        personId={editPersonId}
        onClose={() => setEditPersonId(null)}
        onSaved={(updated) => {
          setEditPersonId(null);
          loadAttendance(); // refresh names / type chips / permission slip status
          loadPeople();     // keep the scanner's local copy up to date
          // Also update the name in any open search results
          if (updated?.person_id != null) {
            setSearchResults((prev) => prev.map((p) => (p.person_id === updated.person_id ? { ...p, ...updated } : p)));
          }
        }}
        setSnackbar={setSnackbar}
      />

      <Dialog
        open={Boolean(attendanceDeleteTarget)}
        onClose={() => setAttendanceDeleteTarget(null)} 
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogContent sx={{ p: 4 }}>
          <Typography sx={{ ...sectionLabelSx, mb: 1, color: "#B3423A" }}>Remove Check-in</Typography>
          <Typography sx={{ fontFamily: fontBody, fontSize: 15, color: palette.ink, mb: 3 }}>
            Are you sure you want to remove the check-in for <Box component="span" sx={{ fontWeight: 700 }}>{attendanceDeleteTarget?.first_name} {attendanceDeleteTarget?.last_name}</Box>? This cannot be undone.
          </Typography>
          <Stack direction="row" spacing={1.5} justifyContent="flex-end">
            <Button 
              onClick={() => setAttendanceDeleteTarget(null)} 
              sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}
            >
              Cancel
            </Button>
            <Button 
              variant="contained" 
              onClick={handleDeleteAttendance} 
              sx={{ borderRadius: 1.5, bgcolor: "#B3423A", textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: "#8F332C" } }}
            >
              Remove Check-in
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={showAddPerson} onClose={() => setShowAddPerson(false)} fullWidth maxWidth="md" PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogContent sx={{ p: { xs: 3, md: 4 } }}>
          <Typography sx={{ ...sectionLabelSx, mb: 3, fontSize: 14 }}>Add & Check-In New Person</Typography>
          {addPersonError && ( <Box sx={{ mb: 3, p: 2, borderRadius: 2, bgcolor: "#FDECEC", border: "1px solid #E57373" }}><Typography sx={{ fontFamily: fontBody, fontWeight: 600, color: "#C62828", fontSize: 14 }}>⚠️ {addPersonError}</Typography></Box> )}
          <Box component="form">
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth label="First Name" name="first_name" value={newPersonData.first_name} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth label="Last Name" name="last_name" value={newPersonData.last_name} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth type="email" label="Email" name="email" value={newPersonData.email} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth type="tel" label="Phone Number" name="phone_number" value={newPersonData.phone_number} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 6 }}><Typography sx={{ ...sectionLabelSx, fontSize: 11, mb: 0.5 }}>Date of Birth</Typography><TextField fullWidth type="date" name="date_of_birth" value={newPersonData.date_of_birth} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl fullWidth sx={textFieldSx}>
                  <InputLabel>Person Type</InputLabel>
                  <Select name="person_type" value={newPersonData.person_type} onChange={handleNewPersonChange} label="Person Type">
                    <MenuItem value="Volunteer">Volunteer</MenuItem><MenuItem value="Staff">Staff</MenuItem><MenuItem value="Youth">Youth</MenuItem><MenuItem value="Elder">Elder</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }} sx={{ display: "flex", alignItems: "center" }}>
                {newPersonData.person_type === "Youth" && (
                  <FormControlLabel control={<Switch name="permission_slip" checked={newPersonData.permission_slip} onChange={handleNewPersonChange} sx={{ "& .MuiSwitch-switchBase.Mui-checked": { color: palette.brass }, "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": { backgroundColor: palette.brass } }} />} label={<Typography sx={{ fontFamily: fontBody, fontWeight: 500, color: palette.ink }}>Permission Slip on File</Typography>} sx={{ ml: 1 }} />
                )}
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl fullWidth sx={textFieldSx}>
                  <InputLabel>Gender</InputLabel>
                  <Select name="gender" value={newPersonData.gender} onChange={handleNewPersonChange} label="Gender">
                    <MenuItem value="Male">Male</MenuItem><MenuItem value="Female">Female</MenuItem><MenuItem value="Non-binary">Non-binary</MenuItem><MenuItem value="Prefer not to say">Prefer not to say</MenuItem><MenuItem value="Other">Other</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              
              <Grid size={{ xs: 12 }}><TextField fullWidth label="Street Address" name="address" value={newPersonData.address} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 8 }}><TextField fullWidth label="City" name="city" value={newPersonData.city} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 4 }}><TextField fullWidth label="Zip Code" name="zip_code" value={newPersonData.zip_code} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
              
              <Grid size={{ xs: 12 }}><Divider sx={{ borderColor: palette.rule, my: 1 }} /><Typography sx={{ ...sectionLabelSx, mb: 1 }}>Emergency Contact (optional)</Typography></Grid>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth label="Emergency Contact Name" name="emergency_contact_name" value={newPersonData.emergency_contact_name} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth type="tel" label="Emergency Contact Phone" name="emergency_contact_phone" value={newPersonData.emergency_contact_phone} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
              <Grid size={{ xs: 12 }}><TextField fullWidth multiline minRows={2} label="Notes" name="health_concerns" value={newPersonData.health_concerns} onChange={handleNewPersonChange} sx={textFieldSx} /></Grid>
            </Grid>
            <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ mt: 4 }}>
              <Button onClick={() => { setShowAddPerson(false); setAddPersonError(""); setSelectedFile(null); setNewPersonData({ first_name: "", last_name: "", email: "", phone_number: "", emergency_contact_name: "", emergency_contact_phone: "", health_concerns: "", person_type: "Youth", date_of_birth: "", member_id: "", permission_slip: false, gender: "", address: "", city: "", zip_code: "" }); }} sx={{ color: palette.inkSoft, textTransform: "none", fontFamily: fontBody, fontWeight: 600 }}>Cancel</Button>
              <Button onClick={handleQuickAddPerson} variant="contained" sx={{ borderRadius: 1.5, bgcolor: palette.ink, textTransform: "none", fontFamily: fontBody, fontWeight: 600, boxShadow: "none", "&:hover": { bgcolor: palette.brass, boxShadow: "none" } }}>Save & Check-In</Button>
            </Stack>
          </Box>
        </DialogContent>
      </Dialog>
      <Snackbar 
                open={snackbar.open} 
                autoHideDuration={5000} 
                onClose={handleCloseSnackbar}
                anchorOrigin={{ vertical: "top", horizontal: "center" }}
            >
            <Alert 
                onClose={handleCloseSnackbar} 
                severity={snackbar.severity} 
                variant="filled"
                sx={{ width: "100%", fontFamily: fontBody, fontWeight: 600, borderRadius: 2 }}
            >
                {snackbar.message}
            </Alert>
            </Snackbar>
    </Box>
  );
  }

export default Attendance;