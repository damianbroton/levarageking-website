import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c] as string));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const gmailUser = Deno.env.get("GMAIL_USER");
    const gmailPassword = Deno.env.get("GMAIL_APP_PASSWORD");
    const emailFrom = Deno.env.get("EMAIL_FROM") || "LevarageKing <damianbroton386@gmail.com>";
    if (!supabaseUrl || !anonKey || !serviceKey || !gmailUser || !gmailPassword) {
      throw new Error("Email function is missing one or more required Supabase/Gmail secrets.");
    }

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return new Response(JSON.stringify({ error: "Authentication required." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return new Response(JSON.stringify({ error: "Invalid session." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const { data: admin, error: adminError } = await adminClient.from("lk_admins").select("user_id").eq("user_id", userData.user.id).maybeSingle();
    if (adminError || !admin) return new Response(JSON.stringify({ error: "Administrator access required." }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const body = await req.json();
    const orderId = String(body?.order_id || "");
    const status = String(body?.status || "");
    if (!/^[0-9a-f-]{36}$/i.test(orderId) || !["approved", "rejected", "pending_payment"].includes(status)) {
      return new Response(JSON.stringify({ error: "Invalid order or status." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const { data: order, error: orderError } = await adminClient.from("lk_orders")
      .select("id,order_number,customer_name,customer_email,status,total_gbp,admin_note")
      .eq("id", orderId).single();
    if (orderError || !order || order.status !== status) throw new Error("The order could not be verified against its current database status.");

    const subjectByStatus: Record<string, string> = {
      approved: `Your LevarageKing order ${order.order_number} is approved`,
      rejected: `Update regarding your LevarageKing order ${order.order_number}`,
      pending_payment: `Payment needed for your LevarageKing order ${order.order_number}`,
    };
    const headingByStatus: Record<string, string> = {
      approved: "Your order has been approved",
      rejected: "Your order has been rejected",
      pending_payment: "Payment is still required",
    };
    const messageByStatus: Record<string, string> = {
      approved: "Your payment has been verified and your order has been approved. Sign in to your LevarageKing account to view your order.",
      rejected: "Your order has been rejected. Please sign in to your LevarageKing account to review the order details or contact support if you believe this is incorrect.",
      pending_payment: "Your order is currently awaiting payment. Please sign in to your LevarageKing account and follow the payment instructions to complete your order.",
    };

    const { error: logError } = await adminClient.from("lk_email_notifications")
      .insert({ order_id: orderId, status });
    if (logError?.code === "23505") {
      return new Response(JSON.stringify({ ok: true, duplicate: true, message: "This status email has already been sent for this order." }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (logError) throw logError;

    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: gmailUser, pass: gmailPassword },
      });
      const name = escapeHtml(order.customer_name);
      const orderNumber = escapeHtml(order.order_number);
      const amount = Number(order.total_gbp).toLocaleString("en-GB", { style: "currency", currency: "GBP" });
      const note = status === "rejected" && order.admin_note ? `<p><b>Admin note:</b> ${escapeHtml(order.admin_note)}</p>` : "";
      await transporter.sendMail({
        from: emailFrom,
        to: order.customer_email,
        subject: subjectByStatus[status],
        text: `Hello ${order.customer_name},\n\n${messageByStatus[status]}\nOrder: ${order.order_number}\nTotal: ${amount}\n\nLevarageKing`,
        html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;background:#100d18;color:#f8f5ff;padding:28px;border-radius:14px"><h1 style="color:#b58aff">LevarageKing</h1><h2>${headingByStatus[status]}</h2><p>Hello ${name},</p><p>${messageByStatus[status]}</p><p><b>Order:</b> ${orderNumber}<br><b>Total:</b> ${escapeHtml(amount)}</p>${note}<p style="color:#b8abc9">You can sign in to your account on the LevarageKing website to view your order.</p></div>`,
      });
    } catch (sendError) {
      await adminClient.from("lk_email_notifications").delete().eq("order_id", orderId).eq("status", status);
      throw sendError;
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Email sending failed." }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
