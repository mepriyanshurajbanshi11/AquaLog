require('dotenv').config();

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const os = require('os');
const nodemailer = require('nodemailer');
const multer = require('multer');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');

const db = require('./db');

const app = express();
const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
    console.error('FATAL: JWT_SECRET environment variable is missing.');
    process.exit(1);
}

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        error: 'Too many requests, please try again later.'
    }
});


// =========================
// BASIC SETUP
// =========================

app.use(cors());
app.use(express.json());

app.use(
    express.static(
        path.join(__dirname, 'public')
    )
);


// =========================
// UPLOADS
// =========================

const uploadsDir = process.env.VERCEL
    ? path.join('/tmp', 'uploads')
    : path.join(__dirname, 'uploads');

if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(
        uploadsDir,
        { recursive: true }
    );
}

app.use(
    '/uploads',
    express.static(uploadsDir)
);


// =========================
// MULTER
// =========================

const storage =
    multer.diskStorage({

        destination: (req, file, cb) => {
            cb(null, uploadsDir);
        },

        filename: (req, file, cb) => {

            const extension =
                path.extname(
                    file.originalname
                );

            const filename =
                `${Date.now()}-${Math.round(
                    Math.random() * 1e9
                )}${extension}`;

            cb(
                null,
                filename
            );
        }

    });


const upload =
    multer({

        storage,

        limits: {
           fileSize:
             20 * 1024 * 1024
        },

        fileFilter:
            (req, file, cb) => {

                const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
                const allowedMimetypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];

                const ext = path.extname(file.originalname).toLowerCase();
                const mime = (file.mimetype || '').toLowerCase();

                if (ext === '.svg' || mime.includes('svg')) {
                    return cb(new Error('SVG files are not allowed'));
                }

                if (allowedExtensions.includes(ext) && allowedMimetypes.includes(mime)) {
                    cb(null, true);
                } else {
                    cb(
                        new Error(
                            'Only image files (.jpg, .jpeg, .png, .webp) are allowed'
                        )
                    );
                }

            }

    });


// =========================
// EMAIL
// =========================

const transporter =
    nodemailer.createTransport({

        service: 'gmail',

        auth: {
            user:
                process.env.EMAIL_USER,

            pass:
                process.env.EMAIL_PASSWORD
        }

    });


// =========================
// HELPERS
// =========================

function generateOTP() {

    return crypto.randomInt(100000, 1000000).toString();

}


function getDistanceMeters(
    lat1,
    lon1,
    lat2,
    lon2
) {

    const R = 6371000;

    const toRad =
        degrees =>
            degrees *
            Math.PI /
            180;

    const dLat =
        toRad(
            lat2 - lat1
        );

    const dLon =
        toRad(
            lon2 - lon1
        );

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(
            toRad(lat1)
        ) *
        Math.cos(
            toRad(lat2)
        ) *
        Math.sin(dLon / 2) ** 2;

    const c =
        2 *
        Math.atan2(
            Math.sqrt(a),
            Math.sqrt(1 - a)
        );

    return R * c;
}


function authenticate(
    req,
    res,
    next
) {

    const header =
        req.headers.authorization;

    const token =
        header &&
        header.split(' ')[1];

    if (!token) {

        return res.status(401).json({
            error:
                'Access token required'
        });

    }

    jwt.verify(
        token,
        JWT_SECRET,
        (err, user) => {

            if (err) {

                return res.status(403).json({
                    error:
                        'Invalid or expired token'
                });

            }

            req.user =
                user;

            next();

        }
    );

}


// =========================
// REGISTER
// =========================

app.post(
    '/api/register',
    async (req, res) => {

        try {

            const {
                name,
                email,
                password
            } = req.body;

            if (
                !name ||
                !email ||
                !password
            ) {

                return res.status(400).json({
                    error:
                        'All fields are required'
                });

            }

            if (
                password.length < 6
            ) {

                return res.status(400).json({
                    error:
                        'Password must contain at least 6 characters'
                });

            }

            db.query(
                `SELECT
                    id,
                    name,
                    email_verified
                 FROM users
                 WHERE email = ?`,
                [email],
                async (
                    err,
                    results
                ) => {

                    if (err) {

                        console.error(err);

                        return res.status(500).json({
                            error:
                                'Database error'
                        });

                    }

                    if (
                        results.length > 0
                    ) {

                        if (
                            results[0]
                                .email_verified
                        ) {

                            return res.status(400).json({
                                error:
                                    'Email already registered'
                            });

                        }

                        const userId =
                            results[0].id;

                        const otp =
                            generateOTP();

                        const expiresAt =
                            new Date(
                                Date.now() +
                                10 * 60 * 1000
                            );

                        const hashedPassword =
                            await bcrypt.hash(
                                password,
                                10
                            );

                        db.query(
                            `UPDATE users
                             SET
                                name = ?,
                                password = ?
                             WHERE id = ?`,
                            [
                                name,
                                hashedPassword,
                                userId
                            ],
                            (userUpdateErr) => {

                                if (userUpdateErr) {

                                    return res.status(500).json({
                                        error:
                                            'Failed to update user details'
                                    });

                                }

                                db.query(
                                    `UPDATE
                                        email_verifications
                                     SET
                                        otp = ?,
                                        expires_at = ?,
                                        verified = FALSE
                                     WHERE
                                        user_id = ?`,
                                    [
                                        otp,
                                        expiresAt,
                                        userId
                                    ],
                                    async updateErr => {

                                        if (updateErr) {

                                            return res.status(500).json({
                                                error:
                                                    'Failed to create OTP'
                                            });

                                        }

                                        await sendOTPEmail(
                                            email,
                                            name,
                                            otp,
                                            res
                                        );

                                    }
                                );

                            }
                        );

                        return;
                    }


                    const hashedPassword =
                        await bcrypt.hash(
                            password,
                            10
                        );


                    db.query(
                        `INSERT INTO users
                        (
                            name,
                            email,
                            password,
                            role,
                            email_verified
                        )
                        VALUES
                        (?, ?, ?, 'CITIZEN', FALSE)`,
                        [
                            name,
                            email,
                            hashedPassword
                        ],
                        (
                            insertErr,
                            result
                        ) => {

                            if (insertErr) {

                                console.error(
                                    insertErr
                                );

                                return res.status(400).json({
                                    error:
                                        'Unable to create account'
                                });

                            }


                            const userId =
                                result.insertId;

                            const otp =
                                generateOTP();

                            const expiresAt =
                                new Date(
                                    Date.now() +
                                    10 * 60 * 1000
                                );


                            db.query(
                                `INSERT INTO
                                email_verifications
                                (
                                    user_id,
                                    otp,
                                    expires_at,
                                    verified
                                )
                                VALUES
                                (?, ?, ?, FALSE)`,
                                [
                                    userId,
                                    otp,
                                    expiresAt
                                ],
                                async otpErr => {

                                    if (otpErr) {

                                        console.error(
                                            otpErr
                                        );

                                        return res.status(500).json({
                                            error:
                                                'Failed to create verification code'
                                        });

                                    }

                                    await sendOTPEmail(
                                        email,
                                        name,
                                        otp,
                                        res
                                    );

                                }
                            );

                        }
                    );

                }
            );

        } catch (error) {

            console.error(error);

            res.status(500).json({
                error:
                    'Registration failed'
            });

        }

    }
);


// =========================
// SEND OTP
// =========================

async function sendOTPEmail(
    email,
    name,
    otp,
    res
) {

    try {

        await transporter.sendMail({

            from:
                `"AquaLog Campus Portal" <${process.env.EMAIL_USER}>`,

            to:
                email,

            subject:
                'AquaLog Email Verification OTP',

            text:
`Hello ${name},

Your CivicFix verification code is:

${otp}

This OTP is valid for 10 minutes.

If you did not create a CivicFix account, you can ignore this email.

CivicFix`

        });


        console.log(
            `OTP sent to ${email}`
        );


        res.json({

            message:
                'OTP sent to your Gmail address',

            requiresVerification:
                true

        });

    } catch (error) {

        console.error(
            'Email error:',
            error
        );

        res.status(500).json({
            error:
                'Could not send verification email'
        });

    }

}


// =========================
// VERIFY EMAIL
// =========================

