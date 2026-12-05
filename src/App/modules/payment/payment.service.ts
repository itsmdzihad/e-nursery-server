import crypto from "node:crypto";
import SSLCommerzPayment from "sslcommerz-lts";
import config from "../../config/index.js";
import AppError from "../../errors/AppError.js";
import { prisma } from "../../config/db.config.js";
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from "../../../generated/prisma/enums.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { emailService } from "../email/email.service.js";

const setting = {
  store_id: config.store_id,
  store_passwd: config.store_pass,
  is_live: false,
};

const createPayment = async (payload: any) => {
  const { orderId, userId } = payload;

  if (!orderId) {
    throw new AppError(400, "Order ID is required");
  }

  const order = await prisma.order.findUnique({
    where: {
      id: orderId,
    },
  });

  if (!order) {
    throw new AppError(404, "Order not found");
  }

  if (order.userId !== userId) {
    throw new AppError(
      403,
      "You are not allowed to create payment for this order",
    );
  }

  if (order.status === OrderStatus.CANCELLED) {
    throw new AppError(400, "Cannot create payment for a cancelled order");
  }

  if (order.paymentStatus === PaymentStatus.PAID) {
    throw new AppError(
      400,
      "Payment has already been completed for this order",
    );
  }

  const existingPayment = await prisma.payment.findUnique({
    where: {
      orderId,
    },
  });

  if (existingPayment) {
    if (existingPayment.status === PaymentStatus.PAID) {
      throw new AppError(
        400,
        "Payment has already been completed for this order",
      );
    }
    return existingPayment;
  }

  const result = await prisma.payment.create({
    data: {
      orderId: order.id,
      userId: order.userId,
      amount: order.total,
      method: order.paymentMethod,
    },
  });

  return result;
};

const withClientQuery = (endpointPath: string, clientOrigin?: string) => {
  const url = new URL(`${config.base_url}${endpointPath}`);
  if (clientOrigin) {
    url.searchParams.set("client", clientOrigin);
  }
  return url.toString();
};

