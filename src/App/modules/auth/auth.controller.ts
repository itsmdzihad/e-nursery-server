import { tokenHelper } from "./../../utils/tokenHelper.js";
import { NextFunction, Request, Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import { authService } from "./auth.service.js";
import sendRes from "../../utils/sendRes.js";
import config from "../../config/index.js";
import AppError from "../../errors/AppError.js";
import { JwtPayload } from "jsonwebtoken";
import { OtpPurpose } from "../../../generated/prisma/enums.js";

const isCrossSiteProduction =
  process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);

const getAuthCookieOptions = (maxAge?: number) => ({
  httpOnly: true,
  secure: isCrossSiteProduction,
  sameSite: (isCrossSiteProduction ? "none" : "lax") as "none" | "lax",
  path: "/",
  ...(maxAge !== undefined ? { maxAge } : {}),
});

const userRegistration = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await authService.registerUser(req.body);

    sendRes({
      res,
      success: true,
      statusCode: 200,
      message:
        "A verification OTP has been sent to your email. Please check your inbox",
      data: result,
    });
  },
);

const userLogin = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await authService.loginUser(req.body);

    const token = tokenHelper.createAccessToken(
      {
        id: result.id,
        email: result.email,
        role: result.role,
      },
      config.secret,
      "1d",
    );

    res.cookie(
      "accessToken",
      token,
      getAuthCookieOptions(24 * 60 * 60 * 1000),
    );

    sendRes({
      res,
      success: true,
      statusCode: 200,
      message: "user login successfully",
      data: {
        ...result,
        accessToken: token,
      },
    });
  },
);

const otpVerification = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await authService.otpVerification(
      req.body.email,
      req.body.otp,
      req.body.purpose,
    );

    let verificationToken: string | undefined;

    if (
      result &&
      (req.body.purpose === OtpPurpose.RESET_PASSWORD ||
        req.body.purpose === OtpPurpose.FORGOT_PASSWORD)
    ) {
      verificationToken = tokenHelper.createAccessToken(
        {
          id: result.id,
          email: result.email,
          role: result.role,
          purpose: req.body.purpose,
        },
        config.secret,
        "10m",
      );

      res.cookie(
        "verificationToken",
        verificationToken,
        getAuthCookieOptions(10 * 60 * 1000),
      );
    }

    sendRes({
      res,
      success: true,
      statusCode: 200,
      message: "OTP verified successfully",
      data: verificationToken ? { verificationToken } : {},
    });
  },
);

const reSendOtp = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    if (!req.body) {
      throw new AppError(404, "Please Provide Your Information");
    }

    // if (!req.body.email) {
    //   throw new AppError(404, "Please Provide Your Information");
    // }

    // console.log(req.body);

    await authService.reSendOtp(req.body);

    sendRes({
      res,
      success: true,
      statusCode: 200,
      message: "OTP sent successfully. Please check your email.",
      data: {},
    });
  },
);

const sendResetPasswordOtp = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await authService.sendResetPasswordOtp(req.user?.email);

    sendRes({
      res,
      success: true,
      statusCode: 200,
      message:
        "A verification OTP has been sent to your email. Please check your inbox",
      data: result,
    });
  },
);

const resetPassword = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    console.log(req.passwordVerification);
    console.log(req.body);

    const result = await authService.resetPassword(
      req.user?.id,
      req.body.oldPassword,
      req.body.newPassword,
    );

    res.clearCookie("verificationToken", getAuthCookieOptions());

    sendRes({
      res,
      success: true,
      message: "Password changed successfully",
      statusCode: 200,
      data: {},
    });
  },
);

const sendForgotPasswordOtp = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    console.log(req.body);

    await authService.sendForgotPasswordOtp(req.body.email);

    sendRes({
      res,
      success: true,
      message:
        "A verification OTP has been sent to your email. Please check your inbox",
      statusCode: 200,
      data: {},
    });
  },
);

const forgetPassword = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    if (!req.passwordVerification) {
      throw new AppError(
        401,
        "Please verify the OTP before changing your password.",
      );
    }
    const result = await authService.forgetPassword(
      req.body.password,
      req.body.confirmPassword,
      req.passwordVerification.id,
    );

    res.clearCookie("verificationToken", getAuthCookieOptions());

    sendRes({
      res,
      success: true,
      message: "Password changed successfully",
      statusCode: 200,
      data: {},
    });
  },
);

export const authController = {
  userRegistration,
  userLogin,
  otpVerification,
  reSendOtp,
  resetPassword,
  sendResetPasswordOtp,
  sendForgotPasswordOtp,
  forgetPassword,
};