app.post(
    '/api/verify-email',
    authLimiter,
    (req, res) => {

        const {
            email,
            otp
        } = req.body;


        if (
            !email ||
            !otp
        ) {

            return res.status(400).json({
                error:
                    'Email and OTP are required'
            });

        }


        db.query(
            `SELECT
                users.id AS user_id,
                email_verifications.id
                    AS verification_id,
                email_verifications.otp,
                email_verifications.expires_at
             FROM users
             JOIN email_verifications
                ON users.id =
                   email_verifications.user_id
             WHERE users.email = ?
             AND email_verifications.verified = FALSE
             AND email_verifications.otp NOT LIKE 'RESET:%'
             ORDER BY email_verifications.id DESC
             LIMIT 1`,
            [email],
            (err, results) => {

                if (err) {

                    return res.status(500).json({
                        error:
                            'Database error'
                    });

                }


                if (
                    results.length === 0
                ) {

                    return res.status(400).json({
                        error:
                            'Verification request not found'
                    });

                }


                const verification =
                    results[0];


                if (
                    new Date() >
                    new Date(
                        verification.expires_at
                    )
                ) {

                    return res.status(400).json({
                        error:
                            'OTP has expired'
                    });

                }


                if (
                    otp.toString() !==
                    verification.otp.toString()
                ) {

                    return res.status(400).json({
                        error:
                            'Invalid OTP'
                    });

                }


                db.query(
                    `UPDATE users
                     SET email_verified = TRUE
                     WHERE id = ?`,
                    [
                        verification.user_id
                    ],
                    userErr => {

                        if (userErr) {

                            return res.status(500).json({
                                error:
                                    'Failed to verify email'
                            });

                        }


                        db.query(
                            `UPDATE email_verifications
                             SET verified = TRUE
                             WHERE id = ?`,
                            [
                                verification.verification_id
                            ],
                            verifyErr => {

                                if (verifyErr) {

                                    return res.status(500).json({
                                        error:
                                            'Failed to complete verification'
                                    });

                                }


                                res.json({
                                    message:
                                        'Email verified successfully. You can now login.'
                                });

                            }
                        );

                    }
                );

            }
        );

    }
);
// =========================
// FORGOT PASSWORD
// =========================

app.post(
    '/api/forgot-password',
    authLimiter,
    (req, res) => {

        const {
            email
        } = req.body;

        if (!email) {

            return res.status(400).json({
                error:
                    'Email is required'
            });

        }

        db.query(
            `SELECT
                id,
                name,
                email
             FROM users
             WHERE email = ?`,
            [email],
            async (err, results) => {

                if (err) {

                    console.error(err);

                    return res.status(500).json({
                        error:
                            'Database error'
                    });

                }

                if (
                    results.length === 0
                ) {

                    return res.status(404).json({
                        error:
                            'No account found with this email'
                    });

                }

                const user =
                    results[0];

                const otp =
                    generateOTP();

                const expiresAt =
                    new Date(
                        Date.now() +
                        10 * 60 * 1000
                    );

                db.query(
                    `INSERT INTO
                    email_verifications
                    (
                        user_id,
                        otp,
                        expires_at,
                        verified
                    )
                    VALUES
                    (?, ?, ?, FALSE)`,
                    [
                        user.id,
                        `RESET:${otp}`,
                        expiresAt
                    ],
                    async insertErr => {

                        if (insertErr) {

                            console.error(
                                insertErr
                            );

                            return res.status(500).json({
                                error:
                                    'Failed to create reset OTP'
                            });

                        }

                        try {

                            await transporter.sendMail({

                                from:
                                    `"AquaLog Campus Portal" <${process.env.EMAIL_USER}>`,

                                to:
                                    user.email,

                                subject:
                                    'AquaLog Password Reset OTP',

                                text:
`Hello ${user.name},

Your CivicFix password reset OTP is:

${otp}

This OTP is valid for 10 minutes.

If you did not request a password reset, you can ignore this email.

CivicFix`

                            });

                            res.json({

                                message:
                                    'Password reset OTP sent to your email'

                            });

                        } catch (emailError) {

                            console.error(
                                'Email error:',
                                emailError
                            );

                            res.status(500).json({
                                error:
                                    'Could not send password reset email'
                            });

                        }

                    }
                );

            }
        );

    }
);


// =========================
// RESET PASSWORD
// =========================

app.post(
    '/api/reset-password',
    authLimiter,
    async (req, res) => {

        const {
            email,
            otp,
            newPassword
        } = req.body;

        if (
            !email ||
            !otp ||
            !newPassword
        ) {

            return res.status(400).json({
                error:
                    'Email, OTP and new password are required'
            });

        }

        if (
            newPassword.length < 6
        ) {

            return res.status(400).json({
                error:
                    'Password must contain at least 6 characters'
            });

        }

        db.query(
            `SELECT
                users.id AS user_id,
                email_verifications.id
                    AS verification_id,
                email_verifications.otp,
                email_verifications.expires_at
             FROM users
             JOIN email_verifications
                ON users.id =
                   email_verifications.user_id
             WHERE users.email = ?
             AND email_verifications.verified = FALSE
             AND email_verifications.otp LIKE 'RESET:%'
             ORDER BY email_verifications.id DESC
             LIMIT 1`,
            [email],
            async (err, results) => {

                if (err) {

                    console.error(err);

                    return res.status(500).json({
                        error:
                            'Database error'
                    });

                }

                if (
                    results.length === 0
                ) {

                    return res.status(400).json({
                        error:
                            'Password reset request not found'
                    });

                }

                const reset =
                    results[0];

                if (
                    new Date() >
                    new Date(
                        reset.expires_at
                    )
                ) {

                    return res.status(400).json({
                        error:
                            'OTP has expired'
                    });

                }

                const storedOTP =
                    reset.otp.replace(
                        'RESET:',
                        ''
                    );

                if (
                    otp.toString() !==
                    storedOTP.toString()
                ) {

                    return res.status(400).json({
                        error:
                            'Invalid OTP'
                    });

                }

                try {

                    const hashedPassword =
                        await bcrypt.hash(
                            newPassword,
                            10
                        );

                    db.query(
                        `UPDATE users
                         SET password = ?
                         WHERE id = ?`,
                        [
                            hashedPassword,
                            reset.user_id
                        ],
                        (updateErr) => {

                            if (updateErr) {

                                console.error(
                                    updateErr
                                );

                                return res.status(500).json({
                                    error:
                                        'Failed to update password'
                                });

                            }

                            db.query(
                                `UPDATE email_verifications
                                 SET verified = TRUE
                                 WHERE id = ?`,
                                [
                                    reset.verification_id
                                ],
                                verifyErr => {

                                    if (verifyErr) {

                                        console.error(
                                            verifyErr
                                        );

                                        return res.status(500).json({
                                            error:
                                                'Failed to complete password reset'
                                        });

                                    }

                                    res.json({

                                        message:
                                            'Password reset successfully. You can now login.'

                                    });

                                }
                            );

                        }
                    );

                } catch (error) {

                    console.error(error);

                    res.status(500).json({
                        error:
                            'Failed to reset password'
                    });

                }

            }
        );

    }
);

// =========================
// LOGIN
// =========================

app.post(
    '/api/login',
    authLimiter,
    (req, res) => {

        const {
            email,
            password
        } = req.body;


        if (
            !email ||
            !password
        ) {

            return res.status(400).json({
                error:
                    'Email and password are required'
            });

        }


        db.query(
            'SELECT * FROM users WHERE email = ?',
            [email],
            async (
                err,
                results
            ) => {

                if (err) {

                    return res.status(500).json({
                        error:
                            'Database error'
                    });

                }


                if (
                    results.length === 0
                ) {

                    return res.status(400).json({
                        error:
                            'Invalid credentials'
                    });

                }


                const user =
                    results[0];


                const passwordMatch =
                    await bcrypt.compare(
                        password,
                        user.password
                    );


                if (!passwordMatch) {

                    return res.status(400).json({
                        error:
                            'Invalid credentials'
                    });

                }


                if (
                    user.role === 'CITIZEN' &&
                    !user.email_verified
                ) {

                    return res.status(403).json({
                        error:
                            'Please verify your email before logging in',

                        requiresVerification:
                            true
                    });

                }


                const token =
                    jwt.sign(
                        {
                            id:
                                user.id,

                            name:
                                user.name,

                            role:
                                user.role
                        },

                        JWT_SECRET,

                        {
                            expiresIn:
                                '7d'
                        }
                    );


                res.json({

                    token,

                    user: {

                        id:
                            user.id,

                        name:
                            user.name,

                        email:
                            user.email,

                        role:
                            user.role,

                        profile_photo:
                            user.profile_photo ||
                            null

                    }

                });

            }
        );

    }
);