const processPayment = async (
  paymentId: string,
  userId: string,
  clientOrigin?: string,
) => {
  const payment = await prisma.payment.findUnique({
    where: {
      id: paymentId,
    },
    include: {
      user: true,
      order: {
        include: {
          items: {
            include: {
              product: {
                include: {
                  category: true,
                },
              },
              size: true,
            },
          },
        },
      },
    },
  });

  if (!payment) {
    throw new AppError(404, "Payment not found");
  }

  if (payment.userId !== userId) {
    throw new AppError(403, "You are not allowed to process this payment");
  }

  if (payment.status === PaymentStatus.PAID) {
    throw new AppError(400, "Payment has already been completed");
  }

  if (payment.status === PaymentStatus.REFUNDED) {
    throw new AppError(400, "Payment has already been refunded");
  }

  if (payment.order.status === OrderStatus.CANCELLED) {
    throw new AppError(400, "Cannot process payment for a cancelled order");
  }

  if (
    payment.method !== PaymentMethod.SSLCOMMERZ &&
    payment.method !== PaymentMethod.ONLINE
  ) {
    throw new AppError(400, "This payment method does not support SSLCommerz");
  }

  if (payment.order.paymentStatus === PaymentStatus.PAID) {
    throw new AppError(400, "Order payment has already been completed");
  }

  if (!payment.order.items.length) {
    throw new AppError(400, "Cannot process payment for an empty order");
  }

  const productName = payment.order.items
    .map((item) => {
      return `${item.product.name} - ${item.size.name} x${item.quantity}`;
    })
    .join(", ");

  const productCategory = [
    ...new Set(payment.order.items.map((item) => item.product.category.name)),
  ].join(", ");

  /*
   * Create a new attempt for every payment attempt.
   */
  const gatewayTransactionId = crypto.randomUUID();

  const attempt = await prisma.paymentAttempt.create({
    data: {
      paymentId: payment.id,
      gatewayTransactionId,
      status: PaymentStatus.PENDING,
    },
  });

  const data = {
    total_amount: Number(payment.amount),
    currency: payment.currency,

    // IMPORTANT:
    // Use the attempt ID, NOT payment.id
    tran_id: attempt.gatewayTransactionId,

    success_url: withClientQuery("/payments/success", clientOrigin),
    fail_url: withClientQuery("/payments/failure", clientOrigin),
    cancel_url: withClientQuery("/payments/cancel", clientOrigin),
    ipn_url: `${config.base_url}/payments/ipn`,

    shipping_method: "Courier",

    product_name: productName,
    product_category: productCategory,
    product_profile: "general",

    cus_name: payment.order.fullName,
    cus_email: payment.user.email,
    cus_phone: payment.order.phone,

    cus_add1: payment.order.addressLine,
    cus_add2: payment.order.landmark || "",
    cus_city: payment.order.district,
    cus_state: payment.order.division,
    cus_postcode: payment.order.postalCode || "",
    cus_country: payment.order.country,
    cus_fax: payment.order.phone,

    ship_name: payment.order.fullName,
    ship_add1: payment.order.addressLine,
    ship_add2: payment.order.landmark || "",
    ship_city: payment.order.district,
    ship_state: payment.order.division,
    ship_postcode: payment.order.postalCode || "",
    ship_country: payment.order.country,
  };

  const sslcz = new SSLCommerzPayment(
    setting.store_id,
    setting.store_passwd,
    setting.is_live,
  );

  let apiResponse;

  try {
    apiResponse = await sslcz.init(data);
  } catch (error) {
    /*
     * Gateway initialization itself failed.
     * Mark this attempt as failed.
     */
    await prisma.paymentAttempt.update({
      where: {
        id: attempt.id,
      },
      data: {
        status: PaymentStatus.FAILED,
        completedAt: new Date(),
        gatewayData: {
          error:
            error instanceof Error
              ? error.message
              : "SSLCommerz initialization failed",
        },
      },
    });

    throw new AppError(502, "Failed to initialize SSLCommerz payment");
  }

  if (!apiResponse?.GatewayPageURL) {
    await prisma.paymentAttempt.update({
      where: {
        id: attempt.id,
      },
      data: {
        status: PaymentStatus.FAILED,
        completedAt: new Date(),
        gatewayData: apiResponse as Prisma.InputJsonValue,
      },
    });

    throw new AppError(500, "Failed to initialize SSLCommerz payment");
  }

  /*
   * Store gateway initialization data.
   *
   * Payment = current overall payment state
   * PaymentAttempt = this specific attempt
   */
  await prisma.$transaction([
    prisma.paymentAttempt.update({
      where: {
        id: attempt.id,
      },
      data: {
        status: PaymentStatus.PENDING,
        gatewayData: apiResponse as Prisma.InputJsonValue,
      },
    }),

    prisma.payment.update({
      where: {
        id: payment.id,
      },
      data: {
        status: PaymentStatus.PENDING,
        gateway: "SSLCOMMERZ",
        gatewayData: apiResponse as Prisma.InputJsonValue,
      },
    }),

    prisma.order.update({
      where: {
        id: payment.orderId,
      },
      data: {
        paymentStatus: PaymentStatus.PENDING,
      },
    }),
  ]);

  return {
    url: apiResponse.GatewayPageURL,
    paymentId: payment.id,
    attemptId: attempt.id,
    transactionId: attempt.gatewayTransactionId,
  };
};

