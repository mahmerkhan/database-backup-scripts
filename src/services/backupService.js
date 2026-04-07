const fs = require("fs");
const fsp = require("fs/promises");
const os = require("os");
const path = require("path");
const archiver = require("archiver");

const { createHttpError } = require("../utils/httpError");
const {
  buildMongoDumpArgs,
  buildMongoRestoreArgs,
  buildMysqlClientArgs,
  buildMysqlDumpArgs,
  resolveCommands,
  runCommand,
} = require("../utils/commandRunner");
const {
  ensureDirectory,
  formatTimestamp,
  sanitizeFileName,
  writeJsonFile,
} = require("../utils/fileSystem");

function normalizePayload(payload) {
  const details = [];

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw createHttpError(400, "Request body must be a JSON object.");
  }

  if (!payload.mongo && !payload.mysql) {
    details.push("Attach at least one database source in `mongo` or `mysql`.");
  }

  if (payload.mongo) {
    if (!payload.mongo.uri) {
      details.push("`mongo.uri` is required when MongoDB backup is requested.");
    }

    if (!payload.mongo.dbName) {
      details.push("`mongo.dbName` is required when MongoDB backup is requested.");
    }
  }

  if (payload.mysql) {
    if (!payload.mysql.host) {
      details.push("`mysql.host` is required when MySQL backup is requested.");
    }

    if (payload.mysql.password === undefined || payload.mysql.password === null) {
      details.push("`mysql.password` is required when MySQL backup is requested.");
    }

    if (!payload.mysql.dbName) {
      details.push("`mysql.dbName` is required when MySQL backup is requested.");
    }
  }

  if (details.length > 0) {
    throw createHttpError(400, "Validation failed.", details);
  }

  return {
    backupName: payload.backupName || "database-backup",
    mongo: payload.mongo
      ? {
        uri: payload.mongo.uri,
        dbName: payload.mongo.dbName,
        localUri:
          payload.localRestore?.mongoUri ||
          process.env.LOCAL_MONGO_URI ||
          "mongodb://127.0.0.1:27017",
        localDbName:
          payload.localRestore?.mongoDbName || payload.mongo.dbName,
      }
      : null,
    mysql: payload.mysql
      ? {
        host: payload.mysql.host,
        port: Number(payload.mysql.port || 3306),
        user: payload.mysql.user || "root",
        password: payload.mysql.password,
        dbName: payload.mysql.dbName,
        localHost:
          payload.localRestore?.mysql?.host ||
          process.env.LOCAL_MYSQL_HOST ||
          "127.0.0.1",
        localPort: Number(
          payload.localRestore?.mysql?.port ||
          process.env.LOCAL_MYSQL_PORT ||
          3306,
        ),
        localUser:
          payload.localRestore?.mysql?.user ||
          process.env.LOCAL_MYSQL_USER ||
          "root",
        localPassword:
          payload.localRestore?.mysql?.password ??
          process.env.LOCAL_MYSQL_PASSWORD ??
          "",
        localDbName:
          payload.localRestore?.mysql?.dbName || payload.mysql.dbName,
      }
      : null,
  };
}

async function createZip(sourceDirectory, zipFilePath) {
  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipFilePath);
    const archive = archiver("zip", { zlib: { level: 9 } });

    output.on("close", resolve);
    archive.on("error", reject);

    archive.pipe(output);
    archive.directory(sourceDirectory, path.basename(sourceDirectory));
    archive.finalize();
  });
}

async function backupMongo(mongoConfig, baseDirectory, commands, log) {
  const mongoDumpDirectory = path.join(baseDirectory, "mongo");

  await ensureDirectory(mongoDumpDirectory);

  log.info({ dbName: mongoConfig.dbName }, "Starting MongoDB backup.........");

  await runCommand({
    command: commands.mongoDump,
    args: buildMongoDumpArgs(mongoConfig.uri, mongoConfig.dbName, mongoDumpDirectory),
    log,
    meta: {
      source: "mongodb",
      dbName: mongoConfig.dbName,
      step: "dump",
    },
  });

  const dumpDatabaseDirectory = path.join(mongoDumpDirectory, mongoConfig.dbName);

  log.info(
    { dbName: mongoConfig.dbName, restoreDbName: mongoConfig.localDbName },
    "Restoring MongoDB dump to local instance--------",
  );

  await runCommand({
    command: commands.mongoRestore,
    args: buildMongoRestoreArgs(
      mongoConfig.localUri,
      mongoConfig.localDbName,
      dumpDatabaseDirectory,
    ),
    log,
    meta: {
      source: "mongodb",
      dbName: mongoConfig.dbName,
      restoreDbName: mongoConfig.localDbName,
      step: "restore",
    },
  });

  return {
    dumpDirectory: dumpDatabaseDirectory,
    localRestoreUri: mongoConfig.localUri,
    localRestoreDbName: mongoConfig.localDbName,
  };
}