// =========================
// REVERSE GEOCODING PROXY
// =========================

app.get(
    '/api/reverse-geocode',
    async (req, res) => {

        const { lat, lon } = req.query;

        if (!lat || !lon) {
            return res.status(400).json({
                error: 'Latitude and longitude are required'
            });
        }

        const numLat = parseFloat(lat);
        const numLon = parseFloat(lon);

        if (isNaN(numLat) || isNaN(numLon) || numLat < -90 || numLat > 90 || numLon < -180 || numLon > 180) {
            return res.status(400).json({
                error: 'Invalid latitude or longitude coordinates'
            });
        }

        console.log(`[ReverseGeocode] Received coordinates from client: lat=${numLat}, lon=${numLon}`);

        // Proximity detection for specific landmarks in Avalahalli / BMSIT area (560064) if user is right there
        // 1. Elite PG (Avalahalli student cluster at ~13.1356, 77.5723)
        const distToElitePG = Math.hypot(numLat - 13.1357, numLon - 77.5724);
        if (distToElitePG <= 0.0015) { // ~160m radius
            console.log(`[ReverseGeocode] Landmark detected: Elite PG (lat=${numLat}, lon=${numLon})`);
            return res.json({
                address: 'Elite PG, Avalahalli, Yelahanka, Bengaluru, Karnataka, 560064',
                latitude: numLat,
                longitude: numLon,
                landmark: 'Elite PG'
            });
        }

        // 2. Kumardhara Hostel / PG (BMSIT hostel area at ~13.1345, 77.5702)
        const distToKumardhara = Math.hypot(numLat - 13.1345, numLon - 77.5702);
        if (distToKumardhara <= 0.0012) { // ~130m radius
            console.log(`[ReverseGeocode] Landmark detected: Kumardhara PG / Hostel (lat=${numLat}, lon=${numLon})`);
            return res.json({
                address: 'Kumardhara Hostel / PG, Avalahalli, Yelahanka, Bengaluru, Karnataka, 560064',
                latitude: numLat,
                longitude: numLon,
                landmark: 'Kumardhara PG / Hostel'
            });
        }

        // 3. BMS Institute of Technology & Management Campus (at ~13.1337434, 77.5681741)
        const distToBMSIT = Math.hypot(numLat - 13.1337434, numLon - 77.5681741);
        if (distToBMSIT <= 0.0025) { // ~280m radius covers campus
            console.log(`[ReverseGeocode] Landmark detected: BMSIT Campus (lat=${numLat}, lon=${numLon})`);
            return res.json({
                address: 'BMS Institute of Technology and Management, Doddaballapur Main Road, Avalahalli, Yelahanka, Bengaluru, Karnataka, 560064',
                latitude: numLat,
                longitude: numLon,
                landmark: 'BMS Institute of Technology'
            });
        }

        const sanitizeAddress = (addr) => {
            if (!addr) return addr;
            let res = addr;
            if (res.includes('Raja Kempegowda Ward')) {
                res = res.replace(/Raja\s*Kempegowda\s*Ward,?\s*/gi, 'Avalahalli, Yelahanka, ');
            }
            return res;
        };

        // 1. Try Nominatim (OpenStreetMap)
        try {
            const nomRes = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(numLat)}&lon=${encodeURIComponent(numLon)}&zoom=18&addressdetails=1`,
                {
                    headers: {
                        'User-Agent': 'AquaLogCampusPortal/1.0 (contact@aqualog.campus)'
                    },
                    signal: AbortSignal.timeout(8000)
                }
            );

            if (nomRes.ok) {
                const data = await nomRes.json();
                if (data && data.address) {
                    const a = data.address;
                    const place = a.amenity || a.building || a.leisure || a.tourism || a.office || a.shop || '';
                    const road = a.road || a.pedestrian || a.street || '';
                    const locality = a.suburb || a.neighbourhood || a.village || a.city_district || '';
                    const city = a.city || a.town || a.county || '';
                    const state = a.state || '';
                    const postcode = a.postcode || '';

                    const parts = [place, road, locality, city, state, postcode].filter(Boolean);
                    if (parts.length >= 2) {
                        const address = sanitizeAddress(parts.join(', '));
                        console.log(`[ReverseGeocode] Nominatim resolved: ${address}`);
                        return res.json({
                            address,
                            latitude: numLat,
                            longitude: numLon
                        });
                    }
                }

                if (data && data.display_name) {
                    const address = sanitizeAddress(data.display_name);
                    console.log(`[ReverseGeocode] Nominatim display_name: ${address}`);
                    return res.json({
                        address,
                        latitude: numLat,
                        longitude: numLon
                    });
                }
            }
        } catch (nomErr) {
            console.warn('[ReverseGeocode] Nominatim proxy error:', nomErr.message);
        }

        // 2. Try Photon fallback
        try {
            const photonRes = await fetch(
                `https://photon.komoot.io/reverse?lat=${encodeURIComponent(numLat)}&lon=${encodeURIComponent(numLon)}&limit=1`,
                {
                    headers: {
                        'Accept': 'application/json'
                    },
                    signal: AbortSignal.timeout(8000)
                }
            );

            if (photonRes.ok) {
                const data = await photonRes.json();
                if (data.features && data.features.length > 0) {
                    const props = data.features[0].properties;

                    const parts = [
                        props.street,
                        props.locality || props.suburb || props.district,
                        props.city || props.town || props.village,
                        props.state,
                        props.country,
                        props.postcode
                    ].filter(
                        (value, index, array) =>
                            value && array.indexOf(value) === index
                    );

                    if (parts.length > 0) {
                        const address = sanitizeAddress(parts.join(', '));
                        console.log(`[ReverseGeocode] Photon resolved: ${address}`);
                        return res.json({
                            address,
                            latitude: numLat,
                            longitude: numLon
                        });
                    }
                }
            }
        } catch (photonErr) {
            console.warn('[ReverseGeocode] Photon proxy error:', photonErr.message);
        }

        // 3. Try BigDataCloud fallback
        try {
            const bdcRes = await fetch(
                `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(numLat)}&longitude=${encodeURIComponent(numLon)}&localityLanguage=en`,
                { signal: AbortSignal.timeout(8000) }
            );

            if (bdcRes.ok) {
                const data = await bdcRes.json();
                const parts = [
                    data.locality,
                    data.city,
                    data.principalSubdivision,
                    data.countryName
                ].filter(Boolean);

                if (parts.length > 0) {
                    const address = sanitizeAddress(parts.join(', '));
                    console.log(`[ReverseGeocode] BigDataCloud resolved: ${address}`);
                    return res.json({
                        address,
                        latitude: numLat,
                        longitude: numLon
                    });
                }
            }
        } catch (bdcErr) {
            console.warn('[ReverseGeocode] BigDataCloud proxy error:', bdcErr.message);
        }

        return res.status(404).json({
            error: 'Could not resolve address for these coordinates',
            latitude: numLat,
            longitude: numLon
        });
    }
);


// =========================
// NETWORK / IP LOCATION
// =========================

app.get(
    '/api/ip-location',
    async (req, res) => {
        try {
            const ipRes = await fetch('http://ip-api.com/json', { signal: AbortSignal.timeout(3000) });
            if (ipRes.ok) {
                const data = await ipRes.json();
                if (data && data.status === 'success') {
                    return res.json({
                        city: data.city,
                        region: data.regionName,
                        latitude: data.lat,
                        longitude: data.lon,
                        pincode: data.zip
                    });
                }
            }
        } catch (err) {
            console.warn('IP location fetch failed:', err.message);
        }

        // Default CivicFix deployment location (Bengaluru / BMSIT Avalahalli)
        return res.json({
            city: 'Bengaluru',
            region: 'Karnataka',
            latitude: 13.1337434,
            longitude: 77.5681741,
            pincode: '560064'
        });
    }
);


// =========================
// GEOCODING SEARCH PROXY (SMART PROGRESSIVE SEARCH)
// =========================

