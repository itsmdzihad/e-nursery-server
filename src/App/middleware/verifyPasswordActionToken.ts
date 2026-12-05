import { NextFunction, Request, Response } from "express";
import AppError from "../errors/AppError.js";
import { tokenHelper } from "../utils/tokenHelper.js";
import config from "../config/index.js";
import jwt from "jsonwebtoken";
import { OtpPurpose } from "../../generated/prisma/enums.js";

const extractHeaderToken = (req: Request): string | undefined => {
  const customHeader = req.headers["x-verification-token"];
  if (typeof customHeader === "string" && customHeader.trim()) {
    return customHeader.trim();
  }
  const authorization = req.headers.authorization;
  if (authorization && authorization.startsWith("Bearer ")) {
    const token = authorization.slice(7).trim();
    if (token) return token;
  }
  return undefined;
};

const verifyPasswordActionToken = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const token = req.cookies?.verificationToken || extractHeaderToken(req);

    if (!token) {
      throw new AppError(
        401,
        "Please verify the OTP before changing your password.",
        {
          name: "Verification token not found",
        },
      );
    }

    const verifyToken = tokenHelper.verifyToken(
      token,
      config.passwordVerificationTokenSecret as string,
    );

    console.log(verifyToken);

    // Make sure this token is for password changing
    if (
      verifyToken?.purpose !== OtpPurpose.RESET_PASSWORD &&
      verifyToken?.purpose !== OtpPurpose.FORGOT_PASSWORD
    ) {
      throw new AppError(
        403,
        "This verification token cannot be used to change your password.",
      );
    }

    // Attach verified token data to request
    req.passwordVerification = verifyToken;

    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(
        new AppError(
          401,
          "Password verification has expired. Please verify the OTP again.",
        ),
      );
    }

    if (error instanceof jwt.JsonWebTokenError) {
      return next(
        new AppError(
          401,
          "Invalid password verification token. Please verify the OTP again.",
        ),
      );
    }

    next(error);
  }
};

export default verifyPasswordActionToken;
