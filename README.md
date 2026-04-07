# Database Backup Script

Express API that can:

- back up MongoDB, MySQL, or both from one request
- create a timestamped backup folder on your Desktop
- create a `.zip` file for the same backup
- restore the dump into your local MongoDB and local MySQL
- leave a MySQL `.sql` dump that you can also import manually in Beekeeper Studio

## What this project does

When you call the API:

1. It creates a folder on your Desktop like `client-prod_2026-04-06_15-20-10`
2. It exports MongoDB into a dump folder
3. It exports MySQL into a `.sql` file
4. It restores MongoDB to your local MongoDB instance
5. It restores MySQL to your local MySQL instance
6. It creates a `backup-manifest.json`
7. It zips everything into `client-prod_2026-04-06_15-20-10.zip`

## API endpoints

### Ping request
### `GET /health`

Simple ping server check.

### `POST /api/backups`

This endpoint accepts MongoDB only, MySQL only, or both.

Example request body:

```json
{
  "backupName": "client-prod",
  "mongo": {
    "uri": "mongodb+srv://username:password@cluster.mongodb.net/?retryWrites=true&w=majority",
    "dbName": "client_mongo_db"
  },
  "mysql": {
    "host": "203.0.113.10",
    "port": 3306,
    "user": "root",
    "password": "secret",
    "dbName": "client_mysql_db"
  },
  "localRestore": {
    "mongoUri": "mongodb://127.0.0.1:27017",
    "mongoDbName": "client_mongo_db_local",
    "mysql": {
      "host": "127.0.0.1",
      "port": 3306,
      "user": "root",
      "password": "",
      "dbName": "client_mysql_db_local"
    }
  }
}
```

Notes:

- `backupName` is optional. Default is `database-backup`.
- `mysql.user` is optional. Default is `root`.
- `mysql.port` is optional. Default is `3306`.
- `localRestore` is optional.
- If `localRestore.mongoDbName` is missing, the source MongoDB name is used.
- If `localRestore.mysql.dbName` is missing, the source MySQL database name is used.

## Local setup

### 1. Install project dependencies

```bash
npm install
```

### 2. Create env file

```bash
cp .env.example .env
```

### 3. Start the server

```bash
npm run dev
```

Or:

```bash
npm start
```

By default the API runs on `http://localhost:3000`.

## Tools and services required

Before running backups successfully, make sure all of these are available.

### Required command line tools

- `node`
- `npm`
- `mongodump`
- `mongorestore`
- `mysqldump`
- `mysql`

Quick check:

```bash
which mongodump
which mongorestore
which mysqldump
which mysql
node -v
npm -v
```

### Required running services

- local MongoDB must be installed and running if you want MongoDB restore
- local MySQL must be installed and running if you want MySQL restore
- the backup API service itself must be running with `npm run dev` or `npm start`
- the remote MongoDB server must be reachable from your machine
- the remote MySQL server must be reachable from your machine

### Required configuration

In `.env`, set the local restore destinations and tool binaries:

```env
PORT=3000
LOG_LEVEL=info
LOCAL_MONGO_URI=mongodb://127.0.0.1:27017
LOCAL_MYSQL_HOST=127.0.0.1
LOCAL_MYSQL_PORT=3306
LOCAL_MYSQL_USER=root
LOCAL_MYSQL_PASSWORD=your_local_mysql_password
MONGO_DUMP_BIN=mongodump
MONGO_RESTORE_BIN=mongorestore
MYSQL_DUMP_BIN=mysqldump
MYSQL_BIN=mysql
```

In the API request body, provide the source database credentials:

- for MongoDB: `mongo.uri`, `mongo.dbName`
- for MySQL: `mysql.host`, `mysql.password`, `mysql.dbName`
- recommended for MySQL: `mysql.user`
- optional for MySQL: `mysql.port`

### What happens if something is missing

- if `mongodump` or `mysqldump` is missing, backup export fails
- if local MongoDB or local MySQL is not running, restore fails
- if source database credentials are wrong, dump fails
- if local restore credentials are wrong, restore fails
- if the app cannot write to Desktop, folder and zip creation fails

## Required database tools

This API uses command line tools already made by MongoDB and MySQL.

