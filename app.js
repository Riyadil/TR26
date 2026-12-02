"use strict";
// Short helper for finding an element by its ID.
const $ = (id) => document.getElementById(id);
// Define workspace navigation labels and icons.
const pages = [
    "Overview",
    "Incidents",
    "Vulnerabilities",
    "Assets",
    "Analysts",
    "Remediation",
    "Reports",
    "Employee Performance",
];
const icons = ["▦", "◈", "△", "▣", "♙", "☑", "▤", "▥"];
const severity = ["Critical", "High", "Medium", "Low"];
// Describe each record type, its ID prefix, and the fields shown in its table/editor.
const specs = {
    Incidents: {
        one: "incident",
        prefix: "INC",
        fields: [
            ["title", "Incident"],
            ["severity", "Severity", severity],
            ["status", "Status", ["Open", "Investigating", "Resolved"]],
            ["asset", "Affected asset", "Assets"],
            ["owner", "Analyst", "Analysts"],
        ],
    },
    Vulnerabilities: {
        one: "vulnerability",
        prefix: "VUL",
        fields: [
            ["title", "Vulnerability"],
            ["severity", "Severity", severity],
            ["status", "Status", ["Open", "In progress", "Remediated"]],
            ["asset", "Affected asset", "Assets"],
        ],
    },
    Assets: {
        one: "asset",
        prefix: "AST",
        fields: [
            ["title", "Asset"],
            [
                "type",
                "Type",
                ["Server", "Database", "Endpoint", "Service"],
            ],
            ["status", "Status", ["Active", "Retired"]],
        ],
    },
    Analysts: {
        one: "analyst",
        prefix: "ANA",
        fields: [
            ["title", "Name"],
            [
                "role",
                "Role",
                ["Incident responder", "Security engineer", "SOC analyst"],
            ],
        ],
    },
    Remediation: {
        one: "task",
        prefix: "REM",
        fields: [
            ["title", "Task"],
            ["status", "Status", ["Open", "In progress", "Completed"]],
            ["vulnerability", "Vulnerability", "Vulnerabilities"],
            ["owner", "Analyst", "Analysts"],
        ],
    },
};
// Seed data used when no saved workspace data exists.
const defaults = {
    Assets: [
        {
            id: "AST-101",
            title: "Customer portal",
            type: "Service",
            status: "Active",
        },
        {
            id: "AST-102",
            title: "Identity gateway",
            type: "Server",
            status: "Active",
        },
        {
            id: "AST-103",
            title: "Finance database",
            type: "Database",
            status: "Active",
        },
    ],
    Analysts: [
        {
            id: "ANA-101",
            title: "Maya Chen",
            role: "Incident responder",
        },
        {
            id: "ANA-102",
            title: "Jordan Ellis",
            role: "Security engineer",
        },
        { id: "ANA-103", title: "Sam Rivera", role: "SOC analyst" },
    ],
    Incidents: [
        {
            id: "INC-104",
            title: "Suspicious sign-in activity",
            severity: "Critical",
            status: "Investigating",
            asset: "AST-102",
            owner: "ANA-101",
        },
        {
            id: "INC-103",
            title: "Unusual outbound traffic",
            severity: "High",
            status: "Open",
            asset: "AST-101",
            owner: "ANA-102",
        },
        {
            id: "INC-102",
            title: "Unexpected database access",
            severity: "High",
            status: "Investigating",
            asset: "AST-103",
            owner: "ANA-103",
        },
        {
            id: "INC-101",
            title: "Phishing email reported",
            severity: "Medium",
            status: "Resolved",
            asset: "",
            owner: "ANA-101",
        },
    ],
    Vulnerabilities: [
        {
            id: "VUL-102",
            title: "Outdated authentication component",
            severity: "Critical",
            status: "Open",
            asset: "AST-102",
        },
        {
            id: "VUL-101",
            title: "Missing security update",
            severity: "High",
            status: "In progress",
            asset: "AST-101",
        },
    ],
    Remediation: [
        {
            id: "REM-102",
            title: "Update authentication component",
            status: "In progress",
            vulnerability: "VUL-102",
            owner: "ANA-101",
        },
        {
            id: "REM-101",
            title: "Review patch inventory",
            status: "Completed",
            vulnerability: "VUL-101",
            owner: "ANA-103",
        },
    ],
};
const storageKey = "security-desk-demo-v1";
// Clone the default records, then replace them with valid saved data when available.
let db = structuredClone(defaults);
try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (
        saved &&
        Object.keys(specs).every((key) => Array.isArray(saved[key]))
    )
        db = saved;
} catch { }
// Demo identities and role-specific permissions.
const accounts = {
    admin: {
        name: "Alex Morgan",
        role: "Administrator",
        initials: "AM",
    },
    maya: {
        name: "Maya Chen",
        role: "Security analyst",
        initials: "MC",
        analystId: "ANA-101",
    },
    viewer: { name: "Taylor Brooks", role: "Viewer", initials: "TB" },
};
const demoPassword = "SecurityDeskDemo";
// Current session state: signed-in account, active page, and record being edited.
let account = null,
    page = "Overview",
    editing = null,
    formPage = "",
    noticeTimer;
