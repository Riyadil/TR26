$ErrorActionPreference = 'Stop'

if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) {
    throw 'Install Node.js 24 and reopen PowerShell.'
}

$databasePath = Join-Path $PSScriptRoot 'database\security-desk.db'
if (-not (Test-Path -LiteralPath $databasePath -PathType Leaf)) {
    throw 'Save this script next to server.cjs and make sure database\security-desk.db exists.'
}

$username = (Read-Host 'Administrator username').Trim().ToLowerInvariant()
if ($username -cnotmatch '\A[a-z0-9._-]{3,40}\z') {
    throw 'Use 3-40 characters: letters, numbers, periods, underscores, or hyphens.'
}

$password = Read-Host 'Administrator password (12-128 characters)' -AsSecureString
$previousPassword = [Environment]::GetEnvironmentVariable('SECURITY_DESK_NEW_PASSWORD', 'Process')

try {
    $env:SECURITY_DESK_NEW_PASSWORD = [System.Net.NetworkCredential]::new('', $password).Password

    @'
const { randomBytes, scryptSync } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const [, , databasePath, username] = process.argv;
const password = process.env.SECURITY_DESK_NEW_PASSWORD ?? "";
delete process.env.SECURITY_DESK_NEW_PASSWORD;

if (password.length < 12 || password.length > 128) {
    console.error("Enter a password between 12 and 128 characters.");
    process.exit(1);
}

let db;
try {
    db = new DatabaseSync(databasePath, { enableForeignKeyConstraints: true });

    const salt = randomBytes(16).toString("hex");
    const hash = scryptSync(password, salt, 64).toString("hex");

    db.prepare(`
        INSERT INTO users (
            username, display_name, password_salt, password_hash, role, analyst_id
        )
        VALUES (?, ?, ?, ?, 'Administrator', NULL)
    `).run(username, username, salt, hash);

    console.log(`Created Administrator: ${username}`);
} catch (error) {
    if ([1555, 2067].includes(error.errcode)) {
        console.error("That username already exists. Choose a different username.");
    } else if (error.message.includes("no such table: users")) {
        console.error("The users table is missing. Apply your schema with setup-db.cjs first.");
    } else {
        console.error(`Could not create Administrator: ${error.message}`);
    }
    process.exitCode = 1;
} finally {
    db?.close();
}
'@ | node.exe - $databasePath $username

    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
} finally {
    [Environment]::SetEnvironmentVariable('SECURITY_DESK_NEW_PASSWORD', $previousPassword, 'Process')
    $password.Dispose()
}
