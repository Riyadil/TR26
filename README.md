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

Admin username and password to start-
username- deskadmin
password- 12345678Qwertyui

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
  Create-Admin.ps1
  database/
    schema.sql
```

`incident-data-edits.cjs` is the module loaded by `server.cjs` to handle edits. The database folder may also contain an existing `security-desk.db`, an optional `seed.sql`, or the submission's test queries.

### 2. Initialize SQLite

If the ZIP already contains a populated `database\security-desk.db`, skip this command. If the sample database is supplied as `security-desk-synthetic.db`, place it in the `database` folder as `security-desk.db`. If a database is already there, stop Node and make a backup before swapping files.

For a fresh database, run `node .\setup-db.cjs`. It applies `database\schema.sql` and creates `database\security-desk.db`. The schema must include `analysts`, `assets`, `incidents`, `remediation_tasks`, `vulnerabilities`, and `users`. The populated sample database already contains its records. You can enter records through the UI when starting with empty tables.

### 3. Create an Administrator account

With `Create-Admin.ps1` next to `server.cjs`, run:

```powershell
.\Create-Admin.ps1
```

Enter a username and a password of 12–128 characters when prompted. The password input is masked. When PowerShell prints `Created Administrator: <username>`, use those credentials to sign in. The script stores a salted password hash in SQLite. If the username already exists, sign in with its existing password or rerun the script with a different username.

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

### Resolution and completion dates

With the date update installed, **Incidents** shows **Resolved at** and **Remediation** shows **Completed at**. SQLite records the timestamp when the record reaches its closed status. A normal edit to a closed record preserves its timestamp. Reopening clears it, and closing again records a new timestamp. Older closed records without a recorded timestamp display **Unknown**. SQLite stores the timestamp in UTC and the browser shows it in local time.

If your project includes the date-aware server and UI and your database predates that update, back up the database and stop Node. Apply the supplied `database\add-resolution-dates.sql` migration once, before starting the app:

```powershell
node -e "const {readFileSync}=require('node:fs'); const {DatabaseSync}=require('node:sqlite'); const db=new DatabaseSync('database/security-desk.db'); try { db.exec(readFileSync('database/add-resolution-dates.sql','utf8')); } finally { db.close(); }"
```

Skip this migration if the database already contains both date columns and their triggers. The migration adds the database fields and triggers. The updated frontend and server are needed to display the dates.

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
