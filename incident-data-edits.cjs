const assetTypes = ["Server", "Database", "Endpoint", "Service"];
const assetStatuses = ["Active", "Retired"];
const analystRoles = ["Incident responder", "Security engineer", "SOC analyst"];
const severities = ["Critical", "High", "Medium", "Low"];
const incidentStatuses = ["Open", "Investigating", "Resolved"];
const vulnerabilityStatuses = ["Open", "In progress", "Remediated"];
const taskStatuses = ["Open", "In progress", "Completed"];

function title(value) {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (!trimmed || trimmed.length > 120) throw new Error("Enter a title or name of 1–120 characters.");
    return trimmed;
}

function choice(value, options, field) {
    if (!options.includes(value)) throw new Error(`Choose a valid ${field}.`);
    return value;
}

function optionalLink(value, field) {
    if (value == null || value === "") return null;
    if (typeof value !== "string") throw new Error(`Choose a valid ${field}.`);
    return value;
}

function numericId(value, prefix) {
    const match = new RegExp(`^${prefix}-([1-9][0-9]*)$`).exec(value);
    const id = Number(match?.[1]);
    if (!Number.isSafeInteger(id)) throw new Error(`Invalid ${prefix} record ID.`);
    return id;
}

function createEditHandler(db, json) {
    const incidentView = `'INC-' || incident_id AS id, title, severity, status,
        COALESCE(asset_id, '') AS asset, COALESCE(analyst_id, '') AS owner`;
    const taskView = `'REM-' || task_id AS id, title, status,
        COALESCE('VUL-' || vulnerability_id, '') AS vulnerability,
        COALESCE(analyst_id, '') AS owner`;

    const routes = {
        assets: {
            statement: db.prepare(`UPDATE assets SET title = ?, type = ?, status = ?
                WHERE asset_id = ? RETURNING asset_id AS id, title, type, status`),
            values: data => [title(data.title), choice(data.type, assetTypes, "asset type"),
                choice(data.status, assetStatuses, "status")],
        },
        analysts: {
            statement: db.prepare(`UPDATE analysts SET name = ?, job_role = ?
                WHERE analyst_id = ? RETURNING analyst_id AS id, name AS title, job_role AS role`),
            values: data => [title(data.title), choice(data.role, analystRoles, "job role")],
        },
        incidents: {
            prefix: "INC",
            statuses: incidentStatuses,
            statement: db.prepare(`UPDATE incidents
                SET title = ?, severity = ?, status = ?, asset_id = ?, analyst_id = ?
                WHERE incident_id = ? RETURNING ${incidentView}`),
            assigned: db.prepare(`UPDATE incidents SET status = ?
                WHERE incident_id = ? AND analyst_id = ? RETURNING ${incidentView}`),
            values: data => [title(data.title), choice(data.severity, severities, "severity"),
                choice(data.status, incidentStatuses, "status"), optionalLink(data.asset, "asset"),
                optionalLink(data.owner, "analyst")],
        },
        vulnerabilities: {
            prefix: "VUL",
            statement: db.prepare(`UPDATE vulnerabilities
                SET title = ?, severity = ?, status = ?, asset_id = ?
                WHERE vulnerability_id = ? RETURNING 'VUL-' || vulnerability_id AS id,
                title, severity, status, COALESCE(asset_id, '') AS asset`),
            values: data => [title(data.title), choice(data.severity, severities, "severity"),
                choice(data.status, vulnerabilityStatuses, "status"), optionalLink(data.asset, "asset")],
        },
        remediation: {
            prefix: "REM",
            statuses: taskStatuses,
            statement: db.prepare(`UPDATE remediation_tasks
                SET title = ?, status = ?, vulnerability_id = ?, analyst_id = ?
                WHERE task_id = ? RETURNING ${taskView}`),
            assigned: db.prepare(`UPDATE remediation_tasks SET status = ?
                WHERE task_id = ? AND analyst_id = ? RETURNING ${taskView}`),
            values(data) {
                const vulnerability = optionalLink(data.vulnerability, "vulnerability");
                return [title(data.title), choice(data.status, taskStatuses, "status"),
                    vulnerability === null ? null : numericId(vulnerability, "VUL"),
                    optionalLink(data.owner, "analyst")];
            },
        },
    };

    return async function handleRecordEdit(req, res, account) {
        const match = req.method === "PATCH" &&
            /^\/api\/(assets|analysts|incidents|vulnerabilities|remediation)\/([^/?]+)$/.exec(req.url);
        if (!match) return false;

        const route = routes[match[1]];
        const reject = (status, error) => {
            json(res, status, { error });
            return true;
        };
        if (!account) return reject(401, "Sign in first.");
        const admin = account.role === "Administrator";
        if (!admin && !(account.role === "Security analyst" && account.analystId && route.assigned)) {
            return reject(403, "Your role cannot edit this record.");
        }

        const contentType = req.headers["content-type"]?.split(";")[0].trim().toLowerCase();
        if (contentType !== "application/json") return reject(415, "Send the form as JSON.");

        const chunks = [];
        let size = 0;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
            size += chunk.length;
            if (size > 8192) {
                req.resume();
                return reject(413, "Form data is too large.");
            }
            chunks.push(chunk);
        }

        let id;
        let values;
        try {
            const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            if (!data || typeof data !== "object" || Array.isArray(data)) {
                throw new Error("Send a JSON object.");
            }
            const displayId = decodeURIComponent(match[2]);
            id = route.prefix ? numericId(displayId, route.prefix) : displayId;
            values = admin
                ? [...route.values(data), id]
                : [choice(data.status, route.statuses, "status"), id, account.analystId];
        } catch (error) {
            return reject(400, error instanceof SyntaxError ? "Invalid JSON." : error.message);
        }

        try {
            const saved = (admin ? route.statement : route.assigned).get(...values);
            if (!saved) return reject(404, admin ? "Record no longer exists." : "No assigned record found.");
            json(res, 200, saved);
            return true;
        } catch (error) {
            if (error.errcode === 787) return reject(400, "Choose an existing linked record.");
            throw error;
        }
    };
}

module.exports = { createEditHandler };
