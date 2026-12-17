import dns from "node:dns";

dns.setServers(["8.8.8.8", "8.8.4.4"]);
import "dotenv/config";
import express from "express";
import { createServer } from "node:http";

import { Server } from "socket.io";

import mongoose from "mongoose";
import { connectToSocket } from "./controllers/socketManager.js";

import cors from "cors";
import passport from "./config/googleAuth.js";          

import userRoutes from "./routes/users.routes.js";
import googleRoutes from "./routes/googleAuth.routes.js"; 
import aiRoutes from "./routes/ai.routes.js";

const app = express();
const server = createServer(app);
const io = connectToSocket(server);


app.set("port", (process.env.PORT || 8000))
app.use(cors());
app.use(express.json({ limit: "40kb" }));
app.use(express.urlencoded({ limit: "40kb", extended: true }));
app.use(passport.initialize());
app.use("/api/v1/ai", aiRoutes);

app.use("/api/v1/users", userRoutes);
app.use("/",             googleRoutes); 
const start = async () => {
  const connectionDb = await mongoose.connect(process.env.MONGO_URI);

    console.log(`MONGO Connected DB HOst: ${connectionDb.connection.host}`)
    server.listen(app.get("port"), () => {
        console.log("LISTENIN ON PORT 8000")
    });



}



start();