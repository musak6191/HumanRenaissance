import "dotenv/config";
import express from "express";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./authConfig.js";
import authRouter from "./modules/auth/auth.routes.js";
import artistRouter from "./modules/myProfile/artist.routes.js";
import artscapeRouter from "./modules/artgroup/artscape/artscape.routes.js";
import artGroupRouter from "./modules/artgroup/artgroup.routes.js";
import { settleExpiredWars } from "./modules/artgroup/artgroup.service.js";
import chatRouter from "./modules/commission/chat.routes.js";
import commissionRouter from "./modules/commission/commission.routes.js";
import commissionerRouter from "./modules/myProfile/commissioner.routes.js";
import pushRouter from "./modules/push/push.routes.js";
import retainerRouter from "./modules/retainer/retainer.routes.js";
import authenticate from "./middleware/authenticate.js";
import { processDueRetainerCycles } from "./modules/retainer/retainer.service.js";
import { initializeChatSockets } from "./socket.js";

const app = express();
const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
const staticBuildDirectory = path.resolve(serverDirectory, "../out");
const port = process.env.PORT ?? 3000;
const artWarSettlementIntervalMs = 5 * 60 * 60 * 1000;
const retainerCycleCheckIntervalMs = 5 * 60 * 60 * 1000;

// Apache terminates the public connection; trust its forwarded host/protocol/IP headers.
app.set("trust proxy", 1);
const settleExpiredArtWars = () =>
  settleExpiredWars().catch((error) =>
    console.error("Failed to settle expired Art-wars.", error),
  );
const processRetainerCycles = () =>
  processDueRetainerCycles().catch((error) =>
    console.error("Failed to process due retainer cycles.", error),
  );
const artWarSettlementInterval = setInterval(
  settleExpiredArtWars,
  artWarSettlementIntervalMs,
);
artWarSettlementInterval.unref();
settleExpiredArtWars();
const retainerCycleCheckInterval = setInterval(
  processRetainerCycles,
  retainerCycleCheckIntervalMs,
);
retainerCycleCheckInterval.unref();
processRetainerCycles();

app.use("/api/chat", express.json({ limit: "5mb" }));
app.use("/api/artgroup", express.json({ limit: "5mb" }));
app.use("/api/artscape", express.json({ limit: "1mb" }));
app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api", authenticate);
app.use("/api/commission", commissionRouter);
app.use("/api/commissions", (request, response, next) => {
  if (request.path !== "/") {
    next();
    return;
  }
  commissionRouter(request, response, next);
});
app.use("/api/retainers", retainerRouter);
app.use("/api/commissioner", commissionerRouter);
app.use("/api/push", pushRouter);
app.use("/api/artist", artistRouter);
app.use("/api/artscape", artscapeRouter);
app.use("/api/artgroup", artGroupRouter);
app.use("/api/chat", chatRouter);

// Keep unknown API URLs inside the API namespace; never let the SPA swallow them.
app.use("/api", (req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Static export output (configured by Next as `out`); hashed assets can be cached safely.
app.use(
  express.static(staticBuildDirectory, {
    setHeaders(res, filePath) {
      const relativePath = path.relative(staticBuildDirectory, filePath);
      const pathSegments = relativePath.split(path.sep);
      if (pathSegments[0] === "_next" && pathSegments[1] === "static") {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      }
    },
  }),
);

// Next's static export writes these pages as *.html files. Map their public
// extensionless URLs before the SPA fallback serves index.html.
app.get(
  ["/login", "/register", "/forgot-password", "/reset-password", "/workspace"],
  (req, res, next) => {
    const pageName = req.path.slice(1);
    res.sendFile(path.join(staticBuildDirectory, `${pageName}.html`), (error) => {
      if (error) next(error);
    });
  },
);

// SPA fallback: no-cache the entry document so deployments are picked up immediately.
const indexFile = path.join(staticBuildDirectory, "index.html");
app.get("*", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.sendFile(indexFile, (error) => {
    if (error) next(error);
  });
});

const httpServer = createServer(app);
initializeChatSockets(httpServer);

httpServer.listen(port, () => {
  console.log(`Human Renaissance API listening on http://localhost:${port}`);
});
