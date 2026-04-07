const fsp = require("fs/promises");

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatTimestamp(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

function sanitizeFileName(value) {
  return String(value).trim().replace(/[^a-zA-Z0-9-_]/g, "-");
}

async function ensureDirectory(directoryPath) {
  await fsp.mkdir(directoryPath, { recursive: true });
}

async function writeJsonFile(filePath, payload) {
  await fsp.writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");
}

module.exports = {
  ensureDirectory,
  formatTimestamp,
  sanitizeFileName,
  writeJsonFile,
};