// Creation permissions vary by role.
function canCreate(key) {
    return (
        account?.role === "Administrator" ||
        (account?.role === "Security analyst" &&
            ["Incidents", "Vulnerabilities"].includes(key))
    );
}
// Analysts can edit only incidents and remediation tasks assigned to them.
function canEdit(key, row) {
    return (
        account?.role === "Administrator" ||
        (account?.role === "Security analyst" &&
            ["Incidents", "Remediation"].includes(key) &&
            row.owner === account.analystId)
    );
}
// Toggle the login and workspace views, then load the overview.
function showWorkspace() {
    $("loginScreen").hidden = !!account;
    $("workspace").hidden = !account;
    updateAccountButton();
    if (!account) return;
    $("accountName").textContent = account.name;
    $("roleName").textContent = account.role;
    $("avatar").textContent = account.initials;
    go("Overview");
    $("logout").focus();
}
// Escape user data before inserting it into HTML.
const esc = (value) =>
    String(value ?? "").replace(
        /[&<>"']/g,
        (char) =>
            ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
            })[char],
    );
// Convert linked IDs such as analyst and asset IDs into display names.
const linked = (value, source) =>
    typeof source === "string"
        ? db[source].find((row) => row.id === value)?.title ??
        "Unassigned"
        : value;
// Add a color-coded badge class for status and severity values.
const badge = (value) =>
    '<span class="badge ' +
    value.toLowerCase().replaceAll(" ", "-") +
    '">' +
    esc(value) +
    "</span>";
