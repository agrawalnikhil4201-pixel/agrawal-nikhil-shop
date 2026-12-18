
const express = require("express");
const cors = require("cors");
const Razorpay = require("razorpay");
const crypto = require("crypto");
require("dotenv").config();

const app = express();

app.use(cors({
  origin: "https://agrawalnikhil4201-pixel.github.io"
}));

app.use(express.json());

app.get("/", (req, res) => {
  res.send("Agrawal Nikhil Shop Backend is running");
});

function getRazorpay() {
  if (
    !process.env.RAZORPAY_KEY_ID ||
    !process.env.RAZORPAY_KEY_SECRET
  ) {
    throw new Error("Razorpay keys are not configured");
  }

  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
  });
}

// CREATE PAYMENT ORDER
app.post("/create-order", async (req, res) => {
  try {
    // Amount frontend se paise mein aayega
    const amount = Number(req.body.amount);

    if (
      !Number.isSafeInteger(amount) ||
      amount < 100 ||
      amount > 100000000
    ) {
      return res.status(400).json({
        error: "Invalid amount"
      });
    }

    const razorpay = getRazorpay();

    const order = await razorpay.orders.create({
      amount: amount,
      currency: "INR",
      receipt: "shop_" + Date.now()
    });

    res.json({
      id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: process.env.RAZORPAY_KEY_ID
    });
  } catch (error) {
    console.error(
      "Create order error:",
      error?.message || error?.error?.description || JSON.stringify(error)
    );

    res.status(500).json({
      error: "Unable to create payment order",
      details: error?.message || error?.error?.description || "Unknown error"
    });
  }

// VERIFY PAYMENT
app.post("/verify-payment", async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    } = req.body;

    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      return res.status(400).json({
        verified: false,
        error: "Payment details missing"
      });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;

    if (!secret) {
      throw new Error("Razorpay secret is not configured");
    }

    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(razorpay_order_id + "|" + razorpay_payment_id)
      .digest("hex");

    const expected = Buffer.from(expectedSignature);
    const received = Buffer.from(razorpay_signature);

    const signatureValid =
      expected.length === received.length &&
      crypto.timingSafeEqual(expected, received);

    if (!signatureValid) {
      return res.status(400).json({
        verified: false,
        error: "Invalid payment signature"
      });
    }

    const razorpay = getRazorpay();

    // Razorpay se asli payment aur order details mangwayein
    const payment = await razorpay.payments.fetch(
      razorpay_payment_id
    );

    const order = await razorpay.orders.fetch(
      razorpay_order_id
    );

    const verified =
      payment.status === "captured" &&
      payment.order_id === order.id &&
      payment.amount === order.amount &&
      payment.currency === "INR" &&
      order.currency === "INR";

    if (!verified) {
      return res.status(400).json({
        verified: false,
        error: "Payment is not captured or details do not match"
      });
    }

    res.json({
      verified: true,
      payment_id: payment.id,
      order_id: order.id,
      amount: payment.amount,
      currency: payment.currency
    });

  } catch (error) {
    console.error("Verify payment error:", error.message);

    res.status(500).json({
      verified: false,
      error: "Payment verification failed"
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("Shop backend running on port " + PORT);
});