### MongoDB tools needed

- `mongodump`
- `mongorestore`

### MySQL tools needed

- `mysqldump`
- `mysql`

If those commands are not available in your terminal, set the full path in `.env`:

```env
MONGO_DUMP_BIN=/full/path/to/mongodump
MONGO_RESTORE_BIN=/full/path/to/mongorestore
MYSQL_DUMP_BIN=/full/path/to/mysqldump
MYSQL_BIN=/full/path/to/mysql
```

## Tool installation on macOS

### MongoDB tools on macOS

If you use Homebrew:

```bash
brew tap mongodb/brew
brew install mongodb-database-tools
```

### MySQL tools on macOS

If you use Homebrew:

```bash
brew install mysql
```

If MySQL is already installed and commands are missing, check:

```bash
which mongodump
which mongorestore
which mysqldump
which mysql
```

## Tool installation on Windows

### MongoDB tools on Windows

Install MongoDB Database Tools from MongoDB official downloads and add the tools folder to your `PATH`.

Usually the binaries are under a path similar to:

```text
C:\Program Files\MongoDB\Tools\100\bin
```

### MySQL tools on Windows

Install MySQL Server or MySQL Shell package that includes client tools, then add the MySQL `bin` folder to `PATH`.

Usually the binaries are under a path similar to:

```text
C:\Program Files\MySQL\MySQL Server 8.0\bin
```

If you do not want to change PATH, put the full `.exe` paths in `.env`:

```env
MONGO_DUMP_BIN=C:\Program Files\MongoDB\Tools\100\bin\mongodump.exe
MONGO_RESTORE_BIN=C:\Program Files\MongoDB\Tools\100\bin\mongorestore.exe
MYSQL_DUMP_BIN=C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe
MYSQL_BIN=C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe
```

## Restore behavior

### MongoDB restore

MongoDB dump is restored automatically to:

- `mongodb://127.0.0.1:27017` by default
- or the `localRestore.mongoUri` value if you provide one

Mongo restore command used by the app is equivalent to:

```bash
mongorestore --uri mongodb://127.0.0.1:27017 --db your_local_db --drop /path/to/Desktop/backup-folder/mongo/your_db
```

### MySQL restore

MySQL dump is restored automatically to your local MySQL using:

- `LOCAL_MYSQL_HOST`
- `LOCAL_MYSQL_PORT`
- `LOCAL_MYSQL_USER`
- `LOCAL_MYSQL_PASSWORD`

Or the `localRestore.mysql` object from the request body.

The app first creates the local database if needed, then imports the SQL file into it.

Equivalent commands:

```bash
mysql -h 127.0.0.1 -P 3306 -u root -e "CREATE DATABASE IF NOT EXISTS `your_local_db`;"
mysql -h 127.0.0.1 -P 3306 -u root your_local_db < /path/to/Desktop/backup-folder/mysql/your_db.sql
```

## Beekeeper Studio

For MySQL, the API leaves a `.sql` dump on your Desktop inside the backup folder.

You can use that file in Beekeeper Studio:

1. Connect Beekeeper Studio to your local MySQL
2. Open the target local database
3. Import or run the generated `.sql` file manually if you want a GUI flow

This project does not automate Beekeeper Studio directly. It prepares the local SQL dump that Beekeeper Studio can use.

## Postman

Postman collection is included here:

[database-backup-script.postman_collection.json](/Users/arsalanshahzad/Documents/GitHub/database-backup-script/postman/database-backup-script.postman_collection.json)

Optional Postman environment:

[database-backup-script.postman_environment.json](/Users/arsalanshahzad/Documents/GitHub/database-backup-script/postman/database-backup-script.postman_environment.json)

Import it into Postman, then run:

- `Health Check`
- `Backup Mongo + MySQL`
- `Backup Mongo Only`
- `Backup MySQL Only`

## Important notes

- Local MongoDB and local MySQL must already be installed and running.
- The API restores into local databases, so avoid using database names that would overwrite important local data.
- MongoDB URI can include credentials, so do not commit your real `.env` or Postman secrets.
- If a source database is large, backup and restore may take time.
- The zip is created after the backup and restore steps finish.
