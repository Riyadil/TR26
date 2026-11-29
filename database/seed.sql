INSERT INTO assets (asset_id, title, type, status)
VALUES ('AST-101', 'Customer portal', 'Service', 'Active')
ON CONFLICT (asset_id) DO NOTHING;

INSERT INTO analysts (analyst_id, name, job_role)
VALUES ('ANA-101', 'Maya Chen', 'Security engineer')
ON CONFLICT (analyst_id) DO NOTHING;

INSERT INTO vulnerabilities (vulnerability_id, title, severity, status, asset_id)
VALUES (103, 'Outdated portal dependency', 'High', 'Open', 'AST-101')
ON CONFLICT (vulnerability_id) DO NOTHING;

INSERT INTO incidents (incident_id, title, severity, status, asset_id, analyst_id)
VALUES (101, 'Suspicious portal sign-in', 'Medium', 'Investigating', 'AST-101', 'ANA-101')
ON CONFLICT (incident_id) DO NOTHING;

INSERT INTO remediation_tasks (task_id, title, status, vulnerability_id, analyst_id)
VALUES (101, 'Update the portal dependency', 'Open', 103, 'ANA-101')
ON CONFLICT (task_id) DO NOTHING;
