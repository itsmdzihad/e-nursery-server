import {
  OrderStatus,
  OtpPurpose,
  PaymentStatus,
} from "../../../generated/prisma/enums.js";

const otpContent = {
  SIGN_UP: {
    title: "Verify Your Email",
    message:
      "Please use the following One-Time Password (OTP) to verify your email address and complete your registration.",
    label: "EMAIL VERIFICATION CODE",
    subject: "Verify Your Email - e-nursery 🌱",
  },

  LOGIN: {
    title: "Verify Your Login",
    message:
      "Please use the following One-Time Password (OTP) to securely verify your login.",
    label: "LOGIN VERIFICATION CODE",
    subject: "Login Verification - e-nursery 🌱",
  },

  RESET_PASSWORD: {
    title: "Confirm Password Change",
    message:
      "Please use the following One-Time Password (OTP) to confirm your password change.",
    label: "PASSWORD CHANGE CODE",
    subject: "Confirm Password Change - e-nursery 🌱",
  },

  FORGOT_PASSWORD: {
    title: "Reset Your Password",
    message:
      "Please use the following One-Time Password (OTP) to continue resetting your password.",
    label: "PASSWORD RESET CODE",
    subject: "Reset Your Password - e-nursery 🌱",
  },
};

export const getTitle = (type: OtpPurpose) => {
  const content = otpContent[type] || {
    title: "Verification Code",
    message:
      "Please use the following One-Time Password (OTP) to complete your verification.",
    label: "VERIFICATION CODE",
    subject: "Verification Code - e-nursery 🌱",
  };

  return content;
};

const orderStatusContent: Record<
  OrderStatus,
  { title: string; message: string; subject: string }
> = {
  PENDING: {
    title: "Order Pending Confirmation",
    message: "your order has been received and is awaiting confirmation.",
    subject: "Order Received - e-nursery 🌱",
  },
  CONFIRMED: {
    title: "Order Confirmed ✅",
    message: "great news! Your e-nursery order has been confirmed.",
    subject: "Order Confirmed - e-nursery 🌱",
  },
  PROCESSING: {
    title: "Plants Being Prepared 🌿",
    message: "our nursery team is carefully packing your plants for dispatch.",
    subject: "Your Order Is Being Prepared - e-nursery 🌱",
  },
  SHIPPED: {
    title: "Order Shipped 🚚",
    message: "your plants have been handed over to our courier partner.",
    subject: "Your Order Has Shipped - e-nursery 🌱",
  },
  OUT_FOR_DELIVERY: {
    title: "Out for Delivery Today 📍",
    message: "our courier is on the way to deliver your nursery order today.",
    subject: "Out for Delivery - e-nursery 🌱",
  },
  DELIVERED: {
    title: "Order Delivered! 🎉",
    message:
      "your e-nursery order has been delivered. Enjoy growing your green space!",
    subject: "Order Delivered - e-nursery 🌱",
  },
  CANCELLED: {
    title: "Order Cancelled",
    message: "your e-nursery order has been cancelled.",
    subject: "Order Cancelled - e-nursery 🌱",
  },
};

export const getOrderStatusMeta = (status: OrderStatus) =>
  orderStatusContent[status] || {
    title: "Order Status Updated",
    message: `your order status is now ${status}.`,
    subject: `Order Update (${status}) - e-nursery 🌱`,
  };

export const getPaymentOutcomeMeta = (status: PaymentStatus) => {
  switch (status) {
    case PaymentStatus.PAID:
      return {
        title: "Payment Confirmed ✅",
        message: "we have received and verified your payment.",
        subject: "Payment Receipt Confirmed - e-nursery 🌱",
      };
    case PaymentStatus.FAILED:
      return {
        title: "Payment Failed ⚠️",
        message:
          "your recent payment attempt did not succeed. You can retry payment anytime from your dashboard.",
        subject: "Payment Failed - e-nursery 🌱",
      };
    case PaymentStatus.CANCELLED:
      return {
        title: "Payment Cancelled",
        message:
          "your payment attempt was cancelled. Your order remains saved for retry.",
        subject: "Payment Cancelled - e-nursery 🌱",
      };
    case PaymentStatus.REFUNDED:
    case PaymentStatus.PARTIALLY_REFUNDED:
      return {
        title: "Payment Refunded",
        message: "your payment refund has been recorded.",
        subject: "Refund Update - e-nursery 🌱",
      };
    default:
      return {
        title: "Payment Update",
        message: `your payment status has been updated to ${status}.`,
        subject: `Payment Update (${status}) - e-nursery 🌱`,
      };
  }
};

export const getClientBaseUrl = () => {
  if (process.env.FRONTEND_URL) {
    return process.env.FRONTEND_URL.replace(/\/$/, "");
  }
  const isProd =
    process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  return isProd
    ? "https://e-nursery-client.vercel.app"
    : "http://localhost:5173";
};
