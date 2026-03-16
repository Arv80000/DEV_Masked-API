// ─────────────────────────────────────────────────────────────────────────────
//  VAPI HTTPS Proxy Server
//  Converts HTTPS (from VAPI) → HTTP (to your original API)
//
//  Flow:
//    VAPI  ──HTTPS──►  This Proxy  ──HTTP──►  http://34.100.132.91
// ─────────────────────────────────────────────────────────────────────────────

import express from "express";
import axios from "axios";
import cors from "cors";
import "dotenv/config";

const app = express();
const PORT = process.env.PORT || 3000;
const API_BASE_URL = process.env.API_BASE_URL || "http://34.100.132.91";
const PROXY_SECRET = process.env.PROXY_SECRET || "";

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());           // Allow cross-origin requests (needed for VAPI)
app.use(express.json());   // Parse JSON request bodies
app.use(express.urlencoded({ extended: true }));

// ── Optional: Simple token-based auth guard ───────────────────────────────────
function authGuard(req, res, next) {
  if (!PROXY_SECRET) return next(); // Skip if no secret configured
  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.replace("Bearer ", "").trim();
  if (token !== PROXY_SECRET) {
    return res.status(401).json({ error: "Unauthorized — invalid proxy secret" });
  }
  next();
}

// ── Health check (useful for Render / Railway keep-alive) ─────────────────────
app.get("/", (req, res) => {
  res.json({
    status: "ok",
    message: "VAPI HTTPS Proxy is running ✅",
    target: API_BASE_URL,
  });
});

// ── Route: POST /masked_number ────────────────────────────────────────────────
//    VAPI sends a POST here → proxy forwards it to the HTTP API
app.post("/masked_number", authGuard, async (req, res) => {
  try {
    console.log("📞 /masked_number called — forwarding to:", `${API_BASE_URL}/masked_number`);
    console.log("   Request body:", JSON.stringify(req.body));

    const response = await axios.post(
      `${API_BASE_URL}/masked_number`,
      req.body,
      {
        headers: {
          "Content-Type": "application/json",
          // Forward any extra headers VAPI sends (except host)
          ...Object.fromEntries(
            Object.entries(req.headers).filter(
              ([k]) => !["host", "connection", "content-length"].includes(k)
            )
          ),
        },
        timeout: 30000, // 30 second timeout
      }
    );

    console.log("   ✅ API responded:", response.status);
    res.status(response.status).json(response.data);
  } catch (error) {
    const status = error.response?.status || 500;
    const message = error.response?.data || error.message;
    console.error("   ❌ API error:", status, message);
    res.status(status).json({ error: "Upstream API error", details: message });
  }
});

// ────────────────────────────────────────────────────────────────────────────
//  GENERIC CATCH-ALL PROXY
//  This mirrors ANY route from VAPI to the HTTP API automatically.
//  E.g., VAPI calls POST /some_new_endpoint → proxy forwards it to
//        http://34.100.132.91/some_new_endpoint
//
//  You can comment this out if you only need /masked_number.
// ────────────────────────────────────────────────────────────────────────────
app.all("*", authGuard, async (req, res) => {
  const targetUrl = `${API_BASE_URL}${req.path}`;
  try {
    console.log(`🌐 ${req.method} ${req.path} → ${targetUrl}`);

    const response = await axios({
      method: req.method,
      url: targetUrl,
      data: req.body,
      params: req.query,
      headers: {
        "Content-Type": "application/json",
        ...Object.fromEntries(
          Object.entries(req.headers).filter(
            ([k]) => !["host", "connection", "content-length"].includes(k)
          )
        ),
      },
      timeout: 30000,
    });

    res.status(response.status).json(response.data);
  } catch (error) {
    const status = error.response?.status || 500;
    const message = error.response?.data || error.message;
    console.error(`❌ Error proxying ${req.method} ${req.path}:`, status, message);
    res.status(status).json({ error: "Upstream API error", details: message });
  }
});

// ── Start server ──────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 VAPI HTTPS Proxy running on port ${PORT}`);
  console.log(`   ➜  Forwarding requests to: ${API_BASE_URL}`);
  console.log(`   ➜  Health check: http://localhost:${PORT}/\n`);
});
