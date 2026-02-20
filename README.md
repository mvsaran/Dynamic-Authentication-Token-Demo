# 🔐 Dynamic Authentication Token Demo

> A hands-on demo showing how to handle **dynamic JWT Bearer tokens** in test automation using **Cypress** and **HTTP REST** (`cy.request`). A lightweight Node.js mock server generates real JWTs so the entire suite runs **without any live backend**.

---

## ⚙️ How It Works

### 🔐 Step 1 — Token Generation (Server Side)

When `cy.login()` fires, it POSTs credentials to the Express server. The server uses `jsonwebtoken` to **sign a fresh JWT** on every single run:

```js
// server/index.js
const accessToken = jwt.sign(
    { id: user.id, username: user.username, role: user.role }, // payload
    SECRET_KEY,          // signs with a secret key
    { expiresIn: '15m' } // expiry baked into the token itself
);
// Returns → { accessToken: "eyJ...", refreshToken: "eyJ...", expiresIn: 900 }
```

> 🔁 The token is **always fresh** — `jwt.sign()` embeds a timestamp (`iat`) making each token unique.

---

### 💾 Step 2 — Token Captured & Stored Securely

`cy.login()` intercepts the response and stores the token in the **Node process** (never the browser):

```
cy.login('admin', 'password123')
    │
    ▼
POST /api/auth/login  →  { accessToken: "eyJ...", refreshToken: "eyJ..." }
    │
    ▼
cy.task('set', { accessToken, refreshToken })
    │
    ▼
secureStore = { accessToken: "eyJ...", ... }  ← lives in Node process only
```

---

### 🚀 Step 3 — Token Dynamically Injected into Requests

`cy.apiWithAuth()` fetches the token from the secure store and **auto-injects** the `Authorization: Bearer` header — your tests never handle the token string manually:

```
cy.apiWithAuth('GET', '/api/protected')
    │
    ▼
cy.task('get', ['accessToken'])   ← retrieves from Node process
    │
    ▼
cy.request({
    method: 'GET',
    url: '/api/protected',
    headers: { Authorization: `Bearer eyJhbGci...` }   ← auto-injected ✅
})
    │
    ▼
Server: jwt.verify() ✅  →  200 OK { user data }
```

---

### 🔄 Step 4 — Token Refresh Flow

When a token expires, `cy.refreshToken()` silently swaps it out without re-login:

```
cy.refreshToken()
    │
    ▼
cy.task('get', ['refreshToken'])       ← reads stored refresh token
    │
    ▼
POST /api/auth/refresh  →  new accessToken from server
    │
    ▼
cy.task('set', { accessToken: newToken })  ← updates store silently
    │
    ▼
cy.apiWithAuth(...)                        ← next call uses NEW token ✅
```

---

### 🗺️ Complete Flow Diagram

```
  Test Spec               Node Process (secure store)        Express Server
  ─────────               ───────────────────────────        ──────────────
  cy.login()  ──────────────────────────────────────────►  POST /api/auth/login
                                                            jwt.sign() → "eyJ..."
              ◄──────────────────────────────────────────  { accessToken, refreshToken }
  cy.task('set', { accessToken })
              ─────────►  secureStore.accessToken = "eyJ..."

  cy.apiWithAuth('GET', '/api/protected')
  cy.task('get', ['accessToken'])
              ◄─────────  "eyJ..."
  cy.request({ headers: { Authorization: "Bearer eyJ..." } })
              ──────────────────────────────────────────►  GET /api/protected
                                                            jwt.verify() ✅
              ◄──────────────────────────────────────────  200 { user data }
```

| What | How |
|------|-----|
| 🏭 Token **generated** | `jwt.sign()` on server — fresh & unique every run |
| 🔒 Token **stored** | `cy.task('set')` — Node process only, never the browser |
| 🚀 Token **injected** | `cy.task('get')` inside `cy.apiWithAuth()` — auto Bearer header |
| 🔄 Token **refreshed** | `cy.refreshToken()` — swaps the stored token transparently |

> 💡 **Your tests never touch the token string directly** — `cy.login()` + `cy.apiWithAuth()` handle the entire lifecycle behind the scenes.

---

## 📁 Project Structure

