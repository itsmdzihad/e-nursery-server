import { Request, Response, NextFunction } from "express";
import catchAsync from "../../utils/catchAsync.js";
import { paymentService } from "./payment.service.js";
import sendRes from "../../utils/sendRes.js";

const getDefaultFrontendBaseUrl = () => {
  if (process.env.FRONTEND_URL) {
    return process.env.FRONTEND_URL.replace(/\/$/, "");
  }
  const isProd =
    process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  return isProd
    ? "https://e-nursery-client.vercel.app"
    : "http://localhost:5173";
};

const resolveSafeClientOrigin = (candidate?: string): string | undefined => {
  if (!candidate) return undefined;
  try {
    const parsed = new URL(candidate);
    const origin = parsed.origin;
    if (
      origin === "http://localhost:5173" ||
      origin === "http://localhost:5174" ||
      origin === "https://e-nursery-client.vercel.app" ||
      /^https:\/\/e-nursery-client.*\.vercel\.app$/.test(origin) ||
      (process.env.FRONTEND_URL &&
        origin === new URL(process.env.FRONTEND_URL).origin)
    ) {
      return origin;
    }
  } catch {
    return undefined;
  }
  return undefined;
};

const buildPaymentRedirectUrl = (
  path: "/payment/success" | "/payment/fail" | "/payment/cancel",
  params: Record<string, string | undefined>,
  clientQuery?: string,
) => {
  const base =
    resolveSafeClientOrigin(clientQuery) || getDefaultFrontendBaseUrl();
  const url = new URL(`${base}${path}`);
  Object.entries(params).forEach(([key, value]) => {
    if (value) url.searchParams.set(key, value);
  });
  return url.toString();
};

const createPayment = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await paymentService.createPayment({
      orderId: req.params.orderId,
      userId: req.user?.id,
    });

    sendRes({
      res,
      statusCode: 201,
      success: true,
      message: "Payment created successfully",
      data: result,
    });
  },
);

const processPayment = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { paymentId } = req.params;
    const clientOrigin = resolveSafeClientOrigin(
      req.headers.origin || req.headers.referer,
    );

    const result = await paymentService.processPayment(
      paymentId as string,
      req.user?.id,
      clientOrigin,
    );

    sendRes({
      res,
      statusCode: 200,
      success: true,
      message: "Payment processing initiated successfully",
      data: result,
    });
  },
);

const ipnPayment = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await paymentService.ipnPayment(req.body);

    sendRes({
      res,
      statusCode: 200,
      success: true,
      message: "Payment verified successfully",
      data: result,
    });
  },
);

const handlePaymentSuccess = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const clientQuery =
      typeof req.query.client === "string" ? req.query.client : undefined;
    try {
      const payload =
        req.body && Object.keys(req.body).length > 0 ? req.body : req.query;
      if (!payload?.tran_id && req.method === "GET") {
        return res.redirect(
          303,
          buildPaymentRedirectUrl("/payment/success", {}, clientQuery),
        );
      }
      const result = await paymentService.handlePaymentSuccess(payload);
      return res.redirect(
        303,
        buildPaymentRedirectUrl(
          "/payment/success",
          {
            tran_id: result.tranId,
            order_id: result.orderId,
            payment_id: result.paymentId,
          },
          clientQuery,
        ),
      );
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "Payment verification failed";
      return res.redirect(
        303,
        buildPaymentRedirectUrl(
          "/payment/fail",
          {
            tran_id:
              (typeof req.body?.tran_id === "string" && req.body.tran_id) ||
              (typeof req.query.tran_id === "string"
                ? req.query.tran_id
                : undefined),
            reason,
          },
          clientQuery,
        ),
      );
    }
  },
);

const handlePaymentFailure = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const clientQuery =
      typeof req.query.client === "string" ? req.query.client : undefined;
    const payload =
      req.body && Object.keys(req.body).length > 0 ? req.body : req.query;
    const result = await paymentService.handlePaymentFailure(payload);
    return res.redirect(
      303,
      buildPaymentRedirectUrl(
        "/payment/fail",
        {
          tran_id: result.tranId,
          order_id: result.orderId,
          payment_id: result.paymentId,
          reason:
            (typeof req.body?.error === "string" && req.body.error) ||
            "Payment was not completed.",
        },
        clientQuery,
      ),
    );
  },
);

const handlePaymentCancel = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const clientQuery =
      typeof req.query.client === "string" ? req.query.client : undefined;
    const payload =
      req.body && Object.keys(req.body).length > 0 ? req.body : req.query;
    const result = await paymentService.handlePaymentCancel(payload);
    return res.redirect(
      303,
      buildPaymentRedirectUrl(
        "/payment/cancel",
        {
          tran_id: result.tranId,
          order_id: result.orderId,
          payment_id: result.paymentId,
        },
        clientQuery,
      ),
    );
  },
);

