# HostelHub – Hostel Management System (ADBMS Practical 26MCD1L211)

**Stack:** MySQL 8 · Java 17 (JDBC, built-in HTTP server) · HTML / CSS / JavaScript

## Run it (3 steps)
1. Install **JDK 17+**, **Maven** and **MySQL 8** (make sure MySQL is running).
2. Open `config.properties` and set your MySQL `db.user` / `db.password`.
3. In the VS Code terminal run: `mvn compile exec:java`  (or double-click `run.bat`)

On first launch the app **creates the database, tables, views, procedures, triggers and ~2,000 rows of sample data automatically** (`sql/schema.sql`, `sql/seed.sql`).
Then open **http://localhost:8080**. To rebuild the database from scratch: `mvn compile exec:java -Dreset=true`

## Folder map
- `sql/schema.sql` – Phase 1-4 DDL, views, functions, procedures, triggers
- `sql/seed.sql` – sample data (DML) · `sql/queries.sql` – 20 demo queries shown in the SQL Lab
- `src/main/java/hostel/Main.java` – JDBC backend + REST API
- `web/` – the website (index.html, style.css, app.js)
