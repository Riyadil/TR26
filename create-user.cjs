const { randomBytes, scryptSync } = require("node:crypto");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const [, , rawUsername = "", displayName = "", role = "", analystId] = process.argv;
const username = rawUsername.trim().toLowerCase();
const password = process.env.SECURITY_DESK_NEW_PASSWORD ?? "";

if (!/^[a-z0-9._-]{3,40}$/.test(username) || !displayName.trim()) {
    console.error("Enter a valid username and display name.");
    process.exit(1);
}

if (!["Administrator", "Security analyst", "Viewer"].includes(role)) {
    console.error("Choose Administrator, Security analyst, or Viewer.");
    process.exit(1);
}

if ((role === "Security analyst") !== Boolean(analystId)) {
    console.error("Supply an existing analyst ID only for a Security analyst account.");
    process.exit(1);
}

if (password.length < 12 || password.length > 128) {
    console.error("Enter a password between 12 and 128 characters.");
    process.exit(1);
}

const db = new DatabaseSync(join(__dirname, "database", "security-desk.db"), {
    enableForeignKeyConstraints: true,
});

try {
    const salt = randomBytes(16).toString("hex");
    const hash = scryptSync(password, salt, 64).toString("hex");

    db.prepare(`
        INSERT INTO users (username, display_name, password_salt, password_hash, role, analyst_id)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(username, displayName.trim(), salt, hash, role, analystId ?? null);

    console.log(`Created ${username} with role ${role}.`);
} catch (error) {
    console.error(`Could not create account: ${error.message}`);
    process.exitCode = 1;
} finally {
    db.close();
}