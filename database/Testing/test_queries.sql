-- Security Desk: five test queries (SQLite)
-- How to run (from the TR26 folder), any one of:
--   1) DB Browser for SQLite: open database/Testing/security-desk.db, go to the
--      Execute SQL tab, open this file and run each query (Ctrl+Shift+F5 runs the current one).
--   2) sqlite3 command-line tool:
--      Get-Content database/Testing/test_queries.sql | sqlite3 -header -column database/Testing/security-desk.db
--   3) Node.js: node database/Testing/test_queries.cjs   (same five queries)

-- Query 1. Unresolved incidents with their asset and assigned analyst
SELECT i.incident_id, i.title, i.severity, i.status,
       COALESCE(a.title, 'Unassigned') AS asset,
       COALESCE(n.name, 'Unassigned') AS analyst
FROM incidents AS i
LEFT JOIN assets AS a ON a.asset_id = i.asset_id
LEFT JOIN analysts AS n ON n.analyst_id = i.analyst_id
WHERE i.status <> 'Resolved'
ORDER BY i.incident_id;

-- Query 2. Critical vulnerabilities that still need remediation
SELECT v.vulnerability_id, v.title, v.status,
       COALESCE(a.title, 'Unassigned') AS asset
FROM vulnerabilities AS v
LEFT JOIN assets AS a ON a.asset_id = v.asset_id
WHERE v.severity = 'Critical' AND v.status <> 'Remediated'
ORDER BY v.vulnerability_id;

-- Query 3. Incident and remediation performance by current assignee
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
ORDER BY resolved_count DESC, tasks_completed_count DESC, a.name, a.analyst_id;

-- Query 4. Active assets with no unresolved incidents
SELECT a.asset_id, a.title
FROM assets AS a
WHERE a.status = 'Active' AND NOT EXISTS (
    SELECT 1 FROM incidents AS i
    WHERE i.asset_id = a.asset_id AND i.status <> 'Resolved'
)
ORDER BY a.asset_id;

-- Query 5. Vulnerabilities without a linked remediation task
SELECT v.vulnerability_id, v.title, v.severity, v.status
FROM vulnerabilities AS v
WHERE NOT EXISTS (
    SELECT 1 FROM remediation_tasks AS t WHERE t.vulnerability_id = v.vulnerability_id
)
ORDER BY v.vulnerability_id;
