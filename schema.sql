-- ====================================================================
-- AquaLog - Campus Water Body & Drainage Health Log Portal
-- BMS Institute of Technology & Management (BMSIT&M) - EVS Project
-- SDG 6 (Clean Water & Sanitation) | SDG 13 (Climate Action)
-- ====================================================================

CREATE DATABASE IF NOT EXISTS campus_water_log
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE campus_water_log;

SET FOREIGN_KEY_CHECKS = 0;

-- --------------------------------------------------------------------
-- 1. Table: users
-- Stores registered campus reporters (students/staff) and administrators
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS users;
CREATE TABLE users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role ENUM('CITIZEN', 'ADMIN') NOT NULL DEFAULT 'CITIZEN',
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    profile_photo VARCHAR(255) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_user_email (email),
    INDEX idx_user_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------------------
-- 2. Table: email_verifications
-- Stores OTP codes for email verification and password reset flows
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS email_verifications;
CREATE TABLE email_verifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    otp VARCHAR(50) NOT NULL,
    expires_at DATETIME NOT NULL,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_verification_user (user_id),
    INDEX idx_verification_otp (otp),
    CONSTRAINT fk_verifications_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------------------
-- 3. Table: campus_water_points
-- Inventory of digitized campus water bodies and drainage checkpoints
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS campus_water_points;
CREATE TABLE campus_water_points (
    id INT AUTO_INCREMENT PRIMARY KEY,
    point_code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    point_type ENUM('STORMWATER_DRAIN', 'WATER_BODY', 'RAINWATER_HARVEST', 'SEWAGE_LINE', 'CULVERT') NOT NULL,
    campus_zone VARCHAR(100) NOT NULL,
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(11, 7) NOT NULL,
    health_status ENUM('HEALTHY', 'NEEDS_ATTENTION', 'CRITICAL') NOT NULL DEFAULT 'HEALTHY',
    last_inspected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------------------
-- 4. Table: issues
-- Stores reported water body & drainage health logs with geotagging
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS issues;
CREATE TABLE issues (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    category ENUM(
        'BLOCKED_DRAIN',
        'WATERLOGGING',
        'WATER_LEAK',
        'GARBAGE_IN_DRAIN',
        'STAGNANT_WATER',
        'WATER_BODY_POLLUTION',
        'DAMAGED_GRATE',
        'OTHER'
    ) NOT NULL,
    title VARCHAR(150) NOT NULL,
    description TEXT DEFAULT NULL,
    severity VARCHAR(20) DEFAULT 'MEDIUM',
    campus_zone VARCHAR(100) DEFAULT 'General Campus',
    water_point_code VARCHAR(30) DEFAULT NULL,
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(11, 7) NOT NULL,
    address VARCHAR(500) NOT NULL,
    status ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    assigned_to VARCHAR(120) DEFAULT NULL,
    assigned_phone VARCHAR(30) DEFAULT NULL,
    work_progress INT NOT NULL DEFAULT 0,
    maintenance_notes TEXT DEFAULT NULL,
    in_progress_at DATETIME DEFAULT NULL,
    resolved_at DATETIME DEFAULT NULL,
    upvote_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_issue_status (status),
    INDEX idx_issue_category (category),
    INDEX idx_issue_zone (campus_zone),
    INDEX idx_issue_user (user_id),
    INDEX idx_issue_location (latitude, longitude),
    CONSTRAINT fk_issues_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------------------
-- 5. Table: issue_images
-- Stores uploaded photo proofs associated with water/drainage logs
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS issue_images;
CREATE TABLE issue_images (
    id INT AUTO_INCREMENT PRIMARY KEY,
    issue_id INT NOT NULL,
    image_path VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_image_issue (issue_id),
    CONSTRAINT fk_images_issue
        FOREIGN KEY (issue_id) REFERENCES issues(id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------------------
-- 6. Table: issue_upvotes
-- Tracks unique upvotes / confirmations per user per log
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS issue_upvotes;
CREATE TABLE issue_upvotes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    issue_id INT NOT NULL,
    user_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_issue_user (issue_id, user_id),
    INDEX idx_upvote_issue (issue_id),
    INDEX idx_upvote_user (user_id),
    CONSTRAINT fk_upvotes_issue
        FOREIGN KEY (issue_id) REFERENCES issues(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_upvotes_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------------------
-- 7. Table: issue_comments
-- Reporter and maintenance team comments/updates on health logs
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS issue_comments;
CREATE TABLE issue_comments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    issue_id INT NOT NULL,
    user_id INT NOT NULL,
    comment TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_comment_issue (issue_id),
    INDEX idx_comment_user (user_id),
    CONSTRAINT fk_comments_issue
        FOREIGN KEY (issue_id) REFERENCES issues(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_comments_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ====================================================================
-- SEED DATA (Default Accounts, Digitized Water Points & Sample Logs)
-- Passwords:
--   Admin:   Admin@123   (Hash: $2b$10$MyMoVFpglDItbMWhMRPe/OPSjnrnDZrNibNwm8.jKOlsKWm/S9oxK)
--   Student: Citizen@123 (Hash: $2b$10$EW31luBLsgEjZdtP/XnVXeMOHVKowSaKsCoS2ExRhjJv8fzi6lQ/q)
-- ====================================================================

INSERT INTO users (id, name, email, password, role, email_verified)
VALUES
(
    1,
    'Campus Maintenance Admin',
    'admin@aqualog.campus',
    '$2b$10$MyMoVFpglDItbMWhMRPe/OPSjnrnDZrNibNwm8.jKOlsKWm/S9oxK',
    'ADMIN',
    TRUE
),
(
    2,
    'Priyanshu (EVS Team)',
    'student@aqualog.campus',
    '$2b$10$EW31luBLsgEjZdtP/XnVXeMOHVKowSaKsCoS2ExRhjJv8fzi6lQ/q',
    'CITIZEN',
    TRUE
),
(
    3,
    'Priyanshu (Admin)',
    'civicfix11@gmail.com',
    '$2b$10$YiKMHPOW1bUciPnb.vnZOOCeQo2.wN/n0drPWEYCsdFaz3nfdZoo2',
    'ADMIN',
    TRUE
)
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO campus_water_points (point_code, name, point_type, campus_zone, latitude, longitude, health_status)
VALUES
('DRN-MG01', 'Main Gate Stormwater Culvert', 'CULVERT', 'Main Gate & Road', 13.1337434, 77.5681741, 'NEEDS_ATTENTION'),
('DRN-AB02', 'Academic Block East Perimeter Drain', 'STORMWATER_DRAIN', 'Academic Block', 13.1342100, 77.5688500, 'HEALTHY'),
('WB-RWH01', 'Central Rainwater Harvesting Sump', 'RAINWATER_HARVEST', 'Rainwater Harvesting / Pond', 13.1346200, 77.5684100, 'HEALTHY'),
('DRN-HS03', 'Boys Hostel Rear Drainage Channel', 'STORMWATER_DRAIN', 'Hostel Zone', 13.1351200, 77.5679300, 'CRITICAL'),
('WB-PND01', 'Campus Retention Pond & Recharge Basin', 'WATER_BODY', 'Rainwater Harvesting / Pond', 13.1339500, 77.5692100, 'NEEDS_ATTENTION'),
('DRN-CN04', 'Canteen & Mess Grease-Trap Drain', 'SEWAGE_LINE', 'Canteen & Mess', 13.1344800, 77.5676200, 'HEALTHY'),
('DRN-SG05', 'Sports Ground Perimeter Trench', 'STORMWATER_DRAIN', 'Sports Ground', 13.1333900, 77.5674800, 'HEALTHY'),
('DRN-PK06', 'Workshop & Parking Runoff Drain', 'STORMWATER_DRAIN', 'Parking & Workshop', 13.1340500, 77.5672100, 'NEEDS_ATTENTION')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO issues (id, user_id, category, title, description, severity, campus_zone, water_point_code, latitude, longitude, address, status, assigned_to, maintenance_notes, in_progress_at, resolved_at, upvote_count, created_at)
VALUES
(
    1,
    2,
    'BLOCKED_DRAIN',
    'Silt and leaf blockage at Main Gate Culvert (DRN-MG01)',
    'Heavy leaf litter and construction silt obstructing stormwater flow near the main entrance culvert, risking overflow during rain.',
    'HIGH',
    'Main Gate & Road',
    'DRN-MG01',
    13.1337434,
    77.5681741,
    'BMS Institute of Technology and Management, Main Gate, Avalahalli, Yelahanka, Bengaluru 560064',
    'IN_PROGRESS',
    'Plumbing & Drainage Team A',
    'Desilting crew dispatched; grate cleared partially.',
    DATE_SUB(NOW(), INTERVAL 2 HOUR),
    NULL,
    4,
    DATE_SUB(NOW(), INTERVAL 4 HOUR)
),
(
    2,
    2,
    'WATERLOGGING',
    'Waterlogging near Boys Hostel Rear Channel (DRN-HS03)',
    'Standing rainwater accumulating along the hostel walkway due to clogged outlet mesh.',
    'CRITICAL',
    'Hostel Zone',
    'DRN-HS03',
    13.1351200,
    77.5679300,
    'Hostel Block Perimeter, BMSIT&M Campus, Yelahanka, Bengaluru 560064',
    'OPEN',
    NULL,
    NULL,
    NULL,
    NULL,
    6,
    DATE_SUB(NOW(), INTERVAL 1 HOUR)
),
(
    3,
    2,
    'WATER_LEAK',
    'Pipe joint leakage near Academic Block East Drain (DRN-AB02)',
    'Continuous clean-water drip from overhead supply pipe into the east stormwater drain.',
    'MEDIUM',
    'Academic Block',
    'DRN-AB02',
    13.1342100,
    77.5688500,
    'Academic Block East Wing, BMSIT&M Campus, Yelahanka, Bengaluru 560064',
    'RESOLVED',
    'Campus Plumbing Unit',
    'Replaced worn PVC gasket and sealed joint; zero leakage verified.',
    DATE_SUB(NOW(), INTERVAL 20 HOUR),
    DATE_SUB(NOW(), INTERVAL 16 HOUR),
    2,
    DATE_SUB(NOW(), INTERVAL 22 HOUR)
)
ON DUPLICATE KEY UPDATE title = VALUES(title);

INSERT INTO issue_comments (id, issue_id, user_id, comment)
VALUES
(
    1,
    1,
    1,
    'Assigned to Plumbing & Drainage Team A. Desilting and grate inspection underway to prevent monsoon overflow.'
)
ON DUPLICATE KEY UPDATE comment = VALUES(comment);