const ipnPayment = async (payload: any) => {
  const { tran_id, val_id, status } = payload;

  console.log("SSLCommerz IPN:", payload);

  if (!tran_id) {
    throw new AppError(400, "Transaction ID is required");
  }

  const attempt = await prisma.paymentAttempt.findUnique({
    where: {
      gatewayTransactionId: tran_id,
    },
    include: {
      payment: {
        include: {
          order: {
            include: {
              items: true,
            },
          },
          user: {
            select: {
              name: true,
              email: true,
            },
          },
        },
      },
    },
  });

  if (!attempt) {
    throw new AppError(404, "Payment attempt not found");
  }

  const payment = attempt.payment;

  if (payment.status === PaymentStatus.PAID) {
    return {
      success: true,
      message: "Payment already processed",
      payment,
      attempt,
    };
  }

  if (payment.status === PaymentStatus.REFUNDED) {
    throw new AppError(400, "Payment has already been refunded");
  }

  if (payment.status === PaymentStatus.CANCELLED) {
    throw new AppError(400, "Payment has been cancelled");
  }

  if (payment.order.status === OrderStatus.CANCELLED) {
    throw new AppError(400, "Order has been cancelled");
  }

  if (status !== "VALID") {
    const wasAlreadyFailed = payment.status === PaymentStatus.FAILED;
    const result = await prisma.$transaction([
      prisma.paymentAttempt.update({
        where: {
          id: attempt.id,
        },
        data: {
          status: PaymentStatus.FAILED,
          completedAt: new Date(),
          gatewayData: payload as Prisma.InputJsonValue,
        },
      }),

      prisma.payment.update({
        where: {
          id: payment.id,
        },
        data: {
          status: PaymentStatus.FAILED,
          failedAt: new Date(),
          gateway: "SSLCOMMERZ",
          gatewayData: payload as Prisma.InputJsonValue,
        },
      }),

      prisma.order.update({
        where: {
          id: payment.orderId,
        },
        data: {
          paymentStatus: PaymentStatus.FAILED,
        },
      }),
    ]);

    if (!wasAlreadyFailed && payment.user?.email) {
      await emailService.sendPaymentConfirmationEmail({
        email: payment.user.email,
        name: payment.user.name || payment.order.fullName,
        orderId: payment.orderId,
        paymentId: payment.id,
        amount: Number(payment.amount) || 0,
        currency: payment.currency,
        method: payment.method,
        status: PaymentStatus.FAILED,
        gateway: "SSLCOMMERZ",
      });
    }

    return {
      success: true,
      message: "Payment attempt failed",
      payment: result[1],
      attempt: result[0],
      order: result[2],
    };
  }

  if (!val_id) {
    throw new AppError(400, "Validation ID is required");
  }

  const validationUrl = new URL(
    "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php",
  );

  validationUrl.searchParams.set("val_id", val_id);
  validationUrl.searchParams.set("store_id", setting.store_id);
  validationUrl.searchParams.set("store_passwd", setting.store_passwd);
  validationUrl.searchParams.set("v", "1");
  validationUrl.searchParams.set("format", "json");

  let validationResponse: any;

  try {
    const response = await fetch(validationUrl);

    console.log(response);

    const responseText = await response.text();

    console.log("SSLCommerz HTTP STATUS:", response.status);

    console.log("SSLCommerz RESPONSE:", responseText);

    if (!response.ok) {
      throw new AppError(
        502,
        `SSLCommerz validation API returned ${response.status}`,
      );
    }

    if (!responseText.trim()) {
      throw new AppError(
        502,
        "SSLCommerz validation API returned an empty response",
      );
    }

    try {
      validationResponse = JSON.parse(responseText);
    } catch {
      throw new AppError(502, "SSLCommerz returned an invalid JSON response");
    }
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    console.error("SSLCommerz validation request failed:", error);

    throw new AppError(502, "Unable to connect to SSLCommerz validation API");
  }

  if (!validationResponse) {
    throw new AppError(502, "Empty response received from SSLCommerz");
  }

  if (validationResponse.status !== "VALID") {
    throw new AppError(
      400,
      `Payment verification failed: ${validationResponse.status}`,
    );
  }

  if (validationResponse.tran_id !== attempt.gatewayTransactionId) {
    throw new AppError(400, "Transaction ID does not match payment attempt");
  }

  if (Number(validationResponse.amount) !== Number(payment.amount)) {
    throw new AppError(400, "Payment amount does not match");
  }

  if (validationResponse.currency !== payment.currency) {
    throw new AppError(400, "Payment currency does not match");
  }

  if (!validationResponse.bank_tran_id) {
    throw new AppError(400, "Bank transaction ID is missing");
  }

  const result = await prisma.$transaction([
    prisma.paymentAttempt.update({
      where: {
        id: attempt.id,
      },
      data: {
        status: PaymentStatus.PAID,
        transactionId: validationResponse.bank_tran_id,
        completedAt: new Date(),
        gatewayData: validationResponse as Prisma.InputJsonValue,
      },
    }),

    prisma.payment.update({
      where: {
        id: payment.id,
      },
      data: {
        status: PaymentStatus.PAID,
        transactionId: validationResponse.bank_tran_id,
        paidAt: new Date(),
        gateway: "SSLCOMMERZ",
        gatewayData: validationResponse as Prisma.InputJsonValue,
      },
    }),

    prisma.order.update({
      where: {
        id: payment.orderId,
      },
      data: {
        paymentStatus: PaymentStatus.PAID,
        status: OrderStatus.CONFIRMED,
      },
    }),
  ]);

  if (payment.user?.email) {
    await emailService.sendOrderConfirmationEmail({
      email: payment.user.email,
      name: payment.user.name || payment.order.fullName,
      orderId: payment.orderId,
      subtotal: Number(payment.order.subtotal) || 0,
      deliveryFee: Number(payment.order.deliveryFee) || 0,
      total: Number(payment.order.total) || Number(payment.amount) || 0,
      paymentMethod: payment.method,
      paymentStatus: PaymentStatus.PAID,
      paymentId: payment.id,
      transactionId: validationResponse.bank_tran_id,
      gateway: "SSLCOMMERZ",
      paidAt: result[1].paidAt ?? new Date(),
      shippingAddress: {
        fullName: payment.order.fullName,
        phone: payment.order.phone,
        addressLine: payment.order.addressLine,
        area: payment.order.area,
        upazila: payment.order.upazila,
        district: payment.order.district,
        division: payment.order.division,
      },
      items: payment.order.items.map((item) => ({
        productName: item.productName,
        sizeName: item.sizeName,
        price: Number(item.price) || 0,
        quantity: item.quantity,
        subtotal: Number(item.subtotal) || 0,
      })),
    });
  }

  return {
    success: true,
    message: "Payment processed successfully",
    payment: result[1],
    attempt: result[0],
    order: result[2],
  };
};