```
DynamicAuthentication/
├── 🖥️  server/
│   ├── index.js          # Express mock auth server (JWT login, refresh, protected routes)
│   └── package.json
├── 🧪 cypress/
│   ├── e2e/
│   │   └── auth-demo.cy.js   # Full test suite (5 suites, 15+ tests)
│   ├── fixtures/
│   │   └── users.json         # Test credentials
│   └── support/
│       ├── commands.js        # Custom auth commands
│       └── e2e.js             # Support entry point
├── cypress.config.js
└── package.json
```

---

## 🚀 Getting Started

### 1️⃣ Install dependencies

```powershell
# Root (installs Cypress)
npm install

# Mock server
cd server
npm install
cd ..
```

### 2️⃣ Start the mock server

```powershell
npm run server
# ✅ Mock auth server running at http://localhost:3000
```

### 3️⃣ Run Cypress tests

```powershell
# 🤖 Headless (CI)
npm run cy:run

# 🖱️  Interactive (GUI)
npm run cy:open
```

---

## 🔑 Mock Auth Server — API Reference

| Method | Endpoint              | 🔒 Auth Required | Description                                        |
|--------|-----------------------|:----------------:|----------------------------------------------------|
| GET    | `/api/health`         | ✗                | Health check                                       |
| POST   | `/api/auth/login`     | ✗                | Returns `accessToken`, `refreshToken`              |
| POST   | `/api/auth/refresh`   | ✗                | Accepts `refreshToken`, returns new `accessToken`  |
| GET    | `/api/protected`      | ✅ Bearer        | Any authenticated user                             |
| GET    | `/api/admin`          | ✅ Bearer        | Admin role only                                    |

### 👥 Test Users

| 👤 Username | 🔑 Password      | 🎭 Role  |
|-------------|-----------------|---------|
| `admin`     | `password123`   | admin   |
| `user`      | `password123`   | user    |

---

## 🧩 Custom Cypress Commands

All commands are defined in `cypress/support/commands.js`.

### ⚡ `cy.login(username, password)`
POST to `/api/auth/login` — stores both tokens securely via `cy.task('set')` in the Node process.

```js
cy.login('admin', 'password123').then((response) => {
    expect(response.status).to.eq(200);
    // ✅ Tokens stored securely in Node process — not the browser
});
```

### 🛡️ `cy.apiWithAuth(method, url, body?)`
Fetches the token from the secure store via `cy.task('get')`, then fires `cy.request` with `Authorization: Bearer` injected automatically.

```js
cy.login('admin', 'password123');
cy.apiWithAuth('GET', '/api/protected').then((response) => {
    expect(response.status).to.eq(200);
    expect(response.body.user.role).to.eq('admin');
});
```

### 🔄 `cy.refreshToken()`
Fetches the stored refresh token via `cy.task('get')`, calls `/api/auth/refresh`, then updates the stored access token via `cy.task('set')`.

```js
cy.login('user', 'password123');
cy.refreshToken();
cy.apiWithAuth('GET', '/api/protected').its('status').should('eq', 200);
```

---

## 🔒 Security Model — Cypress 15.10.0+

> ⚠️ `Cypress.env()` is **deprecated** as of Cypress 15.10.0. This project is **fully migrated** and enforces `allowCypressEnv: false`.

This project demonstrates **all three** replacement patterns:

| 🔧 Pattern | 📌 Used For | ⚙️ How | 🔐 Sensitive? |
|-----------|------------|-------|:--------------:|
| `Cypress.expose('key')` | `serverPort`, `apiBase` — public config | Synchronous, browser-accessible | ❌ No |
| `cy.task('set'/'get')` | `accessToken`, `refreshToken` — runtime tokens | Async, Node-process only | ✅ Yes |
| `cy.env(['key'])` | Static pre-configured secrets (e.g. DB passwords) | Async, read-only from `env:` config | ✅ Yes |

### 📐 How it works

