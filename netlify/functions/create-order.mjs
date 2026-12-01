const json = (statusCode, body) => ({ statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) });

export const handler = async (event) => {
  const req = { method: event.httpMethod, body: event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : (event.body || "") };
  if (req.method !== "POST") return json(405, { error: "Méthode non autorisée." });
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!supabaseUrl || !serviceKey || !resendKey || !from) return json(500, { error: "Le service de commande n'est pas encore configuré. Merci de réessayer plus tard." });
  let body;
  try { body = JSON.parse(req.body || "{}"); } catch { return json(400, { error: "Données de commande invalides." }); }
  const customer = body.customer || {};
  const items = Array.isArray(body.items) ? body.items : [];
  const name = String(customer.name || "").trim().slice(0,120);
  const phone = String(customer.phone || "").trim().slice(0,40);
  const email = String(customer.email || "").trim().slice(0,200);
  const address = String(customer.address || "").trim().slice(0,300);
  if (!name || !email || !address || !items.length || items.length > 80) return json(400, { error: "Merci de renseigner votre nom, votre adresse e-mail, votre adresse de livraison et un panier valide. Le téléphone est facultatif." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: "Adresse e-mail client invalide." });
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" };
  const ids = [...new Set(items.map(x => String(x.product_id || "")))];
  if (ids.some(x => !/^[0-9a-f-]{20,}$/i.test(x))) return json(400, { error: "Référence produit invalide." });
  const query = ids.map(encodeURIComponent).join(",");
  const productsRes = await fetch(`${supabaseUrl}/rest/v1/products?id=in.(${query})&available=eq.true&select=id,name,reference,price,stock`, { headers });
  if (!productsRes.ok) return json(502, { error: "Impossible de vérifier les produits. Réessayez." });
  const products = await productsRes.json();
  const byId = new Map(products.map(p => [String(p.id), p]));
  if (byId.size !== ids.length) return json(400, { error: "Un ou plusieurs produits ne sont plus disponibles. Actualisez votre panier." });
  let total = 0;
  const orderItems = [];
  for (const item of items) {
    const p = byId.get(String(item.product_id));
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 999) return json(400, { error: "Quantité invalide." });
    const price = Number(p.price || 0);
    total += price * qty;
    orderItems.push({ product_id: p.id, name: p.name, reference: p.reference || "", quantity: qty, unit_price: price, line_total: price * qty });
  }
  const settingsRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=in.(order_email)&select=key,value`, { headers });
  if (!settingsRes.ok) return json(500, { error: "Impossible de récupérer l'adresse de réception. Contactez l'administrateur." });
  const settings = await settingsRes.json();
  const recipient = settings.find(x => x.key === "order_email")?.value || "8amidh@gmail.com";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) return json(500, { error: "L'adresse de réception configurée est invalide." });
  const orderNumber = `SAFI-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,7).toUpperCase()}`;
  // Keep the insert aligned with the existing orders table schema: id, customer_name, customer_email, items, total, created_at.
  const orderRecord = { order_number: orderNumber,
  customer_name: name, customer_phone: phone || null, customer_email: email, customer_address: address, items: orderItems, total: Number(total.toFixed(2))};
  const insertRes = await fetch(`${supabaseUrl}/rest/v1/orders`, { method: "POST", headers: { ...headers, Prefer: "return=representation" }, body: JSON.stringify(orderRecord) });
  if (!insertRes.ok) return json(500, { error: "La commande n'a pas pu être enregistrée. Merci de réessayer." });
  const orderRows = await insertRes.json();
  const orderId = orderRows?.[0]?.id;
  const date = new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris" });
  const itemText = orderItems.map(i => `- ${i.name}${i.reference ? ` (Réf. ${i.reference})` : ""} × ${i.quantity} — ${i.line_total.toFixed(2)} €`).join("\n");
  const htmlItems = orderItems.map(i => `<tr><td style="padding:8px;border-bottom:1px solid #ddd">${escapeHtml(i.name)} ${i.reference ? `(${escapeHtml(i.reference)})` : ""}</td><td style="padding:8px;border-bottom:1px solid #ddd;text-align:center">${i.quantity}</td><td style="padding:8px;border-bottom:1px solid #ddd;text-align:right">${i.line_total.toFixed(2)} €</td></tr>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;color:#142536"><h2>Nouvelle commande ${escapeHtml(orderNumber)}</h2><p><b>Date :</b> ${escapeHtml(date)}</p><h3>Client</h3><p><b>Nom :</b> ${escapeHtml(name)}<br><b>Téléphone :</b> ${escapeHtml(phone || "Non renseigné")}<br><b>E-mail :</b> ${escapeHtml(email || "Non renseigné")}<br><b>Adresse :</b> ${escapeHtml(address || "Non renseignée")}</p><h3>Articles</h3><table style="border-collapse:collapse;width:100%"><thead><tr><th style="text-align:left">Produit</th><th>Qté</th><th style="text-align:right">Total</th></tr></thead><tbody>${htmlItems}</tbody></table><h2>Total : ${total.toFixed(2)} €</h2></div>`;
  const customerHtml = `<div style="font-family:Arial,sans-serif;color:#142536"><h2>Merci pour votre commande !</h2><p>Bonjour ${escapeHtml(name)},</p><p>Nous avons bien reçu votre commande <b>${escapeHtml(orderNumber)}</b>.</p><table style="border-collapse:collapse;width:100%"><thead><tr><th style="text-align:left;padding:8px">Produit</th><th style="padding:8px">Qté</th><th style="text-align:right;padding:8px">Total</th></tr></thead><tbody>${htmlItems}</tbody></table><h3>Total indicatif : ${total.toFixed(2)} €</h3><p>Notre équipe vous contactera pour confirmer la disponibilité et les modalités de livraison.</p><p>SAFI FIBRE OPTIQUE</p></div>`;
  const sendEmail = async (payload) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return { ok: response.ok };
  };
  const [businessMail, customerMail] = await Promise.all([
    sendEmail({
      from,
      to: [recipient],
      subject: `Nouvelle commande ${orderNumber} — SAFI FIBRE OPTIQUE`,
      html,
      text: `Nouvelle commande ${orderNumber}\nDate : ${date}\nClient : ${name}\nTéléphone : ${phone || "Non renseigné"}\nE-mail : ${email || "Non renseigné"}\nAdresse : ${address || "Non renseignée"}\n\n${itemText}\n\nTotal : ${total.toFixed(2)} €`
    }),
    sendEmail({
      from,
      to: [email],
      reply_to: recipient,
      subject: `Confirmation de votre commande ${orderNumber} — SAFI FIBRE OPTIQUE`,
      html: customerHtml,
      text: `Bonjour ${name},\nNous avons bien reçu votre commande ${orderNumber}.\n\n${itemText}\n\nTotal indicatif : ${total.toFixed(2)} €\nNotre équipe vous contactera pour confirmer votre commande.`
    })
  ]);
  return json(200, {
    ok: true,
    order_number: orderNumber,
    order_id: orderId,
    saved: true,
    email_sent: businessMail.ok,
    customer_email_sent: customerMail.ok
  });
};
function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c])); }