const getPaymentById = async (paymentId: string) => {
  if (!paymentId) {
    throw new AppError(400, "Payment ID is required");
  }

  const payment = await prisma.payment.findUnique({
    where: {
      id: paymentId,
    },
    include: {
      order: {
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  price: true,
                  images: true,
                },
              },
              size: true,
            },
          },
        },
      },

      paymentAttempts: {
        orderBy: {
          attemptedAt: "desc" as const,
        },
      },

      refunds: {
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  });

  if (!payment) {
    throw new AppError(404, "Payment not found");
  }

  return payment;
};

const getPaymentByOrderId = async (orderId: string) => {
  if (!orderId) {
    throw new AppError(400, "Order ID is required");
  }

  const payment = await prisma.payment.findUnique({
    where: {
      orderId,
    },
    include: {
      order: {
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  price: true,
                  images: true,
                },
              },
              size: true,
            },
          },
        },
      },

      paymentAttempts: {
        orderBy: {
          attemptedAt: "desc" as const,
        },
      },

      refunds: {
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  });

  if (!payment) {
    throw new AppError(404, "Payment not found for this order");
  }

  return payment;
};

const getUserPayments = async (
  userId: string,
  query?: { page?: string; limit?: string; status?: string },
) => {
  if (!userId) {
    throw new AppError(400, "User ID is required");
  }

  const where: Prisma.PaymentWhereInput = {
    userId,
    ...(query?.status && query.status !== "ALL"
      ? { status: query.status as PaymentStatus }
      : {}),
  };

  const includeConfig = {
      order: {
        select: {
          id: true,
          fullName: true,
          total: true,
          status: true,
          paymentStatus: true,
          paymentMethod: true,
          createdAt: true,

          items: {
            select: {
              id: true,
              quantity: true,

              product: {
                select: {
                  id: true,
                  name: true,
                  images: true,
                },
              },

              size: true,
            },
          },
        },
      },

      paymentAttempts: {
        orderBy: {
          attemptedAt: "desc" as const,
        },
        select: {
          id: true,
          gatewayTransactionId: true,
          transactionId: true,
          status: true,
          attemptedAt: true,
          completedAt: true,
          gatewayData: true,
        },
      },

      refunds: {
        orderBy: {
          createdAt: "desc" as const,
        },
        select: {
          id: true,
          amount: true,
          reason: true,
          status: true,
          refundId: true,
          processedAt: true,
          createdAt: true,
        },
      },
  };

  if (query?.page || query?.limit) {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 100);
    const skip = (page - 1) * limit;

    const [payments, total] = await prisma.$transaction([
      prisma.payment.findMany({
        where,
        skip,
        take: limit,
        include: includeConfig,
        orderBy: { createdAt: "desc" },
      }),
      prisma.payment.count({ where }),
    ]);

    return {
      meta: {
        page,
        limit,
        total,
        totalPage: Math.ceil(total / limit),
      },
      data: payments,
    };
  }

  const payments = await prisma.payment.findMany({
    where,
    include: includeConfig,
    orderBy: {
      createdAt: "desc",
    },
  });

  return payments;
};

