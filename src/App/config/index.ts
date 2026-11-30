import dotEnv from "dotenv";

dotEnv.config();

const port = process.env.PORT;
const DB_URL = process.env.DATABASE_URL as string;
const nodeEnv = process.env.NODE_ENV as string;
const secret = process.env.SECRET as string;
const bcryptSaltRounds = process.env.BCRYPT_SALT_ROUNDS;
const base_url = process.env.BASE_URL as string;
const store_name = process.env.STORE_NAME as string;
const store_id = process.env.STORE_ID as string;
const store_pass = process.env.STORE_PASS as string;
const cloudinary_cloud_name = process.env.CLOUDINARY_CLOUD_NAME;
const cloudinary_api_key = process.env.CLOUDINARY_API_KEY;
const cloudinary_api_secret = process.env.CLOUDINARY_API_SECRET;
const email_sender_smtp_user = process.env.EMAIL_SENDER_SMTP_USER;
const email_sender_smtp_pass = process.env.EMAIL_SENDER_SMTP_PASS;
const email_sender_smtp_from = process.env.EMAIL_SENDER_SMTP_FROM;
const otp_secret = process.env.OTP_SECRET;
const passwordVerificationTokenSecret =
  process.env.PASSWORD_VERIFICATION_TOKEN_SECRET;

export default {
  port,
  DB_URL,
  nodeEnv,
  bcryptSaltRounds,
  secret,
  base_url,
  store_name,
  store_id,
  store_pass,
  cloudinary_api_key,
  cloudinary_api_secret,
  cloudinary_cloud_name,
  email_sender_smtp_from,
  email_sender_smtp_pass,
  email_sender_smtp_user,
  otp_secret,
  passwordVerificationTokenSecret,
};
