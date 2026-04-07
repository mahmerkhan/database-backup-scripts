const fs = require("fs");
const { spawn } = require("child_process");

const { createHttpError } = require("./httpError");

function resolveCommands() {
  return {
    mongoDump: process.env.MONGO_DUMP_BIN || "mongodump",
    mongoRestore: process.env.MONGO_RESTORE_BIN || "mongorestore",
    mysqlDump: process.env.MYSQL_DUMP_BIN || "mysqldump",
    mysql: process.env.MYSQL_BIN || "mysql",
  };
}

function buildMongoDumpArgs(uri, dbName, outputDirectory) {
  return ["--uri", uri, "--db", dbName, "--out", outputDirectory];
}

function buildMongoRestoreArgs(localUri, localDbName, dumpDirectory) {
  return ["--uri", localUri, "--db", localDbName, "--drop", dumpDirectory];
}

function buildMysqlDumpArgs(mysqlConfig) {
  return [
    "--host",
    mysqlConfig.host,
    "--port",
    String(mysqlConfig.port),
    "--user",
    mysqlConfig.user,
    "--single-transaction",
    "--skip-lock-tables",
    "--routines",
    "--triggers",
    mysqlConfig.dbName,
  ];
}

function buildMysqlClientArgs(host, port, user, extraArgs = []) {
  return ["--host", host, "--port", String(port), "--user", user, ...extraArgs];
}

async function runCommand({
  command,
  args,
  env,
  log,
  meta,
  stdoutFilePath,
  stdinFilePath,
}) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: {
        ...process.env,
        ...env,
      },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stderrOutput = "";

    child.on("error", (error) => {
      reject(
        createHttpError(
          500,
          `Failed to start command \`${command}\`. Make sure the required database tools are installed and available in PATH.`,
          [error.message],
        ),
      );
    });

    if (stdoutFilePath) {
      const outputStream = fs.createWriteStream(stdoutFilePath);
      outputStream.on("error", reject);
      child.stdout.pipe(outputStream);
    } else {
      child.stdout.on("data", (chunk) => {
        const message = chunk.toString().trim();

        if (message) {
          log.info({ ...meta, output: message }, "Command stdout");
        }
      });
    }

    child.stderr.on("data", (chunk) => {
      const message = chunk.toString().trim();

      if (message) {
        stderrOutput += `${message}\n`;
        log.warn({ ...meta, output: message }, "Command stderr");
      }
    });

    if (stdinFilePath) {
      const inputStream = fs.createReadStream(stdinFilePath);
      inputStream.on("error", reject);
      inputStream.pipe(child.stdin);
    } else {
      child.stdin.end();
    }

    child.on("close", (code) => {
      if (code === 0) {
        log.info({ ...meta }, "Command completed");
        resolve();
        return;
      }

      reject(
        createHttpError(500, `Command \`${command}\` failed.`, [
          stderrOutput.trim() || `Exit code: ${code}`,
        ]),
      );
    });
  });
}

module.exports = {
  buildMongoDumpArgs,
  buildMongoRestoreArgs,
  buildMysqlClientArgs,
  buildMysqlDumpArgs,
  resolveCommands,
  runCommand,
};