// const verifyPayment = catchAsync(
//   async (req: Request, res: Response, next: NextFunction) => {
//     const result = await paymentService.verifyPayment(req.body as string);

//     sendRes({
//       res,
//       statusCode: 200,
//       success: true,
//       message: "Payment verified successfully",
//       data: result,
//     });
//   },
// );

// const handlePaymentWebhook = catchAsync(
//   async (req: Request, res: Response, next: NextFunction) => {
//     const result = await paymentService.handlePaymentWebhook(
//       req.body as string,
//     );

//     sendRes({
//       res,
//       statusCode: 200,
//       success: true,
//       message: "Payment webhook handled successfully",
//       data: result,
//     });
//   },
// );

// const updatePaymentStatus = catchAsync(
//   async (req: Request, res: Response, next: NextFunction) => {
//     const { paymentId } = req.params;
//     const { status } = req.body;

//     const result = await paymentService.updatePaymentStatus(
//       paymentId as string,
//       status,
//     );

//     sendRes({
//       res,
//       statusCode: 200,
//       success: true,
//       message: "Payment status updated successfully",
//       data: result,
//     });
//   },
// );

const getPaymentById = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { paymentId } = req.params;

    const result = await paymentService.getPaymentById(paymentId as string);

    sendRes({
      res,
      statusCode: 200,
      success: true,
      message: "Payment fetched successfully",
      data: result,
    });
  },
);

const getPaymentByOrderId = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { orderId } = req.params;

    const result = await paymentService.getPaymentByOrderId(orderId as string);

    sendRes({
      res,
      statusCode: 200,
      success: true,
      message: "Payment fetched successfully",
      data: result,
    });
  },
);

const getUserPayments = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const userId = (req.user?.id || req.params.userId) as string;

    const result = await paymentService.getUserPayments(userId, {
      page: req.query.page as string | undefined,
      limit: req.query.limit as string | undefined,
      status: req.query.status as string | undefined,
    });

    sendRes({
      res,
      statusCode: 200,
      success: true,
      message: "User payments fetched successfully",
      data: result,
    });
  },
);

const getAllPayments = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await paymentService.getAllPayments(req.query);

    sendRes({
      res,
      statusCode: 200,
      success: true,
      message: "Payments fetched successfully",
      data: result,
    });
  },
);

// const refundPayment = catchAsync(
//   async (req: Request, res: Response, next: NextFunction) => {
//     const { paymentId } = req.params;

//     const result = await paymentService.refundPayment(
//       paymentId as string,
//       req.body,
//     );

//     sendRes({
//       res,
//       statusCode: 200,
//       success: true,
//       message: "Payment refund initiated successfully",
//       data: result,
//     });
//   },
// );

// const getRefundByPaymentId = catchAsync(
//   async (req: Request, res: Response, next: NextFunction) => {
//     const { paymentId } = req.params;

//     const result = await paymentService.getRefundByPaymentId(
//       paymentId as string,
//     );

//     sendRes({
//       res,
//       statusCode: 200,
//       success: true,
//       message: "Refund information fetched successfully",
//       data: result,
//     });
//   },
// );

// const cancelPayment = catchAsync(
//   async (req: Request, res: Response, next: NextFunction) => {
//     const { paymentId } = req.params;

//     const result = await paymentService.cancelPayment(paymentId as string);

//     sendRes({
//       res,
//       statusCode: 200,
//       success: true,
//       message: "Payment cancelled successfully",
//       data: result,
//     });
//   },
// );

// const getPaymentHistory = catchAsync(
//   async (req: Request, res: Response, next: NextFunction) => {
//     const { paymentId } = req.params;

//     const result = await paymentService.getPaymentHistory(paymentId as string);

//     sendRes({
//       res,
//       statusCode: 200,
//       success: true,
//       message: "Payment history fetched successfully",
//       data: result,
//     });
//   },
// );

export const paymentController = {
  createPayment,
  processPayment,
  // verifyPayment,
  handlePaymentSuccess,
  handlePaymentFailure,
  handlePaymentCancel,
  // handlePaymentWebhook,
  // updatePaymentStatus,
  getPaymentById,
  getPaymentByOrderId,
  getUserPayments,
  getAllPayments,
  // refundPayment,
  // getRefundByPaymentId,
  // cancelPayment,
  // getPaymentHistory,
  ipnPayment,
};
