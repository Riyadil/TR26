const { createServer } = require("node:http");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createEditHandler } = require("./incident-data-edits.cjs");

const db = new DatabaseSync(join(__dirname, "database", "security-desk.db"), {
    enableForeignKeyConstraints: true,
});

const listIncidents = db.prepare(`
    SELECT 'INC-' || incident_id AS id, title, severity, status,
           COALESCE(asset_id, '') AS asset,
           COALESCE(analyst_id, '') AS owner
    FROM incidents
    ORDER BY incident_id DESC
`);

const insertIncident = db.prepare(`
    INSERT INTO incidents (title, severity, status, asset_id, analyst_id)
    VALUES (?, ?, ?, ?, ?)
    RETURNING 'INC-' || incident_id AS id, title, severity, status,
              COALESCE(asset_id, '') AS asset,
              COALESCE(analyst_id, '') AS owner
`);

const listAssets = db.prepare(`
    SELECT asset_id AS id, title, type, status
    FROM assets ORDER BY title
`);

const insertAsset = db.prepare(`
    INSERT INTO assets (asset_id, title, type, status)
    SELECT
        'AST-' || (COALESCE(MAX(CAST(substr(asset_id, 5) AS INTEGER)), 100) + 1),
        ?, ?, ?
    FROM assets
    WHERE substr(asset_id, 1, 4) = 'AST-'
      AND substr(asset_id, 5) <> ''
      AND substr(asset_id, 5) NOT GLOB '*[^0-9]*'
    RETURNING asset_id AS id, title, type, status
`);

const listAnalysts = db.prepare(`
    SELECT analyst_id AS id, name AS title, job_role AS role
    FROM analysts ORDER BY name
`);

const insertAnalyst = db.prepare(`
    INSERT INTO analysts (analyst_id, name, job_role)
    SELECT
        'ANA-' || (COALESCE(MAX(CAST(substr(analyst_id, 5) AS INTEGER)), 100) + 1),
        ?, ?
    FROM analysts
    WHERE substr(analyst_id, 1, 4) = 'ANA-'
      AND substr(analyst_id, 5) <> ''
      AND substr(analyst_id, 5) NOT GLOB '*[^0-9]*'
    RETURNING analyst_id AS id, name AS title, job_role AS role
`);

const listVulnerabilities = db.prepare(`
    SELECT 'VUL-' || vulnerability_id AS id, title, severity, status,
           COALESCE(asset_id, '') AS asset
    FROM vulnerabilities
    ORDER BY vulnerability_id DESC
`);

const insertVulnerability = db.prepare(`
    INSERT INTO vulnerabilities (title, severity, status, asset_id)
    VALUES (?, ?, ?, ?)
    RETURNING 'VUL-' || vulnerability_id AS id, title, severity, status,
              COALESCE(asset_id, '') AS asset
`);

const listRemediationTasks = db.prepare(`
    SELECT 'REM-' || task_id AS id, title, status,
           COALESCE('VUL-' || vulnerability_id, '') AS vulnerability,
           COALESCE(analyst_id, '') AS owner
    FROM remediation_tasks
    ORDER BY task_id DESC
`);

const insertRemediationTask = db.prepare(`
    INSERT INTO remediation_tasks (title, status, vulnerability_id, analyst_id)
    VALUES (?, ?, ?, ?)
    RETURNING 'REM-' || task_id AS id, title, status,
              COALESCE('VUL-' || vulnerability_id, '') AS vulnerability,
              COALESCE(analyst_id, '') AS owner
`);

const { randomBytes, scryptSync, timingSafeEqual } = require("node:crypto");

const findUser = db.prepare(`
    SELECT display_name, password_salt, password_hash, role, analyst_id
    FROM users
    WHERE username = ?
`);

const insertUser = db.prepare(`
    INSERT INTO users (
        username, display_name, password_salt, password_hash, role, analyst_id
    )
    VALUES (?, ?, ?, ?, ?, ?)
    RETURNING username, display_name AS name, role, analyst_id AS analystId
`);

const severityLevels = ["Critical", "High", "Medium", "Low"];

const createPaths = new Set([
    "/api/login",
    "/api/users",
    "/api/incidents",
    "/api/assets",
    "/api/analysts",
    "/api/vulnerabilities",
    "/api/remediation",
]);