// Show a temporary toast notification.
function notify(message) {
    $("notice").textContent = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(
        () => ($("notice").textContent = ""),
        3800,
    );
}
// Persist the in-memory database; failure means changes remain session-only.
function save() {
    try {
        localStorage.setItem(storageKey, JSON.stringify(db));
        return true;
    } catch {
        return false;
    }
}
// Render table rows, including role-aware Edit/View-only actions.
function renderRows(key, rows) {
    const spec = specs[key];
    return rows
        .map(
            (row) =>
                "<tr><td>" +
                esc(row.id) +
                "</td>" +
                spec.fields
                    .map(
                        ([field, , source]) =>
                            "<td>" +
                            (["status", "severity"].includes(field)
                                ? badge(row[field])
                                : esc(linked(row[field], source))) +
                            "</td>",
                    )
                    .join("") +
                "<td>" +
                (canEdit(key, row)
                    ? '<button class="link" data-edit="' +
                    esc(row.id) +
                    '" data-kind="' +
                    key +
                    '" aria-label="Edit ' +
                    esc(row.title) +
                    '">Edit</button>'
                    : '<span class="readonly">View only</span>') +
                "</td></tr>",
        )
        .join("");
}
// Build the complete table markup for a record page.
function table(key, rows) {
    return (
        '<div class="scroll"><table><thead><tr><th>ID</th>' +
        specs[key].fields
            .map(([, label]) => "<th>" + label + "</th>")
            .join("") +
        '<th>Actions</th></tr></thead><tbody id="rows">' +
        renderRows(key, rows) +
        '</tbody></table></div><p id="empty" class="empty" ' +
        (rows.length ? "hidden" : "") +
        '>No matching records.</p><div class="count" id="count">' +
        rows.length +
        " records</div>"
    );
}
// Change pages and rerender all workspace content.
function go(next) {
    if (next === "Employee Performance" && account?.role !== "Administrator") return;
    page = next;
    render();
}
async function renderEmployeePerformance() {
    const content = $("content");
    content.innerHTML = `
        <section class="hero">
            <div>
                <h1>Employee Performance</h1>
                <p>Incident outcomes by current assignee.</p>
            </div>
        </section>
        <section class="panel">
            <p role="status">Loading employee performance…</p>
            <div class="scroll" hidden>
                <table>
                   <thead>
    <tr>
        <th scope="col" rowspan="2">Analyst ID</th>
        <th scope="col" rowspan="2">Analyst</th>
        <th scope="colgroup" colspan="4">Incidents</th>
        <th scope="colgroup" colspan="4">Remediation tasks</th>
    </tr>
    <tr>
        <th scope="col">Assigned</th>
        <th scope="col">Resolved</th>
        <th scope="col">Unresolved</th>
        <th scope="col">Resolution rate</th>
        <th scope="col">Assigned</th>
        <th scope="col">Completed</th>
        <th scope="col">Pending</th>
        <th scope="col">Completion rate</th>
    </tr>
</thead>
                    <tbody></tbody>
                </table>
            </div>
        </section>
    `;

    const message = content.querySelector('[role="status"]');
    const table = content.querySelector(".scroll");

    try {
        const response = await fetch("/api/reports/employee-performance");
        if (!response.ok) {
            throw new Error(`Could not load employee performance (HTTP ${response.status}).`);
        }
        const analysts = await response.json();
        if (!analysts.length) {
            message.textContent = "No analysts have been added yet.";
            return;
        }

        const tbody = table.querySelector("tbody");
        for (const analyst of analysts) {
            const row = tbody.insertRow();
            for (const value of [
                analyst.analyst_id,
                analyst.analyst_name,
                analyst.assigned_count,
                analyst.resolved_count,
                analyst.unresolved_count,
                analyst.resolution_rate === null ? "—" : `${analyst.resolution_rate}%`,
                analyst.tasks_assigned_count,
                analyst.tasks_completed_count,
                analyst.tasks_pending_count,
                analyst.completion_rate === null ? "—" : `${analyst.completion_rate}%`,
            ]) {
                row.insertCell().textContent = value;
            }
        }
        message.hidden = true;
        table.hidden = false;
    } catch (error) {
        message.textContent = error.message;
    }
}