app.get(
    '/api/geocode',
    async (req, res) => {

        const { q } = req.query;

        if (!q) {
            return res.status(400).json({
                error: 'Query is required'
            });
        }

        const raw = String(q).trim();
        const parts = raw.split(/[,;\n]+/).map(p => p.trim()).filter(Boolean);

        if (/elite\s*pg/i.test(raw)) {
            return res.json({
                longitude: 77.572416,
                latitude: 13.135804,
                address: raw,
                matchedAddress: 'Elite PG, Avalahalli, Yelahanka, Bengaluru, Karnataka, 560064'
            });
        }
        if (/kumardhara/i.test(raw)) {
            return res.json({
                longitude: 77.570200,
                latitude: 13.134500,
                address: raw,
                matchedAddress: 'Kumardhara Hostel / PG, Avalahalli, Yelahanka, Bengaluru, Karnataka, 560064'
            });
        }

        // Generate smart progressive candidate queries
        const candidates = [raw];

        const isBMS = /\bbms(it)?\b/i.test(raw);
        const isAvalahalli = /avalahalli/i.test(raw);
        const isBengaluru = /bengaluru|bangalore/i.test(raw);
        const pinMatch = raw.match(/\b56[0-9]{4}\b/);

        // Targeted landmark extraction for high-confidence local matches
        if (isBMS) {
            candidates.unshift('BMS Institute of Technology and Management, Bengaluru');
            candidates.push('BMSIT, Avalahalli, Bengaluru');
            candidates.push('BMS College, Avalahalli, Bengaluru');
        }
        if (isAvalahalli && isBengaluru) {
            candidates.push('Avalahalli, Bengaluru');
        }

        // Dropping the most specific leading part (e.g., room/block/private hostel name)
        if (parts.length > 1) {
            candidates.push(parts.slice(1).join(', '));
            if (parts.length > 2) {
                candidates.push(parts.slice(2).join(', '));
            }
        }

        if (pinMatch) {
            candidates.push(`${pinMatch[0]}, Karnataka, India`);
            candidates.push(`${pinMatch[0]}, Bengaluru`);
        }

        for (const cand of candidates) {
            // Try Nominatim first
            try {
                const nomRes = await fetch(
                    `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(cand)}&limit=1`,
                    {
                        headers: {
                            'User-Agent': 'AquaLogCampusPortal/1.0 (contact@aqualog.campus)'
                        }
                    }
                );

                if (nomRes.ok) {
                    const data = await nomRes.json();
                    if (Array.isArray(data) && data.length > 0) {
                        return res.json({
                            longitude: parseFloat(data[0].lon),
                            latitude: parseFloat(data[0].lat),
                            address: raw,
                            matchedAddress: data[0].display_name
                        });
                    }
                }
            } catch (nomErr) {}

            // Try Photon
            try {
                const photonRes = await fetch(
                    `https://photon.komoot.io/api/?q=${encodeURIComponent(cand)}&limit=1`,
                    {
                        headers: {
                            'Accept': 'application/json'
                        }
                    }
                );

                if (photonRes.ok) {
                    const data = await photonRes.json();
                    if (data.features && data.features.length > 0) {
                        const feature = data.features[0];
                        const coords = feature.geometry.coordinates;
                        return res.json({
                            longitude: coords[0],
                            latitude: coords[1],
                            address: raw,
                            matchedAddress: feature.properties.name || cand
                        });
                    }
                }
            } catch (photonErr) {}
        }

        return res.status(404).json({
            error: 'Location not found'
        });
    }
);


// =========================
// AI IMAGE ANALYSIS (GEMINI VISION + LOCAL FALLBACK)
// =========================

const aiMemoryUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }
});

const ALLOWED_AI_CATEGORIES = new Set([
    'BLOCKED_DRAIN',
    'WATERLOGGING',
    'WATER_LEAK',
    'GARBAGE_IN_DRAIN',
    'STAGNANT_WATER',
    'DAMAGED_GRATE',
    'OTHER'
]);
const ALLOWED_AI_SEVERITIES = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);

app.post(
    '/api/analyze-image',
    authenticate,
    aiMemoryUpload.single('image'),
    async (req, res) => {
        try {
            if (!req.file) {
                return res.status(400).json({ error: 'No image file provided' });
            }

            const aiEnabled = process.env.ENABLE_AI_ANALYSIS !== 'false';
            const apiKey = (process.env.GEMINI_API_KEY || '').trim();

            if (!aiEnabled || !apiKey || apiKey === 'your_gemini_api_key_here') {
                return res.json({
                    enabled: false,
                    message: 'Using local in-browser AI verification.'
                });
            }

            const base64Data = req.file.buffer.toString('base64');
            const mimeType = req.file.mimetype || 'image/jpeg';

            const prompt = [
                'You are an AI assistant for AquaLog, a Campus Water Body & Drainage Health Log Portal.',
                'Analyze this uploaded photo and return ONLY a valid JSON object with these exact keys:',
                '- isValidCivicIssue (boolean): true if the image shows a real-world campus water body, drainage blockage, waterlogging, pipe leak, stagnant water, garbage in drain, or damaged grate; false if it is a selfie, person portrait, indoor desk, meme, blank screen, or unrelated photo.',
                '- category (string): MUST be one of: BLOCKED_DRAIN, WATERLOGGING, WATER_LEAK, GARBAGE_IN_DRAIN, STAGNANT_WATER, DAMAGED_GRATE, OTHER.',
                '- severity (string): MUST be one of: LOW, MEDIUM, HIGH, CRITICAL.',
                '- title (string): short clear issue title (max 80 chars). Empty string if isValidCivicIssue is false.',
                '- description (string): concise 1-2 sentence description of the visible water/drainage issue. Empty string if isValidCivicIssue is false.',
                '- confidence (number): value between 0 and 1.',
                '- reason (string): brief 1-sentence explanation of what was detected in the photo.'
            ].join('\n');

            const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

            const aiResponse = await fetch(geminiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{
                        parts: [
                            { text: prompt },
                            { inline_data: { mime_type: mimeType, data: base64Data } }
                        ]
                    }],
                    generationConfig: {
                        responseMimeType: 'application/json',
                        temperature: 0.2
                    }
                })
            });

            if (!aiResponse.ok) {
                return res.json({ enabled: false, message: 'Using local in-browser AI verification.' });
            }

            const aiPayload = await aiResponse.json();
            const rawText = aiPayload?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!rawText) {
                return res.json({ enabled: false, message: 'Using local in-browser AI verification.' });
            }

            const parsed = JSON.parse(rawText);
            const isValid = Boolean(parsed.isValidCivicIssue);
            const category = ALLOWED_AI_CATEGORIES.has(parsed.category) ? parsed.category : 'OTHER';
            const severity = ALLOWED_AI_SEVERITIES.has(parsed.severity) ? parsed.severity : 'MEDIUM';
            const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0.75));

            return res.json({
                enabled: true,
                analysis: {
                    isValidCivicIssue: isValid,
                    category,
                    severity,
                    title: isValid ? String(parsed.title || '').slice(0, 150) : '',
                    description: isValid ? String(parsed.description || '').slice(0, 500) : '',
                    confidence,
                    reason: String(parsed.reason || '')
                }
            });
        } catch (err) {
            console.error('Error in /api/analyze-image:', err);
            return res.json({ enabled: false, message: 'Using local in-browser AI verification.' });
        }
    }
);


// =========================
// CREATE ISSUE
// =========================