const staticFiles = new Map([
    ["/", ["index.html", "text/html; charset=utf-8"]],
    ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
]);

function json(res, status, data) {
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
}


const demoPassword = "SecurityDeskDemo";

const accounts = new Map([
    ["admin", { name: "Alex Morgan", role: "Administrator", initials: "AM" }],
    ["maya", { name: "Maya Chen", role: "Security analyst", initials: "MC", analystId: "ANA-101" }],
    ["viewer", { name: "Taylor Brooks", role: "Viewer", initials: "TB" }],
]);

const sessions = new Map();
const sessionLifetime = 60 * 60 * 1000;

function getSessionId(req) {
    const match = /(?:^|;\s*)security_desk_session=([a-f0-9]{64})(?:;|$)/
        .exec(req.headers.cookie ?? "");
    return match?.[1];
}

function getSessionAccount(req) {
    const sessionId = getSessionId(req);
    const session = sessions.get(sessionId);

    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
        sessions.delete(sessionId);
        return null;
    }

    return session.account;
}

const updateRecords = {
    "/api/assets": db.prepare(`
        UPDATE assets SET title = ?, type = ?, status = ?
        WHERE asset_id = ?
        RETURNING asset_id AS id, title, type, status
    `),
    "/api/analysts": db.prepare(`
        UPDATE analysts SET name = ?, job_role = ?
        WHERE analyst_id = ?
        RETURNING analyst_id AS id, name AS title, job_role AS role
    `),
    "/api/incidents": db.prepare(`
        UPDATE incidents
        SET title = ?, severity = ?, status = ?, asset_id = ?, analyst_id = ?
        WHERE incident_id = ?
        RETURNING 'INC-' || incident_id AS id, title, severity, status,
                  COALESCE(asset_id, '') AS asset,
                  COALESCE(analyst_id, '') AS owner
    `),
    "/api/vulnerabilities": db.prepare(`
        UPDATE vulnerabilities SET title = ?, severity = ?, status = ?, asset_id = ?
        WHERE vulnerability_id = ?
        RETURNING 'VUL-' || vulnerability_id AS id, title, severity, status,
                  COALESCE(asset_id, '') AS asset
    `),
    "/api/remediation": db.prepare(`
        UPDATE remediation_tasks SET title = ?, status = ?,
               vulnerability_id = ?, analyst_id = ?
        WHERE task_id = ?
        RETURNING 'REM-' || task_id AS id, title, status,
                  COALESCE('VUL-' || vulnerability_id, '') AS vulnerability,
                  COALESCE(analyst_id, '') AS owner
    `),
};

const updateAssignedStatus = {
    "/api/incidents": db.prepare(`
        UPDATE incidents SET status = ?
        WHERE incident_id = ? AND analyst_id = ?
        RETURNING 'INC-' || incident_id AS id, title, severity, status,
                  COALESCE(asset_id, '') AS asset,
                  COALESCE(analyst_id, '') AS owner
    `),
    "/api/remediation": db.prepare(`
        UPDATE remediation_tasks SET status = ?
        WHERE task_id = ? AND analyst_id = ?
        RETURNING 'REM-' || task_id AS id, title, status,
                  COALESCE('VUL-' || vulnerability_id, '') AS vulnerability,
                  COALESCE(analyst_id, '') AS owner
    `),
};

