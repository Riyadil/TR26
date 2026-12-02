
# Security Desk Database Design

## Entity-Relationship Diagram

The following E-R diagram represents the six entities
and their relationships within the Security Desk database.

![Security Desk ER Diagram](security-desk-erd.png)

## Relational Schemas

Underlined attributes represent primary keys (PK).
Foreign keys (FK) are identified below each relation.

### 1. Assets

assets(<u>asset_id</u>, title, type, status)

- PK: asset_id

Stores organizational technology assets, including servers, databases, endpoints, and services.

### 2. Vulnerabilities

vulnerabilities(<u>vulnerability_id</u>, title, severity, status, asset_id)

- PK: vulnerability_id
- FK: asset_id references assets(asset_id)

Stores identified security vulnerabilities, their severity, remediation status, and associated assets.

### 3. Analysts

analysts(<u>analyst_id</u>, name, job_role)

- PK: analyst_id

Stores security analysts and their assigned job roles.

### 4. Users

users(<u>username</u>, display_name, password_salt, password_hash, role, analyst_id)

- PK: username
- FK: analyst_id references analysts(analyst_id)
- Unique Constraint: analyst_id

Stores application user accounts, authentication information, and access roles.

### 5. Incidents

incidents(<u>incident_id</u>, title, severity, status, asset_id, analyst_id)

- PK: incident_id
- FK: asset_id references assets(asset_id)
- FK: analyst_id references analysts(analyst_id)

Stores security incidents, affected assets, assigned analysts, severity, and investigation status.

### 6. Remediation Tasks

remediation_tasks(<u>task_id</u>, title, status, vulnerability_id, analyst_id)

- PK: task_id
- FK: vulnerability_id references vulnerabilities(vulnerability_id)
- FK: analyst_id references analysts(analyst_id)

Stores corrective actions for security vulnerabilities and the analysts assigned to complete them.


## Relationship Constraints

| Entity 1 | Entity 2 | Cardinality | Entity 1 per Entity 2 | Entity 2 per Entity 1 |
|---|---|---|---|---|
| Assets | Vulnerabilities | One-to-Many | 0..1 | 0..N |
| Assets | Incidents | One-to-Many | 0..1 | 0..N |
| Analysts | Users | One-to-One | 0..1 | 0..1 |
| Analysts | Incidents | One-to-Many | 0..1 | 0..N |
| Analysts | Remediation Tasks | One-to-Many | 0..1 | 0..N |
| Vulnerabilities | Remediation Tasks | One-to-Many | 0..1 | 0..N |

All foreign keys are nullable, meaning participation in these relationships is generally optional.

The Users relation enforces a unique analyst_id.
Security analyst accounts must reference an analyst, while administrator and viewer accounts must not.


## Referential Integrity

All foreign key relationships use ON DELETE RESTRICT
to prevent deletion of referenced records.

## Source Files

- [SQL Schema](../database/schema.sql)
- [Editable ER Diagram](security-er-diagram.dbml)
