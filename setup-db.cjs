const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const folder = join(__dirname, 'database');
const schemaPath = join(folder, 'schema.sql');

if (!existsSync(schemaPath)) {
    console.error('Missing database\\schema.sql. Save Security-Desk-Schema.sql there as schema.sql.');
    process.exit(1);
}

const schema = readFileSync(schemaPath, 'utf8');
const db = new DatabaseSync(join(folder, 'security-desk.db'), {
    enableForeignKeyConstraints: true
});

try {
    db.exec('BEGIN');
    db.exec(schema);
    db.exec('COMMIT');

    console.table(db.prepare(`
        SELECT name AS table_name
        FROM sqlite_schema
        WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
        ORDER BY name
    `).all());
} finally {
    db.close();
}
