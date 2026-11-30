const { createServer } = require("node:http");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { randomBytes, scryptSync, timingSafeEqual } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { createEditHandler } = require("./incident-data-edits.cjs");

const db = new DatabaseSync(join(__dirname, "database", "security-desk.db"), {
    enableForeignKeyConstraints: true,
});

const severityLevels = ["Critical", "High", "Medium", "Low"];
const analystRoles = ["Incident responder", "Security engineer", "SOC analyst"];
const incidentStatuses = ["Open", "Investigating", "Resolved"];
const vulnerabilityStatuses = ["Open", "In progress", "Remediated"];
const taskStatuses = ["Open", "In progress", "Completed"];

const incidentFields = `
    'INC-' || incident_id AS id, title, severity, status,
    COALESCE(asset_id, '') AS asset, COALESCE(analyst_id, '') AS owner
`;
const vulnerabilityFields = `
    'VUL-' || vulnerability_id AS id, title, severity, status,
    COALESCE(asset_id, '') AS asset
`;
const taskFields = `
    'REM-' || task_id AS id, title, status,
    COALESCE('VUL-' || vulnerability_id, '') AS vulnerability,
    COALESCE(analyst_id, '') AS owner
`;
const analystFields = "analyst_id AS id, name AS title, job_role AS role";
const assetFields = "asset_id AS id, title, type, status";

const listIncidents = db.prepare(`
    SELECT ${incidentFields} FROM incidents ORDER BY incident_id DESC
`);
const listAssets = db.prepare(`SELECT ${assetFields} FROM assets ORDER BY title`);
const listAnalysts = db.prepare(`SELECT ${analystFields} FROM analysts ORDER BY name`);
const listVulnerabilities = db.prepare(`
    SELECT ${vulnerabilityFields} FROM vulnerabilities ORDER BY vulnerability_id DESC
`);
const listTasks = db.prepare(`
    SELECT ${taskFields} FROM remediation_tasks ORDER BY task_id DESC
`);

const insertIncident = db.prepare(`
    INSERT INTO incidents (title, severity, status, asset_id, analyst_id)
    VALUES (?, ?, ?, ?, ?) RETURNING ${incidentFields}
`);
const insertAsset = db.prepare(`
    INSERT INTO assets (asset_id, title, type, status)
    SELECT 'AST-' || (COALESCE(MAX(CAST(substr(asset_id, 5) AS INTEGER)), 100) + 1),
           ?, ?, ?
    FROM assets
    WHERE substr(asset_id, 1, 4) = 'AST-'
      AND substr(asset_id, 5) <> ''
      AND substr(asset_id, 5) NOT GLOB '*[^0-9]*'
    RETURNING ${assetFields}
`);
const insertAnalyst = db.prepare(`
    INSERT INTO analysts (analyst_id, name, job_role)
    SELECT 'ANA-' || (COALESCE(MAX(CAST(substr(analyst_id, 5) AS INTEGER)), 100) + 1),
           ?, ?
    FROM analysts
    WHERE substr(analyst_id, 1, 4) = 'ANA-'
      AND substr(analyst_id, 5) <> ''
      AND substr(analyst_id, 5) NOT GLOB '*[^0-9]*'
    RETURNING ${analystFields}
`);
const insertVulnerability = db.prepare(`
    INSERT INTO vulnerabilities (title, severity, status, asset_id)
    VALUES (?, ?, ?, ?) RETURNING ${vulnerabilityFields}
`);
const insertTask = db.prepare(`
    INSERT INTO remediation_tasks (title, status, vulnerability_id, analyst_id)
    VALUES (?, ?, ?, ?) RETURNING ${taskFields}
`);
const findUser = db.prepare(`
    SELECT display_name, password_salt, password_hash, role, analyst_id
    FROM users WHERE username = ?
`);
const insertUser = db.prepare(`
    INSERT INTO users (username, display_name, password_salt, password_hash, role, analyst_id)
    VALUES (?, ?, ?, ?, ?, ?)
    RETURNING username, display_name AS name, role, analyst_id AS analystId
`);

