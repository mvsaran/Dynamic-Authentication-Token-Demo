/**
 * Dynamic Authentication Token Demo — Cypress Test Suite
 * ========================================================
 * Cypress 15.10.0+ migration — THREE patterns in one project:
 *
 *  ┌───────────────────────────────────────────────────────────────────────────────┐
 *  │ Pattern              │ Used For                          │ How               │
 *  ├───────────────────────┼───────────────────────────────────┼───────────────────┤
 *  │ Cypress.expose()     │ Public config (port, apiBase)     │ Synchronous       │
 *  │ cy.task('get')       │ Sensitive runtime tokens          │ Async (Node proc) │
 *  │ cy.env()             │ Pre-set secrets in cypress.config │ Async (read-only) │
 *  └───────────────────────┴───────────────────────────────────┴───────────────────┘
 */

// ─── Cypress.expose(): Public / non-sensitive config ─────────────────────────────
// Synchronous access to values declared in cypress.config.js `expose:` block.
// Safe to use in the browser context — NOT secrets, just structural config.
const API_BASE = Cypress.expose('apiBase');   // → '/api'
const SERVER_PORT = Cypress.expose('serverPort'); // → 3000

describe('Dynamic Authentication Token Demo', () => {
    let users;

    before(() => {
        cy.fixture('users').then((data) => {
            users = data;
        });

        // Ensure the mock server is healthy before tests run
        cy.request('GET', `${API_BASE}/health`).its('status').should('eq', 200);
    });

    // ──────────────────────────────────────────────────────────────────────────
    // Suite 1 — Login & Token Capture
    // ──────────────────────────────────────────────────────────────────────────
    describe('Suite 1: Login & Token Capture', () => {
        it('should return 200 with accessToken, refreshToken and expiresIn on valid login', () => {
            cy.login(users.admin.username, users.admin.password).then((response) => {
                expect(response.status).to.eq(200);
                expect(response.body).to.have.property('accessToken').and.not.be.empty;
                expect(response.body).to.have.property('refreshToken').and.not.be.empty;
                expect(response.body).to.have.property('expiresIn').and.eq(900); // 15 min
            });
        });

        it('should store the accessToken securely in the Node-process store after login', () => {
            cy.login(users.admin.username, users.admin.password);

            // Retrieve from the secure task store — NOT Cypress.env()
            cy.task('get', ['accessToken', 'refreshToken']).then(({ accessToken, refreshToken }) => {
                expect(accessToken).to.not.be.null;
                expect(accessToken).to.not.be.empty;
                expect(refreshToken).to.not.be.null;
                expect(refreshToken).to.not.be.empty;
            });
        });

        it('should reject invalid credentials with 401 and an error message', () => {
            cy.loginWithInvalidCreds(users.invalidUser.username, users.invalidUser.password).then((response) => {
                expect(response.status).to.eq(401);
                expect(response.body).to.have.property('message').and.eq('Invalid credentials');
            });
        });

        it('should reject missing credentials with 401', () => {
            cy.request({
                method: 'POST',
                url: '/api/auth/login',
                body: {},
                failOnStatusCode: false
            }).then((response) => {
                expect(response.status).to.eq(401);
            });
        });
    });

    // ──────────────────────────────────────────────────────────────────────────
    // Suite 2 — Protected API Access
    // ──────────────────────────────────────────────────────────────────────────
    describe('Suite 2: Protected API Access with Token Injection', () => {
        beforeEach(() => {
            cy.login(users.admin.username, users.admin.password);
        });

        it('should access /api/protected with a valid Bearer token and return user data', () => {
            cy.apiWithAuth('GET', '/api/protected').then((response) => {
                expect(response.status).to.eq(200);
                expect(response.body).to.have.property('message').and.include('admin');
                expect(response.body.user).to.have.property('username', 'admin');
                expect(response.body.user).to.have.property('role', 'admin');
            });
        });

        it('should return 401 when hitting /api/protected WITHOUT a token', () => {
            cy.request({
                method: 'GET',
                url: '/api/protected',
                failOnStatusCode: false
            }).then((response) => {
                expect(response.status).to.eq(401);
                expect(response.body.message).to.eq('Access token required');
            });
        });

        it('should return 401 when sending a tampered / invalid token', () => {
            cy.request({
                method: 'GET',
                url: '/api/protected',
                headers: { Authorization: 'Bearer this.is.not.a.real.jwt' },
                failOnStatusCode: false
            }).then((response) => {
                expect(response.status).to.eq(401);
                expect(response.body.message).to.eq('Invalid or expired token');
            });
        });
    });

    // ──────────────────────────────────────────────────────────────────────────
    // Suite 3 — Token Refresh Flow
    // ──────────────────────────────────────────────────────────────────────────
    describe('Suite 3: Token Refresh Flow', () => {
        beforeEach(() => {
            cy.login(users.regularUser.username, users.regularUser.password);
        });

        it('should issue a new accessToken when a valid refreshToken is presented', () => {
            // Capture the original access token from the secure store
            cy.task('get', ['accessToken']).then(({ accessToken: originalToken }) => {
                expect(originalToken).to.not.be.empty;

                cy.wait(1000); // slight delay so JWT iat differs

                cy.refreshToken().then((response) => {
                    expect(response.status).to.eq(200);
                    expect(response.body).to.have.property('accessToken').and.not.be.empty;

                    // Verify the stored token was updated
                    cy.task('get', ['accessToken']).then(({ accessToken: newToken }) => {
                        expect(newToken).to.not.eq(originalToken);
                    });
                });
            });
        });

        it('should be able to access /api/protected with the refreshed token', () => {
            cy.refreshToken();
            cy.apiWithAuth('GET', '/api/protected').then((response) => {
                expect(response.status).to.eq(200);
                expect(response.body.user).to.have.property('username', 'user');
            });
        });

        it('should return 401 when trying to refresh with no token provided', () => {
            cy.request({
                method: 'POST',
                url: '/api/auth/refresh',
                body: {},
                failOnStatusCode: false
            }).then((response) => {
                expect(response.status).to.eq(401);
                expect(response.body.message).to.eq('Refresh token required');
            });
        });

        it('should return 403 when trying to refresh with a tampered refresh token', () => {
            cy.request({
                method: 'POST',
                url: '/api/auth/refresh',
                body: { refreshToken: 'tampered.refresh.token' },
                failOnStatusCode: false
            }).then((response) => {
                expect(response.status).to.eq(403);
                expect(response.body.message).to.eq('Invalid refresh token');
            });
        });
    });

    // ──────────────────────────────────────────────────────────────────────────
    // Suite 4 — Expired / Invalid Token Handling
    // ──────────────────────────────────────────────────────────────────────────
    describe('Suite 4: Expired & Invalid Token Handling', () => {
        it('should reject a manually crafted expired JWT with 401', () => {
            // Real JWT structure but signed with the wrong key (simulating expiry/tampering)
            const expiredToken =
                'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
                'eyJpZCI6MSwidXNlcm5hbWUiOiJhZG1pbiIsInJvbGUiOiJhZG1pbiIsImlhdCI6MTYwMDAwMDAwMCwiZXhwIjoxNjAwMDAwMDAxfQ.' +
                'INVALID_SIGNATURE';

            cy.request({
                method: 'GET',
                url: '/api/protected',
                headers: { Authorization: `Bearer ${expiredToken}` },
                failOnStatusCode: false
            }).then((response) => {
                expect(response.status).to.eq(401);
                expect(response.body.message).to.eq('Invalid or expired token');
            });
        });

        it('should reject a request with Bearer but no token value', () => {
            cy.request({
                method: 'GET',
                url: '/api/protected',
                headers: { Authorization: 'Bearer ' },
                failOnStatusCode: false
            }).then((response) => {
                expect(response.status).to.eq(401);
            });
        });
    });

    // ──────────────────────────────────────────────────────────────────────────
    // Suite 5 — Role-Based Access Control (RBAC)
    // ──────────────────────────────────────────────────────────────────────────
    describe('Suite 5: Role-Based Access Control (RBAC)', () => {
        it('admin should access /api/admin successfully', () => {
            cy.login(users.admin.username, users.admin.password);
            cy.apiWithAuth('GET', '/api/admin').then((response) => {
                expect(response.status).to.eq(200);
                expect(response.body.message).to.eq('Welcome to the admin area!');
            });
        });

        it('regular user should be FORBIDDEN from /api/admin (403)', () => {
            cy.login(users.regularUser.username, users.regularUser.password);
            cy.apiWithAuth('GET', '/api/admin').then((response) => {
                expect(response.status).to.eq(403);
                expect(response.body.message).to.eq('Admin access required');
            });
        });

        it('regular user should still access /api/protected (not admin-only)', () => {
            cy.login(users.regularUser.username, users.regularUser.password);
            cy.apiWithAuth('GET', '/api/protected').then((response) => {
                expect(response.status).to.eq(200);
                expect(response.body.user.role).to.eq('user');
            });
        });

        it('token payload should carry the correct role claim', () => {
            cy.login(users.admin.username, users.admin.password).then((response) => {
                // Decode the JWT payload (base64url middle segment) — no extra library needed
                const payload = JSON.parse(
                    atob(response.body.accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))
                );
                expect(payload).to.have.property('role', 'admin');
                expect(payload).to.have.property('username', 'admin');
            });
        });
    });
});