// Render navigation, metrics, reports, and record registers for the active page.
function render() {
    $("crumb").textContent = page;
    document.querySelector("nav").innerHTML = pages
        .filter(name => name !== "Employee Performance" || account?.role === "Administrator")
        .map(
            (name, i) =>
                '<button data-page="' +
                name +
                '" ' +
                (name === page ? 'aria-current="page"' : "") +
                '><span aria-hidden="true">' +
                icons[i] +
                "</span>" +
                name +
                "</button>",
        )
        .join("");
    if (page === "Employee Performance") {
        renderEmployeePerformance();
        return;
    }

    const unresolved = db.Incidents.filter(
        (r) => r.status !== "Resolved",
    );
    const critical = db.Vulnerabilities.filter(
        (r) => r.severity === "Critical" && r.status !== "Remediated",
    );
    const completed = db.Remediation.filter(
        (r) => r.status === "Completed",
    ).length;
    const percent = db.Remediation.length
        ? Math.round((completed / db.Remediation.length) * 100)
        : 0;
    const spec = specs[page];
    const intro =
        page === "Overview"
            ? "Track security incidents, affected assets, and remediation in one place."
            : page === "Reports"
                ? "Review unresolved incidents, critical vulnerabilities, and remediation progress."
                : "Review and manage " + page.toLowerCase() + " records.";
    const action =
        page === "Overview" && canCreate("Incidents")
            ? '<button class="primary" data-new="Incidents">+ Report incident</button>'
            : spec && canCreate(page)
                ? '<button class="primary" data-new="' +
                page +
                '">+ Add ' +
                spec.one +
                "</button>"
                : "";
    const hero =
        '<section class="hero"><div><div class="eyebrow">Security operations</div><h1>' +
        (page === "Overview" ? "Security overview" : page) +
        "</h1><p>" +
        intro +
        "</p></div>" +
        action +
        "</section>";
    let body = "";
    if (page === "Overview") {
        // Summarize unresolved incidents, critical vulnerabilities, active assets, and task progress.
        const metrics = [
            [
                "Unresolved incidents",
                unresolved.length,
                "Awaiting resolution",
            ],
            [
                "Critical vulnerabilities",
                critical.length,
                "Open or in progress",
            ],
            [
                "Active assets",
                db.Assets.filter((r) => r.status === "Active").length,
                "In asset inventory",
            ],
            [
                "Remediation progress",
                percent + "%",
                completed +
                " of " +
                db.Remediation.length +
                " tasks complete",
            ],
        ];
        body =
            '<div class="metrics">' +
            metrics
                .map(
                    ([label, value, hint]) =>
                        '<div class="card"><span>' +
                        label +
                        "</span><strong>" +
                        value +
                        "</strong><small>" +
                        hint +
                        "</small></div>",
                )
                .join("") +
            '</div><section class="panel"><div class="heading"><div><h2>Recent incidents</h2><p class="muted">Review and update reported security events.</p></div><button class="secondary" data-page="Incidents">View all incidents →</button></div>' +
            table("Incidents", db.Incidents.slice(0, 5)) +
            "</section>";
    } else if (page === "Reports") {
        // Reports view: show remediation progress and focused record summaries.
        body =
            '<section class="panel report"><h2>Remediation progress</h2><p class="muted">' +
            completed +
            " of " +
            db.Remediation.length +
            " tasks complete · " +
            percent +
            '%</p><div class="bar" role="progressbar" aria-label="Remediation progress" aria-valuenow="' +
            percent +
            '"><span style="width:' +
            percent +
            '%"></span></div></section>' +
            [
                ["Incidents", "Unresolved incidents", unresolved],
                ["Vulnerabilities", "Critical vulnerabilities", critical],
            ]
                .map(
                    ([key, title, rows]) =>
                        '<section class="panel"><div class="heading"><h2>' +
                        title +
                        " (" +
                        rows.length +
                        ')</h2><button class="secondary" data-page="' +
                        key +
                        '">View records →</button></div>' +
                        (rows.length
                            ? "<ul>" +
                            rows
                                .map(
                                    (row) =>
                                        "<li>" +
                                        esc(row.id) +
                                        " · " +
                                        esc(row.title) +
                                        "</li>",
                                )
                                .join("") +
                            "</ul>"
                            : '<p class="empty">No matching records.</p>') +
                        "</section>",
                )
                .join("");
    } else {
        // Register view: add search and status/severity filters to the selected record table.
        const filters = spec.fields
            .filter(([name]) => ["severity", "status"].includes(name))
            .map(
                ([name, label, options]) =>
                    '<select aria-label="' +
                    label +
                    '" data-filter="' +
                    name +
                    '"><option value="">All ' +
                    label.toLowerCase() +
                    "</option>" +
                    options
                        .map((option) => "<option>" + option + "</option>")
                        .join("") +
                    "</select>",
            )
            .join("");
        body =
            '<section class="panel"><div class="heading"><h2>' +
            page +
            ' register</h2></div><div class="filters"><input id="search" type="search" aria-label="Search records" placeholder="Search records…">' +
            filters +
            "</div>" +
            table(page, db[page]) +
            "</section>";
    }
    const note =
        page === "Overview" && account?.role === "Security analyst"
            ? '<p class="workspace-note">You can report incidents, log vulnerabilities, and update the status of your assigned incidents and tasks.</p>'
            : page === "Overview" && account?.role === "Viewer"
                ? '<p class="workspace-note">You have read-only access to records and reports.</p>'
                : "";
    $("content").innerHTML = hero + note + body;
}
// Filter the current register by text and every active dropdown filter.
function filter() {
    const search = $("search").value.trim().toLowerCase();
    const filters = [...document.querySelectorAll("[data-filter]")];
    const rows = db[page].filter(
        (row) =>
            filters.every(
                (el) => !el.value || row[el.dataset.filter] === el.value,
            ) &&
            [
                row.id,
                ...specs[page].fields.map(([field, , source]) =>
                    linked(row[field], source),
                ),
            ].some((value) =>
                String(value).toLowerCase().includes(search),
            ),
    );
    $("rows").innerHTML = renderRows(page, rows);
    $("count").textContent = rows.length + " records";
    $("empty").hidden = rows.length > 0;
}
// Open the editor for a new record or an existing record the account may change.
function openEditor(key, id) {
    const row = db[key]?.find((record) => record.id === id);
    if (id ? !row || !canEdit(key, row) : !canCreate(key)) return;
    formPage = key;
    editing = row ?? null;
    const analyst = account.role === "Security analyst";
    $("formTitle").textContent =
        (editing ? "Edit " : "Add ") + specs[key].one;
    $("remove").hidden = !editing || account.role !== "Administrator";
    $("formHelp").hidden = !(editing && analyst);
    $("fields").innerHTML = specs[key].fields
        .filter(
            ([field]) =>
                !analyst ||
                (editing ? field === "status" : field !== "owner"),
        )
        .map(([field, label, source]) => {
            const value = editing?.[field] ?? "";
            const options =
                typeof source === "string"
                    ? [
                        ["", "Unassigned"],
                        ...db[source].map((row) => [row.id, row.title]),
                    ]
                    : source?.map((item) => [item, item]);
            return (
                "<label>" +
                label +
                (options
                    ? '<select name="' +
                    field +
                    '">' +
                    options
                        .map(
                            ([id, title]) =>
                                '<option value="' +
                                esc(id) +
                                '" ' +
                                (id === value ? "selected" : "") +
                                ">" +
                                esc(title) +
                                "</option>",
                        )
                        .join("") +
                    "</select>"
                    : '<input name="' +
                    field +
                    '" required maxlength="120" value="' +
                    esc(value) +
                    '">') +
                "</label>"
            );
        })
        .join("");
    $("editor").showModal();
}
// Central delegated click handler for demo accounts, navigation, and record actions.
document.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const { page: next, new: key, kind, edit, demo } = button.dataset;
    if (demo) {
        $("username").value = demo;
        $("password").value = demoPassword;
        $("loginError").hidden = true;
        $("loginForm").querySelector("button").focus();
    }
    if (!account) return;
    if (next) go(next);
    if (key || kind) openEditor(key || kind, edit);
});
// Apply register filters whenever search or filter controls change.
document.addEventListener("input", (event) => {
    if (event.target.matches("#search,[data-filter]")) filter();
});
// Close the editor without saving.
$("cancel").onclick = () => $("editor").close();
// Validate and save a new or edited record.
const createRoutes = {
    Incidents: { endpoint: "/api/incidents", label: "Incident" },
    Assets: { endpoint: "/api/assets", label: "Asset" },
    Analysts: { endpoint: "/api/analysts", label: "Analyst" },
    Vulnerabilities: { endpoint: "/api/vulnerabilities", label: "Vulnerability" },
    Remediation: { endpoint: "/api/remediation", label: "Remediation task" },
};