app.post(
    '/api/issues',
    authenticate,
    upload.single('image'),
    (req, res) => {

        const {
            category,
            title,
            description,
            severity,
            campus_zone,
            water_point_code,
            latitude,
            longitude,
            address
        } = req.body;


        const lat = parseFloat(latitude);
        const lon = parseFloat(longitude);

        if (!category || !title || !address || !String(address).trim()) {
            if (req.file) {
                fs.unlink(
                    req.file.path,
                    () => {}
                );
            }

            return res.status(400).json({
                error: 'Required issue information (category, title, address) is missing'
            });
        }

        if (
            latitude === undefined ||
            latitude === null ||
            latitude === '' ||
            longitude === undefined ||
            longitude === null ||
            longitude === '' ||
            isNaN(lat) ||
            isNaN(lon) ||
            !isFinite(lat) ||
            !isFinite(lon) ||
            lat < -90 ||
            lat > 90 ||
            lon < -180 ||
            lon > 180 ||
            (lat === 0 && lon === 0)
        ) {
            if (req.file) {
                fs.unlink(
                    req.file.path,
                    () => {}
                );
            }

            return res.status(400).json({
                error: 'Valid numeric latitude (-90 to 90) and longitude (-180 to 180) coordinates are required'
            });
        }

        const safeAddress = String(address).trim().substring(0, 500);


        db.query(
            `SELECT *
             FROM issues
             WHERE category = ?
             AND status != 'RESOLVED'`,
            [category],
            (
                err,
                existingIssues
            ) => {

                if (err) {

                    if (req.file) {

                        fs.unlink(
                            req.file.path,
                            () => {}
                        );

                    }

                    return res.status(500).json({
                        error:
                            'Database check failed'
                    });

                }


                const forceSubmit = req.body.force === 'true' || req.body.force === true;

                if (!forceSubmit) {
                    for (
                        const issue
                        of existingIssues
                    ) {

                        const distance =
                            getDistanceMeters(
                                lat,
                                lon,
                                parseFloat(
                                    issue.latitude
                                ),
                                parseFloat(
                                    issue.longitude
                                )
                            );


                        if (
                            distance <= 50
                        ) {

                            if (req.file) {

                                fs.unlink(
                                    req.file.path,
                                    () => {}
                                );

                            }

                            db.query(
                                `INSERT INTO issue_upvotes
                                (
                                    issue_id,
                                    user_id
                                )
                                VALUES (?, ?)`,
                                [
                                    issue.id,
                                    req.user.id
                                ],
                                (upvoteErr) => {

                                    if (upvoteErr) {

                                        if (
                                            upvoteErr.code ===
                                            'ER_DUP_ENTRY'
                                        ) {

                                            return res.json({
                                                merged:
                                                    true,
                                                message:
                                                    `A nearby ${category} was already reported (${Math.round(distance)}m away). You have already upvoted this issue.`,
                                                issueId:
                                                    issue.id
                                            });

                                        }

                                        return res.status(500).json({
                                            error:
                                                'Failed to record upvote'
                                        });

                                    }

                                    db.query(
                                        `UPDATE issues
                                         SET upvote_count =
                                             upvote_count + 1
                                         WHERE id = ?`,
                                        [issue.id],
                                        () => {

                                            return res.json({
                                                merged:
                                                    true,
                                                message:
                                                    `A nearby ${category} was already reported (${Math.round(distance)}m away). Your report was added as an upvote.`,
                                                issueId:
                                                    issue.id
                                            });

                                        }
                                    );

                                }
                            );

                            return;

                        }

                    }
                }


                const safeZone = String(campus_zone || 'General Campus').trim().substring(0, 100);
                const safePointCode = water_point_code ? String(water_point_code).trim().substring(0, 30) : null;
                const safeSeverity = severity || 'MEDIUM';

                db.query(
                    `INSERT INTO issues
                    (
                        user_id,
                        category,
                        title,
                        description,
                        severity,
                        campus_zone,
                        water_point_code,
                        latitude,
                        longitude,
                        address
                    )
                    VALUES
                    (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        req.user.id,
                        category,
                        title,
                        description || '',
                        safeSeverity,
                        safeZone,
                        safePointCode,
                        lat,
                        lon,
                        safeAddress
                    ],
                    (
                        insertErr,
                        result
                    ) => {

                        if (insertErr) {

                            if (req.file) {

                                fs.unlink(
                                    req.file.path,
                                    () => {}
                                );

                            }

                            console.error(
                                insertErr
                            );

                            return res.status(500).json({
                                error:
                                    'Failed to record issue'
                            });

                        }


                        const issueId =
                            result.insertId;


                        if (!req.file) {
                            return res.json({
                                merged: false,
                                message: 'Water & drainage health log submitted successfully!',
                                issueId
                            });
                        }


                        const imagePath =
                            `/uploads/${req.file.filename}`;


                        db.query(
                            `INSERT INTO issue_images
                            (
                                issue_id,
                                image_path
                            )
                            VALUES (?, ?)`,
                            [
                                issueId,
                                imagePath
                            ],
                            imageErr => {

                                if (imageErr) {

                                    console.error(
                                        imageErr
                                    );

                                    return res.status(500).json({
                                        error:
                                            'Issue created but image could not be saved'
                                    });

                                }


                                res.json({
                                    merged: false,
                                    message: 'Water & drainage health log submitted successfully!',
                                    issueId
                                });

                            }
                        );

                    }
                );

            }
        );

    }
);


// =========================
// GET ALL ISSUES
// =========================

app.get(
    '/api/issues',
    (req, res) => {

        const {
            category,
            status,
            zone,
            severity
        } = req.query;


        let query =
            `SELECT
                issues.*,
                users.name AS reporter_name,
                (
                    SELECT image_path
                    FROM issue_images
                    WHERE issue_images.issue_id =
                          issues.id
                    ORDER BY issue_images.id ASC
                    LIMIT 1
                ) AS image_path
             FROM issues
             JOIN users
                ON issues.user_id = users.id
             WHERE 1 = 1`;


        const params = [];


        if (category) {

            query +=
                ` AND issues.category = ?`;

            params.push(
                category
            );

        }


        if (status) {

            query +=
                ` AND issues.status = ?`;

            params.push(
                status
            );

        }

        if (zone) {

            query +=
                ` AND issues.campus_zone = ?`;

            params.push(
                zone
            );

        }

        if (severity && severity.toUpperCase() !== 'RECENT') {

            query +=
                ` AND UPPER(issues.severity) = UPPER(?)`;

            params.push(
                severity
            );

        }


        if (severity && severity.toUpperCase() === 'RECENT') {
            query +=
                ` ORDER BY
                    issues.created_at DESC,
                    issues.id DESC`;
        } else {
            query +=
                ` ORDER BY
                    CASE UPPER(issues.severity)
                        WHEN 'CRITICAL' THEN 1
                        WHEN 'HIGH' THEN 2
                        WHEN 'MEDIUM' THEN 3
                        WHEN 'LOW' THEN 4
                        ELSE 5
                    END ASC,
                    issues.created_at DESC,
                    issues.id DESC`;
        }


        db.query(
            query,
            params,
            (err, rows) => {

                if (err) {

                    return res.status(500).json({
                        error:
                            'Failed to fetch issues'
                    });

                }


                res.json(rows);

            }
        );

    }
);


// =========================
// GET SINGLE ISSUE
// =========================

app.get(
    '/api/issues/:id',
    (req, res) => {

        db.query(
            `SELECT
                issues.*,
                users.name AS reporter_name,
                (
                    SELECT image_path
                    FROM issue_images
                    WHERE issue_images.issue_id =
                          issues.id
                    ORDER BY issue_images.id ASC
                    LIMIT 1
                ) AS image_path
             FROM issues
             JOIN users
                ON issues.user_id = users.id
             WHERE issues.id = ?`,
            [req.params.id],
            (err, rows) => {

                if (err) {

                    return res.status(500).json({
                        error:
                            'Failed to fetch issue'
                    });

                }


                if (
                    rows.length === 0
                ) {

                    return res.status(404).json({
                        error:
                            'Issue not found'
                    });

                }


                res.json(
                    rows[0]
                );

            }
        );

    }
);


// =========================
// MY ISSUES
// =========================

app.get(
    '/api/my-issues',
    authenticate,
    (req, res) => {

        db.query(
            `SELECT
                issues.*,
                (
                    SELECT image_path
                    FROM issue_images
                    WHERE issue_images.issue_id =
                          issues.id
                    ORDER BY issue_images.id ASC
                    LIMIT 1
                ) AS image_path
             FROM issues
             WHERE user_id = ?
             ORDER BY id DESC`,
            [req.user.id],
            (err, rows) => {

                if (err) {

                    return res.status(500).json({
                        error:
                            'Failed to fetch your issues'
                    });

                }


                res.json(rows);

            }
        );

    }
);


// =========================
// EDIT OWN ISSUE
// =========================

app.put(
    '/api/issues/:id',
    authenticate,
    (req, res) => {

        const {
            category,
            title,
            description,
            severity,
            address
        } = req.body;


        db.query(
            `UPDATE issues
             SET
                category = ?,
                title = ?,
                description = ?,
                severity = ?,
                address = ?
             WHERE id = ?
             AND user_id = ?`,
            [
                category,
                title,
                description,
                severity,
                address,
                req.params.id,
                req.user.id
            ],
            (err, result) => {

                if (err) {

                    return res.status(500).json({
                        error:
                            'Failed to update issue'
                    });

                }


                if (
                    result.affectedRows === 0
                ) {

                    return res.status(404).json({
                        error:
                            'Issue not found or not owned by you'
                    });

                }


                res.json({
                    message:
                        'Issue updated successfully'
                });

            }
        );

    }
);


// =========================
// DELETE OWN ISSUE
// =========================

app.delete(
    '/api/issues/:id',
    authenticate,
    (req, res) => {

        db.query(
            `DELETE FROM issues
             WHERE id = ?
             AND user_id = ?`,
            [
                req.params.id,
                req.user.id
            ],
            (err, result) => {

                if (err) {

                    return res.status(500).json({
                        error:
                            'Failed to delete issue'
                    });

                }


                if (
                    result.affectedRows === 0
                ) {

                    return res.status(404).json({
                        error:
                            'Issue not found or not owned by you'
                    });

                }


                res.json({
                    message:
                        'Issue deleted successfully'
                });

            }
        );

    }
);


// =========================
// CITIZEN STATUS
// =========================

app.put(
    '/api/issues/:id/status',
    authenticate,
    (req, res) => {

        const {
            status
        } = req.body;


        const allowedStatuses = [
            'OPEN',
            'IN_PROGRESS',
            'RESOLVED'
        ];


        if (
            !allowedStatuses.includes(
                status
            )
        ) {

            return res.status(400).json({
                error:
                    'Invalid status'
            });

        }


        db.query(
            `UPDATE issues
             SET status = ?
             WHERE id = ?
             AND user_id = ?`,
            [
                status,
                req.params.id,
                req.user.id
            ],
            (err, result) => {

                if (err) {

                    return res.status(500).json({
                        error:
                            'Failed to update status'
                    });

                }


                if (
                    result.affectedRows === 0
                ) {

                    return res.status(404).json({
                        error:
                            'Issue not found or not owned by you'
                    });

                }


                res.json({
                    message:
                        `Status changed to ${status}`
                });

            }
        );

    }
);


// =========================
// UPVOTE
// =========================

app.post(
    '/api/issues/:id/upvote',
    authenticate,
    (req, res) => {

        db.query(
            `INSERT INTO issue_upvotes
            (
                issue_id,
                user_id
            )
            VALUES (?, ?)`,
            [
                req.params.id,
                req.user.id
            ],
            err => {

                if (err) {

                    if (
                        err.code ===
                        'ER_DUP_ENTRY'
                    ) {

                        return res.status(400).json({
                            error:
                                'You already upvoted this issue'
                        });

                    }


                    return res.status(500).json({
                        error:
                            'Failed to upvote'
                    });

                }


                db.query(
                    `UPDATE issues
                     SET upvote_count =
                         upvote_count + 1
                     WHERE id = ?`,
                    [req.params.id],
                    updateErr => {

                        if (updateErr) {

                            return res.status(500).json({
                                error:
                                    'Failed to update upvote count'
                            });

                        }


                        res.json({
                            message:
                                'Issue upvoted successfully'
                        });

                    }
                );

            }
        );

    }
);


// =========================
// CHECK UPVOTE
// =========================

app.get(
    '/api/issues/:id/upvote-status',
    authenticate,
    (req, res) => {

        db.query(
            `SELECT id
             FROM issue_upvotes
             WHERE issue_id = ?
             AND user_id = ?
             LIMIT 1`,
            [
                req.params.id,
                req.user.id
            ],
            (err, rows) => {

                if (err) {

                    return res.status(500).json({
                        error:
                            'Failed to check upvote status'
                    });

                }


                res.json({
                    upvoted:
                        rows.length > 0
                });

            }
        );

    }
);


// =========================
// GET COMMENTS
// =========================

app.get(
    '/api/issues/:issueId/comments',
    (req, res) => {

        db.query(
            `SELECT
                issue_comments.id,
                issue_comments.issue_id,
                issue_comments.user_id,
                issue_comments.comment,
                issue_comments.created_at,
                users.name AS user_name
             FROM issue_comments
             JOIN users
                ON issue_comments.user_id =
                   users.id
             WHERE issue_comments.issue_id = ?
             ORDER BY
                issue_comments.created_at ASC`,
            [
                req.params.issueId
            ],
            (err, rows) => {

                if (err) {

                    console.error(err);

                    return res.status(500).json({
                        error:
                            'Failed to load comments'
                    });

                }


                res.json(rows);

            }
        );

    }
);


// =========================
// ADD COMMENT
// =========================

app.post(
    '/api/issues/:issueId/comments',
    authenticate,
    (req, res) => {

        const comment =
            String(
                req.body.comment || ''
            ).trim();


        if (!comment) {

            return res.status(400).json({
                error:
                    'Comment cannot be empty'
            });

        }


        if (
            comment.length > 500
        ) {

            return res.status(400).json({
                error:
                    'Comment is too long'
            });

        }


        db.query(
            `SELECT id
             FROM issues
             WHERE id = ?`,
            [
                req.params.issueId
            ],
            (
                issueErr,
                issues
            ) => {

                if (issueErr) {

                    return res.status(500).json({
                        error:
                            'Database error'
                    });

                }


                if (
                    issues.length === 0
                ) {

                    return res.status(404).json({
                        error:
                            'Issue not found'
                    });

                }


                db.query(
                    `INSERT INTO issue_comments
                    (
                        issue_id,
                        user_id,
                        comment
                    )
                    VALUES (?, ?, ?)`,
                    [
                        req.params.issueId,
                        req.user.id,
                        comment
                    ],
                    (
                        err,
                        result
                    ) => {

                        if (err) {

                            console.error(
                                err
                            );

                            return res.status(500).json({
                                error:
                                    'Failed to add comment'
                            });

                        }


                        res.json({

                            message:
                                'Comment added successfully',

                            commentId:
                                result.insertId

                        });

                    }
                );

            }
        );

    }
);


// =========================
// DELETE COMMENT
// =========================

app.delete(
    '/api/issues/:issueId/comments/:commentId',
    authenticate,
    (req, res) => {

        db.query(
            `SELECT
                issue_comments.id,
                issue_comments.user_id
                    AS comment_user_id,
                issues.user_id
                    AS issue_owner_id
             FROM issue_comments
             JOIN issues
                ON issue_comments.issue_id =
                   issues.id
             WHERE issue_comments.id = ?
             AND issue_comments.issue_id = ?`,
            [
                req.params.commentId,
                req.params.issueId
            ],
            (err, rows) => {

                if (err) {

                    return res.status(500).json({
                        error:
                            'Database error'
                    });

                }


                if (
                    rows.length === 0
                ) {

                    return res.status(404).json({
                        error:
                            'Comment not found'
                    });

                }


                const comment =
                    rows[0];


                const isCommentAuthor =
                    Number(
                        comment.comment_user_id
                    ) ===
                    Number(
                        req.user.id
                    );


                const isIssueOwner =
                    Number(
                        comment.issue_owner_id
                    ) ===
                    Number(
                        req.user.id
                    );


                if (
                    !isCommentAuthor &&
                    !isIssueOwner
                ) {

                    return res.status(403).json({
                        error:
                            'Only the comment author or issue owner can delete this comment'
                    });

                }


                db.query(
                    `DELETE FROM issue_comments
                     WHERE id = ?
                     AND issue_id = ?`,
                    [
                        req.params.commentId,
                        req.params.issueId
                    ],
                    deleteErr => {

                        if (deleteErr) {

                            return res.status(500).json({
                                error:
                                    'Failed to delete comment'
                            });

                        }


                        res.json({
                            message:
                                'Comment deleted successfully'
                        });

                    }
                );

            }
        );

    }
);


// =========================
// ADMIN STATS
// =========================

app.get(
    '/api/admin/stats',
    authenticate,
    (req, res) => {

        if (req.user.role !== 'ADMIN') {
            return res.status(403).json({
                error: 'Admins only'
            });
        }

        db.query(
            `SELECT
                SUM(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) AS openCount,
                SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgressCount,
                SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END) AS resolvedCount,
                COUNT(*) AS totalIssues,
                SUM(CASE WHEN latitude IS NOT NULL AND longitude IS NOT NULL AND latitude != 0 AND longitude != 0 THEN 1 ELSE 0 END) AS geotaggedCount,
                ROUND(AVG(CASE WHEN in_progress_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, created_at, in_progress_at) / 60.0 ELSE NULL END), 1) AS avgResponseHours,
                ROUND(AVG(CASE WHEN resolved_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, created_at, resolved_at) / 60.0 ELSE NULL END), 1) AS avgResolutionHours
             FROM issues`,
            [],
            (err, rows) => {
                if (err) {
                    return res.status(500).json({
                        error: 'Failed to load statistics'
                    });
                }

                const r = rows[0] || {};
                const total = Number(r.totalIssues || 0);
                const geotagged = Number(r.geotaggedCount || 0);
                const geotagAccuracyPct = total > 0 ? Math.round((geotagged / total) * 100) : 100;

                db.query(
                    `SELECT COUNT(*) AS waterPointsCount FROM campus_water_points`,
                    [],
                    (wpErr, wpRows) => {
                        const waterPointsCount = (!wpErr && wpRows && wpRows[0]) ? Number(wpRows[0].waterPointsCount || 0) : 0;
                        res.json({
                            OPEN: Number(r.openCount || 0),
                            IN_PROGRESS: Number(r.inProgressCount || 0),
                            RESOLVED: Number(r.resolvedCount || 0),
                            totalIssues: total,
                            geotaggedCount: geotagged,
                            geotagAccuracyPct,
                            avgResponseHours: r.avgResponseHours !== null ? Number(r.avgResponseHours) : 0,
                            avgResolutionHours: r.avgResolutionHours !== null ? Number(r.avgResolutionHours) : 0,
                            waterPointsCount
                        });
                    }
                );
            }
        );
    }
);


// =========================
// CAMPUS WATER POINTS & PUBLIC METRICS
// =========================

app.get('/api/water-points', (req, res) => {
    db.query(
        `SELECT * FROM campus_water_points ORDER BY campus_zone ASC, point_code ASC`,
        [],
        (err, rows) => {
            if (err) {
                return res.status(500).json({ error: 'Failed to load campus water points' });
            }
            res.json(rows);
        }
    );
});

app.post('/api/water-points', authenticate, (req, res) => {
    if (req.user.role !== 'ADMIN') {
        return res.status(403).json({ error: 'Admins only' });
    }
    const { point_code, name, point_type, campus_zone, latitude, longitude, health_status } = req.body;
    if (!point_code || !name || !point_type || !campus_zone || latitude === undefined || longitude === undefined) {
        return res.status(400).json({ error: 'All water point fields are required' });
    }
    db.query(
        `INSERT INTO campus_water_points (point_code, name, point_type, campus_zone, latitude, longitude, health_status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            String(point_code).trim().toUpperCase(),
            String(name).trim(),
            point_type,
            String(campus_zone).trim(),
            parseFloat(latitude),
            parseFloat(longitude),
            health_status || 'HEALTHY'
        ],
        (err, result) => {
            if (err) {
                return res.status(500).json({ error: 'Failed to register water point (code may already exist)' });
            }
            res.json({ message: 'Campus water/drainage point digitized successfully', id: result.insertId });
        }
    );
});

