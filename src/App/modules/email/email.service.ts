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
  const html = await renderTemplate("welcome.email", {
    name: payload.name || "Plant Lover",
    shopUrl,
  });

  return await sendMail({
    to: payload.email,
    subject: "Welcome to e-nursery! 🌱",
    html,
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

  const html = await renderTemplate("order-confirmation.email", {
    ...payload,
    isPaid,
    paidAtText,
    paymentId: payload.paymentId ?? null,
    transactionId: payload.transactionId ?? null,
    gateway: payload.gateway ?? null,
    name: payload.name || payload.shippingAddress.fullName || "Customer",
    ordersUrl,
  });

  const shortId = payload.orderId.slice(0, 8).toUpperCase();
  const subject = isPaid
    ? `Order & Payment Confirmed (#${shortId}) - e-nursery 🌱`
    : `Order Confirmed (#${shortId}) - e-nursery 🌱`;

  return await sendMail({
    to: payload.email,
    subject,
    html,
    silent: true,
  });
};

const sendOrderStatusEmail = async (payload: TOrderStatusEmailPayload) => {
  const statusMeta = getOrderStatusMeta(payload.status);
  const ordersUrl = `${getClientBaseUrl()}/dashboard/customer/orders`;

  const html = await renderTemplate("order-status.email", {
    ...payload,
    name: payload.name || "Customer",
    statusMeta,
    ordersUrl,
  });

  return await sendMail({
    to: payload.email,
    subject: statusMeta.subject,
    html,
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

  const html = await renderTemplate("payment-confirmation.email", {
    ...payload,
    name: payload.name || "Customer",
    paymentMeta,
    paymentsUrl,
    paidAtText,
  });

  return await sendMail({
    to: payload.email,
    subject: paymentMeta.subject,
    html,
    silent: true,
  });
};

const sendPasswordChangedEmail = async (
  payload: TPasswordChangedEmailPayload,
) => {
  const html = await renderTemplate("password-changed.email", {
    name: payload.name || "User",
    mode: payload.mode,
  });

  return await sendMail({
    to: payload.email,
    subject: "Password Updated - e-nursery 🔐",
    html,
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
