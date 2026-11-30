const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const queries = [
    {
        label: "1. Unresolved incidents with their asset and assigned analyst",
        sql: `
            SELECT i.incident_id, i.title, i.severity, i.status,
                   COALESCE(a.title, 'Unassigned') AS asset,
                   COALESCE(n.name, 'Unassigned') AS analyst
            FROM incidents AS i
            LEFT JOIN assets AS a ON a.asset_id = i.asset_id
            LEFT JOIN analysts AS n ON n.analyst_id = i.analyst_id
            WHERE i.status <> 'Resolved'
            ORDER BY i.incident_id
        `,
    },
    {
        label: "2. Critical vulnerabilities that still need remediation",
        sql: `
            SELECT v.vulnerability_id, v.title, v.status,
                   COALESCE(a.title, 'Unassigned') AS asset
            FROM vulnerabilities AS v
            LEFT JOIN assets AS a ON a.asset_id = v.asset_id
            WHERE v.severity = 'Critical' AND v.status <> 'Remediated'
            ORDER BY v.vulnerability_id
        `,
    },
    {
        label: "3. Incident and remediation performance by current assignee",
        sql: `
            WITH incident_totals AS (
                SELECT analyst_id, COUNT(*) AS assigned,
                       COUNT(CASE WHEN status = 'Resolved' THEN 1 END) AS resolved
                FROM incidents GROUP BY analyst_id
            ),
            task_totals AS (
                SELECT analyst_id, COUNT(*) AS assigned,
                       COUNT(CASE WHEN status = 'Completed' THEN 1 END) AS completed
                FROM remediation_tasks GROUP BY analyst_id
            )
            SELECT a.analyst_id, a.name AS analyst_name,
                   COALESCE(i.assigned, 0) AS assigned_count,
                   COALESCE(i.resolved, 0) AS resolved_count,
                   COALESCE(i.assigned - i.resolved, 0) AS unresolved_count,
                   ROUND(100.0 * i.resolved / NULLIF(i.assigned, 0), 1) AS resolution_rate,
                   COALESCE(t.assigned, 0) AS tasks_assigned_count,
                   COALESCE(t.completed, 0) AS tasks_completed_count,
                   COALESCE(t.assigned - t.completed, 0) AS tasks_pending_count,
                   ROUND(100.0 * t.completed / NULLIF(t.assigned, 0), 1) AS completion_rate
            FROM analysts AS a
            LEFT JOIN incident_totals AS i ON i.analyst_id = a.analyst_id
            LEFT JOIN task_totals AS t ON t.analyst_id = a.analyst_id
            ORDER BY resolved_count DESC, tasks_completed_count DESC, a.name, a.analyst_id
        `,
    },
    {
        label: "4. Active assets with no unresolved incidents",
        sql: `
            SELECT a.asset_id, a.title
            FROM assets AS a
            WHERE a.status = 'Active' AND NOT EXISTS (
                SELECT 1 FROM incidents AS i
                WHERE i.asset_id = a.asset_id AND i.status <> 'Resolved'
            )
            ORDER BY a.asset_id
        `,
    },
    {
        label: "5. Vulnerabilities without a linked remediation task",
        sql: `
            SELECT v.vulnerability_id, v.title, v.severity, v.status
            FROM vulnerabilities AS v
            WHERE NOT EXISTS (
                SELECT 1 FROM remediation_tasks AS t WHERE t.vulnerability_id = v.vulnerability_id
            )
            ORDER BY v.vulnerability_id
        `,
    },
];

function main() {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && !/^[1-5]$/.test(args[0]))) {
        console.error("Usage: node test_queries.cjs [1-5]");
        return 1;
    }

    const file = ["security-desk.db", "security-desk-synthetic.db"]
        .flatMap(name => [join(__dirname, name), join(__dirname, "database", name)])
        .find(path => existsSync(path));

    if (!file) {
        console.error("Put security-desk.db or security-desk-synthetic.db next to this script or in the database subfolder.");
        return 1;
    }

    const db = new DatabaseSync(file, { readOnly: true });
    try {
        const selected = args.length ? [queries[Number(args[0]) - 1]] : queries;
        for (const { label, sql } of selected) {
            const rows = db.prepare(sql).all();
            console.log(`\n${label} (${rows.length} ${rows.length === 1 ? "row" : "rows"})`);
            console.table(rows);
        }
        return 0;
    } finally {
        db.close();
    }
}

try {
    process.exitCode = main();
} catch (error) {
    console.error(`Could not run the test queries: ${error.message}`);
    process.exitCode = 1;
}