app.get('/api/metrics', (req, res) => {
    db.query(
        `SELECT
            COUNT(*) AS totalIssues,
            SUM(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) AS openIssues,
            SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgressIssues,
            SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END) AS resolvedIssues,
            SUM(CASE WHEN latitude IS NOT NULL AND longitude IS NOT NULL AND latitude != 0 AND longitude != 0 THEN 1 ELSE 0 END) AS geotaggedCount,
            ROUND(AVG(CASE WHEN in_progress_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, created_at, in_progress_at) / 60.0 ELSE NULL END), 1) AS avgResponseHours,
            ROUND(AVG(CASE WHEN resolved_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, created_at, resolved_at) / 60.0 ELSE NULL END), 1) AS avgResolutionHours
         FROM issues`,
        [],
        (err, rows) => {
            if (err) {
                return res.status(500).json({ error: 'Failed to load portal metrics' });
            }
            const r = rows[0] || {};
            const total = Number(r.totalIssues || 0);
            const geotagged = Number(r.geotaggedCount || 0);
            db.query(`SELECT COUNT(*) AS waterPointsCount FROM campus_water_points`, [], (wpErr, wpRows) => {
                const waterPointsCount = (!wpErr && wpRows && wpRows[0]) ? Number(wpRows[0].waterPointsCount || 0) : 0;
                res.json({
                    totalIssues: total,
                    openIssues: Number(r.openIssues || 0),
                    inProgressIssues: Number(r.inProgressIssues || 0),
                    resolvedIssues: Number(r.resolvedIssues || 0),
                    geotagAccuracyPct: total > 0 ? Math.round((geotagged / total) * 100) : 100,
                    avgResponseHours: r.avgResponseHours !== null ? Number(r.avgResponseHours) : 0,
                    avgResolutionHours: r.avgResolutionHours !== null ? Number(r.avgResolutionHours) : 0,
                    waterPointsCount
                });
            });
        }
    );
});