$("form").onsubmit = async (event) => {
    event.preventDefault();

    const key = formPage;
    const route = createRoutes[key];
    const editedRow = editing;

    if (!route || (editedRow ? !canEdit(key, editedRow) : !canCreate(key))) return;

    const form = event.currentTarget;
    const button = form.querySelector("button.primary");
    if (button.disabled) return;

    const data = Object.fromEntries(new FormData(form));

    if (typeof data.title === "string") {
        data.title = data.title.trim();
        if (!data.title) {
            form.elements.title.focus();
            return;
        }
    }

    const endpoint = editedRow
        ? `${route.endpoint}/${encodeURIComponent(editedRow.id)}`
        : route.endpoint;

    button.disabled = true;

    try {
        const response = await fetch(endpoint, {
            method: editedRow ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
        });

        const saved = await response.json();
        if (!response.ok) throw new Error(saved.error || "Could not save the record.");

        if (editedRow) {
            db[key] = db[key].map(row => row.id === saved.id ? saved : row);
        } else {
            db[key].unshift(saved);
        }

        $("editor").close();
        render();
        notify(editedRow ? `${route.label} updated.` : `${route.label} created.`);
    } catch (error) {
        alert(error.message);
    } finally {
        button.disabled = false;
    }
};
// Delete an administrator-selected record only if it has no linked references.
$("remove").onclick = async () => {
    if (!editing || account?.role !== "Administrator") return;
    const key = formPage;
    const row = editing;
    const route = createRoutes[key];

    if (!route) return;
    if (!confirm("Delete " + row.title + "?")) return;

    const button = $("remove");
    button.disabled = true;
    try {
        const response = await fetch(
            `${route.endpoint}/${encodeURIComponent(row.id)}`,
            {
                method: "DELETE"
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.error || "Could not delete the record."
            );
        }

        db[key] = db[key].filter(
            (record) => record.id !== row.id
        );

        $("editor").close();
        render();
        notify(`${route.label} deleted.`);

    } catch (error) {
        alert(error.message);
    } finally {
        button.disabled = false;
    }
};
// Authenticate one of the  accounts and enter the workspace.
$("loginForm").onsubmit = async (event) => {
    event.preventDefault();

    const form = event.currentTarget;
    const button = form.querySelector("button.primary");
    const loginError = $("loginError");

    if (button.disabled) return;
    button.disabled = true;
    loginError.hidden = true;

    try {
        const loginResponse = await fetch("/api/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username: $("username").value,
                password: $("password").value,
            }),
        });

        const result = await loginResponse.json();
        if (!loginResponse.ok) throw new Error(result.error);

        const dataResponse = await fetch("/api/incident-data");
        if (!dataResponse.ok) throw new Error("Could not load Security Desk records.");

        Object.assign(db, await dataResponse.json());
        account = result;
        form.reset();
        showWorkspace();
    } catch (error) {
        loginError.textContent = error.message;
        loginError.hidden = false;
    } finally {
        button.disabled = false;
    }
};
// Clear the session state and return to the login screen.
$("logout").onclick = async () => {
    try {
        const response = await fetch("/api/logout", { method: "POST" });
        if (!response.ok) throw new Error("Could not sign out. Try again.");

        account = null;
        editing = null;
        $("notice").textContent = "";
        showWorkspace();
        $("username").focus();
    } catch (error) {
        notify(error.message);
    }
};

