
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
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    throw new Error("Razorpay keys are not configured");
  }

  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret
  });
}

// CREATE PAYMENT ORDER
app.post("/create-order", async (req, res) => {
  try {
    const amount = Number(req.body.amount);
    const shopOrderId = String(req.body.shop_order_id || "");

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
      amount,
      currency: "INR",
      receipt: "shop_" + Date.now(),
      notes: {
        shop_order_id: shopOrderId
      }
    });

    res.set("Cache-Control", "no-store");

    return res.json({
      id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: process.env.RAZORPAY_KEY_ID,
      shop_order_id: order.notes.shop_order_id
    });

  } catch (error) {
    console.error("Create order error:", error);

    return res.status(500).json({
      error: "Unable to create payment order"
    });
  }
});

// VERIFY REAL PAYMENT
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
      !razorpay_signature ||
      !/^[a-f0-9]{64}$/i.test(razorpay_signature)
    ) {
      return res.status(400).json({
        verified: false,
        error: "Payment details missing or invalid"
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

    const expected = Buffer.from(expectedSignature, "hex");
    const received = Buffer.from(razorpay_signature, "hex");

    if (
      expected.length !== received.length ||
      !crypto.timingSafeEqual(expected, received)
    ) {
      return res.status(400).json({
        verified: false,
        error: "Invalid payment signature"
      });
    }

    const razorpay = getRazorpay();

    const payment = await razorpay.payments.fetch(
      razorpay_payment_id
    );

    const order = await razorpay.orders.fetch(
      razorpay_order_id
    );

    const verified =
      payment.status === "captured" &&
      payment.order_id === order.id &&
      order.id === razorpay_order_id &&
      payment.amount === order.amount &&
      payment.currency === "INR" &&
      order.currency === "INR";

    if (!verified) {
      return res.status(400).json({
        verified: false,
        error: "Payment not captured or payment details do not match"
      });
    }

    res.set("Cache-Control", "no-store");

    return res.json({
      verified: true,
      payment_id: payment.id,
      order_id: order.id,
      amount: payment.amount,
      currency: payment.currency,
      shop_order_id: order.notes?.shop_order_id || ""
    });

  } catch (error) {
    console.error("Verify payment error:", error);

    return res.status(500).json({
      verified: false,
      error: "Payment verification failed"
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("Shop backend running on port " + PORT);
});
