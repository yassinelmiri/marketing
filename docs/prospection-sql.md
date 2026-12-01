# Prospection SQL connections

The Prospection connector can read contact records from PostgreSQL, Supabase PostgreSQL, MySQL, MariaDB, or Microsoft SQL Server. The existing REST API connector remains available: when the SQL provider is set to rest, Prospection continues to use the REST configuration.

## Setup

1. Apply supabase/migrations/20261201170000_prospection_sql_connections.sql in the Supabase SQL Editor.
2. Ensure the server environment contains PROSPECTION_CONFIG_ENCRYPTION_KEY (base64-encoded 32-byte key). Keep the same key across deployments; changing it makes saved SQL/API credentials unreadable.
3. Install the dependencies with npm install (the package lock is maintained in this branch).
4. Open Settings as an administrator and configure the database host, port, database, username, password, schema, and source table.
5. Test the connection, load the table list, select the source table, then load columns and map the contact fields.
6. Save the configuration. Prospection will use the SQL source for searches. Choose “REST API existante” and use “Désactiver SQL / revenir à REST” to return to the existing REST API configuration.

## Provider connection details

- PostgreSQL: use the database host, port (normally 5432), database name, and a database user.
- Supabase: this connector uses the direct PostgreSQL connection details from Supabase Database settings, not the Supabase project URL or anon/service-role API key. Use the direct/session pooler host, port, database, and database password shown by Supabase.
- MySQL and MariaDB: normally port 3306. The schema is the database name.
- Microsoft SQL Server: normally port 1433. The default schema is dbo.

## Read-only security

Create a dedicated database account with SELECT-only privileges on the selected schema/table. Examples (adapt the database, schema, and account names to your environment):

PostgreSQL / Supabase:

```sql
CREATE ROLE prospection_reader LOGIN PASSWORD 'CHANGE_ME';
GRANT CONNECT ON DATABASE your_database TO prospection_reader;
GRANT USAGE ON SCHEMA public TO prospection_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO prospection_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO prospection_reader;
```

MySQL / MariaDB:

```sql
CREATE USER 'prospection_reader'@'%' IDENTIFIED BY 'CHANGE_ME';
GRANT SELECT ON your_database.* TO 'prospection_reader'@'%';
```

Microsoft SQL Server:

```sql
CREATE LOGIN prospection_reader WITH PASSWORD = 'CHANGE_ME';
USE your_database;
CREATE USER prospection_reader FOR LOGIN prospection_reader;
ALTER ROLE db_datareader ADD MEMBER prospection_reader;
```

Restrict the account to the required source table/schema where possible. Store passwords securely and do not reuse administrator/root credentials. The application issues SELECT queries only, uses parameterized filter values, validates and quotes table/column identifiers, limits page size to 100, and keeps credentials encrypted server-side with AES-256-GCM. Never use a database owner/root account for this integration.

The password is never returned to the browser. If the password field is blank when editing a saved connection, the previously encrypted password is retained.

## Compatibility

- REST API configuration and existing REST search behavior are preserved.
- SQLite/local application storage is not replaced by this connector.
- SQL connection settings are administrator-only.
- The SQL adapter uses pg, mysql2, and mssql drivers and runs in the Node.js runtime.