```
  cypress.config.js
  ┌─────────────────────────────────────────────────────┐
  │  expose: { serverPort: 3000, apiBase: '/api' }      │  ◄── Cypress.expose() — public, sync
  │  env:    { STATIC_API_KEY: 'sk-xxx' }               │  ◄── cy.env()         — sensitive, async
  └─────────────────────────────────────────────────────┘

  Test (browser)
  ┌─────────────┐   cy.task('set', { token })   ┌──────────────────────┐
  │             │ ─────────────────────────────► │  Node Process        │
  │  Spec file  │   cy.task('get', ['token'])    │  (secure store)      │
  │             │ ◄───────────────────────────── │  Never in browser    │
  └─────────────┘                                └──────────────────────┘
```

> 💡 **Why `cy.env()` isn't used for tokens here:** `cy.env()` reads values from the `env:` block in `cypress.config.js` — values that exist *before* the test runs. Our tokens are **generated at runtime** by `cy.login()`, so `cy.task()` is the correct pattern for storing them securely.

---

## 🧪 Test Suite Overview

| 🗂️ Suite | ✅ Scenarios Covered |
|----------|----------------------|
| **1 — 🔐 Login & Token Capture**     | Valid login returns tokens · tokens stored in env · invalid creds → 401 · missing creds → 401 |
| **2 — 🛡️ Protected API Access**      | Valid Bearer → 200 · no token → 401 · tampered token → 401 |
| **3 — 🔄 Token Refresh Flow**        | Refresh issues new token · refreshed token grants access · missing refresh → 401 · tampered refresh → 403 |
| **4 — ⏳ Expired Token Handling**    | Expired JWT → 401 · bare Bearer → 401 |
| **5 — 👮 Role-Based Access (RBAC)** | Admin → `/api/admin` 200 · User → `/api/admin` 403 · User → `/api/protected` 200 · JWT payload carries correct role |

---

## 💡 Key Concepts Demonstrated

### 1️⃣ — 🚫 Don't hard-code tokens
The `cy.login()` command fires a real HTTP request on every test run so the token is **always fresh**.

### 2️⃣ — 🏗️ Centralise header injection
`cy.apiWithAuth()` retrieves the token from the **Node-process store** via `cy.task('get', ['accessToken'])` and injects the `Authorization: Bearer` header automatically — no copy-pasting in every test.

### 3️⃣ — � Secure token storage with `cy.task()`
Runtime tokens are stored in the **Node/config process** via `cy.task('set')` and never serialised into the browser context — eliminating DevTools inspection and cross-origin leakage risks.

### 4️⃣ — 🌐 Public config with `Cypress.expose()`
Non-sensitive values like `serverPort` and `apiBase` are declared in the `expose:` block and accessed synchronously via `Cypress.expose('key')` — keeping public config separate from secrets.

### 5️⃣ — ❌ Test the unhappy path
A robust auth suite always covers 401 / 403 scenarios, not just the golden path.

### 6️⃣ — 🔍 Decode & verify the JWT payload
The Suite 5 test decodes the base64url payload directly in the browser to verify the `role` claim — no extra library needed.

---

## 🌟 Benefits of This Project

| 💎 Benefit | 📋 Description |
|-----------|---------------|
| 🏎️ **Zero backend required** | Built-in Express server demos real JWT auth without deploying anything |
| 🔁 **Realistic token lifecycle** | Covers the full token journey: issue → use → refresh → expire → reject |
| 📦 **Reusable command patterns** | `cy.login()` / `cy.apiWithAuth()` / `cy.refreshToken()` are drop-in patterns for real projects |
| 🔒 **Security scenario coverage** | Tests tampered tokens, missing headers, and role mismatches — not just the happy path |
| 🛡️ **Cypress 15.10.0+ compliant** | All three new patterns used: `Cypress.expose()`, `cy.task()`, `cy.env()` — `allowCypressEnv: false` enforced |
| 📚 **Learning-friendly** | Clear file structure and inline comments make it easy to understand and adapt |
| 🤖 **CI/CD ready** | Headless `cypress run` mode works out-of-the-box in any pipeline |
| ⚙️ **No hard-coded secrets** | Tokens never touch the browser context — fetched via `cy.task()` from the Node process |
| 🎭 **Multi-role testing** | Admin and regular-user journeys tested in the same suite |

---

## 👨‍💻 Author

**Saran Kumar**
> *"Automate smart, test everything."*

---

<div align="center">

⭐ Star this repo if it helped you! | 🐛 Found a bug? Open an issue | 🤝 PRs are welcome

</div>