const getAllPayments = async (query: any) => {
  const {
    page = "1",
    limit = "10",
    status,
    method,
    gateway,
    userId,
    orderId,
    search,
    sortBy = "createdAt",
    sortOrder = "desc",
  } = query;

  const pageNumber = Math.max(Number(page) || 1, 1);
  const limitNumber = Math.min(Math.max(Number(limit) || 10, 1), 100);

  const skip = (pageNumber - 1) * limitNumber;

  const where: Prisma.PaymentWhereInput = {};

  if (status) {
    where.status = status;
  }

  if (method) {
    where.method = method;
  }

  if (gateway) {
    where.gateway = gateway;
  }

  if (userId) {
    where.userId = userId;
  }

  if (orderId) {
    where.orderId = orderId;
  }

  if (search) {
    where.OR = [
      {
        id: {
          contains: search,
          mode: "insensitive",
        },
      },
      {
        transactionId: {
          contains: search,
          mode: "insensitive",
        },
      },
      {
        gateway: {
          contains: search,
          mode: "insensitive",
        },
      },
    ];
  }

  const allowedSortFields = [
    "createdAt",
    "updatedAt",
    "amount",
    "status",
    "method",
  ];

  const finalSortBy = allowedSortFields.includes(sortBy) ? sortBy : "createdAt";

  const finalSortOrder = sortOrder === "asc" ? "asc" : "desc";

  const [payments, total] = await prisma.$transaction([
    prisma.payment.findMany({
      where,

      skip,
      take: limitNumber,

      include: {
        order: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            total: true,
            status: true,
            paymentStatus: true,
            paymentMethod: true,
            createdAt: true,
          },
        },

        paymentAttempts: {
          orderBy: {
            attemptedAt: "desc",
          },
          select: {
            id: true,
            gatewayTransactionId: true,
            transactionId: true,
            status: true,
            attemptedAt: true,
            completedAt: true,
          },
        },

        refunds: {
          orderBy: {
            createdAt: "desc",
          },
          select: {
            id: true,
            amount: true,
            reason: true,
            status: true,
            refundId: true,
            processedAt: true,
            createdAt: true,
          },
        },
      },

      orderBy: {
        [finalSortBy]: finalSortOrder,
      },
    }),

    prisma.payment.count({
      where,
    }),
  ]);

  return {
    meta: {
      page: pageNumber,
      limit: limitNumber,
      total,
      totalPages: Math.ceil(total / limitNumber),
    },

    data: payments,
  };
};

