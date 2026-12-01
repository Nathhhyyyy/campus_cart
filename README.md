# CampusMart

A simple campus marketplace. A tiny Node server (`server.js`, no dependencies) serves the site and stores everything (users, businesses, products) in one file, `data.json`. Every device that opens the site reads and writes that same file, so a change made on one device shows up on the others (pages refresh themselves every ~10 seconds).

## Features
- **Marketplace**: Browse and buy products from campus businesses
- **Seller Dashboard**: Register your business and manage products
- **Admin Panel**: Approve or reject business registrations
- **Interactive Map**: View campus layout with turn-by-turn directions to businesses
- **Operating Hours**: Filter businesses by "Open now" (Asia/Manila timezone)

## Running it

1. Install Node.js 18 or newer.
2. In this folder run `node server.js` (or `npm start`).
3. Open `http://localhost:3000`. Other devices on the same Wi-Fi/network can use `http://<this-computer's-IP>:3000`.
4. `data.json` is created automatically on first run. **Back it up** — it is your whole database. Don't commit it.

Options (environment variables): `PORT` (default 3000), `DATA_DIR` (folder where `data.json` is kept, default: this folder).

## Admin Setup
1. Go to `/admin` to access the admin panel
2. First time: the page asks you to create the admin account (there is no default admin/password)
3. After setup: Log in with admin credentials
4. View pending businesses and approve/reject them
5. Approved businesses can add products that appear on the storefront

## Map Setup
1. Go to `/map` to view the interactive campus map
2. Select a starting gate (Main, Side, or Back)
3. Click on business pins to see turn-by-turn directions
4. Click empty space on the map to pick a spot for your business, then use **Use spot picked on the map** in the seller dashboard to fill in X, Y and the nearest node

## Adding a Business with Map Location
1. Register/log in to the seller dashboard
2. Fill in business details including operating hours and days
3. For map location:
   - Click your spot on the Map page, then press **Use spot picked on the map** in the form (or type X/Y yourself)
   - Check the nearest walkway node in the dropdown
   - Add a location description (e.g., "Near the canteen entrance")
4. Save and wait for admin approval
5. Once approved, your business will appear on the map

## Hosting

Because the data is a file, host it somewhere that runs Node **and keeps its disk**:

- A school PC or small server / Raspberry Pi on the campus network (simplest).
- A VPS, or Render / Railway / Fly.io **with a persistent disk** (point `DATA_DIR` at the disk).
- **Not Vercel / Netlify**: they only serve static files or run short-lived functions with a read-only/temporary disk, so a file can't be saved there.

**How shared data stays safe**

- Every save re-reads the latest data first and sends the version it read. If another device saved in between, the server refuses the stale write and the app re-reads and retries, so simultaneous edits are never lost.
- `data.json` is written to a temp file and renamed, so a crash can't corrupt it.
- Nothing is saved unless the latest data loaded first.
- Product photos are shrunk to ~400px JPEGs to keep `data.json` small.
- Login and approvals are still checked in the browser, and anyone who can reach the server can read `/api/data` (including password hashes). Fine for a trusted campus network; for the open internet, add server-side login.

## Routes
- Storefront = `/`
- Seller dashboard = `/dashboard`
- Admin panel = `/admin`
- Campus map = `/map`
