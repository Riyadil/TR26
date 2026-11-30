# Security Desk

Security Desk is the CSC 4402 Cybersecurity Incident and Vulnerability Tracking System. It gives an IT security team one place to record incidents and vulnerabilities, identify affected assets, assign analysts, and track remediation. The browser interface uses HTML, CSS, and JavaScript. A local Node.js server authenticates users and stores records in SQLite.

## System dependencies

| Dependency | Requirement |
| --- | --- |
| Operating system | Windows 10 or 11 for the instructions below |
| Node.js | Node.js 24 LTS with the built-in `node:sqlite` module. [Download the Windows installer](https://nodejs.org/en/download). |
| Browser | A current version of Edge, Chrome, or Firefox |
| Local port | TCP port 3000 available on `127.0.0.1` |

The application uses Node.js built-in modules. Setup requires only Node.js and a browser. Skip optional native-module build tools in the Windows installer. No `npm install` or separate SQLite server is required.

## Set up on a new Windows PC

### 1. Extract the project and verify Node.js

Extract the project ZIP. Open PowerShell in the folder that contains `server.cjs`. One way is to open that folder in File Explorer, type `powershell` in the address bar, and press Enter.

```powershell
node --version
node -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(':memory:'); console.log(db.prepare('SELECT sqlite_version() AS version').get().version); db.close();"
```

The first command should show `v24.x.x`. The second should print a SQLite version. If Windows cannot find `node` after installation, close and reopen PowerShell.

Check that the project files are arranged as follows:

```text
Security-Desk/
  index.html
  app.js
  server.cjs
  incident-data-edits.cjs
  setup-db.cjs
  create-user.cjs
  database/
    schema.sql
```

`incident-data-edits.cjs` is the module loaded by `server.cjs` to handle edits. The database folder may also contain an existing `security-desk.db`, an optional `seed.sql`, or the submission's test queries.

### 2. Initialize SQLite

```powershell
node .\setup-db.cjs
```

The setup script applies `database\schema.sql` and creates `database\security-desk.db` if needed. The current schema must include `analysts`, `assets`, `incidents`, `remediation_tasks`, `vulnerabilities`, and `users`. The app can start with empty record tables. Use the UI to enter test records or use the supplied database if the submission includes one populated with synthetic data.

### 3. Create an Administrator account

For a fresh installation, paste this block into the same PowerShell window. Choose a password between 12 and 128 characters when prompted.

```powershell
$password = Read-Host 'Choose a Security Desk password (12-128 characters)' -AsSecureString
try {
    $env:SECURITY_DESK_NEW_PASSWORD = [System.Net.NetworkCredential]::new('', $password).Password
    node .\create-user.cjs deskadmin "Desk Administrator" Administrator
} finally {
    Remove-Item Env:SECURITY_DESK_NEW_PASSWORD -ErrorAction SilentlyContinue
    Remove-Variable password -ErrorAction SilentlyContinue
}
```

Confirm that PowerShell prints `Created deskadmin with role Administrator.` If that username already exists, sign in with its existing password or repeat the command with a different username. Account records and password hashes are stored in SQLite.

### 4. Start the app

```powershell
node .\server.cjs
```

Leave PowerShell running. Open [http://127.0.0.1:3000/](http://127.0.0.1:3000/) in your browser and sign in using the account you created. Use this address to load the UI and its API from the same server. Press **Ctrl+C** in PowerShell to stop the server.

A browser refresh restores a valid session. Restarting Node clears its in-memory sessions, so sign in again after a restart. Records and accounts remain in SQLite.

## Screens and permissions

| Screen | What you can do |
| --- | --- |
| **Overview** | See counts of unresolved incidents, active critical vulnerabilities, and active assets. Review recent incidents and remediation progress. |
| **Incidents** | Report an event, select a severity, link an affected asset, and assign an analyst. Track the incident from **Open** through **Investigating** to **Resolved**. |
| **Vulnerabilities** | Log a finding, link an affected asset, and track it as **Open**, **In progress**, or **Remediated**. |
| **Assets** | Maintain an inventory of services, servers, endpoints, and databases. Mark assets **Active** or **Retired**. |
| **Analysts** | Maintain the personnel directory used for incident and remediation assignments. |
| **Remediation** | Create tasks linked to vulnerabilities, assign analysts, and track tasks as **Open**, **In progress**, or **Completed**. |
| **Reports** | Review unresolved incidents, active critical vulnerabilities, and remediation completion. |
| **Employee Performance** | Administrators can view assigned, resolved, and unresolved incident counts and resolution rates by analyst. The query uses a SQL `LEFT JOIN` to include analysts with zero assigned incidents. Counts are based on the current assignee. |

| Role | Permissions |
| --- | --- |
| **Administrator** | Add and edit records across all five registers, assign work, view Employee Performance, and create Security analyst and Viewer login accounts. |
| **Security analyst** | Browse and filter records, report incidents, log vulnerabilities, and update the status of their assigned incidents and remediation tasks. |
| **Viewer** | Browse, search, and filter records and view general reports. |

### Try the workflow

1. As Administrator, create an asset and an analyst record.
2. Use **Create login account** to create a Security analyst account linked to that analyst record. You can also create a Viewer account from that dialog.
3. Report an incident, link it to the asset, and assign it to the analyst.
4. Sign in as the analyst, open the assigned incident, and mark it **Resolved**.
5. Sign in as Administrator and open **Employee Performance**. If the incident is the analyst's only assignment, the page should show one assigned, one resolved, zero unresolved, and a 100% resolution rate.

## Run the SQL test queries

If the submission includes `database\test_queries.sql`, first install the standalone [SQLite command-line tools](https://www.sqlite.org/download.html) and add the folder containing `sqlite3.exe` to your Windows PATH. This tool is only needed for the command below.

From the project folder, after initializing and populating the database, run:

```powershell
sqlite3.exe -readonly -header -column .\database\security-desk.db ".read database/test_queries.sql"
```

Compare the displayed result sets with the sample outcomes in the project report. Results depend on the records in the database.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `Cannot find module ... server.cjs` | Run PowerShell from the extracted project folder containing `server.cjs`. |
| `Cannot find module './incident-data-edits.cjs'` | Put the edit module next to `server.cjs`. |
| `no such table: users` | Check that `database\schema.sql` includes the `users` table and rerun `node .\setup-db.cjs`. |
| `Failed to fetch` | Keep Node running and open `http://127.0.0.1:3000/` in the browser. |
| `EADDRINUSE` | Stop the previous Security Desk server if it is still using port 3000. |
