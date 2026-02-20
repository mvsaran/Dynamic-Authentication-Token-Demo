// ─── Custom Auth Commands ─────────────────────────────────────────────────────
//
// Cypress 15.10.0+ API patterns used in this file:
//   • Cypress.expose('apiBase') — synchronous, public config (non-sensitive)
//   • cy.task('set'/{}'get')   — async, Node-process store (sensitive tokens)
//   • cy.env()                 — N/A here (no pre-configured secrets to read)
// ─────────────────────────────────────────────────────────────────────────────

// ─── Cypress.expose(): synchronous read of public config ───────────────────────
const API_BASE = Cypress.expose('apiBase'); // → '/api'  (set in cypress.config.js `expose:`)

/**
 * cy.login(username, password)
 * ─────────────────────────────
 * POSTs to /api/auth/login, verifies 200, then stores both tokens and
 * expiresIn securely in the config-process scope via cy.task('set').
 */
Cypress.Commands.add('login', (username, password) => {
    cy.request({
        method: 'POST',
        url: `${API_BASE}/auth/login`,
        body: { username, password },
        failOnStatusCode: false
    }).then((response) => {
        if (response.status === 200) {
            // ✅ Store sensitive tokens in Node process — NOT the browser
            cy.task('set', {
                accessToken: response.body.accessToken,
                refreshToken: response.body.refreshToken,
                expiresIn: response.body.expiresIn
            });
        }
        return cy.wrap(response);
    });
});

/**
 * cy.apiWithAuth(method, url, body?)
 * ────────────────────────────────────
 * Retrieves the access token from the secure store via cy.task('get'),
 * then fires cy.request with the Authorization: Bearer header injected.
 * Returns the response for chaining.
 */
Cypress.Commands.add('apiWithAuth', (method, url, body = null) => {
    // Fetch token from Node-process store (asynchronous, secure)
    return cy.task('get', ['accessToken']).then(({ accessToken }) => {
        const options = {
            method,
            url,
            headers: {
                Authorization: `Bearer ${accessToken}`
            },
            failOnStatusCode: false
        };
        if (body) options.body = body;
        return cy.request(options);
    });
});

/**
 * cy.refreshToken()
 * ──────────────────
 * Fetches the stored refreshToken from the secure store, POSTs to
 * /api/auth/refresh, then updates the stored accessToken via cy.task('set').
 */
Cypress.Commands.add('refreshToken', () => {
    return cy.task('get', ['refreshToken']).then(({ refreshToken }) => {
        return cy.request({
            method: 'POST',
            url: `${API_BASE}/auth/refresh`,
            body: { refreshToken },
            failOnStatusCode: false
        }).then((response) => {
            if (response.status === 200) {
                cy.task('set', { accessToken: response.body.accessToken });
            }
            return cy.wrap(response);
        });
    });
});

/**
 * cy.loginWithInvalidCreds(username, password)
 * ─────────────────────────────────────────────
 * Attempts a login with bad credentials and returns the raw response
 * so tests can assert on the 401 / error message.
 */
Cypress.Commands.add('loginWithInvalidCreds', (username, password) => {
    return cy.request({
        method: 'POST',
        url: `${API_BASE}/auth/login`,
        body: { username, password },
        failOnStatusCode: false
    });
});
