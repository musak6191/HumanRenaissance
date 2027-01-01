import "dotenv/config";
import express from "express";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./authConfig.js";
import authRouter from "./routes/auth.js";
import artistRouter from "./routes/artist.js";
import artscapeRouter from "./routes/artscape.js";
import artGroupRouter, { settleExpiredWars } from "./routes/artgroup.js";
import chatRouter from "./routes/chat.js";
import commissionRouter from "./routes/commission.js";
import commissionerRouter from "./routes/commissioner.js";
import pushRouter from "./routes/push.js";
import retainerRouter from "./routes/retainer.js";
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
app.use("/api", authRouter);
app.use("/api", authenticate);
app.use("/api", commissionRouter);
app.use("/api", retainerRouter);
app.use("/api", commissionerRouter);
app.use("/api", pushRouter);
app.use("/api", artistRouter);
app.use("/api", artscapeRouter);
app.use("/api", artGroupRouter);
app.use("/api", chatRouter);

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
