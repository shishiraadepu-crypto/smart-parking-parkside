# Smart Parking Management System

A full-stack backend application built with **Node.js, Express.js (CommonJS), MongoDB/Mongoose, bcryptjs, and JWT**, paired with a lightweight vanilla HTML/CSS/JS dashboard served from `public/`.

---

## Features & Syllabus Coverage

- **Modular MVC Architecture**: `config/`, `models/`, `controllers/`, `routes/`, `middleware/`, `utils/`, `public/`
- **Express.js Modular Routing**: Separate routers for `/api/auth`, `/api/vehicles`, `/api/slots`, `/api/reservations`, `/api/parking`, and `/api/reports`
- **RESTful Validation & Consistent JSON**: Every API response follows `{ success, message, data }` with appropriate HTTP status codes (`200`, `201`, `400`, `401`, `403`, `404`, `409`, `500`)
- **Authentication & RBAC**: `bcryptjs` password hashing, JWT Bearer auth (`protect`), and `authorizeRoles(...roles)` for `admin`, `staff`, and `user`
- **Async File Logging (`fs.promises`)**: Non-blocking writes to `logs/activity.log` and `logs/error.log` with automatic secret/token/password redaction
- **Streams & CSV Export**: `GET /api/reports/export` (admin-only) pipes a MongoDB cursor (Readable stream) through a custom Node.js `Transform` stream directly to the HTTP response
- **MongoDB Search, Filter & Sort**: Case-insensitive `$regex` search, filtering (`status`, `vehicleCategory`, `area`, `floor`), and allowlisted sorting on `GET /api/slots`
- **Conflict Prevention**: Blocks overlapping active reservations and double-occupancy entries with `409 Conflict`
- **Entry & Exit Tracking**: Records vehicle entry/exit, calculates `durationMinutes`, completes linked reservations, and updates slot status

---

## Project Structure

```text
BDF_PROJECT_TERM2/
├── config/
│   └── db.js
├── controllers/
│   ├── authController.js
│   ├── parkingController.js
│   ├── reportController.js
│   ├── reservationController.js
│   ├── slotController.js
│   └── vehicleController.js
├── logs/                    # Auto-created at runtime (activity.log, error.log)
├── middleware/
│   ├── authMiddleware.js
│   ├── errorMiddleware.js
│   ├── loggerMiddleware.js
│   ├── roleMiddleware.js
│   └── validateMiddleware.js
├── models/
│   ├── ParkingSlot.js
│   ├── ParkingTransaction.js
│   ├── Reservation.js
│   ├── User.js
│   └── Vehicle.js
├── public/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── routes/
│   ├── authRoutes.js
│   ├── parkingRoutes.js
│   ├── reportRoutes.js
│   ├── reservationRoutes.js
│   ├── slotRoutes.js
│   └── vehicleRoutes.js
├── utils/
│   ├── apiError.js
│   ├── csvStream.js
│   ├── fileLogger.js
│   └── response.js
├── .env.example
├── .gitignore
├── package.json
├── seed.js
└── server.js
```

---

## Setup Instructions

### 1. Prerequisites
- **Node.js** v18+ (tested on Node v24)
- **MongoDB** (local MongoDB service or MongoDB Atlas connection URI)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your values:
```bash
copy .env.example .env
```

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/smart_parking
JWT_SECRET=replace_with_a_long_random_secret_key
JWT_EXPIRES_IN=1d
```

### 4. Seed the Database
```bash
npm run seed
```

Running `npm run seed` clears existing collections and populates:
- **6 user accounts** (`admin`, `staff`, and `user` roles — exact emails and passwords are printed in the terminal when `seed.js` finishes)
- **24 parking slots** across **Level 1 - North Zone**, **Level 1 - South Zone**, **Level 2 - Two-Wheeler Bay**, and **EV Charging Zone** (`C-101`–`C-112`, `B-201`–`B-206`, `EV-301`–`EV-306`)
- **8 registered vehicles**, **6 reservations**, and **7 parking transactions** (5 completed, 2 active)

### 5. Run the Application
```bash
npm start
```
(Or `npm run dev` for watch mode.)

Open **http://localhost:5000** in your browser. Both the REST API and web UI run from the same Express server.

---

## Postman API Testing Guide

Set Postman environment variables:
- `baseUrl` = `http://localhost:5000`
- `token` = JWT returned from `/api/auth/login`

For protected endpoints, add header:
```text
Authorization: Bearer {{token}}
Content-Type: application/json
```

### Quick Response Format
Every JSON response (success or error) follows:
```json
{
  "success": true,
  "message": "Descriptive message",
  "data": {}
}
```

### Health Check
| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Verify server is running |

---

### 1. Auth & Users (`/api/auth`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Submit registration (created as `pending` until admin approves) |
| `POST` | `/api/auth/login` | Public | Authenticate approved user and receive JWT (`403` if `pending`/`rejected`) |
| `GET` | `/api/auth/me` | Any Auth | Fetch current user profile |
| `GET` | `/api/auth/users` | `admin` | List all users (optional `?accountStatus=pending\|approved\|rejected`) |
| `PATCH` | `/api/auth/users/:id/role` | `admin` | Update a user's role |
| `PATCH` | `/api/auth/users/:id/status` | `admin` | Approve, reject, or move a user back to pending (`approved`, `rejected`, `pending`) |