const employeePerformance = db.prepare(`
    WITH incident_totals AS (
        SELECT analyst_id,
               COUNT(*) AS assigned_count,
               COUNT(CASE WHEN status = 'Resolved' THEN 1 END) AS resolved_count
        FROM incidents
        WHERE analyst_id IS NOT NULL
        GROUP BY analyst_id
    ),
    remediation_totals AS (
        SELECT analyst_id,
               COUNT(*) AS assigned_count,
               COUNT(CASE WHEN status = 'Completed' THEN 1 END) AS completed_count
        FROM remediation_tasks
        WHERE analyst_id IS NOT NULL
        GROUP BY analyst_id
    )
    SELECT a.analyst_id,
           a.name AS analyst_name,
           COALESCE(i.assigned_count, 0) AS assigned_count,
           COALESCE(i.resolved_count, 0) AS resolved_count,
           COALESCE(i.assigned_count - i.resolved_count, 0) AS unresolved_count,
           ROUND(100.0 * i.resolved_count / NULLIF(i.assigned_count, 0), 1)
               AS resolution_rate,
           COALESCE(r.assigned_count, 0) AS tasks_assigned_count,
           COALESCE(r.completed_count, 0) AS tasks_completed_count,
           COALESCE(r.assigned_count - r.completed_count, 0) AS tasks_pending_count,
           ROUND(100.0 * r.completed_count / NULLIF(r.assigned_count, 0), 1)
               AS completion_rate
    FROM analysts AS a
    LEFT JOIN incident_totals AS i ON i.analyst_id = a.analyst_id
    LEFT JOIN remediation_totals AS r ON r.analyst_id = a.analyst_id
    ORDER BY resolved_count DESC, tasks_completed_count DESC, a.name, a.analyst_id
`);
const deleteRecords = {
    assets: db.prepare(`
        DELETE FROM assets WHERE asset_id = ?
    `),

    analysts: db.prepare(`
        DELETE FROM analysts WHERE analyst_id = ?
    `),

    incidents: db.prepare(`
        DELETE FROM incidents WHERE incident_id = ?
    `),

    vulnerabilities: db.prepare(`
        DELETE FROM vulnerabilities WHERE vulnerability_id = ?
    `),

    remediation: db.prepare(`
        DELETE FROM remediation_tasks WHERE task_id = ?
    `),
};
const handleRecordEdit = createEditHandler(db, json);

