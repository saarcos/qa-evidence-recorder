const view = document.getElementById("view");
const cart = JSON.parse(sessionStorage.getItem("cart") ?? "[]");
const products = await fetchJson("/api/products");

async function fetchJson(url, body) {
  const options = body && {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
  return (await fetch(url, options || undefined)).json();
}

function saveCart() {
  sessionStorage.setItem("cart", JSON.stringify(cart));
  document.getElementById("cart-count").textContent = String(cart.length);
}

function navigate(path) {
  history.pushState(null, "", path);
  render();
}

function on(id, event, listener) {
  document.getElementById(id).addEventListener(event, listener);
}

function showCatalog() {
  view.innerHTML = `
    <h1>Products</h1>
    ${products
      .map(
        ({ id, name, price }) => `
          <article class="card row">
            <a href="/products/${id}" data-spa>${name}</a>
            <span>$${price}</span>
          </article>`,
      )
      .join("")}`;
}

function showProduct(product) {
  view.innerHTML = `
    <h1>${product.name}</h1>
    <p>$${product.price}</p>
    <button type="button" id="add-to-cart">Add to cart</button>`;
  on("add-to-cart", "click", () => {
    cart.push(product.id);
    saveCart();
    navigate("/checkout");
  });
}

function showLogin() {
  view.innerHTML = `
    <h1>Sign in</h1>
    <form id="login-form">
      <label>Email <input type="email" name="email" autocomplete="username" required /></label>
      <label>Password
        <input type="password" name="password" autocomplete="current-password" required />
      </label>
      <button type="submit">Sign in</button>
    </form>`;
  on("login-form", "submit", async (event) => {
    event.preventDefault();
    const session = await fetchJson("/api/login", Object.fromEntries(new FormData(event.target)));
    document.getElementById("account-link").textContent = session.user;
    console.info("Signed in", { user: session.user });
    navigate("/");
  });
}

function showCheckout() {
  const items = cart.map((id) => products.find((product) => product.id === id));
  const total = items.reduce((sum, { price }) => sum + price, 0);
  view.innerHTML = `
    <h1>Checkout</h1>
    <div class="card">
      ${items.map(({ name, price }) => `<p class="row"><span>${name}</span><span>$${price}</span></p>`).join("")}
      <p class="row"><strong>Total</strong><strong>$${total}</strong></p>
      <p>Saved card ending in 4242</p>
    </div>
    <label>Coupon <input name="coupon" id="coupon" placeholder="Coupon code" /></label>
    <div class="actions">
      <button type="button" id="pay">Pay now</button>
      <button type="button" id="pay-later" class="secondary">Pay later</button>
      <button type="button" id="apply-coupon" class="secondary">Apply coupon</button>
      <button type="button" id="empty-cart" class="secondary">Empty cart</button>
    </div>
    <p id="order-status" role="status"></p>`;
  on("pay", "click", async () => {
    const order = await fetchJson("/api/orders", { items: cart, total });
    document.getElementById("order-status").textContent = `Order ${order.receipt.id} confirmed`;
  });
  on("pay-later", "click", async () => {
    const { approvalUrl } = await fetchJson("/api/pay-later", { total });
    location.assign(approvalUrl);
  });
  on("apply-coupon", "click", () => {
    console.error("Coupon service unavailable", { code: document.getElementById("coupon").value });
    alert("This coupon is not valid");
  });
  on("empty-cart", "click", () => {
    if (!confirm("Remove all items?")) return;
    cart.length = 0;
    saveCart();
    render();
  });
}

function showOrder() {
  view.innerHTML = `
    <h1>Order 8841</h1>
    <p class="card">Shipped. Arrives tomorrow.</p>`;
}

function render() {
  const { pathname } = location;
  const product = products.find(({ id }) => pathname === `/products/${id}`);
  if (product) showProduct(product);
  else if (pathname === "/login") showLogin();
  else if (pathname === "/checkout") showCheckout();
  else if (pathname === "/orders/8841") showOrder();
  else showCatalog();
}

document.addEventListener("click", (event) => {
  const link = event.target.closest("a[data-spa]");
  if (!link) return;
  event.preventDefault();
  navigate(link.getAttribute("href"));
});
addEventListener("popstate", render);

saveCart();
render();
