CREATE TABLE IF NOT EXISTS assets (
    asset_id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    type TEXT NOT NULL CHECK (type IN ('Server', 'Database', 'Endpoint', 'Service')),
    status TEXT NOT NULL CHECK (status IN ('Active', 'Retired'))
) STRICT;

CREATE TABLE IF NOT EXISTS vulnerabilities (
    vulnerability_id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    severity TEXT NOT NULL CHECK (severity IN ('Critical', 'High', 'Medium', 'Low')),
    status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In progress', 'Remediated')),
    asset_id TEXT REFERENCES assets(asset_id) ON DELETE RESTRICT
) STRICT;

CREATE INDEX IF NOT EXISTS vulnerabilities_asset_idx ON vulnerabilities(asset_id);

CREATE TABLE IF NOT EXISTS analysts (
    analyst_id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    job_role TEXT NOT NULL CHECK (job_role IN ('Incident responder', 'Security engineer', 'SOC analyst'))
) STRICT;

CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY NOT NULL,
    display_name TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (
        role IN ('Administrator', 'Security analyst', 'Viewer')
    ),
    analyst_id TEXT UNIQUE
        REFERENCES analysts(analyst_id) ON DELETE RESTRICT,
    CHECK (
        (role = 'Security analyst' AND analyst_id IS NOT NULL)
        OR (role IN ('Administrator', 'Viewer') AND analyst_id IS NULL)
    )
) STRICT;

CREATE TABLE IF NOT EXISTS incidents (
    incident_id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    severity TEXT NOT NULL CHECK (severity IN ('Critical', 'High', 'Medium', 'Low')),
    status TEXT NOT NULL CHECK (status IN ('Open', 'Investigating', 'Resolved')),
    asset_id TEXT REFERENCES assets(asset_id) ON DELETE RESTRICT,
    analyst_id TEXT REFERENCES analysts(analyst_id) ON DELETE RESTRICT
) STRICT;

CREATE TABLE IF NOT EXISTS remediation_tasks (
    task_id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    status TEXT NOT NULL CHECK (status IN ('Open', 'In progress', 'Completed')),
    vulnerability_id INTEGER REFERENCES vulnerabilities(vulnerability_id) ON DELETE RESTRICT,
    analyst_id TEXT REFERENCES analysts(analyst_id) ON DELETE RESTRICT
) STRICT;

CREATE INDEX IF NOT EXISTS incidents_asset_idx ON incidents(asset_id);
CREATE INDEX IF NOT EXISTS incidents_analyst_idx ON incidents(analyst_id);
CREATE INDEX IF NOT EXISTS remediation_vulnerability_idx ON remediation_tasks(vulnerability_id);
CREATE INDEX IF NOT EXISTS remediation_analyst_idx ON remediation_tasks(analyst_id);