createServer(async (req, res) => {
    const path = req.url;
const editMatch = req.method === "PATCH"
    ? /^\/api\/(assets|analysts|incidents|vulnerabilities|remediation)\/([^/]+)$/.exec(path)
    : null;

const editPath = editMatch ? `/api/${editMatch[1]}` : null;
const recordPath = editPath ?? path;
    try {
        if (req.method === "GET" && staticFiles.has(path)) {
            const [filename, contentType] = staticFiles.get(path);
            const content = readFileSync(join(__dirname, filename));
            res.writeHead(200, { "Content-Type": contentType });
            res.end(content);
            return;
        }
        if (req.method === "POST" && path === "/api/logout") {
            sessions.delete(getSessionId(req));
            res.setHeader(
                "Set-Cookie",
                "security_desk_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
            );
            return json(res, 200, { ok: true });
        }

        const signedInAccount = getSessionAccount(req);

        if (await handleRecordEdit(req, res, signedInAccount)) return;

        const deleteMatch = req.method === "DELETE"
            ? /^\/api\/(assets|analysts|incidents|vulnerabilities|remediation)\/([^/]+)$/.exec(path)
            : null;

        if (deleteMatch) {
            if (!signedInAccount) {
                return json(res, 401, {
                    error: "Sign in first." });
            }

            if (signedInAccount.role !== "Administrator") {
                return json(res, 403, {
                    error: "Administrator access required." });
            }
            const table = deleteMatch[1];
            let id = decodeURIComponent(deleteMatch[2]);
            const prefixes = {
                incidents: "INC-",
                vulnerabilities: "VUL-",
                remediation: "REM-"
            };

            if (prefixes[table]) {
                const prefix = prefixes[table];

                if (!id.startsWith(prefix) ||
                    !/^\d+$/.test(id.slice(prefix.length))) {
                    return json(res, 400, {
                        error: "Invalid record ID." });
                }

                id = Number(id.slice(prefix.length));
                if (!Number.isSafeInteger(id)) {
                    return json(res, 400, {
                        error: "Invalid record ID." });
                }
            }

            try {
                const result = deleteRecords[table].run(id);

                if (result.changes === 0) {
                    return json(res, 404, {
                        error: "Record not found."  });
                }

                return json(res, 200, {
                    ok: true    });

            } catch (error) {
                if (error.errcode === 787 ||
                    error.errcode === 1811 ||
                    error.message.includes("FOREIGN KEY constraint failed")) {
                    return json(res, 409, {
                        error: "Cannot delete this record because it is referenced by other records."   });
                }
                throw error;
            }
        }

        if (req.method === "GET" && path === "/api/reports/employee-performance") {
            if (!signedInAccount) return json(res, 401, { error: "Sign in first." });
            if (signedInAccount.role !== "Administrator") {
                return json(res, 403, { error: "Administrator access required." });
            }
            return json(res, 200, employeePerformance.all());
        }
        const isDataRequest = req.method === "GET" && path === "/api/incident-data";
        const isCreateRequest =
            req.method === "POST" && createPaths.has(path) && path !== "/api/login";

        if ((isDataRequest || isCreateRequest) && !signedInAccount) {
            return json(res, 401, { error: "Sign in first." });
        }

        if (isCreateRequest) {
            const canCreate =
                signedInAccount.role === "Administrator" ||
                (signedInAccount.role === "Security analyst" &&
                    ["/api/incidents", "/api/vulnerabilities"].includes(path));

            if (!canCreate) {
                return json(res, 403, { error: "Your role cannot create this record." });
            }
        }

        if (req.method === "GET" && path === "/api/session") {
            if (!signedInAccount) {
                return json(res, 401, { error: "Sign in first." });
            }

            return json(res, 200, signedInAccount);
        }

        if (req.method === "GET" && path === "/api/incident-data") {
            return json(res, 200, {
                Incidents: listIncidents.all(),
                Assets: listAssets.all(),
                Analysts: listAnalysts.all(),
                Vulnerabilities: listVulnerabilities.all(),
                Remediation: listRemediationTasks.all(),
            });
        }

        if (req.method === "POST" && createPaths.has(path)) {
            const contentType = req.headers["content-type"]
                ?.split(";")[0]
                .trim()
                .toLowerCase();

            if (contentType !== "application/json") {
                return json(res, 415, { error: "Send the form as JSON." });
            }

            let body = "";
            req.setEncoding("utf8");

            for await (const chunk of req) {
                body += chunk;
                if (Buffer.byteLength(body, "utf8") > 8192) {
                    return json(res, 413, { error: "Form data is too large." });
                }
            }

            let data;
            try {
                data = JSON.parse(body);
                if (path === "/api/login") {
                    const username = typeof data?.username === "string"
                        ? data.username.trim().toLowerCase()
                        : "";
                    const password = typeof data?.password === "string"
                        ? data.password
                        : "";

                    if (!username || !password || password.length > 128) {
                        return json(res, 401, { error: "Incorrect username or password." });
                    }

                    const user = findUser.get(username);
                    if (!user) {
                        return json(res, 401, { error: "Incorrect username or password." });
                    }

                    const storedHash = Buffer.from(user.password_hash, "hex");
                    const submittedHash = scryptSync(password, user.password_salt, 64);

                    if (
                        storedHash.length !== submittedHash.length ||
                        !timingSafeEqual(storedHash, submittedHash)
                    ) {
                        return json(res, 401, { error: "Incorrect username or password." });
                    }

                    const signedInAccount = {
                        name: user.display_name,
                        role: user.role,
                        initials: user.display_name.trim().split(/\s+/).slice(0, 2)
                            .map(word => word.charAt(0).toUpperCase()).join(""),
                        analystId: user.analyst_id,
                    };

                    sessions.delete(getSessionId(req));
                    const sessionId = randomBytes(32).toString("hex");

                    sessions.set(sessionId, {
                        account: signedInAccount,
                        expiresAt: Date.now() + sessionLifetime,
                    });

                    res.setHeader(
                        "Set-Cookie",
                        `security_desk_session=${sessionId}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(sessionLifetime / 1000)}`
                    );

                    return json(res, 200, signedInAccount);
                }
                if (path === "/api/users") {
                    const username = typeof data?.username === "string"
                        ? data.username.trim().toLowerCase()
                        : "";
                    const name = typeof data?.name === "string" ? data.name.trim() : "";
                    const password = typeof data?.password === "string" ? data.password : "";
                    const role = data?.role;
                    const analystId = data?.analystId ?? "";

                    if (!/^[a-z0-9._-]{3,40}$/.test(username) || !name || name.length > 120) {
                        return json(res, 400, { error: "Enter a valid username and display name." });
                    }

                    if (password.length < 12 || password.length > 128) {
                        return json(res, 400, { error: "Use a password between 12 and 128 characters." });
                    }

                    if (!["Security analyst", "Viewer"].includes(role)) {
                        return json(res, 400, { error: "Choose Security analyst or Viewer." });
                    }

                    if (
                        typeof analystId !== "string" ||
                        (role === "Security analyst" && !analystId) ||
                        (role === "Viewer" && analystId)
                    ) {
                        return json(res, 400, {
                            error: "Select an analyst record for a Security analyst account only.",
                        });
                    }

                    const salt = randomBytes(16).toString("hex");
                    const hash = scryptSync(password, salt, 64).toString("hex");

                    try {
                        const user = insertUser.get(username, name, salt, hash, role, analystId || null);
                        return json(res, 201, user);
                    } catch (error) {
                        if (error.errcode === 1555 || error.errcode === 2067) {
                            return json(res, 409, {
                                error: "That username is taken or the analyst already has a login.",
                            });
                        }
                        if (error.errcode === 787) {
                            return json(res, 400, { error: "Choose an existing analyst record." });
                        }
                        throw error;
                    }
                }
            } catch {
                return json(res, 400, { error: "Invalid JSON." });
            }

            const title = typeof data?.title === "string" ? data.title.trim() : "";

            if (!title || title.length > 120) {
                return json(res, 400, {
                    error: "Enter a title between 1 and 120 characters.",
                });
            }

            try {
                if (path === "/api/assets") {
                    const { type, status } = data;

                    if (
                        !["Server", "Database", "Endpoint", "Service"].includes(type) ||
                        !["Active", "Retired"].includes(status)
                    ) {
                        return json(res, 400, {
                            error: "Choose a valid asset type and status.",
                        });
                    }

                    return json(res, 201, insertAsset.get(title, type, status));
                }

                if (path === "/api/analysts") {
                    const { role } = data;

                    if (!["Incident responder", "Security engineer", "SOC analyst"].includes(role)) {
                        return json(res, 400, { error: "Choose a valid analyst role." });
                    }

                    return json(res, 201, insertAnalyst.get(title, role));
                }

                if (path === "/api/vulnerabilities") {
                    const { severity, status, asset = "" } = data;

                    if (
                        !severityLevels.includes(severity) ||
                        !["Open", "In progress", "Remediated"].includes(status) ||
                        typeof asset !== "string"
                    ) {
                        return json(res, 400, {
                            error: "Check the severity, status, and affected asset.",
                        });
                    }

                    const saved = insertVulnerability.get(
                        title, severity, status, asset || null
                    );
                    return json(res, 201, saved);
                }

                if (path === "/api/remediation") {
                    const { status, vulnerability = "", owner = "" } = data;

                    if (
                        !["Open", "In progress", "Completed"].includes(status) ||
                        typeof vulnerability !== "string" ||
                        typeof owner !== "string"
                    ) {
                        return json(res, 400, {
                            error: "Check the status, vulnerability, and analyst.",
                        });
                    }

                    let vulnerabilityId = null;
                    if (vulnerability !== "") {
                        const match = /^VUL-([1-9][0-9]*)$/.exec(vulnerability);
                        if (!match || !Number.isSafeInteger(Number(match[1]))) {
                            return json(res, 400, {
                                error: "Choose a valid vulnerability.",
                            });
                        }
                        vulnerabilityId = Number(match[1]);
                    }

                    const saved = insertRemediationTask.get(
                        title, status, vulnerabilityId, owner || null
                    );
                    return json(res, 201, saved);
                }



                const { severity, status, asset = "", owner = "" } = data;

                if (
                    !severityLevels.includes(severity) ||
                    !["Open", "Investigating", "Resolved"].includes(status) ||
                    typeof asset !== "string" ||
                    typeof owner !== "string"
                ) {
                    return json(res, 400, {
                        error: "Check the severity, status, asset, and analyst.",
                    });
                }

                const saved = insertIncident.get(
                    title, severity, status, asset || null, owner || null
                );
                return json(res, 201, saved);
            } catch (error) {
                if (error.errcode === 787) {
                    return json(res, 400, {
                        error: "Choose an existing asset, analyst, or vulnerability.",
                    });
                }
                throw error;
            }
        }

        json(res, 404, { error: "Page or API endpoint not found." });
    } catch (error) {
        console.error(error);
        json(res, 500, { error: "The server could not complete the request." });
    }
}).listen(3000, "127.0.0.1", () => {
    console.log("Open http://127.0.0.1:3000");
});