if (!$("openUserEditor")) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.id = "openUserEditor";
    button.textContent = "Create login account";
    button.hidden = true;
    $("logout").before(button);
}

if (!$("userEditor")) {
    document.body.insertAdjacentHTML("beforeend", `
    <dialog id="userEditor" aria-labelledby="userEditorTitle">
        <form id="userForm">
            <h2 id="userEditorTitle">Create login account</h2>

            <label>
                Username
                <input name="username" required minlength="3"
                       maxlength="40" autocomplete="off">
            </label>

            <label>
                Display name
                <input name="name" required maxlength="120">
            </label>

            <label>
                Role
                <select name="role">
                    <option value="Viewer">Viewer</option>
                    <option value="Security analyst">Security analyst</option>
                </select>
            </label>

            <div id="userAnalystField" hidden>
                <label>
                    Analyst record
                    <select name="analystId" disabled></select>
                </label>
            </div>

            <label>
                Password
                <input name="password" type="password" required
                       minlength="12" maxlength="128"
                       autocomplete="new-password">
            </label>

            <p id="userFormError" role="alert" hidden></p>

            <div class="actions">
                <button type="button" class="secondary" id="cancelUserEditor">
                    Cancel
                </button>
                <button type="submit" class="primary">Create account</button>
            </div>
        </form>
    </dialog>
`);
}

