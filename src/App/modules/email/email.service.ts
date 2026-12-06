import ejs from "ejs";
import path from "path";
import { OtpPurpose, PaymentStatus } from "../../../generated/prisma/enums.js";
import config from "../../config/index.js";
import { prisma } from "../../config/db.config.js";
import emailTransporter from "../../config/email.config.js";
import generateOtp from "../../utils/generateOtp.js";
import hashOtp from "../../utils/hashOtp.js";
import {
  TOrderConfirmationEmailPayload,
  TOrderStatusEmailPayload,
  TPasswordChangedEmailPayload,
  TPaymentConfirmationEmailPayload,
  TWelcomeEmailPayload,
} from "./email.interface.js";
import {
  getClientBaseUrl,
  getOrderStatusMeta,
  getPaymentOutcomeMeta,
  getTitle,
} from "./email.utils.js";

const renderTemplate = async (
  template: string,
  data: Record<string, unknown>,
) => {
  const templatePath = path.join(
    process.cwd(),
    "src",
    "App",
    "modules",
    "email",
    "template",
    `${template}.ejs`,
  );
  return await ejs.renderFile(templatePath, data);
};

const sendMail = async (options: {
  to: string;
  subject: string;
  html: string;
  silent?: boolean;
}) => {
  const mailPayload = {
    from: config.email_sender_smtp_from
      ? `"e-nursery" <${config.email_sender_smtp_from}>`
      : undefined,
    to: options.to,
    subject: options.subject,
    html: options.html,
  };

  if (!options.silent) {
    return await emailTransporter.sendMail(mailPayload);
  }

  try {
    return await emailTransporter.sendMail(mailPayload);
  } catch (error) {
    console.error(`Failed sending "${options.subject}" email:`, error);
    return null;
  }
};

const sendRenderedMail = async (options: {
  template: string;
  data: Record<string, unknown>;
  to: string;
  subject: string;
  silent?: boolean;
}) => {
  if (!options.silent) {
    const html = await renderTemplate(options.template, options.data);
    return await sendMail({
      to: options.to,
      subject: options.subject,
      html,
      silent: false,
    });
  }

  try {
    const html = await renderTemplate(options.template, options.data);
    return await sendMail({
      to: options.to,
      subject: options.subject,
      html,
      silent: true,
    });
  } catch (error) {
    console.error(`Failed preparing "${options.subject}" email:`, error);
    return null;
  }
};

const sendVerificationOtpEmail = async (
  email: string,
  name: string,
  type: OtpPurpose,
  template = "otp.email",
) => {
  const otp = generateOtp();
  const codeHash = hashOtp(otp);

  await prisma.otp.deleteMany({
    where: {
      email,
      purpose: type,
    },
  });

  await prisma.otp.create({
    data: {
      email,
      codeHash,
      purpose: type,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  });

  const html = await renderTemplate(template, {
    name: name || "User",
    otp,
    expiryMinutes: 10,
    type,
  });

  return await sendMail({
    to: email,
    subject: getTitle(type).subject,
    html,
  });
};

const sendChangePassOtpEmail = async (email: string, name: string) => {
  return await sendVerificationOtpEmail(
    email,
    name,
    OtpPurpose.RESET_PASSWORD,
    "otp.email",
  );
};

const sendWelcomeEmail = async (payload: TWelcomeEmailPayload) => {
  const shopUrl = `${getClientBaseUrl()}/products`;
  return await sendRenderedMail({
    template: "welcome.email",
    data: {
      name: payload.name || "Plant Lover",
      shopUrl,
    },
    to: payload.email,
    subject: "Welcome to e-nursery! 🌱",
    silent: true,
  });
};

const sendOrderConfirmationEmail = async (
  payload: TOrderConfirmationEmailPayload,
) => {
  const ordersUrl = `${getClientBaseUrl()}/dashboard/customer/orders`;
  const isPaid = payload.paymentStatus === PaymentStatus.PAID;
  const paidAtText = payload.paidAt
    ? new Date(payload.paidAt).toLocaleString()
    : null;
  const shortId = payload.orderId.slice(0, 8).toUpperCase();
  const subject = isPaid
    ? `Order & Payment Confirmed (#${shortId}) - e-nursery 🌱`
    : `Order Confirmed (#${shortId}) - e-nursery 🌱`;

  return await sendRenderedMail({
    template: "order-confirmation.email",
    data: {
      ...payload,
      isPaid,
      paidAtText,
      paymentId: payload.paymentId ?? null,
      transactionId: payload.transactionId ?? null,
      gateway: payload.gateway ?? null,
      name: payload.name || payload.shippingAddress.fullName || "Customer",
      ordersUrl,
    },
    to: payload.email,
    subject,
    silent: true,
  });
};

const sendOrderStatusEmail = async (payload: TOrderStatusEmailPayload) => {
  const statusMeta = getOrderStatusMeta(payload.status);
  const ordersUrl = `${getClientBaseUrl()}/dashboard/customer/orders`;

  return await sendRenderedMail({
    template: "order-status.email",
    data: {
      ...payload,
      name: payload.name || "Customer",
      cancelReason: payload.cancelReason ?? null,
      statusMeta,
      ordersUrl,
    },
    to: payload.email,
    subject: statusMeta.subject,
    silent: true,
  });
};

const sendPaymentConfirmationEmail = async (
  payload: TPaymentConfirmationEmailPayload,
) => {
  const paymentMeta = getPaymentOutcomeMeta(payload.status);
  const paymentsUrl = `${getClientBaseUrl()}/dashboard/customer/payments`;
  const paidAtText = payload.paidAt
    ? new Date(payload.paidAt).toLocaleString()
    : null;

  return await sendRenderedMail({
    template: "payment-confirmation.email",
    data: {
      ...payload,
      name: payload.name || "Customer",
      transactionId: payload.transactionId ?? null,
      gateway: payload.gateway ?? null,
      paymentMeta,
      paymentsUrl,
      paidAtText,
    },
    to: payload.email,
    subject: paymentMeta.subject,
    silent: true,
  });
};

const sendPasswordChangedEmail = async (
  payload: TPasswordChangedEmailPayload,
) => {
  return await sendRenderedMail({
    template: "password-changed.email",
    data: {
      name: payload.name || "User",
      mode: payload.mode,
    },
    to: payload.email,
    subject: "Password Updated - e-nursery 🔐",
    silent: true,
  });
};

export const emailService = {
  sendVerificationOtpEmail,
  sendChangePassOtpEmail,
  sendWelcomeEmail,
  sendOrderConfirmationEmail,
  sendOrderStatusEmail,
  sendPaymentConfirmationEmail,
  sendPasswordChangedEmail,
};
