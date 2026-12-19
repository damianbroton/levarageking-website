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
    const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}") as Record<string, string>;
    const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}") as Record<string, string>;
    const anonKey = publishableKeys.default || Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = secretKeys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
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
    if (adminError || !admin) {
      console.error("Email function admin lookup failed:", adminError?.message || "Admin record missing.");
      return new Response(JSON.stringify({ error: "Administrator access required." }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const body = await req.json();
    if (body?.event === "account_breached") {
      const accountId = String(body?.account_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(accountId)) {
        return new Response(JSON.stringify({ error: "Invalid trading account." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { data: account, error: accountError } = await adminClient.from("lk_trading_accounts")
        .select("id,order_id,account_size,client_name,account_status,breach_reason,breach_notice_id")
        .eq("id", accountId).single();
      if (accountError || !account || account.account_status !== "breached" ||
          !account.breach_reason?.trim() || !/^[0-9a-f-]{36}$/i.test(String(account.breach_notice_id || ""))) {
        throw new Error("The account breach and customer explanation could not be verified.");
      }
      const { data: order, error: orderError } = await adminClient.from("lk_orders")
        .select("customer_name,customer_email")
        .eq("id", account.order_id).single();
      if (orderError || !order?.customer_email) throw new Error("The customer's email address could not be verified.");

      const eventKey = "account_breached:" + account.breach_notice_id;
      const { error: logError } = await adminClient.from("lk_account_email_notifications")
        .insert({ account_id: account.id, event: eventKey });
      if (logError?.code === "23505") {
        return new Response(JSON.stringify({ ok: true, duplicate: true, message: "The customer breach notice was already sent." }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (logError) throw logError;

      try {
        const transporter = nodemailer.createTransport({
          service: "gmail",
          auth: { user: gmailUser, pass: gmailPassword },
        });
        const customerName = order.customer_name || account.client_name || "Customer";
        const name = escapeHtml(customerName);
        const accountSize = escapeHtml(account.account_size || "trading");
        const reason = escapeHtml(account.breach_reason.trim()).replace(/\r?\n/g, "<br>");
        const accountUrl = "https://damianbroton.github.io/levarageking-website/customer-dashboard.html#my-accounts";
        const subject = "Update about your LevarageKing trading account";
        const text = "Hello " + customerName + ",\n\nYour " + (account.account_size || "trading") + " account has been marked breached. Trading access to this account is now disabled.\n\nReason from our team:\n" + account.breach_reason.trim() + "\n\nView your account: " + accountUrl + "\n\nLevarageKing. Trading involves risk.";
        const html = '<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;background:#100d18;color:#f8f5ff;padding:30px;border-radius:16px"><div style="color:#b58aff;font-weight:800;letter-spacing:2px">LEVARAGEKING</div><div style="display:inline-block;margin-top:18px;padding:7px 11px;border:1px solid #8a4052;border-radius:30px;background:#351722;color:#ffb4c0;font-size:11px;font-weight:bold">ACCOUNT BREACHED</div><h1 style="margin:18px 0 8px;color:#fff">Your trading account is closed</h1><p style="color:#ddd4e8;line-height:1.6">Hello ' + name + ', your ' + accountSize + ' account has been marked breached. Trading access to this account is now disabled.</p><div style="margin:22px 0;padding:16px;border:1px solid #69404d;border-radius:12px;background:#21131a"><strong style="color:#ffb4c0">Reason from our team</strong><p style="margin:8px 0 0;color:#eadde1;line-height:1.6">' + reason + '</p></div><p style="color:#b8abc9;line-height:1.6">You can see this explanation in your LevarageKing account.</p><p style="margin:24px 0"><a href="' + accountUrl + '" style="display:inline-block;padding:13px 18px;border-radius:10px;background:#8151df;color:#fff;text-decoration:none;font-weight:bold">View my account</a></p><p style="color:#81778e;font-size:12px">Trading involves risk. LevarageKing</p></div>';
        await transporter.sendMail({ from: emailFrom, to: order.customer_email, subject, text, html });
      } catch (sendError) {
        await adminClient.from("lk_account_email_notifications").delete().eq("account_id", account.id).eq("event", eventKey);
        throw sendError;
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (body?.event === "instant_funding_activated") {
      const accountId = String(body?.account_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(accountId)) {
        return new Response(JSON.stringify({ error: "Invalid trading account." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { data: account, error: accountError } = await adminClient.from("lk_trading_accounts")
        .select("id,order_id,account_type,account_size,client_name,starting_balance,current_balance,challenge_source_account_id")
        .eq("id", accountId).single();
      if (accountError || !account || account.account_type !== "Instant Funding" || !account.challenge_source_account_id) {
        throw new Error("The confirmed Instant Funding account could not be verified.");
      }
      const { data: source, error: sourceError } = await adminClient.from("lk_trading_accounts")
        .select("id,challenge_pass_status,instant_funding_account_id,instant_funding_approved_at")
        .eq("id", account.challenge_source_account_id).single();
      if (sourceError || !source || source.challenge_pass_status !== "approved" ||
          source.instant_funding_account_id !== account.id || !source.instant_funding_approved_at) {
        throw new Error("The prop firm pass has not been confirmed by the admin team.");
      }
      const { data: order, error: orderError } = await adminClient.from("lk_orders")
        .select("customer_name,customer_email,order_number")
        .eq("id", account.order_id).single();
      if (orderError || !order?.customer_email) throw new Error("The customer's email address could not be verified.");

      const { error: logError } = await adminClient.from("lk_account_email_notifications")
        .insert({ account_id: account.id, event: "instant_funding_activated" });
      if (logError?.code === "23505") {
        return new Response(JSON.stringify({ ok: true, duplicate: true, message: "The Instant Funding welcome email was already sent." }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (logError) throw logError;

      try {
        const transporter = nodemailer.createTransport({
          service: "gmail",
          auth: { user: gmailUser, pass: gmailPassword },
        });
        const customerName = order.customer_name || account.client_name || "Customer";
        const name = escapeHtml(customerName);
        const accountSize = escapeHtml(account.account_size || "Instant Funding");
        const accountUrl = "https://damianbroton.github.io/levarageking-website/customer-dashboard.html#my-accounts";
        const subject = "Congratulations — your LevarageKing Instant Funding account is active";
        const text = "Hello " + customerName + ",\n\nCongratulations! The prop firm has confirmed that you met the 1-Step Challenge profit target. Your " + (account.account_size || "Instant Funding") + " Instant Funding account is now active.\n\nPayouts use a 50/50 profit split and are processed every two weeks when eligible. Sign in to your LevarageKing account to see your balance and total profit or loss.\n\nView your account: " + accountUrl + "\n\nLevarageKing. Trading involves risk.";
        const html = '<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;background:#100d18;color:#f8f5ff;padding:30px;border-radius:16px"><div style="color:#b58aff;font-weight:800;letter-spacing:2px">LEVARAGEKING</div><div style="display:inline-block;margin-top:18px;padding:7px 11px;border:1px solid #3c795d;border-radius:30px;background:#123425;color:#94efc5;font-size:11px;font-weight:bold">INSTANT FUNDING ACTIVE</div><h1 style="margin:18px 0 8px;color:#fff">Congratulations, ' + name + '!</h1><p style="color:#ddd4e8;line-height:1.6">The prop firm has confirmed your 1-Step Challenge pass. Your ' + accountSize + ' Instant Funding account is now active.</p><div style="margin:22px 0;padding:16px;border:1px solid #4b3b64;border-radius:12px;background:#191426"><strong style="color:#caaaff">How payouts work</strong><p style="margin:8px 0 0;color:#ddd4e8;line-height:1.6">Payouts are a 50/50 profit split, processed every two weeks when you are eligible.</p></div><p style="color:#b8abc9;line-height:1.6">Your account page shows your current balance, total profit or loss, and today\'s result.</p><p style="margin:24px 0"><a href="' + accountUrl + '" style="display:inline-block;padding:13px 18px;border-radius:10px;background:#8151df;color:#fff;text-decoration:none;font-weight:bold">View my account</a></p><p style="color:#81778e;font-size:12px">Trading involves risk. LevarageKing</p></div>';
        await transporter.sendMail({ from: emailFrom, to: order.customer_email, subject, text, html });
      } catch (sendError) {
        await adminClient.from("lk_account_email_notifications").delete().eq("account_id", account.id).eq("event", "instant_funding_activated");
        throw sendError;
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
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
      pending_payment: `Payment received? We are checking your LevarageKing order ${order.order_number}`,
    };
    const headingByStatus: Record<string, string> = {
      approved: "Your order has been approved",
      rejected: "Your order has been rejected",
      pending_payment: "Your payment is awaiting bank confirmation",
    };
    const messageByStatus: Record<string, string> = {
      approved: "Your payment has been verified and your order has been approved. Sign in to your LevarageKing account to view your order.",
      rejected: "Your order has been rejected. Please sign in to your LevarageKing account to review the order details or contact support if you believe this is incorrect.",
      pending_payment: "Thank you for placing your order with LevarageKing. Your order has been received and is currently awaiting payment confirmation. We will verify the payment once it arrives in our bank account. Once confirmed, your order will be processed and you will receive another email. Please note that your account will not be activated until payment has been received and verified.",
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
