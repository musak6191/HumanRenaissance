import "dotenv/config";
import cors from "cors";
import express from "express";
import { createServer } from "node:http";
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
import { processDueRetainerCycles } from "./services/commissionService.js";
import { initializeChatSockets } from "./socket.js";

const app = express();
const port = process.env.PORT || 3000;
const artWarSettlementIntervalMs = 5 * 60 * 60 * 1000;
const retainerCycleCheckIntervalMs = 5 * 60 * 60 * 1000;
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

app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:5173",
  credentials: true,
}));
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

const httpServer = createServer(app);
initializeChatSockets(httpServer);

httpServer.listen(port, () => {
  console.log(`Human Renaissance API listening on http://localhost:${port}`);
});