const userForm = $("userForm");
const userEditor = $("userEditor");
const analystSelect = userForm.elements.analystId;

function updateAccountButton() {
    $("openUserEditor").hidden = account?.role !== "Administrator";
}

function updateAnalystField() {
    const needsAnalyst = userForm.elements.role.value === "Security analyst";
    $("userAnalystField").hidden = !needsAnalyst;
    analystSelect.disabled = !needsAnalyst;
    analystSelect.required = needsAnalyst;
}

$("openUserEditor").onclick = () => {
    if (account?.role !== "Administrator") return;

    userForm.reset();
    $("userFormError").hidden = true;

    analystSelect.replaceChildren(
        new Option("Select an analyst", ""),
        ...db.Analysts.map(analyst => new Option(analyst.title, analyst.id))
    );

    updateAnalystField();
    userEditor.showModal();
};

userForm.elements.role.onchange = updateAnalystField;
$("cancelUserEditor").onclick = () => userEditor.close();
userEditor.addEventListener("close", () => userForm.reset());

userForm.onsubmit = async (event) => {
    event.preventDefault();
    if (account?.role !== "Administrator") return;

    const button = userForm.querySelector('button[type="submit"]');
    const errorMessage = $("userFormError");

    if (button.disabled) return;
    button.disabled = true;
    errorMessage.hidden = true;

    try {
        const data = Object.fromEntries(new FormData(userForm));
        const response = await fetch("/api/users", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
        });

        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.error || "Could not create account.");
        }

        userEditor.close();
        notify(`Login account created for ${result.username}.`);
    } catch (error) {
        errorMessage.textContent = error.message;
        errorMessage.hidden = false;
    } finally {
        button.disabled = false;
    }
};

updateAccountButton();

for (const button of document.querySelectorAll("[data-demo]")) {
    (button.closest(".demo-accounts") ?? button).remove();
}

async function restoreSession() {
    try {
        const sessionResponse = await fetch("/api/session");

        if (sessionResponse.status === 401) return;
        if (!sessionResponse.ok) {
            throw new Error(`Could not check your session (${sessionResponse.status}).`);
        }

        const currentAccount = await sessionResponse.json();
        const dataResponse = await fetch("/api/incident-data");

        if (dataResponse.status === 401) return;
        if (!dataResponse.ok) {
            throw new Error("Could not load Security Desk records.");
        }

        Object.assign(db, await dataResponse.json());
        account = currentAccount;
        showWorkspace();
    } catch (error) {
        $("loginError").textContent = error.message;
        $("loginError").hidden = false;
    }
}

restoreSession();
