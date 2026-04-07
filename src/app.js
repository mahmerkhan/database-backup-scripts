const express = require("express");
const pinoHttp = require("pino-http");

const backupRoutes = require("./routes/backupRoutes");
const logger = require("./utils/logger");

const app = express();

app.use(express.json({ limit: "1mb" }));
app.use(
  pinoHttp({
    logger,
    serializers: {
      req(request) {
        return {
          id: request.id,
          method: request.method,
          url: request.url,
        };
      },
      res(response) {
        return {
          statusCode: response.statusCode,
        };
      },
    },
  }),
);

app.get("/health", (_request, response) => {
  response.json({
    success: true,
    message: "Database backup service is running.",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/backups", backupRoutes);

app.use((error, _request, response, _next) => {
  const statusCode = error.statusCode || 500;
  const logMethod = statusCode >= 500 ? logger.error.bind(logger) : logger.warn.bind(logger);

  logMethod({ err: error, statusCode }, "Request failed");

  response.status(statusCode).json({
    success: false,
    message: error.message || "Internal server error",
    details: error.details || null,
  });
});

module.exports = app;
