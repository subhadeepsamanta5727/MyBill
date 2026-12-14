mobil# MyBill Desktop Application (`desktopapplication/`)

Electron desktop wrapper for **MyBill** that packages the exact Web React UI (`../web`) into a standalone Windows desktop app with zero UI drift:
- All POS billing features (Quick Sale calculator with `kg`/`3*4*12`, New Sale Bill, Serial No `Sr` checkbox, UPI QR modal on Sales/Payment In, Excel Items Sheet drag-fill & bulk discounts, Purchases & Quick Purchase, Price Check, GST & Cash in Hand Reports, Thermal & A4 PDF printing).
- Persisted `localStorage` session on deterministic local bridge (`http://127.0.0.1:15175`) with `/api/*` proxying to `http://127.0.0.1:4000` (configurable via **File → API Server Connection...**).
- Native Windows Print dialog (`Ctrl+P` or in-app Print button).

## Scripts
```powershell
cd desktopapplication
npm install
npm run build     # generates icons, compiles Electron main/preload, syncs ../web build
npm start         # launches the desktop app
npm run pack      # builds unpacked Windows app in release/win-unpacked
npm run dist      # builds Windows installer (.exe) + portable binary in release/
```
