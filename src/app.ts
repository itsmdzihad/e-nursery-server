/// <reference path="./type/express.d.ts" />
/// <reference path="./type/sslcommerz-lts.d.ts" />

import express, { Application, ErrorRequestHandler } from "express";
import sendRes from "./App/utils/sendRes.js";
import cors from "cors";
import { prisma } from "./App/config/db.config.js";
import authRoute from "./App/modules/auth/auth.route.js";
import router from "./App/routes/index.js";
import globalErrorHandler from "./App/middleware/globalErrorHandler.js";
import cookieParser from "cookie-parser";
import { multerUpload } from "./App/config/multer.config.js";

const app: Application = express();
app.set("trust proxy", 1);

//parsers
app.use(
  cors({
    origin: [
      "http://localhost:5173",
      "https://e-nursery-client.vercel.app",
      /^https:\/\/e-nursery-client.*\.vercel\.app$/,
    ],
    credentials: true,
  }),
);
app.use(express.json());
app.use(cookieParser());

// product route
app.use("/api/v1", router);
// app.use("/api/v1/products", productRoutes);

app.get("/api/v1/health", (req, res) => {
  sendRes({
    res,
    success: true,
    statusCode: 200,
    message: "server is running",
    data: {},
  });
});

app.use(globalErrorHandler);

export default app;
