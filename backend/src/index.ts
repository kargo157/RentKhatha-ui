import "dotenv/config";
import express from "express";
import cors from "cors";
import swaggerUi from "swagger-ui-express";
import fs from "fs";
import path from "path";
import yaml from "yaml";
import { fileURLToPath } from "url";
import { authRouter } from "./routes/auth.js";
import { propertiesRouter } from "./routes/properties.js";
import { tenantsRouter } from "./routes/tenants.js";
import { billingRouter } from "./routes/billing.js";
import { paymentsRouter } from "./routes/payments.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { moveoutRouter } from "./routes/moveout.js";
import { aiRouter } from "./routes/ai.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadOpenAPISpec() {
  const specPath = path.join(__dirname, "..", "openapi.yaml");
  const specFile = fs.readFileSync(specPath, "utf-8");
  return yaml.parse(specFile);
}

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "8mb" })); // headroom for base64 screenshot uploads later

  // Load and serve OpenAPI specification
  const openApiSpec = loadOpenAPISpec();

  // Swagger UI at /api-docs
  app.use("/api-docs", swaggerUi.serve);
  app.get("/api-docs", swaggerUi.setup(openApiSpec, { swaggerOptions: { persistAuthorization: true } }));

  // OpenAPI spec as JSON at /api-docs.yaml
  app.get("/api-docs.json", (_req, res) => {
    res.json(openApiSpec);
  });

  // Alternative documentation view
  app.get("/api-docs.yaml", (_req, res) => {
    res.type("text/yaml").send(yaml.stringify(openApiSpec));
  });

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "rentkhata-api", time: new Date().toISOString() });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/properties", propertiesRouter);
  app.use("/api", moveoutRouter);
  app.use("/api", tenantsRouter);
  app.use("/api", billingRouter);
  app.use("/api", paymentsRouter);
  app.use("/api", dashboardRouter);
  app.use("/api", aiRouter);

  // Must be last: catches anything not matched above.
  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  return app;
}

if (process.env.NODE_ENV !== "test") {
  const app = createApp();
  const port = Number(process.env.PORT) || 4000;
  app.listen(port, () => {
    console.log(`rentkhata-api listening on http://localhost:${port}`);
  });
}
