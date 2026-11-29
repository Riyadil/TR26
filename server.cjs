const { createServer } = require("node:http");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");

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
    SELECT asset_id AS id, title, type, status FROM assets ORDER BY title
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

createServer(async (req, res) => {
    const path = req.url;

    try {
        if (req.method === "GET" && staticFiles.has(path)) {
            const [filename, contentType] = staticFiles.get(path);
            const content = readFileSync(join(__dirname, filename));
            res.writeHead(200, { "Content-Type": contentType });
            res.end(content);
            return;
        }

        if (req.method === "GET" && path === "/api/incident-data") {
            return json(res, 200, {
                Incidents: listIncidents.all(),
                Assets: listAssets.all(),
                Analysts: listAnalysts.all(),
            });
        }

    if (
    req.method === "POST" &&
    (path === "/api/incidents" || path === "/api/assets")
) {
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
    } catch {
        return json(res, 400, { error: "Invalid JSON." });
    }

    const title = typeof data?.title === "string" ? data.title.trim() : "";

    if (!title || title.length > 120) {
        return json(res, 400, {
            error: "Enter a title between 1 and 120 characters.",
        });
    }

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

        const savedAsset = insertAsset.get(title, type, status);
        return json(res, 201, savedAsset);
    }

    const { severity, status, asset = "", owner = "" } = data;

    if (
        !["Critical", "High", "Medium", "Low"].includes(severity) ||
        !["Open", "Investigating", "Resolved"].includes(status) ||
        typeof asset !== "string" ||
        typeof owner !== "string"
    ) {
        return json(res, 400, {
            error: "Check the severity, status, asset, and analyst.",
        });
    }

    try {
        const savedIncident = insertIncident.get(
            title,
            severity,
            status,
            asset || null,
            owner || null
        );
        return json(res, 201, savedIncident);
    } catch (error) {
        if (error.errcode === 787) {
            return json(res, 400, {
                error: "Choose an existing asset or analyst.",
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