const createPaths = new Set([
    "/api/users", "/api/incidents", "/api/assets", "/api/analysts",
    "/api/vulnerabilities", "/api/remediation",
]);
const analystCreatePaths = new Set(["/api/incidents", "/api/vulnerabilities"]);
const staticFiles = new Map([
    ["/", ["index.html", "text/html; charset=utf-8"]],
    ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
]);

const sessions = new Map();
const sessionLifetime = 60 * 60 * 1000;
const cookieAttributes = "HttpOnly; SameSite=Strict; Path=/";

function json(res, status, data) {
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
}

function getSessionId(req) {
    return /(?:^|;\s*)security_desk_session=([a-f0-9]{64})(?:;|$)/
        .exec(req.headers.cookie ?? "")?.[1];
}

function getSessionAccount(req) {
    const id = getSessionId(req);
    const session = sessions.get(id);
    if (!session) return null;

    if (session.expiresAt <= Date.now()) {
        sessions.delete(id);
        return null;
    }

    return session.account;
}

function clean(value) {
    return typeof value === "string" ? value.trim() : "";
}

async function readJson(req, res) {
    const contentType = req.headers["content-type"]?.split(";")[0].trim().toLowerCase();
    if (contentType !== "application/json") {
        json(res, 415, { error: "Send the form as JSON." });
        return null;
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > 8192) {
            req.resume();
            json(res, 413, { error: "Form data is too large." });
            return null;
        }
        chunks.push(chunk);
    }

    try {
        const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (data && typeof data === "object" && !Array.isArray(data)) return data;
    } catch {
        // The response below also covers non-object JSON.
    }

    json(res, 400, { error: "Send a valid JSON object." });
    return null;
}

function login(req, res, data) {
    const username = clean(data.username).toLowerCase();
    const password = typeof data.password === "string" ? data.password : "";
    const user = username && password && password.length <= 128
        ? findUser.get(username)
        : undefined;

    if (user) {
        const expected = Buffer.from(user.password_hash, "hex");
        const actual = scryptSync(password, user.password_salt, 64);

        if (expected.length === actual.length && timingSafeEqual(expected, actual)) {
            const account = {
                name: user.display_name,
                role: user.role,
                initials: user.display_name.trim().split(/\s+/).slice(0, 2)
                    .map(word => word.charAt(0).toUpperCase()).join(""),
                analystId: user.analyst_id,
            };

            sessions.delete(getSessionId(req));
            const id = randomBytes(32).toString("hex");
            sessions.set(id, { account, expiresAt: Date.now() + sessionLifetime });

            res.setHeader(
                "Set-Cookie",
                `security_desk_session=${id}; ${cookieAttributes}; Max-Age=${sessionLifetime / 1000}`
            );
            return json(res, 200, account);
        }
    }

    return json(res, 401, { error: "Incorrect username or password." });
}

function createUser(res, data) {
    const username = clean(data.username).toLowerCase();
    const name = clean(data.name);
    const password = typeof data.password === "string" ? data.password : "";
    const { role, analystId = "" } = data;

    if (!/^[a-z0-9._-]{3,40}$/.test(username) || !name || name.length > 120) {
        return json(res, 400, { error: "Enter a valid username and display name." });
    }
    if (password.length < 12 || password.length > 128) {
        return json(res, 400, { error: "Use a password between 12 and 128 characters." });
    }
    if (role !== "Security analyst" && role !== "Viewer") {
        return json(res, 400, { error: "Choose Security analyst or Viewer." });
    }
    if (typeof analystId !== "string" || (role === "Security analyst") !== Boolean(analystId)) {
        return json(res, 400, { error: "Select an analyst record for a Security analyst account only." });
    }

    const salt = randomBytes(16).toString("hex");
    const hash = scryptSync(password, salt, 64).toString("hex");
    return json(res, 201, insertUser.get(username, name, salt, hash, role, analystId || null));
}