app.get('/api/network-info', (req, res) => {
    const ifaces = Object.values(os.networkInterfaces()).flat().filter(
        (i) => i && i.family === 'IPv4' && !i.internal
    );
    const preferred = ifaces.find((i) => i.address.startsWith('192.168.') || i.address.startsWith('10.')) || ifaces[0];
    const lanIp = preferred ? preferred.address : 'localhost';
    res.json({
        lanIp,
        lanOrigin: `http://${lanIp}:${PORT}`
    });
});

app.get('/api/weather-risk', async (req, res) => {
    try {
        let temperatureC = null;
        let currentRainMm = 0;
        let maxRainProb24h = 0;

        try {
            const wxRes = await fetch(
                'https://api.open-meteo.com/v1/forecast?latitude=13.1337&longitude=77.5682&current=temperature_2m,precipitation,rain&hourly=precipitation_probability,rain&forecast_days=1&timezone=Asia%2FKolkata',
                { signal: AbortSignal.timeout(6000) }
            );
            if (wxRes.ok) {
                const wx = await wxRes.json();
                temperatureC = wx.current?.temperature_2m ?? null;
                currentRainMm = Number(wx.current?.rain ?? wx.current?.precipitation ?? 0);
                const probs = Array.isArray(wx.hourly?.precipitation_probability)
                    ? wx.hourly.precipitation_probability
                    : [];
                maxRainProb24h = probs.length ? Math.max(...probs.map((p) => Number(p) || 0)) : 0;
            }
        } catch (wxErr) {
            console.warn('[WeatherRisk] Open-Meteo fetch skipped:', wxErr.message);
        }

        db.query(
            `SELECT campus_zone, COUNT(*) AS openCount
             FROM issues
             WHERE status != 'RESOLVED'
               AND category IN ('BLOCKED_DRAIN', 'WATERLOGGING', 'DAMAGED_GRATE', 'GARBAGE_IN_DRAIN')
             GROUP BY campus_zone
             ORDER BY openCount DESC`,
            [],
            (err, rows) => {
                if (err) {
                    return res.status(500).json({ error: 'Failed to evaluate drainage risk' });
                }

                const atRiskZones = (rows || []).map((r) => ({
                    zone: r.campus_zone || 'Campus',
                    openCount: Number(r.openCount || 0)
                }));

                const totalOpenDrains = atRiskZones.reduce((acc, z) => acc + z.openCount, 0);
                let riskLevel = 'LOW';
                if ((currentRainMm > 0 || maxRainProb24h >= 50) && totalOpenDrains > 0) {
                    riskLevel = 'HIGH';
                } else if (totalOpenDrains > 0 || maxRainProb24h >= 40) {
                    riskLevel = 'MODERATE';
                }

                res.json({
                    location: 'BMSIT&M Campus, Yelahanka, Bengaluru',
                    temperatureC,
                    currentRainMm,
                    maxRainProb24h,
                    totalOpenDrains,
                    atRiskZones,
                    riskLevel
                });
            }
        );
    } catch (e) {
        res.status(500).json({ error: 'Weather risk service error' });
    }
});


// =========================
// ADMIN STATUS
// =========================

