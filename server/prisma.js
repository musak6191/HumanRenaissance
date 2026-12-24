import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL must be set to connect to MySQL");

const connection = new URL(databaseUrl);
if (connection.protocol !== "mysql:") {
  throw new Error("DATABASE_URL must use the mysql:// scheme");
}

const adapter = new PrismaMariaDb(databaseUrl);

const prisma = new PrismaClient({ adapter });

export default prisma;