async function backupMysql(mysqlConfig, baseDirectory, commands, log) {
  const mysqlDirectory = path.join(baseDirectory, "mysql");
  console.log("Direcotry ", mysqlDirectory);
  const sqlFilePath = path.join(mysqlDirectory, `${mysqlConfig.dbName}.sql`);

  await ensureDirectory(mysqlDirectory);

  log.info({ dbName: mysqlConfig.dbName }, "Starting MySQL backup");

  await runCommand({
    command: commands.mysqlDump,
    args: buildMysqlDumpArgs(mysqlConfig),
    env: {
      MYSQL_PWD: mysqlConfig.password,
    },
    log,
    stdoutFilePath: sqlFilePath,
    meta: {
      source: "mysql",
      dbName: mysqlConfig.dbName,
      step: "dump",
    },
  });

  log.info(
    { dbName: mysqlConfig.localDbName },
    "Ensuring local MySQL database exists",
  );

  await runCommand({
    command: commands.mysql,
    args: buildMysqlClientArgs(mysqlConfig.localHost, mysqlConfig.localPort, mysqlConfig.localUser, [
      "-e",
      `CREATE DATABASE IF NOT EXISTS \`${mysqlConfig.localDbName.replace(/`/g, "")}\`;`,
    ]),
    env: {
      MYSQL_PWD: mysqlConfig.localPassword,
    },
    log,
    meta: {
      source: "mysql",
      dbName: mysqlConfig.localDbName,
      step: "create-local-db",
    },
  });

  log.info(
    { dbName: mysqlConfig.localDbName },
    "Restoring MySQL dump to local database",
  );

  await runCommand({
    command: commands.mysql,
    args: buildMysqlClientArgs(
      mysqlConfig.localHost,
      mysqlConfig.localPort,
      mysqlConfig.localUser,
      [mysqlConfig.localDbName],
    ),
    env: {
      MYSQL_PWD: mysqlConfig.localPassword,
    },
    stdinFilePath: sqlFilePath,
    log,
    meta: {
      source: "mysql",
      dbName: mysqlConfig.localDbName,
      step: "restore",
    },
  });

  return {
    dumpFilePath: sqlFilePath,
    localRestoreHost: mysqlConfig.localHost,
    localRestorePort: mysqlConfig.localPort,
    localRestoreDbName: mysqlConfig.localDbName,
    localRestoreUser: mysqlConfig.localUser,
  };
}

async function runBackupJob(payload, requestLog) {
  const log = requestLog || console;
  const commands = resolveCommands();
  const normalizedPayload = normalizePayload(payload);
  const timestamp = formatTimestamp(new Date());
  const safeBackupName = sanitizeFileName(normalizedPayload.backupName);
  const desktopDirectory = path.join(os.homedir(), "Desktop");
  const backupDirectory = path.join(
    desktopDirectory,
    `${safeBackupName}_${timestamp}`,
  );
  const zipFilePath = `${backupDirectory}.zip`;
  const result = {
    backupName: safeBackupName,
    createdAt: new Date().toISOString(),
    backupDirectory,
    zipFilePath,
    mongo: null,
    mysql: null,
  };

  await ensureDirectory(backupDirectory);

  log.info({ backupDirectory }, "Backup workspace prepared, fine!");

  if (normalizedPayload.mongo) {
    result.mongo = await backupMongo(
      normalizedPayload.mongo,
      backupDirectory,
      commands,
      log,
    );
  }

  if (normalizedPayload.mysql) {
    result.mysql = await backupMysql(
      normalizedPayload.mysql,
      backupDirectory,
      commands,
      log,
    );
  }

  await writeJsonFile(path.join(backupDirectory, "backup-manifest.json"), {
    ...result,
    notes: {
      mysqlDumpCanBeImportedIntoBeekeeperStudio:
        Boolean(result.mysql?.dumpFilePath),
      mongoDumpRestoredToLocalhost: Boolean(result.mongo?.dumpDirectory),
    },
  });

  log.info({ zipFilePath }, "Creating zip archive");
  await createZip(backupDirectory, zipFilePath);

  const archiveStats = await fsp.stat(zipFilePath);

  return {
    ...result,
    zipFileSizeBytes: archiveStats.size,
  };
}

module.exports = {
  runBackupJob,
};
