import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from "../../../generated/prisma/enums.js";

export interface TWelcomeEmailPayload {
  email: string;
  name: string;
}

export interface TOrderEmailItem {
  productName: string;
  sizeName: string;
  price: number;
  quantity: number;
  subtotal: number;
}

export interface TOrderConfirmationEmailPayload {
  email: string;
  name: string;
  orderId: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentId?: string;
  transactionId?: string | null;
  gateway?: string | null;
  paidAt?: Date | string | null;
  shippingAddress: {
    fullName: string;
    phone: string;
    addressLine: string;
    area?: string | null;
    upazila?: string | null;
    district: string;
    division: string;
  };
  items: TOrderEmailItem[];
}

export interface TOrderStatusEmailPayload {
  email: string;
  name: string;
  orderId: string;
  status: OrderStatus;
  total: number;
  cancelReason?: string | null;
}

export interface TPaymentConfirmationEmailPayload {
  email: string;
  name: string;
  orderId: string;
  paymentId: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  transactionId?: string | null;
  gateway?: string | null;
  paidAt?: Date | string | null;
}

export interface TPasswordChangedEmailPayload {
  email: string;
  name: string;
  mode: "RESET" | "FORGOT";
}