**Sample — `POST /api/auth/register`**
```json
{
  "name": "Meera Nair",
  "email": "meera.nair@mail.com",
  "password": "StrongPassword@123"
}
```

**Sample — `POST /api/auth/login`**
```json
{
  "email": "ramesh.kumar@parkingops.com",
  "password": "<password printed by npm run seed>"
}
```

**Sample — `PATCH /api/auth/users/:id/role`** (`admin`)
```json
{
  "role": "staff"
}
```

**Sample — `PATCH /api/auth/users/:id/status`** (`admin`)
```json
{
  "accountStatus": "approved"
}
```

---

### 2. Vehicles (`/api/vehicles`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/vehicles` | Any Auth | `user`: own vehicles; `staff`/`admin`: all (`?vehicleType=&search=`) |
| `GET` | `/api/vehicles/:id` | Owner / `staff` / `admin` | Get a single vehicle |
| `POST` | `/api/vehicles` | Any Auth | Register a vehicle |
| `PUT` | `/api/vehicles/:id` | Owner / `admin` | Update vehicle details |
| `DELETE` | `/api/vehicles/:id` | Owner / `admin` | Delete vehicle (blocked with `409` if active session/reservation) |

**Sample — `POST /api/vehicles`**
```json
{
  "vehicleNumber": "TS09CD5678",
  "vehicleType": "car"
}
```
Allowed `vehicleType`: `car`, `bike`, `ev`.

**Sample — `PUT /api/vehicles/:id`**
```json
{
  "vehicleNumber": "TS09CD9999",
  "vehicleType": "ev"
}
```

---

### 3. Parking Slots (`/api/slots`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/slots` | Any Auth | List slots with search, filter & sort |
| `GET` | `/api/slots/:id` | Any Auth | Get single parking slot |
| `POST` | `/api/slots` | `admin` | Create a new parking slot |
| `PUT` | `/api/slots/:id` | `admin` | Update slot fields (validates status transition) |
| `PATCH` | `/api/slots/:id/status` | `staff` / `admin` | Update slot status only (validates transition) |
| `DELETE` | `/api/slots/:id` | `admin` | Delete slot (`409` if occupied) |

**Query Example — `GET /api/slots?status=available&vehicleCategory=car&search=C-10&sort=slotCode`**
- `status`: `available`, `reserved`, `occupied`, `maintenance`
- `vehicleCategory`: `car`, `bike`, `ev`
- `area`: partial case-insensitive match
- `floor`: integer (e.g., `1`, `2`, `3`)
- `search`: case-insensitive `$regex` against `slotCode` and `area`
- `sort`: `slotCode`, `-slotCode`, `floor`, `-floor`, `area`, `-area`, `status`, `-status`, `createdAt`, `-createdAt`

**Sample — `POST /api/slots`** (`admin`)
```json
{
  "slotCode": "C-113",
  "area": "Level 1 - South Zone",
  "floor": 1,
  "vehicleCategory": "car",
  "status": "available"
}
```

**Sample — `PATCH /api/slots/:id/status`** (`staff` or `admin`)
```json
{
  "status": "maintenance"
}
```

Allowed status transitions:
- `available` → `available`, `reserved`, `occupied`, `maintenance`
- `reserved` → `reserved`, `occupied`, `available`, `maintenance`
- `occupied` → `occupied`, `available`
- `maintenance` → `maintenance`, `available`

---

### 4. Reservations (`/api/reservations`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/reservations` | Any Auth | `user`: own; `staff`/`admin`: all (`?status=confirmed`) |
| `GET` | `/api/reservations/:id` | Owner / `staff` / `admin` | Get reservation details |
| `POST` | `/api/reservations` | Any Auth | Create reservation (`409` on overlapping slot/vehicle window) |
| `PATCH` | `/api/reservations/:id/cancel` | Owner / `staff` / `admin` | Cancel reservation and release slot if unused |

**Sample — `POST /api/reservations`**
```json
{
  "vehicleId": "<VEHICLE_OBJECT_ID>",
  "slotId": "<SLOT_OBJECT_ID>",
  "startTime": "2026-12-26T10:00:00.000Z",
  "endTime": "2026-12-26T12:00:00.000Z"
}
```

---

### 5. Vehicle Entry & Exit (`/api/parking`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/parking` | `staff` / `admin` | List transactions (`?active=true` or `?active=false`) |
| `GET` | `/api/parking/:id` | `staff` / `admin` | Get single transaction |
| `POST` | `/api/parking/entry` | `staff` / `admin` | Record vehicle entry & mark slot `occupied` |
| `POST` | `/api/parking/:id/exit` | `staff` / `admin` | Close transaction, compute `durationMinutes`, free slot |

**Sample — `POST /api/parking/entry`** (`staff` or `admin`)
```json
{
  "vehicleId": "<VEHICLE_OBJECT_ID>",
  "slotId": "<SLOT_OBJECT_ID>",
  "reservationId": null
}
```

**Sample — `POST /api/parking/:id/exit`** (`staff` or `admin`)
No request body required.

---

### 6. Reports & Streaming Export (`/api/reports`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/reports/summary` | `admin` | Slot status breakdown & session totals |
| `GET` | `/api/reports/export` | `admin` | Stream parking transactions as downloadable CSV (`parking-report.csv`) |

Optional query filter on export: `?active=true` or `?active=false`.

> In Postman, use **Send and Download** on `GET /api/reports/export` to save the streamed CSV file.