function createRecord(res, path, data, account) {
    const title = clean(data.title);
    const { type, role, severity, status, asset = "", owner = "", vulnerability = "" } = data;

    if (!title || title.length > 120) {
        return json(res, 400, { error: "Enter a title or name of 1–120 characters." });
    }

    if (path === "/api/assets") {
        if (!["Server", "Database", "Endpoint", "Service"].includes(type) ||
            !["Active", "Retired"].includes(status)) {
            return json(res, 400, { error: "Choose a valid asset type and status." });
        }
        return json(res, 201, insertAsset.get(title, type, status));
    }

    if (path === "/api/analysts") {
        if (!analystRoles.includes(role)) {
            return json(res, 400, { error: "Choose a valid analyst role." });
        }
        return json(res, 201, insertAnalyst.get(title, role));
    }

    if (path === "/api/vulnerabilities") {
        if (!severityLevels.includes(severity) ||
            !vulnerabilityStatuses.includes(status) || typeof asset !== "string") {
            return json(res, 400, { error: "Check the severity, status, and affected asset." });
        }
        return json(res, 201, insertVulnerability.get(title, severity, status, asset || null));
    }

    if (path === "/api/remediation") {
        if (!taskStatuses.includes(status) ||
            typeof vulnerability !== "string" || typeof owner !== "string") {
            return json(res, 400, { error: "Check the status, vulnerability, and analyst." });
        }

        let vulnerabilityId = null;
        if (vulnerability) {
            const match = /^VUL-([1-9][0-9]*)$/.exec(vulnerability);
            vulnerabilityId = Number(match?.[1]);
            if (!Number.isSafeInteger(vulnerabilityId)) {
                return json(res, 400, { error: "Choose a valid vulnerability." });
            }
        }
        return json(res, 201, insertTask.get(title, status, vulnerabilityId, owner || null));
    }

    if (!severityLevels.includes(severity) || !incidentStatuses.includes(status) ||
        typeof asset !== "string" || typeof owner !== "string") {
        return json(res, 400, { error: "Check the severity, status, asset, and analyst." });
    }
    const assignedAnalyst = account.role === "Administrator" ? owner || null : null;
    return json(res, 201, insertIncident.get(title, severity, status, asset || null, assignedAnalyst));
}

const handleRecordEdit = createEditHandler(db, json);

createServer(async (req, res) => {
    const path = req.url;

    try {
        if (req.method === "GET" && staticFiles.has(path)) {
            const [filename, contentType] = staticFiles.get(path);
            const content = readFileSync(join(__dirname, filename));
            res.writeHead(200, { "Content-Type": contentType });
            return res.end(content);
        }

        if (req.method === "POST" && path === "/api/login") {
            const data = await readJson(req, res);
            if (data) return login(req, res, data);
            return;
        }

        if (req.method === "POST" && path === "/api/logout") {
            sessions.delete(getSessionId(req));
            res.setHeader("Set-Cookie", `security_desk_session=; ${cookieAttributes}; Max-Age=0`);
            return json(res, 200, { ok: true });
        }

        const account = getSessionAccount(req);

        if (await handleRecordEdit(req, res, account)) return;

        if (req.method === "GET" && path === "/api/session") {
            if (!account) return json(res, 401, { error: "Sign in first." });
            return json(res, 200, account);
        }

        if (req.method === "GET" && path === "/api/incident-data") {
            if (!account) return json(res, 401, { error: "Sign in first." });
            return json(res, 200, {
                Incidents: listIncidents.all(),
                Assets: listAssets.all(),
                Analysts: listAnalysts.all(),
                Vulnerabilities: listVulnerabilities.all(),
                Remediation: listTasks.all(),
            });
        }

        if (req.method === "POST" && createPaths.has(path)) {
            if (!account) return json(res, 401, { error: "Sign in first." });

            const allowed = account.role === "Administrator" ||
                (account.role === "Security analyst" && analystCreatePaths.has(path));
            if (!allowed) return json(res, 403, { error: "Your role cannot create this record." });

            const data = await readJson(req, res);
            if (!data) return;

            if (path === "/api/users") return createUser(res, data);
            return createRecord(res, path, data, account);
        }

        return json(res, 404, { error: "Page or API endpoint not found." });
    } catch (error) {
        if (error.errcode === 787) {
            return json(res, 400, { error: "Choose an existing linked record." });
        }
        if (path === "/api/users" && [1555, 2067].includes(error.errcode)) {
            return json(res, 409, { error: "That username is taken or the analyst already has a login." });
        }
        console.error(error);
        return json(res, 500, { error: "The server could not complete the request." });
    }
}).listen(3000, "127.0.0.1", () => {
    console.log("Open http://127.0.0.1:3000");
});