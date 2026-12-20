# AquaLog — Campus Water Body & Drainage Health Log Portal
> **EVS Project (BCSP508) — BMS Institute of Technology & Management (BMSIT&M)**  
> **SDG 6 (Clean Water & Sanitation) | SDG 13 (Climate Action) | PO1, PO3, PO5, PO6**

A full-stack campus portal for digitizing water bodies and drainage points, logging geotagged water/drainage issues with photo evidence, and tracking maintenance response and resolution times.

---

## 🎯 Project Objectives & Measurable Goals
- **Digitize & Log ≥90%** of campus water bodies and drainage points (`campus_water_points` inventory + health logs).
- **Achieve ≥95% Geotagging Accuracy** using Browser Geolocation API, OpenStreetMap Nominatim reverse geocoding, and interactive Leaflet campus maps.
- **Reduce Blockage & Overflow Response Time** via early logging, severity prioritization (`LOW` / `MEDIUM` / `HIGH` / `CRITICAL`), and automated response/resolution time tracking (`in_progress_at`, `resolved_at`).

---

## ✨ Key Features
- **Water & Drainage Issue Categories**:
  - `BLOCKED_DRAIN` — Blocked Drain / Silt & Debris
  - `WATERLOGGING` — Waterlogging / Overflow
  - `WATER_LEAK` — Pipe / Valve Water Leakage
  - `GARBAGE_IN_DRAIN` — Garbage / Waste in Drain or Water Body
  - `STAGNANT_WATER` — Stagnant Water / Mosquito Breeding Risk
  - `WATER_BODY_POLLUTION` — Pond / Lake / Sump Pollution
  - `DAMAGED_GRATE` — Damaged Drain Grate / Culvert
  - `OTHER` — Other Water / Drainage Issue
- **Campus Zones & Digitized Checkpoints**: Tag logs to specific campus zones (`Main Gate & Road`, `Academic Block`, `Hostel Zone`, `Canteen & Mess`, `Sports Ground`, `Rainwater Harvesting / Pond`, `Parking & Workshop`) and digitized checkpoint codes (`DRN-MG01`, `WB-RWH01`, etc.).
- **Camera Capture & GPS Watermarking**: In-browser camera capture stamps GPS coordinates, address, and timestamp onto photo evidence.
- **Duplicate Detection**: Automatically checks for existing open logs of the same category within 50 meters.
- **Admin Control Room**: Tracks Geotag Accuracy %, Average Response Time (hrs), Average Resolution Time (hrs), Digitized Water Points count, and category breakdown bars.

---

## 🛠️ Tech Stack
- **Frontend**: HTML5, CSS3, Vanilla JavaScript, Leaflet.js, PWA (`manifest.json`, `sw.js`)
- **Backend**: Node.js, Express 5, Multer, JWT, Bcryptjs, Nodemailer
- **Database**: MySQL 8 (`campus_water_log`)

---

## 🚀 Getting Started
1. **Configure Environment**: Verify `.env` has your MySQL credentials (`DB_NAME=campus_water_log`).
2. **Initialize Database**:
   ```bash
   mysql -u root -p < schema.sql
   ```
3. **Install & Run**:
   ```bash
   npm install
   npm start
   ```
4. Open `http://localhost:3000`.

### Default Demo Credentials
- **Campus Admin**: `admin@aqualog.campus` / `Admin@123`
- **Student / EVS Team**: `student@aqualog.campus` / `Citizen@123`
