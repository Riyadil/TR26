## Application Installation and Execution

### Step 1: Install Node.js

Install Node.js version 24 or later from https://nodejs.org/.

Verify the installation:

```powershell
node --version
```

No additional npm packages or SQLite installation is required.

### Step 2: Download the Project

Download and extract the submitted ZIP file or clone the repository:

```powershell
git clone https://github.com/Riyadil/TR26.git
cd TR26
```

Open PowerShell in the project root directory.

### Step 3: Database Setup

The application database is provided at [database/security-desk.db](database/security-desk.db).

The database is supplied with sample data. No database initialization is required for normal execution.

To initialize a fresh database, if necessary, run:

```powershell
node setup-db.cjs
```

Note: The setup script creates the database tables but does not populate them with sample data. The supplied database already contains sample data and should be used for normal execution.

### Step 4: Create an Administrator Account

Execute the supplied [Create-Admin.ps1](Create-Admin.ps1) script:

```powershell
.\Create-Admin.ps1
```

When prompted, enter:

- Administrator username: 3–40 characters.
- Administrator password: 12–128 characters.

The password is masked during entry and stored as a salted hash in the SQLite database.

If PowerShell blocks script execution, run:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\Create-Admin.ps1
```

This execution policy change applies only to the current PowerShell session.


#### Alternative for macOS and Linux (Bash)

Run the following commands from the project root:

```bash
read -rs -p "Administrator password: " SECURITY_DESK_NEW_PASSWORD
echo
export SECURITY_DESK_NEW_PASSWORD

node create-user.cjs myadmin "Administrator" Administrator

unset SECURITY_DESK_NEW_PASSWORD
```

Sign in using the username `myadmin` and the password entered during account creation.

### Step 5: Start the Application

```powershell
node server.cjs
```

Open the application in a web browser:

http://127.0.0.1:3000/

Sign in using the administrator credentials created in Step 4.

Keep the terminal running while using the application. Press `Ctrl+C` to stop the server.

### Step 6: Testing User Roles

The application supports three user roles:

- **Administrator:** Manages database records and user accounts.
- **Security analyst:** Manages security incidents, vulnerabilities, and assigned remediation tasks within their permissions.
- **Viewer:** Has read-only access to database records.

Administrators can create security analyst and viewer accounts through the application's user management interface.

To test different permissions, sign out of the administrator account and sign in using one of the newly created accounts.

## Executing the Five Test Queries

The test queries and a separate testing database are provided in the [database/Testing](database/Testing/) directory.

- [Executable Test Queries](database/Testing/test_queries.cjs)
- [Testing Database](database/Testing/security-desk.db)

Run all five test queries from the project root directory:

```powershell
node database/Testing/test_queries.cjs
```

To execute a specific query, provide its number as an argument:

```powershell
node database/Testing/test_queries.cjs 1
node database/Testing/test_queries.cjs 2
node database/Testing/test_queries.cjs 3
node database/Testing/test_queries.cjs 4
node database/Testing/test_queries.cjs 5
```

The results are displayed in the terminal. Starting the application server is not required for database testing.

## Database Design

[View the E-R Diagram and Relational Schemas](diagrams/README.md)

## Quick Setup Guide

| Operation | Command |
|---|---|
| Verify Node.js | `node --version` |
| Create administrator | `.\Create-Admin.ps1` |
| Start application | `node server.cjs` |
| Execute all five queries | `node database/Testing/test_queries.cjs` |
| Execute individual query | `node database/Testing/test_queries.cjs 1` |
| Initialize fresh database (optional) | `node setup-db.cjs` |

Application URL: http://127.0.0.1:3000/
