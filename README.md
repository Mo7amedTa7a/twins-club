# Twins Club - Pitch Booking System

MERN stack (JavaScript only) sports club pitch booking and deposit platform.

## Project Structure

- `server/` - Node.js, Express 4, Mongoose 8 API (`src/`) and `node:test` suite (`tests/`)
- `client/` - React, Vite, Tailwind CSS v4 (RTL Arabic-first UI)

## Setup

### 1. Environment Variables
Copy `server/.env.example` to `server/.env` and fill in the required secrets (at minimum `JWT_SECRET`, `JWT_REFRESH_SECRET`, `TELEGRAM_BOT_TOKEN`, and `TELEGRAM_ADMIN_CHAT_ID`).
Optionally copy `client/.env.example` to `client/.env` if deploying the frontend on a different origin than the API.

### 2. Install Dependencies
```powershell
cd server; npm install
cd ..\client; npm install
```

### 3. Start MongoDB
Ensure MongoDB is running locally on `127.0.0.1:27017` (for example `Start-Service MongoDB` in an elevated PowerShell prompt), or configure `MONGO_URI` in `server/.env`.

### 4. Run in Development
In two terminals:
```powershell
cd server; npm run dev
```
```powershell
cd client; npm run dev
```

### 5. Run Server Tests
```powershell
cd server; npm test
```

### 6. Create an Admin User
```powershell
$env:ADMIN_NAME="Club Admin"; $env:ADMIN_PHONE="+201000000000"; $env:ADMIN_PASSWORD="ChangeMe123!"
cd server; npm run create-admin
```