app.put(
    '/api/admin/issues/:id/status',
    authenticate,
    (req, res) => {

        if (req.user.role !== 'ADMIN') {
            return res.status(403).json({
                error: 'Admins only'
            });
        }

        const {
            status,
            assigned_to,
            assigned_phone,
            work_progress,
            maintenance_notes
        } = req.body;

        const allowedStatuses = [
            'OPEN',
            'IN_PROGRESS',
            'RESOLVED'
        ];

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({
                error: 'Invalid status'
            });
        }

        const safeAssigned = assigned_to !== undefined ? (assigned_to ? String(assigned_to).trim().substring(0, 120) : null) : undefined;
        const safePhone = assigned_phone !== undefined ? (assigned_phone ? String(assigned_phone).trim().substring(0, 30) : null) : undefined;
        const parsedProgress = Number(work_progress);
        const safeProgress = Number.isFinite(parsedProgress) ? Math.max(0, Math.min(100, Math.round(parsedProgress))) : 25;
        const safeNotes = maintenance_notes !== undefined ? (maintenance_notes ? String(maintenance_notes).trim() : null) : undefined;

        let setClauses = ['status = ?'];
        const params = [status];

        if (status === 'IN_PROGRESS') {
            setClauses.push('in_progress_at = COALESCE(in_progress_at, NOW())');
            setClauses.push('resolved_at = NULL');
            setClauses.push('work_progress = ?');
            params.push(safeProgress);
        } else if (status === 'RESOLVED') {
            setClauses.push('in_progress_at = COALESCE(in_progress_at, NOW())');
            setClauses.push('resolved_at = COALESCE(resolved_at, NOW())');
            setClauses.push('work_progress = 100');
        } else if (status === 'OPEN') {
            setClauses.push('resolved_at = NULL');
            setClauses.push('assigned_to = NULL');
            setClauses.push('assigned_phone = NULL');
            setClauses.push('work_progress = 0');
        }

        if (status !== 'OPEN' && safeAssigned !== undefined) {
            setClauses.push('assigned_to = ?');
            params.push(safeAssigned);
        }

        if (status !== 'OPEN' && safePhone !== undefined) {
            setClauses.push('assigned_phone = ?');
            params.push(safePhone);
        }

        if (safeNotes !== undefined) {
            setClauses.push('maintenance_notes = ?');
            params.push(safeNotes);
        }

        params.push(req.params.id);

        db.query(
            `UPDATE issues
             SET ${setClauses.join(', ')}
             WHERE id = ?`,
            params,
            (err, result) => {
                if (err) {
                    return res.status(500).json({
                        error: 'Failed to update status'
                    });
                }

                if (result.affectedRows === 0) {
                    return res.status(404).json({
                        error: 'Issue not found'
                    });
                }

                res.json({
                    message: `Health log updated to ${status}`
                });

                if ((status === 'IN_PROGRESS' || status === 'RESOLVED') && process.env.EMAIL_USER && process.env.EMAIL_PASSWORD) {
                    db.query(
                        `SELECT u.email, u.name, i.title, i.address
                         FROM issues i
                         JOIN users u ON i.user_id = u.id
                         WHERE i.id = ? LIMIT 1`,
                        [req.params.id],
                        async (infoErr, infoRows) => {
                            if (infoErr || !infoRows || !infoRows.length) return;
                            const { email, name, title, address } = infoRows[0];
                            if (!email) return;
                            try {
                                await transporter.sendMail({
                                    from: `"AquaLog Campus Portal" <${process.env.EMAIL_USER}>`,
                                    to: email,
                                    subject: `AquaLog Update: "${title}" is now ${status.replace('_', ' ')}`,
                                    text: `Hi ${name || 'Reporter'},\n\nYour campus water/drainage log "${title}"${address ? ` (${address})` : ''} has been updated to: ${status.replace('_', ' ')}.\n\nThank you for helping keep our campus clean and flood-safe!\n— AquaLog Team`
                                });
                            } catch (mailErr) {
                                console.warn('[StatusMail] Failed to send notification:', mailErr.message);
                            }
                        }
                    );
                }
            }
        );
    }
);


// =========================
// UPDATE PROFILE
// =========================

app.put(
    '/api/profile',
    authenticate,
    upload.single('profilePhoto'),
    (req, res) => {

        const newName =
            String(
                req.body.name || ''
            ).trim();


        if (!newName) {

            if (req.file) {

                fs.unlink(
                    req.file.path,
                    () => {}
                );

            }

            return res.status(400).json({
                error:
                    'Name is required'
            });

        }


        if (
            newName.length < 2
        ) {

            if (req.file) {

                fs.unlink(
                    req.file.path,
                    () => {}
                );

            }

            return res.status(400).json({
                error:
                    'Name must contain at least 2 characters'
            });

        }


        if (
            newName.length > 100
        ) {

            if (req.file) {

                fs.unlink(
                    req.file.path,
                    () => {}
                );

            }

            return res.status(400).json({
                error:
                    'Name must be less than 100 characters'
            });

        }


        db.query(
            `SELECT
                profile_photo
             FROM users
             WHERE id = ?`,
            [
                req.user.id
            ],
            (
                selectErr,
                rows
            ) => {

                if (selectErr) {

                    if (req.file) {

                        fs.unlink(
                            req.file.path,
                            () => {}
                        );

                    }

                    return res.status(500).json({
                        error:
                            'Failed to load profile'
                    });

                }


                if (
                    rows.length === 0
                ) {

                    if (req.file) {

                        fs.unlink(
                            req.file.path,
                            () => {}
                        );

                    }

                    return res.status(404).json({
                        error:
                            'User not found'
                    });

                }


                const oldPhoto =
                    rows[0].profile_photo ||
                    null;


                let newPhoto =
                    oldPhoto;


                if (req.file) {

                    newPhoto =
                        `/uploads/${req.file.filename}`;

                }


                db.query(
                    `UPDATE users
                     SET
                        name = ?,
                        profile_photo = ?
                     WHERE id = ?`,
                    [
                        newName,
                        newPhoto,
                        req.user.id
                    ],
                    (
                        updateErr,
                        result
                    ) => {

                        if (updateErr) {

                            if (req.file) {

                                fs.unlink(
                                    req.file.path,
                                    () => {}
                                );

                            }

                            console.error(
                                updateErr
                            );

                            return res.status(500).json({
                                error:
                                    'Failed to update profile'
                            });

                        }


                        if (
                            result.affectedRows === 0
                        ) {

                            if (req.file) {

                                fs.unlink(
                                    req.file.path,
                                    () => {}
                                );

                            }

                            return res.status(404).json({
                                error:
                                    'User not found'
                            });

                        }


                        // Remove old photo after
                        // the new one is saved.
                        if (
                            req.file &&
                            oldPhoto
                        ) {

                            const oldFile =
                                path.join(
                                    __dirname,
                                    oldPhoto.replace(
                                        '/uploads/',
                                        'uploads/'
                                    )
                                );


                            if (
                                fs.existsSync(
                                    oldFile
                                )
                            ) {

                                fs.unlink(
                                    oldFile,
                                    () => {}
                                );

                            }

                        }


                        res.json({

                            message:
                                'Profile updated successfully',

                            user: {

                                id:
                                    req.user.id,

                                name:
                                    newName,

                                role:
                                    req.user.role,

                                profile_photo:
                                    newPhoto

                            }

                        });

                    }
                );

            }
        );

    }
);


// =========================
// MULTER ERRORS
// =========================

app.use(
    (
        err,
        req,
        res,
        next
    ) => {

        if (
            err instanceof
            multer.MulterError
        ) {

            if (
                err.code ===
                'LIMIT_FILE_SIZE'
            ) {

                return res.status(400).json({
                    error:
                      'Image must be smaller than 20MB'
                });

            }


            return res.status(400).json({
                error:
                    err.message
            });

        }


        if (err) {

            console.error('Unhandled error:', err);

            if (err.message && (err.message.includes('allowed') || err.message.includes('SVG'))) {
                return res.status(400).json({
                    error: err.message
                });
            }

            const statusCode = err.status || err.statusCode || 500;

            return res.status(statusCode).json({
                error:
                    statusCode < 500
                        ? err.message
                        : 'Internal server error'
            });

        }


        next();

    }
);


// =========================
// START SERVER
// =========================

if (!process.env.VERCEL) {
    app.listen(
        PORT,
        () => {

            console.log(
                `AquaLog - Campus Water Body & Drainage Health Log Portal running on http://localhost:${PORT}`
            );

            console.log(
                'Photo upload is enabled.'
            );

        }
    );
}

module.exports = app;