// const verifyPayment = async (payload: any) => {};

// const handlePaymentWebhook = async (payload: any) => {};

// const updatePaymentStatus = async (paymentId: string, status: string) => {};

// const refundPayment = async (paymentId: string, payload: any) => {};

// const getRefundByPaymentId = async (paymentId: string) => {};

// const cancelPayment = async (paymentId: string) => {};

// const getPaymentHistory = async (paymentId: string) => {};

const handlePaymentSuccess = async (payload: any) => {
  const tranId = payload?.tran_id as string | undefined;
  if (!tranId) {
    throw new AppError(400, "Transaction ID is required");
  }

  const attempt = await prisma.paymentAttempt.findUnique({
    where: {
      gatewayTransactionId: tranId,
    },
    include: {
      payment: true,
    },
  });

  if (!attempt) {
    throw new AppError(404, "Payment attempt not found");
  }

  if (attempt.payment.status !== PaymentStatus.PAID) {
    await ipnPayment({
      ...payload,
      status: payload?.status || "VALID",
    });
  }

  return {
    tranId,
    paymentId: attempt.payment.id,
    orderId: attempt.payment.orderId,
  };
};

const updateAttemptOutcome = async (
  payload: any,
  outcomeStatus: "FAILED" | "CANCELLED",
) => {
  const tranId = payload?.tran_id as string | undefined;
  if (!tranId) {
    return {
      tranId: "",
      paymentId: "",
      orderId: "",
    };
  }

  const attempt = await prisma.paymentAttempt.findUnique({
    where: {
      gatewayTransactionId: tranId,
    },
    include: {
      payment: {
        include: {
          order: true,
          user: {
            select: {
              name: true,
              email: true,
            },
          },
        },
      },
    },
  });

  if (!attempt) {
    return {
      tranId,
      paymentId: "",
      orderId: "",
    };
  }

  const shouldNotify =
    attempt.payment.status !== PaymentStatus.PAID &&
    attempt.payment.status !== outcomeStatus;

  if (attempt.payment.status !== PaymentStatus.PAID) {
    const now = new Date();
    await prisma.$transaction([
      prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: outcomeStatus,
          completedAt: now,
          gatewayData: (payload ?? {}) as Prisma.InputJsonValue,
        },
      }),
      prisma.payment.update({
        where: { id: attempt.payment.id },
        data: {
          status: outcomeStatus,
          ...(outcomeStatus === "FAILED"
            ? { failedAt: now }
            : { cancelledAt: now }),
          gateway: "SSLCOMMERZ",
          gatewayData: (payload ?? {}) as Prisma.InputJsonValue,
        },
      }),
      prisma.order.update({
        where: { id: attempt.payment.orderId },
        data: {
          paymentStatus: outcomeStatus,
        },
      }),
    ]);

    if (shouldNotify && attempt.payment.user?.email) {
      await emailService.sendPaymentConfirmationEmail({
        email: attempt.payment.user.email,
        name: attempt.payment.user.name || attempt.payment.order.fullName,
        orderId: attempt.payment.orderId,
        paymentId: attempt.payment.id,
        amount: Number(attempt.payment.amount) || 0,
        currency: attempt.payment.currency,
        method: attempt.payment.method,
        status: outcomeStatus,
        gateway: "SSLCOMMERZ",
      });
    }
  }

  return {
    tranId,
    paymentId: attempt.payment.id,
    orderId: attempt.payment.orderId,
  };
};

const handlePaymentFailure = async (payload: any) =>
  updateAttemptOutcome(payload, PaymentStatus.FAILED);

const handlePaymentCancel = async (payload: any) =>
  updateAttemptOutcome(payload, PaymentStatus.CANCELLED);

export const paymentService = {
  createPayment,
  processPayment,
  handlePaymentSuccess,
  handlePaymentFailure,
  handlePaymentCancel,
  // verifyPayment,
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
